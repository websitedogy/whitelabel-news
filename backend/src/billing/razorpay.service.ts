import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import {
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Razorpay from 'razorpay';
import { DatabaseService } from '../database/database.service.js';

export interface RazorpayWebhookResult {
  received: true;
  duplicate: boolean;
  eventId: string;
  eventType: string;
}

interface RazorpayWebhookPayload {
  id?: string;
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        invoice_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        error_description?: string;
        amount_refunded?: number;
        notes?: {
          tenantId?: string;
          subscriptionId?: string;
        };
      };
    };
  };
}

@Injectable()
export class RazorpayService {
  readonly client: Razorpay | null;
  private readonly webhookSecret: string | undefined;

  constructor(
    configService: ConfigService,
    private readonly database: DatabaseService,
  ) {
    const keyId = configService.get<string>('RAZORPAY_KEY_ID');
    const keySecret = configService.get<string>('RAZORPAY_KEY_SECRET');
    this.webhookSecret =
      configService.get<string>('RAZORPAY_WEBHOOK_SECRET') || undefined;

    this.client =
      keyId && keySecret
        ? new Razorpay({
            key_id: keyId,
            key_secret: keySecret,
          })
        : null;
  }

  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
    if (!this.webhookSecret) {
      throw new InternalServerErrorException(
        'Webhook verification is not configured.',
      );
    }

    if (!signature) {
      return false;
    }

    const payload =
      typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');

    return Razorpay.validateWebhookSignature(
      payload,
      signature,
      this.webhookSecret,
    );
  }

  async handleWebhook(
    rawBody: Buffer | undefined,
    signature: string | undefined,
    eventIdHeader?: string,
  ): Promise<RazorpayWebhookResult> {
    if (!rawBody || rawBody.length === 0 || !signature) {
      throw new UnauthorizedException('Missing webhook payload or signature.');
    }

    const isValid = this.verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
      throw new UnauthorizedException('Invalid webhook signature.');
    }

    const payloadHash = createHash('sha256').update(rawBody).digest('hex');

    let parsed: RazorpayWebhookPayload = {};
    try {
      parsed = JSON.parse(rawBody.toString('utf8')) as RazorpayWebhookPayload;
    } catch {
      throw new UnauthorizedException('Malformed webhook JSON payload.');
    }

    const eventType = parsed.event ?? 'unknown';
    const eventId = eventIdHeader?.trim() || parsed.id?.trim() || payloadHash;
    const paymentEntity = parsed.payload?.payment?.entity;
    const tenantIdCandidate = paymentEntity?.notes?.tenantId?.trim() || null;

    try {
      await this.database.query({
        text: `INSERT INTO "WebhookEvent"
          (id, provider, "eventId", "eventType", "payloadHash", "tenantId", status)
          VALUES ($1, 'RAZORPAY', $2, $3, $4, $5, 'PROCESSED')`,
        values: [randomUUID(), eventId, eventType, payloadHash, tenantIdCandidate],
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === '23505'
      ) {
        return {
          received: true,
          duplicate: true,
          eventId,
          eventType,
        };
      }
      throw error;
    }

    if (tenantIdCandidate && paymentEntity?.id) {
      const tenant = await this.database.withTenantTransaction(
        tenantIdCandidate,
        async (tx) => {
          const result = await tx.query({
            text: `SELECT id FROM "Tenant" WHERE id = $1`,
            values: [tenantIdCandidate],
          });
          return result.rows[0];
        },
      );

      if (tenant) {
        const mappedStatus =
          eventType === 'payment.captured' || paymentEntity.status === 'captured'
            ? 'SUCCEEDED'
            : eventType === 'payment.failed' || paymentEntity.status === 'failed'
              ? 'FAILED'
              : eventType.startsWith('refund.')
                ? 'REFUNDED'
                : 'PENDING';

        const amountWhole = Math.round((paymentEntity.amount ?? 0) / 100);
        const refundedWhole = Math.round(
          (paymentEntity.amount_refunded ?? 0) / 100,
        );

        await this.database.withTenantTransaction(tenant.id, async (tx) => {
          await tx.query({
            text: `INSERT INTO "PaymentTransaction"
              (id, "tenantId", "subscriptionId", amount, currency, status, provider,
               "razorpayPaymentId", "razorpayOrderId", "razorpayInvoiceId",
               "invoiceNumber", "referenceId", "failureReason", "refundStatus",
               "refundedAmount", "paidAt")
              VALUES ($1, $2, $3, $4, $5, $6, 'RAZORPAY', $7, $8, $9, $10,
               $11, $12, $13, $14, $15)
              ON CONFLICT ("razorpayPaymentId") DO UPDATE SET
                status = EXCLUDED.status,
                "failureReason" = EXCLUDED."failureReason",
                "refundStatus" = COALESCE(EXCLUDED."refundStatus", "PaymentTransaction"."refundStatus"),
                "refundedAmount" = CASE WHEN EXCLUDED."refundedAmount" > 0
                  THEN EXCLUDED."refundedAmount" ELSE "PaymentTransaction"."refundedAmount" END,
                "paidAt" = COALESCE(EXCLUDED."paidAt", "PaymentTransaction"."paidAt"),
                "updatedAt" = NOW()
              WHERE "PaymentTransaction"."tenantId" = EXCLUDED."tenantId"`,
            values: [
              randomUUID(),
              tenant.id,
              paymentEntity.notes?.subscriptionId?.trim() || null,
              amountWhole,
              paymentEntity.currency?.toUpperCase() || 'INR',
              mappedStatus,
              paymentEntity.id!,
              paymentEntity.order_id ?? null,
              paymentEntity.invoice_id ?? null,
              paymentEntity.invoice_id ? `INV-${paymentEntity.invoice_id}` : null,
              eventId,
              paymentEntity.error_description ?? null,
              mappedStatus === 'REFUNDED' ? 'PROCESSED' : null,
              refundedWhole,
              mappedStatus === 'SUCCEEDED' ? new Date() : null,
            ],
          });
        });
      }
    }

    return {
      received: true,
      duplicate: false,
      eventId,
      eventType,
    };
  }
}
