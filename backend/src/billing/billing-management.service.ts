import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../auth/audit.service.js';
import { DatabaseService } from '../database/database.service.js';
import type {
  ListTransactionsQueryDto,
  SyncRazorpayPaymentDto,
} from './billing.dto.js';
import { RazorpayService } from './razorpay.service.js';

@Injectable()
export class BillingManagementService {
  constructor(
    private readonly database: DatabaseService,
    private readonly razorpayService: RazorpayService,
    private readonly auditService: AuditService,
  ) {}

  async getSummary(actorUserId: string) {
    const razorpayConfigured = Boolean(this.razorpayService.client);

    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const now = new Date();
      const monthStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
      );
      const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));

      const [transactionResult, webhooksResult] = await Promise.all([
        tx.query({ text: `SELECT * FROM "PaymentTransaction" ORDER BY "createdAt" DESC` }),
        tx.query({
          text: `SELECT * FROM "WebhookEvent" WHERE provider = 'RAZORPAY'
            ORDER BY "processedAt" DESC LIMIT 10`,
        }),
      ]);
      const transactions = transactionResult.rows;
      const recentWebhooks = webhooksResult.rows;

      let totalCollectedRevenue = 0;
      let monthlyRevenue = 0;
      let annualRevenue = 0;
      let failedCount = 0;
      let pendingCount = 0;
      let refundedAmount = 0;

      for (const item of transactions) {
        if (item.status === 'SUCCEEDED') {
          totalCollectedRevenue += item.amount;
          const refDate = item.paidAt ?? item.createdAt;
          if (refDate >= monthStart) {
            monthlyRevenue += item.amount;
          }
          if (refDate >= yearStart) {
            annualRevenue += item.amount;
          }
        } else if (item.status === 'FAILED') {
          failedCount += 1;
        } else if (item.status === 'PENDING') {
          pendingCount += 1;
        }
        refundedAmount += item.refundedAmount ?? 0;
      }

      return {
        razorpayConfigured,
        summary: {
          totalCollectedRevenue,
          monthlyRevenue,
          annualRevenue,
          failedCount,
          pendingCount,
          refundedAmount,
          totalTransactions: transactions.length,
        },
        recentWebhooks,
      };
    });
  }

  async listTransactions(
    actorUserId: string,
    query: ListTransactionsQueryDto = {},
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const conditions: string[] = [];
      const values: unknown[] = [];
      if (query.status) {
        values.push(query.status);
        conditions.push(`p.status = $${values.length}`);
      }
      if (query.tenantId?.trim()) {
        values.push(query.tenantId.trim());
        conditions.push(`p."tenantId" = $${values.length}`);
      }
      if (query.search?.trim()) {
        const term = query.search.trim().replace(/[\\%_]/g, '\\$&');
        values.push(`%${term}%`);
        const index = values.length;
        conditions.push(`(p."razorpayPaymentId" ILIKE $${index} ESCAPE '\\'
          OR p."razorpayOrderId" ILIKE $${index} ESCAPE '\\'
          OR p."invoiceNumber" ILIKE $${index} ESCAPE '\\'
          OR p."referenceId" ILIKE $${index} ESCAPE '\\')`);
      }
      const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const countResult = await tx.query({
        text: `SELECT COUNT(*)::int AS total FROM "PaymentTransaction" p ${whereSql}`,
        values,
      });
      const itemValues = [...values, pageSize, skip];
      const itemsResult = await tx.query({
        text: `SELECT p.*,
          json_build_object('id', t.id, 'name', t.name, 'slug', t.slug) AS tenant,
          CASE WHEN s.id IS NULL THEN NULL ELSE json_build_object(
            'id', s.id, 'status', s.status, 'plan',
            json_build_object('id', pl.id, 'name', pl.name)) END AS subscription
          FROM "PaymentTransaction" p
          JOIN "Tenant" t ON t.id = p."tenantId"
          LEFT JOIN "TenantSubscription" s ON s.id = p."subscriptionId"
          LEFT JOIN "Plan" pl ON pl.id = s."planId"
          ${whereSql}
          ORDER BY p."createdAt" DESC LIMIT $${values.length + 1}
          OFFSET $${values.length + 2}`,
        values: itemValues,
      });
      const total = countResult.rows[0]?.total ?? 0;
      const items = itemsResult.rows;

      return {
        items,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
      };
    });
  }

  async syncPaymentFromRazorpay(
    actorUserId: string,
    dto: SyncRazorpayPaymentDto,
  ) {
    if (!this.razorpayService.client) {
      throw new ServiceUnavailableException(
        'Razorpay live API credentials are not configured.',
      );
    }

    const tenant = await this.database.withTenantTransaction(
      dto.tenantId,
      async (tx) => {
        const result = await tx.query({
          text: `SELECT id FROM "Tenant" WHERE id = $1`,
          values: [dto.tenantId],
        });
        return result.rows[0];
      },
    );
    if (!tenant) {
      throw new NotFoundException('Target tenant not found.');
    }

    const payment = await this.razorpayService.client.payments.fetch(
      dto.razorpayPaymentId.trim(),
    );

    const mappedStatus =
      payment.status === 'captured'
        ? 'SUCCEEDED'
        : payment.status === 'failed'
          ? 'FAILED'
          : payment.status === 'refunded'
            ? 'REFUNDED'
            : 'PENDING';

    const amountWhole = Math.round(Number(payment.amount ?? 0) / 100);
    const refundedWhole = Math.round(
      Number(payment.amount_refunded ?? 0) / 100,
    );

    const record = await this.database.withTenantTransaction(tenant.id, async (tx) => {
      const result = await tx.query({
        text: `INSERT INTO "PaymentTransaction"
          (id, "tenantId", amount, currency, status, provider, "razorpayPaymentId",
           "razorpayOrderId", "razorpayInvoiceId", "invoiceNumber", "refundedAmount",
           "refundStatus", "paidAt")
          VALUES ($1, $2, $3, $4, $5, 'RAZORPAY', $6, $7, $8, $9, $10, $11, $12)
          ON CONFLICT ("razorpayPaymentId") DO UPDATE SET
            status = EXCLUDED.status,
            "refundedAmount" = EXCLUDED."refundedAmount",
            "updatedAt" = NOW()
          WHERE "PaymentTransaction"."tenantId" = EXCLUDED."tenantId"
          RETURNING *`,
        values: [
          randomUUID(),
          tenant.id,
          amountWhole,
          (payment.currency ?? 'INR').toUpperCase(),
          mappedStatus,
          payment.id,
          payment.order_id ?? null,
          payment.invoice_id ?? null,
          payment.invoice_id ? `INV-${payment.invoice_id}` : null,
          refundedWhole,
          refundedWhole > 0 ? 'PROCESSED' : null,
          mappedStatus === 'SUCCEEDED' ? new Date() : null,
        ],
      });
      return result.rows[0];
    },
    );

    await this.auditService.recordPlatformEvent(actorUserId, {
      tenantId: tenant.id,
      action: 'PAYMENT_SYNCED_FROM_RAZORPAY',
      targetType: 'PaymentTransaction',
      targetId: record.id,
      metadata: { razorpayPaymentId: payment.id, status: mappedStatus },
    });

    return record;
  }
}
