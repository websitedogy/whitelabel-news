import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AuditService } from '../auth/audit.service.js';
import { AD_PLACEMENTS } from '../ads/ad-config.js';
import { CorsOriginService } from '../auth/cors-origin.service.js';
import { CustomDomainService } from '../auth/custom-domain.service.js';
import { InvitationDeliveryService } from '../auth/invitation-delivery.service.js';
import { hashPassword } from '../auth/native-auth-crypto.js';
import { PermissionService } from '../auth/permission.service.js';
import { DatabaseService } from '../database/database.service.js';
import { HealthService } from '../health/health.service.js';
import { R2Service } from '../storage/r2.service.js';
import type {
  CreateTenantAdminDto,
  CreateTenantAdminForTenantDto,
  CreateTenantDto,
  ListAuditLogsQueryDto,
  ListTenantsQueryDto,
  ListUsersQueryDto,
  UpdateTenantAdminDto,
  UpdateTenantInfoDto,
} from './super-admin.dto.js';

function monthKey(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function isProvisioningUniqueConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as Record<string, unknown>;
  if (candidate.code !== '23505') {
    return false;
  }
  const constraint =
    typeof candidate.constraint === 'string' ? candidate.constraint : '';
  const detail = typeof candidate.detail === 'string' ? candidate.detail : '';
  return ['slug', 'domain', 'customDomain'].some(
    (field) => constraint.includes(field) || detail.includes(field),
  );
}

function buildRecentMonthKeys(count = 6): string[] {
  const now = new Date();
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1),
    );
    keys.push(monthKey(d));
  }
  return keys;
}

@Injectable()
export class SuperAdminService {
  constructor(
    private readonly database: DatabaseService,
    private readonly permissionService: PermissionService,
    private readonly invitationDeliveryService: InvitationDeliveryService,
    private readonly auditService: AuditService,
    private readonly corsOriginService: CorsOriginService,
    @Optional() private readonly healthService?: HealthService,
    @Optional() private readonly r2Service?: R2Service,
    @Optional() private readonly customDomainService?: CustomDomainService,
  ) {}

  async getOverview(actorUserId: string) {
    const healthSummary = this.healthService
      ? await this.healthService.checkReadiness()
      : null;

    return this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const sixMonthsAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);

        const [
          tenantsRes,
          adminsCountRes,
          editorsCountRes,
          articlesCountRes,
          publishedArticlesRes,
          pendingArticlesRes,
          subsRes,
          succeededPaymentsRes,
          pendingInvitesRes,
          unverifiedDomainsRes,
          pastDueSubsRes,
          recentActivitiesRes,
          recentPaymentsRes,
          storageSnapshotsRes,
          allAuditDatesRes,
        ] = await Promise.all([
          tx.query<{
            id: string;
            name: string;
            slug: string;
            status: string;
            primaryDomain: string | null;
            customDomain: string | null;
            createdAt: Date;
          }>({
            text: `SELECT id, name, slug, status, "primaryDomain", "customDomain", "createdAt"
              FROM "Tenant" ORDER BY "createdAt" DESC`,
          }),
          tx.query<{ count: number }>({
            text: `SELECT COUNT(*)::int AS count FROM "TenantMembership"
              WHERE role IN ('OWNER', 'ADMIN') AND status = 'ACTIVE'`,
          }),
          tx.query<{ count: number }>({
            text: `SELECT COUNT(*)::int AS count FROM "TenantMembership"
              WHERE role = 'EDITOR' AND status = 'ACTIVE'`,
          }),
          tx.query<{ count: number }>({
            text: `SELECT COUNT(*)::int AS count FROM "Article"`,
          }),
          tx.query<{ count: number }>({
            text: `SELECT COUNT(*)::int AS count FROM "Article" WHERE status = 'PUBLISHED'`,
          }),
          tx.query<{ count: number }>({
            text: `SELECT COUNT(*)::int AS count FROM "Article" WHERE status = 'DRAFT'`,
          }),
          tx.query<{
            id: string;
            status: string;
            billingCycle: string;
            plan: {
              id: string;
              name: string;
              monthlyPrice: number;
              annualPrice: number;
            };
          }>({
            text: `SELECT s.id, s.status, s."billingCycle",
                json_build_object(
                  'id', p.id,
                  'name', p.name,
                  'monthlyPrice', p."monthlyPrice",
                  'annualPrice', p."annualPrice"
                ) AS plan
              FROM "TenantSubscription" s
              JOIN "Plan" p ON p.id = s."planId"`,
          }),
          tx.query<{
            amount: number;
            currency: string;
            paidAt: Date | null;
            createdAt: Date;
          }>({
            text: `SELECT amount, currency, "paidAt", "createdAt"
              FROM "PaymentTransaction" WHERE status = 'SUCCEEDED'`,
          }),
          tx.query<{ count: number }>({
            text: `SELECT COUNT(*)::int AS count FROM "Invitation" WHERE status = 'PENDING'`,
          }),
          tx.query<{ count: number }>({
            text: `SELECT COUNT(*)::int AS count FROM "TenantDomain"
              WHERE type = 'CUSTOM' AND "verificationStatus" <> 'VERIFIED' AND status = 'ACTIVE'`,
          }),
          tx.query<{ count: number }>({
            text: `SELECT COUNT(*)::int AS count FROM "TenantSubscription" WHERE status = 'PAST_DUE'`,
          }),
          tx.query({
            text: `SELECT a.*,
                CASE WHEN u.id IS NOT NULL
                  THEN json_build_object('id', u.id, 'email', u.email, 'name', u.name)
                  ELSE NULL END AS "actorUser",
                CASE WHEN t.id IS NOT NULL
                  THEN json_build_object('id', t.id, 'name', t.name, 'slug', t.slug)
                  ELSE NULL END AS tenant
              FROM "AuditLog" a
              LEFT JOIN "User" u ON u.id = a."actorUserId"
              LEFT JOIN "Tenant" t ON t.id = a."tenantId"
              ORDER BY a."createdAt" DESC
              LIMIT 12`,
          }),
          tx.query({
            text: `SELECT p.*,
                json_build_object('id', t.id, 'name', t.name, 'slug', t.slug) AS tenant
              FROM "PaymentTransaction" p
              JOIN "Tenant" t ON t.id = p."tenantId"
              ORDER BY p."createdAt" DESC
              LIMIT 8`,
          }),
          tx.query<{
            tenantId: string;
            usedBytes: number;
            objectCount: number;
            recordedAt: Date;
            tenant: { id: string; name: string; slug: string };
          }>({
            text: `SELECT DISTINCT ON (s."tenantId")
                s."tenantId", s."usedBytes", s."objectCount", s."recordedAt",
                json_build_object('id', t.id, 'name', t.name, 'slug', t.slug) AS tenant
              FROM "StorageUsageSnapshot" s
              JOIN "Tenant" t ON t.id = s."tenantId"
              ORDER BY s."tenantId", s."recordedAt" DESC`,
          }),
          tx.query<{ createdAt: Date }>({
            text: `SELECT "createdAt" FROM "AuditLog" WHERE "createdAt" >= $1`,
            values: [sixMonthsAgo],
          }),
        ]);

        const tenants = tenantsRes.rows;
        const totalTenantAdmins = adminsCountRes.rows[0]?.count ?? 0;
        const totalEditors = editorsCountRes.rows[0]?.count ?? 0;
        const totalArticles = articlesCountRes.rows[0]?.count ?? 0;
        const publishedArticles = publishedArticlesRes.rows[0]?.count ?? 0;
        const pendingArticles = pendingArticlesRes.rows[0]?.count ?? 0;
        const subscriptions = subsRes.rows;
        const succeededPayments = succeededPaymentsRes.rows;
        const pendingInvites = pendingInvitesRes.rows[0]?.count ?? 0;
        const unverifiedDomainsCount = unverifiedDomainsRes.rows[0]?.count ?? 0;
        const pastDueSubsCount = pastDueSubsRes.rows[0]?.count ?? 0;
        const recentActivities = recentActivitiesRes.rows;
        const recentPayments = recentPaymentsRes.rows;
        const storageSnapshots = storageSnapshotsRes.rows;
        const allAuditDates = allAuditDatesRes.rows;

        const totalTenants = tenants.length;
        const activeTenants = tenants.filter((t) => t.status === 'ACTIVE').length;
        const suspendedTenants = tenants.filter(
          (t) => t.status === 'SUSPENDED',
        ).length;

        const totalSubscriptions = subscriptions.length;
        const activeSubscriptions = subscriptions.filter(
          (s) => s.status === 'ACTIVE',
        ).length;

        const mrr = subscriptions
          .filter((s) => s.status === 'ACTIVE')
          .reduce((acc, s) => {
            const monthlyContribution =
              s.billingCycle === 'ANNUAL'
                ? Math.round(s.plan.annualPrice / 12)
                : s.plan.monthlyPrice;
            return acc + monthlyContribution;
          }, 0);

        const totalCollectedRevenue = succeededPayments.reduce(
          (sum, p) => sum + p.amount,
          0,
        );

        const totalStorageUsedBytes = storageSnapshots.reduce(
          (sum, snap) => sum + snap.usedBytes,
          0,
        );

        const r2Configured = Boolean(
          this.r2Service?.client && this.r2Service?.bucketName,
        );

        const months = buildRecentMonthKeys(6);
        const regCounts = new Map(months.map((m) => [m, 0]));
        const revenueByMonth = new Map(months.map((m) => [m, 0]));
        const activityByMonth = new Map(months.map((m) => [m, 0]));

        for (const t of tenants) {
          const key = monthKey(t.createdAt);
          if (regCounts.has(key)) {
            regCounts.set(key, (regCounts.get(key) ?? 0) + 1);
          }
        }

        for (const p of succeededPayments) {
          const key = monthKey(p.paidAt ?? p.createdAt);
          if (revenueByMonth.has(key)) {
            revenueByMonth.set(key, (revenueByMonth.get(key) ?? 0) + p.amount);
          }
        }

        for (const a of allAuditDates) {
          const key = monthKey(a.createdAt);
          if (activityByMonth.has(key)) {
            activityByMonth.set(key, (activityByMonth.get(key) ?? 0) + 1);
          }
        }

        let cumulative = tenants.filter(
          (t) => monthKey(t.createdAt) < months[0],
        ).length;
        const tenantGrowthSeries = months.map((month) => {
          const registrations = regCounts.get(month) ?? 0;
          cumulative += registrations;
          return { month, registrations, totalTenants: cumulative };
        });

        const monthlyRevenueSeries = months.map((month) => ({
          month,
          revenue: revenueByMonth.get(month) ?? 0,
        }));

        const tenantActivitySeries = months.map((month) => ({
          month,
          events: activityByMonth.get(month) ?? 0,
        }));

        const subStatusMap = new Map<string, number>();
        for (const sub of subscriptions) {
          subStatusMap.set(sub.status, (subStatusMap.get(sub.status) ?? 0) + 1);
        }
        const subscriptionDistribution = Array.from(subStatusMap.entries()).map(
          ([status, count]) => ({ status, count }),
        );

        const topStorageTenants = [...storageSnapshots]
          .sort((a, b) => b.usedBytes - a.usedBytes)
          .slice(0, 6)
          .map((snap) => ({
            tenantId: snap.tenantId,
            tenantName: snap.tenant.name,
            usedBytes: snap.usedBytes,
            objectCount: snap.objectCount,
          }));

        const articleStats = {
          total: totalArticles,
          published: publishedArticles,
          pending: pendingArticles,
          archived: Math.max(
            0,
            totalArticles - publishedArticles - pendingArticles,
          ),
        };

        return {
          stats: {
            totalTenants,
            activeTenants,
            suspendedTenants,
            totalTenantAdmins,
            totalEditors,
            totalArticles,
            publishedArticles,
            pendingArticles,
            totalStorageUsedBytes,
            storageConfigured: r2Configured,
            storageHasSnapshots: storageSnapshots.length > 0,
            totalSubscriptions,
            activeSubscriptions,
            mrr,
            totalCollectedRevenue,
          },
          charts: {
            tenantGrowthSeries,
            monthlyRevenueSeries,
            subscriptionDistribution,
            tenantActivitySeries,
            topStorageTenants,
            articleStats,
          },
          recentTenants: tenants.slice(0, 6),
          recentActivities,
          recentPayments,
          pendingActions: {
            pendingInvites,
            unverifiedDomains: unverifiedDomainsCount,
            pastDueSubscriptions: pastDueSubsCount,
          },
          systemHealthSummary: healthSummary,
        };
      },
    );
  }

  async listTenants(actorUserId: string, query: ListTenantsQueryDto = {}) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    return this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const filters: string[] = [];
        const values: unknown[] = [];

        if (query.status) {
          values.push(query.status);
          filters.push(`t.status = $${values.length}`);
        }

        if (query.search?.trim()) {
          values.push(`%${query.search.trim()}%`);
          const idx = values.length;
          filters.push(
            `(t.name ILIKE $${idx} OR t.slug ILIKE $${idx} OR COALESCE(t."organizationName", '') ILIKE $${idx} OR COALESCE(t."primaryDomain", '') ILIKE $${idx} OR COALESCE(t."customDomain", '') ILIKE $${idx})`,
          );
        }

        if (query.subscriptionStatus) {
          values.push(query.subscriptionStatus);
          filters.push(
            `EXISTS (SELECT 1 FROM "TenantSubscription" sub WHERE sub."tenantId" = t.id AND sub.status = $${values.length})`,
          );
        }

        const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

        const [countResult, rowsResult] = await Promise.all([
          tx.query<{ total: number }>({
            text: `SELECT COUNT(*)::int AS total FROM "Tenant" t ${where}`,
            values,
          }),
          tx.query<{
            _count: {
              memberships: number;
              articles: number;
              invitations: number;
            };
            subscriptions: Array<Record<string, unknown>>;
            storageSnapshots: Array<Record<string, unknown>>;
            [key: string]: unknown;
          }>({
            text: `SELECT t.*,
                json_build_object(
                  'memberships', (SELECT COUNT(*)::int FROM "TenantMembership" m WHERE m."tenantId" = t.id),
                  'articles', (SELECT COUNT(*)::int FROM "Article" a WHERE a."tenantId" = t.id),
                  'invitations', (SELECT COUNT(*)::int FROM "Invitation" i WHERE i."tenantId" = t.id)
                ) AS "_count",
                COALESCE((
                  SELECT json_agg(sub_row)
                  FROM (
                    SELECT s.*,
                      json_build_object('id', p.id, 'name', p.name, 'slug', p.slug) AS plan
                    FROM "TenantSubscription" s
                    JOIN "Plan" p ON p.id = s."planId"
                    WHERE s."tenantId" = t.id
                    ORDER BY s."createdAt" DESC
                    LIMIT 1
                  ) sub_row
                ), '[]'::json) AS subscriptions,
                COALESCE((
                  SELECT json_agg(st_row)
                  FROM (
                    SELECT * FROM "StorageUsageSnapshot"
                    WHERE "tenantId" = t.id
                    ORDER BY "recordedAt" DESC
                    LIMIT 1
                  ) st_row
                ), '[]'::json) AS "storageSnapshots"
              FROM "Tenant" t
              ${where}
              ORDER BY t."createdAt" DESC
              LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
            values: [...values, pageSize, skip],
          }),
        ]);

        const total = countResult.rows[0]?.total ?? 0;
        const items = rowsResult.rows;

        return {
          items: items.map((tenant) => ({
            ...tenant,
            currentSubscription: tenant.subscriptions[0] ?? null,
            latestStorage: tenant.storageSnapshots[0] ?? null,
          })),
          pagination: {
            page,
            pageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / pageSize)),
          },
        };
      },
    );
  }

  async getTenantOnboardingConfig(actorUserId: string) {
    const plans = await this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const res = await tx.query({
          text: `SELECT id, name, slug, "isDefault" FROM "Plan"
            WHERE status = 'ACTIVE'
            ORDER BY "isDefault" DESC, name ASC`,
        });
        return res.rows;
      },
    );
    return { plans };
  }

  async getTenantDetail(actorUserId: string, tenantId: string) {
    return this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const tenantRes = await tx.query({
          text: `SELECT t.*,
              json_build_object(
                'articles', (SELECT COUNT(*)::int FROM "Article" a WHERE a."tenantId" = t.id),
                'memberships', (SELECT COUNT(*)::int FROM "TenantMembership" m WHERE m."tenantId" = t.id),
                'invitations', (SELECT COUNT(*)::int FROM "Invitation" i WHERE i."tenantId" = t.id)
              ) AS "_count"
            FROM "Tenant" t WHERE t.id = $1`,
          values: [tenantId],
        });
        const tenant = tenantRes.rows[0];
        if (!tenant) {
          throw new NotFoundException('Tenant not found.');
        }

        const [
          adminsRes,
          editorsCountRes,
          activeEditorsCountRes,
          subsRes,
          subHistoryRes,
          paymentsRes,
          domainsRes,
          latestStorageRes,
          recentActivityRes,
        ] = await Promise.all([
          tx.query({
            text: `SELECT m.*,
                json_build_object(
                  'id', u.id, 'email', u.email, 'name', u.name,
                  'mobileNumber', u."mobileNumber", 'status', u.status,
                  'emailVerified', u."emailVerified"
                ) AS "user"
              FROM "TenantMembership" m
              JOIN "User" u ON u.id = m."userId"
              WHERE m."tenantId" = $1 AND m.role IN ('OWNER', 'ADMIN')
              ORDER BY m."createdAt" DESC`,
            values: [tenantId],
          }),
          tx.query<{ count: number }>({
            text: `SELECT COUNT(*)::int AS count FROM "TenantMembership"
              WHERE "tenantId" = $1 AND role = 'EDITOR'`,
            values: [tenantId],
          }),
          tx.query<{ count: number }>({
            text: `SELECT COUNT(*)::int AS count FROM "TenantMembership"
              WHERE "tenantId" = $1 AND role = 'EDITOR' AND status = 'ACTIVE'`,
            values: [tenantId],
          }),
          tx.query({
            text: `SELECT s.*, row_to_json(p) AS plan
              FROM "TenantSubscription" s
              JOIN "Plan" p ON p.id = s."planId"
              WHERE s."tenantId" = $1
              ORDER BY s."createdAt" DESC`,
            values: [tenantId],
          }),
          tx.query({
            text: `SELECT h.*,
                json_build_object('id', p.id, 'name', p.name) AS plan,
                CASE WHEN pp.id IS NOT NULL
                  THEN json_build_object('id', pp.id, 'name', pp.name)
                  ELSE NULL END AS "previousPlan"
              FROM "SubscriptionHistory" h
              JOIN "Plan" p ON p.id = h."planId"
              LEFT JOIN "Plan" pp ON pp.id = h."previousPlanId"
              WHERE h."tenantId" = $1
              ORDER BY h."createdAt" DESC
              LIMIT 15`,
            values: [tenantId],
          }),
          tx.query({
            text: `SELECT * FROM "PaymentTransaction"
              WHERE "tenantId" = $1
              ORDER BY "createdAt" DESC
              LIMIT 15`,
            values: [tenantId],
          }),
          tx.query({
            text: `SELECT * FROM "TenantDomain"
              WHERE "tenantId" = $1
              ORDER BY "isPrimary" DESC, "createdAt" DESC`,
            values: [tenantId],
          }),
          tx.query({
            text: `SELECT * FROM "StorageUsageSnapshot"
              WHERE "tenantId" = $1
              ORDER BY "recordedAt" DESC
              LIMIT 1`,
            values: [tenantId],
          }),
          tx.query({
            text: `SELECT a.*,
                CASE WHEN u.id IS NOT NULL
                  THEN json_build_object('id', u.id, 'email', u.email, 'name', u.name)
                  ELSE NULL END AS "actorUser"
              FROM "AuditLog" a
              LEFT JOIN "User" u ON u.id = a."actorUserId"
              WHERE a."tenantId" = $1
              ORDER BY a."createdAt" DESC
              LIMIT 20`,
            values: [tenantId],
          }),
        ]);

        return {
          tenant,
          admins: adminsRes.rows,
          editorsCount: editorsCountRes.rows[0]?.count ?? 0,
          activeEditorsCount: activeEditorsCountRes.rows[0]?.count ?? 0,
          currentSubscription: subsRes.rows[0] ?? null,
          subscriptionHistory: subHistoryRes.rows,
          payments: paymentsRes.rows,
          domains: domainsRes.rows,
          latestStorage: latestStorageRes.rows[0] ?? null,
          recentActivity: recentActivityRes.rows,
        };
      },
    );
  }

  async getTenantAdPolicy(actorUserId: string, tenantId: string) {
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const tenant = await tx.query<{ id: string }>({
        text: `SELECT id FROM "Tenant" WHERE id = $1`,
        values: [tenantId],
      });
      if (!tenant.rows[0]) {
        throw new NotFoundException('Tenant not found.');
      }
      const result = await tx.query<{
        planPlacements: string[] | null;
        tenantPlacements: string[] | null;
      }>({
        text: `SELECT p."allowedAdPlacements" AS "planPlacements",
            policy."allowedPlacements" AS "tenantPlacements"
          FROM "TenantSubscription" s
          JOIN "Plan" p ON p.id = s."planId"
          LEFT JOIN "TenantAdPolicy" policy ON policy."tenantId" = s."tenantId"
          WHERE s."tenantId" = $1 AND s.status IN ('ACTIVE', 'TRIAL')
          ORDER BY s."createdAt" DESC
          LIMIT 1`,
        values: [tenantId],
      });
      const planAllowedPlacements = result.rows[0]?.planPlacements ?? [];
      const tenantAllowedPlacements = result.rows[0]?.tenantPlacements ?? null;
      const tenantAllowed = tenantAllowedPlacements
        ? new Set(tenantAllowedPlacements)
        : null;
      return {
        planAllowedPlacements,
        tenantAllowedPlacements,
        effectivePlacements: tenantAllowed
          ? planAllowedPlacements.filter((placement) =>
              tenantAllowed.has(placement),
            )
          : planAllowedPlacements,
      };
    });
  }

  async updateTenantAdPolicy(
    actorUserId: string,
    tenantId: string,
    allowedPlacements: string[],
  ) {
    if (
      allowedPlacements.some(
        (placement) =>
          !AD_PLACEMENTS.includes(placement as (typeof AD_PLACEMENTS)[number]),
      )
    ) {
      throw new BadRequestException('Unsupported advertisement placement.');
    }
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const current = await tx.query<{ planPlacements: string[] | null }>({
        text: `SELECT p."allowedAdPlacements" AS "planPlacements"
          FROM "TenantSubscription" s
          JOIN "Plan" p ON p.id = s."planId"
          WHERE s."tenantId" = $1 AND s.status IN ('ACTIVE', 'TRIAL')
          ORDER BY s."createdAt" DESC
          LIMIT 1`,
        values: [tenantId],
      });
      if (!current.rows[0]) {
        throw new NotFoundException('Tenant has no active subscription plan.');
      }
      const planPlacements = new Set(current.rows[0].planPlacements ?? []);
      if (allowedPlacements.some((placement) => !planPlacements.has(placement))) {
        throw new BadRequestException(
          'Tenant advertisement placements cannot exceed the subscription plan.',
        );
      }
      await tx.query({
        text: `INSERT INTO "TenantAdPolicy" ("tenantId", "allowedPlacements", "updatedBy", "updatedAt")
          VALUES ($1, $2, $3, NOW())
          ON CONFLICT ("tenantId") DO UPDATE SET
            "allowedPlacements" = EXCLUDED."allowedPlacements",
            "updatedBy" = EXCLUDED."updatedBy",
            "updatedAt" = NOW()`,
        values: [tenantId, allowedPlacements, actorUserId],
      });
      return {
        planAllowedPlacements: current.rows[0].planPlacements ?? [],
        tenantAllowedPlacements: allowedPlacements,
        effectivePlacements: allowedPlacements,
      };
    });
  }

  async getTenantOnboarding(actorUserId: string, tenantId: string) {
    return this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const tenantRes = await tx.query<{
          id: string;
          name: string;
          slug: string;
          organizationName: string | null;
          contactPersonName: string | null;
          contactEmail: string | null;
          contactPhone: string | null;
          primaryDomain: string | null;
          customDomain: string | null;
          status: string;
          firstAdminLoginAt: Date | null;
          createdAt: Date;
        }>({
          text: `SELECT id, name, slug, "organizationName", "contactPersonName",
              "contactEmail", "contactPhone", "primaryDomain", "customDomain",
              status, "firstAdminLoginAt", "createdAt"
            FROM "Tenant" WHERE id = $1`,
          values: [tenantId],
        });
        const tenant = tenantRes.rows[0];
        if (!tenant) {
          throw new NotFoundException('Tenant not found.');
        }

        const [domainsRes, invitationsRes, adminsRes, historyRes] =
          await Promise.all([
            tx.query<{
              id: string;
              domain: string;
              type: string;
              status: string;
              isPrimary: boolean;
              isPrimaryOnActivation: boolean;
              verificationStatus: string;
              routingMethod: string;
              routingStatus: string;
              sslStatus: string;
              dnsTxtHost: string | null;
              dnsTxtToken: string | null;
              challengeExpiresAt: Date | null;
              verifiedAt: Date | null;
              expiresAt: Date | null;
              createdAt: Date;
            }>({
              text: `SELECT id, domain, type, status, "isPrimary", "isPrimaryOnActivation",
                  "verificationStatus", "routingMethod", "routingStatus", "sslStatus",
                  "dnsTxtHost", "dnsTxtToken", "challengeExpiresAt", "verifiedAt",
                  "expiresAt", "createdAt"
                FROM "TenantDomain" WHERE "tenantId" = $1
                ORDER BY "isPrimary" DESC, "createdAt" ASC`,
              values: [tenantId],
            }),
            tx.query<{
              id: string;
              email: string;
              fullName: string | null;
              role: string;
              status: string;
              expiresAt: Date;
              acceptedAt: Date | null;
              createdAt: Date;
            }>({
              text: `SELECT id, email, "fullName", role, status, "expiresAt",
                  "acceptedAt", "createdAt"
                FROM "Invitation"
                WHERE "tenantId" = $1 AND role IN ('OWNER', 'ADMIN')
                ORDER BY "createdAt" DESC`,
              values: [tenantId],
            }),
            tx.query<{
              id: string;
              role: string;
              status: string;
              invitedAt: Date;
              acceptedAt: Date | null;
              user: {
                id: string;
                email: string;
                name: string | null;
                lastSignInAt: Date | null;
                emailVerified: boolean;
              };
            }>({
              text: `SELECT m.id, m.role, m.status, m."invitedAt", m."acceptedAt",
                  json_build_object(
                    'id', u.id,
                    'email', u.email,
                    'name', u.name,
                    'lastSignInAt', u."lastSignInAt",
                    'emailVerified', u."emailVerified"
                  ) AS "user"
                FROM "TenantMembership" m
                JOIN "User" u ON u.id = m."userId"
                WHERE m."tenantId" = $1 AND m.role IN ('OWNER', 'ADMIN')
                ORDER BY m."createdAt" ASC`,
              values: [tenantId],
            }),
            tx.query({
              text: `SELECT id, action, "targetType", "targetId", "createdAt", metadata
                FROM "AuditLog"
                WHERE "tenantId" = $1
                  AND action = ANY($2::text[])
                ORDER BY "createdAt" DESC
                LIMIT 50`,
              values: [
                tenantId,
                [
                  'TENANT_CREATED',
                  'DOMAIN_CHALLENGE_CREATED',
                  'DOMAIN_VERIFIED',
                  'DOMAIN_ACTIVATED',
                  'DOMAIN_READINESS_CHECKED',
                  'TENANT_ADMIN_INVITED',
                  'TENANT_ADMIN_INVITATION_RETRIED',
                  'TENANT_ADMIN_INVITATION_RESENT',
                  'TENANT_ADMIN_INVITATION_REVOKED',
                  'INVITATION_ACCEPTED',
                  'TENANT_ADMIN_FIRST_LOGIN',
                ],
              ],
            }),
          ]);

        const domains = domainsRes.rows;
        const invitations = invitationsRes.rows;
        const admins = adminsRes.rows;
        const history = historyRes.rows;

        const hasAdminInvite =
          invitations.some(
            (invitation) =>
              invitation.status === 'PENDING' || invitation.status === 'ACCEPTED',
          ) ||
          admins.some(
            (admin) => admin.status === 'ACTIVE' || admin.status === 'INVITED',
          );
        const acceptedInvite = invitations.some(
          (invitation) => invitation.status === 'ACCEPTED',
        );
        const primaryDomain =
          domains.find((domain) => domain.isPrimary) ??
          domains.find((domain) => domain.isPrimaryOnActivation);
        const dnsVerified = Boolean(
          primaryDomain?.verificationStatus === 'VERIFIED' &&
            primaryDomain.verifiedAt &&
            primaryDomain.expiresAt &&
            new Date(primaryDomain.expiresAt) > new Date(),
        );
        const sslIsActive = Boolean(
          primaryDomain?.status === 'ACTIVE' &&
            primaryDomain.routingStatus === 'READY' &&
            primaryDomain.sslStatus === 'ACTIVE',
        );
        const domainsWithInstructions = domains.map((domain) => ({
          ...domain,
          routingInstructions: this.customDomainService?.getRoutingInstructions(
            domain.domain,
            domain.routingMethod === 'APEX' ? 'APEX' : 'CNAME',
          ) ?? {
            configured: false,
            records: [],
            message: 'DNS routing instructions are unavailable.',
          },
        }));

        return {
          tenant,
          domains: domainsWithInstructions,
          invitations,
          admins,
          history,
          progress: [
            {
              key: 'tenant_created',
              label: 'Tenant Created',
              status: 'COMPLETED',
              completedAt: tenant.createdAt,
            },
            {
              key: 'domain_configured',
              label: 'Domain Configured',
              status: domains.length > 0 ? 'COMPLETED' : 'PENDING',
            },
            {
              key: 'dns_verified',
              label: 'DNS Verified',
              status: dnsVerified ? 'COMPLETED' : 'PENDING',
            },
            {
              key: 'ssl_active',
              label: 'SSL Active',
              status: sslIsActive ? 'COMPLETED' : 'PENDING',
            },
            {
              key: 'admin_invited',
              label: 'Tenant Admin Invited',
              status: hasAdminInvite ? 'COMPLETED' : 'PENDING',
            },
            {
              key: 'invitation_accepted',
              label: 'Invitation Accepted',
              status: acceptedInvite ? 'COMPLETED' : 'PENDING',
            },
            {
              key: 'first_admin_login',
              label: 'First Admin Login',
              status: tenant.firstAdminLoginAt ? 'COMPLETED' : 'PENDING',
              completedAt: tenant.firstAdminLoginAt,
            },
          ],
        };
      },
    );
  }

  async createTenant(actorUserId: string, dto: CreateTenantDto) {
    const slug = dto.slug.trim();
    const reservedSlugs = new Set([
      'admin',
      'api',
      'app',
      'assets',
      'auth',
      'cdn',
      'dashboard',
      'docs',
      'login',
      'mail',
      'signup',
      'static',
      'status',
      'support',
      'super-admin',
      'www',
    ]);
    if (reservedSlugs.has(slug)) {
      throw new ConflictException(`Tenant slug "${slug}" is reserved.`);
    }

    const domainService = this.customDomainService;
    if (!domainService) {
      throw new ConflictException(
        'Custom domain onboarding is unavailable until DNS configuration is loaded.',
      );
    }

    const routingMethod =
      dto.customDomainRoutingMethod === 'CNAME' ? 'CNAME' : 'APEX';
    const domainAliases = domainService.getCustomDomainAliases(
      dto.customDomain,
      routingMethod,
    );
    const customDomain = domainAliases[0].domain;
    const challenges = domainAliases.map((alias) =>
      domainService.createChallenge(alias.domain, alias.routingMethod),
    );
    const adminEmail = dto.adminEmail?.trim().toLowerCase() || undefined;
    const contactEmail =
      dto.contactEmail?.trim().toLowerCase() || adminEmail || null;
    const organizationName = dto.organizationName?.trim() || dto.name.trim();
    const contactPersonName =
      dto.contactPersonName?.trim() || dto.adminName?.trim() || dto.name.trim();
    const targetAdminEmail = adminEmail || contactEmail || undefined;

    if (dto.adminPassword && !targetAdminEmail) {
      throw new BadRequestException(
        'Admin email is required when setting an initial admin password.',
      );
    }
    if (adminEmail && !dto.adminPassword) {
      throw new BadRequestException(
        'Admin password is required when creating a tenant admin account.',
      );
    }
    const adminPasswordHash = dto.adminPassword
      ? await hashPassword(dto.adminPassword)
      : null;
    const now = new Date();

    try {
      return await this.database.withPlatformAdminTransaction(
        actorUserId,
        async (tx) => {
          await tx.query({
            text: 'SELECT pg_advisory_xact_lock(hashtext($1))',
            values: [`tenant-slug:${slug}`],
          });
          const domainCandidates = domainAliases.map((alias) => alias.domain);
          for (const domain of [...domainCandidates].sort()) {
            await tx.query({
              text: 'SELECT pg_advisory_xact_lock(hashtext($1))',
              values: [domain],
            });
          }

          const existingSlug = await tx.query<{ id: string }>({
            text: 'SELECT id FROM "Tenant" WHERE slug = $1',
            values: [slug],
          });
          if (existingSlug.rows[0]) {
            throw new ConflictException(
              `Tenant slug "${slug}" is already in use.`,
            );
          }

          const existingDomain = await tx.query<{ domain: string }>({
            text: `SELECT domain FROM "TenantDomain"
              WHERE domain = ANY($1::text[]) LIMIT 1`,
            values: [domainCandidates],
          });
          if (existingDomain.rows[0]) {
            throw new ConflictException(
              `Domain "${existingDomain.rows[0].domain}" is already registered.`,
            );
          }

          const requestedPlanId = dto.planId?.trim();
          let planRes = requestedPlanId
            ? await tx.query<{
                id: string;
                status: string;
                maxEditors: number;
                maxStorageMb: number;
                maxArticles: number | null;
                [key: string]: unknown;
              }>({
                text: 'SELECT * FROM "Plan" WHERE id = $1',
                values: [requestedPlanId],
              })
            : await tx.query<{
                id: string;
                status: string;
                maxEditors: number;
                maxStorageMb: number;
                maxArticles: number | null;
                [key: string]: unknown;
              }>({
                text: `SELECT * FROM "Plan"
                  WHERE "isDefault" = true AND status = 'ACTIVE'
                  ORDER BY "createdAt" ASC LIMIT 1`,
              });

          if (!requestedPlanId && !planRes.rows[0]) {
            planRes = await tx.query({
              text: `SELECT * FROM "Plan"
                WHERE status = 'ACTIVE' ORDER BY "createdAt" ASC LIMIT 1`,
            });
          }

          const plan = planRes.rows[0];
          if (!plan || plan.status !== 'ACTIVE') {
            throw new ConflictException(
              'Select an active subscription plan before creating a tenant.',
            );
          }

          const settingsRes = await tx.query<{ defaultTrialDays: number }>({
            text: `SELECT "defaultTrialDays" FROM "PlatformSetting" WHERE id = 'default'`,
          });
          const trialDays =
            dto.trialDays ?? settingsRes.rows[0]?.defaultTrialDays ?? 14;
          const trialEndsAt =
            trialDays > 0
              ? new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000)
              : null;
          const tenantStatus =
            dto.initialStatus === 'SUSPENDED'
              ? 'SUSPENDED'
              : 'PENDING_ONBOARDING';

          const tenantId = randomUUID();
          const tenantInsert = await tx.query<{
            id: string;
            name: string;
            slug: string;
            status: string;
            [key: string]: unknown;
          }>({
            text: `INSERT INTO "Tenant" (
                id, name, slug, "organizationName", "contactPersonName",
                "contactEmail", "contactPhone", "logoUrl", description,
                "primaryDomain", status, "createdAt", "updatedAt"
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW())
              RETURNING *`,
            values: [
              tenantId,
              dto.name.trim(),
              slug,
              organizationName,
              contactPersonName,
              contactEmail,
              dto.contactPhone?.trim() || null,
              dto.logoUrl?.trim() || null,
              dto.description?.trim() || null,
              customDomain,
              tenantStatus,
            ],
          });
          const tenant = tenantInsert.rows[0];

          await this.permissionService.ensureTenantDefaultTemplates(
            tenant.id,
            tx,
          );

          const domains = [];
          for (const [index, alias] of domainAliases.entries()) {
            const challenge = challenges[index];
            const domainInsert = await tx.query({
              text: `INSERT INTO "TenantDomain" (
                  id, "tenantId", domain, type, status, "isPrimary",
                  "isPrimaryOnActivation", "verificationStatus", "routingMethod",
                  "routingStatus", "dnsTxtHost", "dnsTxtToken",
                  "challengeExpiresAt", "sslStatus", "createdAt", "updatedAt"
                ) VALUES (
                  $1, $2, $3, 'CUSTOM', 'PENDING', false, $4, 'PENDING_DNS',
                  $5, 'PENDING', $6, $7, $8, 'PENDING', NOW(), NOW()
                ) RETURNING *`,
              values: [
                randomUUID(),
                tenant.id,
                alias.domain,
                index === 0,
                alias.routingMethod,
                challenge.txtHost,
                challenge.txtValue,
                new Date(challenge.challengeExpiresAt),
              ],
            });
            domains.push({
              ...domainInsert.rows[0],
              challenge: {
                txtHost: challenge.txtHost,
                txtValue: challenge.txtValue,
                expiresAt: challenge.challengeExpiresAt,
                routingInstructions: challenge.routingInstructions,
              },
            });
          }

          const subscriptionStatus = trialEndsAt ? 'TRIAL' : 'ACTIVE';
          const currentPeriodEnd =
            trialEndsAt ?? new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
          const subInsert = await tx.query<{ id: string; status: string; [key: string]: unknown }>({
            text: `INSERT INTO "TenantSubscription" (
                id, "tenantId", "planId", status, "billingCycle", "trialEndsAt",
                "currentPeriodStart", "currentPeriodEnd", "effectiveMaxEditors",
                "effectiveMaxStorageMb", "effectiveMaxArticles",
                "effectiveMonthlyPrice", "effectiveAnnualPrice", "effectiveCurrency",
                "createdAt", "updatedAt"
              ) VALUES (
                $1, $2, $3, $4, 'MONTHLY', $5, $6, $7, $8, $9, $10,
                $11, $12, $13, NOW(), NOW()
              ) RETURNING *`,
            values: [
              randomUUID(),
              tenant.id,
              plan.id,
              subscriptionStatus,
              trialEndsAt,
              now,
              currentPeriodEnd,
              plan.maxEditors,
              plan.maxStorageMb,
              plan.maxArticles,
              plan.monthlyPrice,
              plan.annualPrice,
              plan.currency,
            ],
          });
          const subscription = subInsert.rows[0];

          await tx.query({
            text: `INSERT INTO "SubscriptionHistory" (
                id, "tenantId", "subscriptionId", "planId", "nextStatus",
                reason, "changedByUserId", "createdAt"
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())`,
            values: [
              randomUUID(),
              tenant.id,
              subscription.id,
              plan.id,
              subscription.status,
              'Initial tenant provisioning',
              actorUserId,
            ],
          });

          let provisionedAdmin: {
            id: string;
            email: string;
            name: string | null;
          } | null = null;

          if (adminPasswordHash && targetAdminEmail) {
            await tx.query({
              text: 'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
              values: ['tenant-admin-user', targetAdminEmail],
            });
            const existingUserRes = await tx.query<{
              id: string;
              email: string;
              name: string | null;
              passwordHash: string | null;
              platformRole: string;
              status: string;
              deletedAt: Date | null;
            }>({
              text: `SELECT id, email, name, "passwordHash", "platformRole", status, "deletedAt"
                FROM "User" WHERE email = $1`,
              values: [targetAdminEmail],
            });
            const existingUser = existingUserRes.rows[0];
            if (existingUser?.platformRole === 'PLATFORM_SUPER_ADMIN') {
              throw new ConflictException(
                'A Platform Super Admin cannot be assigned as a Tenant Admin.',
              );
            }
            if (existingUser?.deletedAt || existingUser?.status === 'SUSPENDED') {
              throw new ConflictException(
                'Cannot assign a suspended or deactivated platform account.',
              );
            }
            if (existingUser?.passwordHash) {
              throw new ConflictException(
                `An account with email "${targetAdminEmail}" already exists. Use another admin email or assign them from Tenant Admins.`,
              );
            }

            const adminDisplayName =
              dto.adminName?.trim() || contactPersonName;
            const firstName = adminDisplayName.split(/\s+/)[0] ?? null;
            if (existingUser) {
              const updatedUser = await tx.query<{
                id: string;
                email: string;
                name: string | null;
              }>({
                text: `UPDATE "User"
                  SET "passwordHash" = $2,
                      name = COALESCE(NULLIF($3, ''), name),
                      "firstName" = COALESCE("firstName", $4),
                      "emailVerified" = true,
                      "updatedAt" = NOW()
                  WHERE id = $1
                  RETURNING id, email, name`,
                values: [
                  existingUser.id,
                  adminPasswordHash,
                  adminDisplayName,
                  firstName,
                ],
              });
              provisionedAdmin = updatedUser.rows[0];
            } else {
              const insertedUser = await tx.query<{
                id: string;
                email: string;
                name: string | null;
              }>({
                text: `INSERT INTO "User" (
                    id, email, "passwordHash", name, "firstName",
                    "emailVerified", "platformRole", status, "createdAt", "updatedAt"
                  ) VALUES ($1, $2, $3, $4, $5, true, 'NONE', 'ACTIVE', NOW(), NOW())
                  RETURNING id, email, name`,
                values: [
                  randomUUID(),
                  targetAdminEmail,
                  adminPasswordHash,
                  adminDisplayName,
                  firstName,
                ],
              });
              provisionedAdmin = insertedUser.rows[0];
            }

            await tx.query({
              text: `INSERT INTO "TenantMembership" (
                  id, "tenantId", "userId", role, status,
                  "acceptedAt", "createdAt", "updatedAt"
                ) VALUES ($1, $2, $3, 'OWNER', 'ACTIVE', NOW(), NOW(), NOW())`,
              values: [randomUUID(), tenant.id, provisionedAdmin.id],
            });
          }

          await this.auditService.recordPlatformEvent(
            actorUserId,
            {
              tenantId: tenant.id,
              action: 'TENANT_CREATED',
              targetType: 'Tenant',
              targetId: tenant.id,
              metadata: {
                name: tenant.name,
                slug: tenant.slug,
                domain: customDomain,
                aliases: domainAliases.map((alias) => alias.domain),
                initialStatus: tenant.status,
                adminEmail: provisionedAdmin?.email ?? null,
              },
            },
            tx,
          );

          return {
            tenant,
            subscription: { ...subscription, plan },
            domains,
            admin: provisionedAdmin,
            onboarding: {
              status: tenant.status,
              invitationSent: false,
              adminProvisioned: Boolean(provisionedAdmin),
            },
          };
        },
      );
    } catch (error) {
      if (isProvisioningUniqueConflict(error)) {
        throw new ConflictException(
          'The tenant slug or domain is already registered.',
        );
      }
      throw error;
    }
  }

  async updateTenantInfo(
    actorUserId: string,
    tenantId: string,
    dto: UpdateTenantInfoDto,
  ) {
    return this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const existingRes = await tx.query<{
          id: string;
          name: string;
          organizationName: string | null;
          contactEmail: string | null;
        }>({
          text: `SELECT id, name, "organizationName", "contactEmail"
            FROM "Tenant" WHERE id = $1`,
          values: [tenantId],
        });
        const existing = existingRes.rows[0];
        if (!existing) {
          throw new NotFoundException('Tenant not found.');
        }

        const nextName = dto.name?.trim() ?? existing.name;
        const nextOrg =
          dto.organizationName !== undefined
            ? dto.organizationName.trim() || null
            : existing.organizationName;
        const nextEmail =
          dto.contactEmail !== undefined
            ? dto.contactEmail.trim().toLowerCase() || null
            : existing.contactEmail;

        const updatedRes = await tx.query<{ name: string; [key: string]: unknown }>({
          text: `UPDATE "Tenant"
            SET name = $2, "organizationName" = $3, "contactEmail" = $4, "updatedAt" = NOW()
            WHERE id = $1 RETURNING *`,
          values: [tenantId, nextName, nextOrg, nextEmail],
        });
        const updated = updatedRes.rows[0];

        await this.auditService.recordPlatformEvent(
          actorUserId,
          {
            tenantId,
            action: 'TENANT_UPDATED',
            targetType: 'Tenant',
            targetId: tenantId,
            metadata: {
              name: updated.name,
            },
          },
          tx,
        );

        return updated;
      },
    );
  }

  async updateTenantStatus(
    actorUserId: string,
    tenantId: string,
    status: 'ACTIVE' | 'SUSPENDED',
  ) {
    const updated = await this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const existingRes = await tx.query({
          text: 'SELECT id FROM "Tenant" WHERE id = $1',
          values: [tenantId],
        });
        if (!existingRes.rows[0]) {
          throw new NotFoundException('Tenant not found.');
        }

        if (status === 'ACTIVE') {
          const readyRes = await tx.query({
            text: `SELECT id FROM "TenantDomain"
              WHERE "tenantId" = $1
                AND type = 'CUSTOM'
                AND "isPrimary" = true
                AND status = 'ACTIVE'
                AND "verificationStatus" = 'VERIFIED'
                AND "routingStatus" = 'READY'
                AND "sslStatus" = 'ACTIVE'
                AND "expiresAt" > NOW()
              LIMIT 1`,
            values: [tenantId],
          });
          if (!readyRes.rows[0]) {
            throw new ConflictException(
              'Tenant cannot be activated until a verified domain is ready for routing and SSL.',
            );
          }
        }

        const savedRes = await tx.query({
          text: `UPDATE "Tenant" SET status = $2, "updatedAt" = NOW()
            WHERE id = $1 RETURNING *`,
          values: [tenantId, status],
        });
        const saved = savedRes.rows[0];

        await this.auditService.recordPlatformEvent(
          actorUserId,
          {
            tenantId,
            action:
              status === 'SUSPENDED' ? 'TENANT_SUSPENDED' : 'TENANT_ACTIVATED',
            targetType: 'Tenant',
            targetId: tenantId,
            metadata: { status },
          },
          tx,
        );

        return saved;
      },
    );

    await this.permissionService.invalidateTenantPermissions(tenantId);
    const domains = await this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const res = await tx.query<{ domain: string }>({
          text: 'SELECT domain FROM "TenantDomain" WHERE "tenantId" = $1',
          values: [tenantId],
        });
        return res.rows;
      },
    );
    await Promise.all(
      domains.map((domain) =>
        this.corsOriginService.invalidateDomainCache(domain.domain),
      ),
    );
    return updated;
  }

  async listTenantAdmins(actorUserId: string) {
    return this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const [membershipsRes, pendingInvitationsRes] = await Promise.all([
          tx.query({
            text: `SELECT m.*,
                json_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'status', t.status) AS tenant,
                json_build_object(
                  'id', u.id, 'email', u.email, 'name', u.name,
                  'mobileNumber', u."mobileNumber", 'status', u.status,
                  'emailVerified', u."emailVerified", 'platformRole', u."platformRole"
                ) AS "user"
              FROM "TenantMembership" m
              JOIN "Tenant" t ON t.id = m."tenantId"
              JOIN "User" u ON u.id = m."userId"
              WHERE m.role IN ('OWNER', 'ADMIN')
              ORDER BY m."createdAt" DESC`,
          }),
          tx.query({
            text: `SELECT i.id, i."tenantId", i.email, i."fullName", i.role,
                i.status, i."expiresAt", i."createdAt",
                json_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'status', t.status) AS tenant
              FROM "Invitation" i
              JOIN "Tenant" t ON t.id = i."tenantId"
              WHERE i.role IN ('OWNER', 'ADMIN') AND i.status = 'PENDING'
              ORDER BY i."createdAt" DESC`,
          }),
        ]);

        return {
          memberships: membershipsRes.rows,
          pendingInvitations: pendingInvitationsRes.rows,
        };
      },
    );
  }

  async createOrInviteTenantAdmin(
    actorUserId: string,
    dto: CreateTenantAdminDto,
  ) {
    return this.inviteTenantAdminInternal(actorUserId, dto);
  }

  async createTenantAdminForTenant(
    actorUserId: string,
    tenantId: string,
    dto: CreateTenantAdminForTenantDto,
  ) {
    return this.inviteTenantAdminInternal(actorUserId, {
      tenantId,
      email: dto.email,
      fullName: dto.fullName,
      mobileNumber: dto.mobileNumber,
    });
  }

  private async inviteTenantAdminInternal(
    actorUserId: string,
    dto: CreateTenantAdminDto,
  ) {
    const email = dto.email.trim().toLowerCase();
    const now = new Date();
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');

    const result = await this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const tenantRes = await tx.query<{
          id: string;
          name: string;
          status: string;
        }>({
          text: 'SELECT id, name, status FROM "Tenant" WHERE id = $1',
          values: [dto.tenantId],
        });
        const tenant = tenantRes.rows[0];
        if (!tenant) {
          throw new NotFoundException('Target tenant not found.');
        }
        if (tenant.status === 'SUSPENDED') {
          throw new ConflictException(
            'Cannot invite an administrator to a suspended tenant.',
          );
        }

        await tx.query({
          text: 'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
          values: [tenant.id, email],
        });

        const userRes = await tx.query<{
          id: string;
          status: string;
          deletedAt: Date | null;
          platformRole: string;
        }>({
          text: `SELECT id, status, "deletedAt", "platformRole"
            FROM "User" WHERE email = $1`,
          values: [email],
        });
        let user = userRes.rows[0];
        if (user?.deletedAt || user?.status === 'SUSPENDED') {
          throw new ConflictException(
            'Cannot invite a suspended or deactivated platform account.',
          );
        }
        if (user?.platformRole === 'PLATFORM_SUPER_ADMIN') {
          throw new ConflictException(
            'A Platform Super Admin cannot be assigned as a Tenant Admin.',
          );
        }

        if (!user) {
          const insertedUser = await tx.query<{
            id: string;
            status: string;
            deletedAt: Date | null;
            platformRole: string;
          }>({
            text: `INSERT INTO "User" (
                id, email, name, "firstName", "mobileNumber", "emailVerified",
                "createdAt", "updatedAt"
              ) VALUES ($1, $2, $3, $4, $5, false, NOW(), NOW())
              RETURNING id, status, "deletedAt", "platformRole"`,
            values: [
              randomUUID(),
              email,
              dto.fullName.trim(),
              dto.fullName.trim().split(/\s+/)[0] ?? null,
              dto.mobileNumber?.trim() || null,
            ],
          });
          user = insertedUser.rows[0];
        } else {
          await tx.query({
            text: `UPDATE "User"
              SET name = $2,
                  "mobileNumber" = COALESCE($3, "mobileNumber"),
                  "updatedAt" = NOW()
              WHERE id = $1`,
            values: [
              user.id,
              dto.fullName.trim(),
              dto.mobileNumber?.trim() || null,
            ],
          });
        }

        const existingMemRes = await tx.query<{
          id: string;
          role: string;
          status: string;
          mobileNumber: string | null;
        }>({
          text: `SELECT id, role, status, "mobileNumber"
            FROM "TenantMembership"
            WHERE "tenantId" = $1 AND "userId" = $2`,
          values: [tenant.id, user.id],
        });
        const existingMembership = existingMemRes.rows[0];
        if (
          existingMembership?.status === 'ACTIVE' &&
          ['ADMIN', 'OWNER'].includes(existingMembership.role)
        ) {
          throw new ConflictException(
            'This email already has an active Tenant Admin membership.',
          );
        }

        const pendingRes = await tx.query<{ id: string }>({
          text: `SELECT id FROM "Invitation"
            WHERE "tenantId" = $1 AND email = $2 AND role = 'ADMIN' AND status = 'PENDING'
            ORDER BY "createdAt" DESC LIMIT 1`,
          values: [tenant.id, email],
        });
        const pending = pendingRes.rows[0];
        const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

        const invitationRes = pending
          ? await tx.query({
              text: `UPDATE "Invitation"
                SET "fullName" = $2, "mobileNumber" = $3, "tokenHash" = $4,
                    "expiresAt" = $5, "revokedAt" = NULL, "updatedAt" = NOW()
                WHERE id = $1
                RETURNING id, "tenantId", email, "fullName", status, "expiresAt"`,
              values: [
                pending.id,
                dto.fullName.trim(),
                dto.mobileNumber?.trim() || null,
                tokenHash,
                expiresAt,
              ],
            })
          : await tx.query({
              text: `INSERT INTO "Invitation" (
                  id, "tenantId", email, "fullName", "mobileNumber", role,
                  "permissionKeys", "tokenHash", status, "invitedByUserId",
                  "expiresAt", "createdAt", "updatedAt"
                ) VALUES (
                  $1, $2, $3, $4, $5, 'ADMIN', $6::text[], $7, 'PENDING', $8,
                  $9, NOW(), NOW()
                ) RETURNING id, "tenantId", email, "fullName", status, "expiresAt"`,
              values: [
                randomUUID(),
                tenant.id,
                email,
                dto.fullName.trim(),
                dto.mobileNumber?.trim() || null,
                [],
                tokenHash,
                actorUserId,
                expiresAt,
              ],
            });
        const invitation = invitationRes.rows[0];

        if (existingMembership) {
          await tx.query({
            text: `UPDATE "TenantMembership"
              SET role = 'ADMIN', status = 'INVITED', "mobileNumber" = $2,
                  "invitedAt" = $3, "acceptedAt" = NULL, "suspendedAt" = NULL,
                  "revokedAt" = NULL, "updatedAt" = NOW()
              WHERE id = $1`,
            values: [
              existingMembership.id,
              dto.mobileNumber?.trim() ?? existingMembership.mobileNumber,
              now,
            ],
          });
        } else {
          await tx.query({
            text: `INSERT INTO "TenantMembership" (
                id, "tenantId", "userId", role, status, "mobileNumber",
                "invitedAt", "createdAt", "updatedAt"
              ) VALUES ($1, $2, $3, 'ADMIN', 'INVITED', $4, $5, NOW(), NOW())`,
            values: [
              randomUUID(),
              tenant.id,
              user.id,
              dto.mobileNumber?.trim() || null,
              now,
            ],
          });
        }

        await this.auditService.recordPlatformEvent(
          actorUserId,
          {
            tenantId: tenant.id,
            action: pending
              ? 'TENANT_ADMIN_INVITATION_RETRIED'
              : 'TENANT_ADMIN_INVITED',
            targetType: 'Invitation',
            targetId: invitation.id,
            metadata: { email, role: 'ADMIN' },
          },
          tx,
        );
        return { tenant, invitation };
      },
    );

    await this.invitationDeliveryService.sendWorkspaceInvitation({
      email,
      tenantName: result.tenant.name,
      roleLabel: 'Tenant Admin',
      inviteeName: dto.fullName.trim(),
      invitationToken: token,
    });

    return result.invitation;
  }

  async resendTenantAdminInvitation(
    actorUserId: string,
    tenantId: string,
    invitationId: string,
  ) {
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const now = new Date();
    const result = await this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const invRes = await tx.query<{
          id: string;
          email: string;
          status: string;
          tenant: { id: string; name: string; status: string };
        }>({
          text: `SELECT i.id, i.email, i.status,
              json_build_object('id', t.id, 'name', t.name, 'status', t.status) AS tenant
            FROM "Invitation" i
            JOIN "Tenant" t ON t.id = i."tenantId"
            WHERE i.id = $1 AND i."tenantId" = $2 AND i.role = 'ADMIN'`,
          values: [invitationId, tenantId],
        });
        const invitation = invRes.rows[0];
        if (!invitation) {
          throw new NotFoundException('Tenant Admin invitation not found.');
        }
        if (
          invitation.status === 'ACCEPTED' ||
          invitation.status === 'REVOKED'
        ) {
          throw new ConflictException(
            'Accepted or revoked invitations cannot be resent.',
          );
        }
        if (invitation.tenant.status === 'SUSPENDED') {
          throw new ConflictException(
            'Cannot send an invitation for a suspended tenant.',
          );
        }

        const updatedRes = await tx.query<{
          id: string;
          tenantId: string;
          email: string;
          fullName: string;
          status: string;
          expiresAt: Date;
        }>({
          text: `UPDATE "Invitation"
            SET status = 'PENDING', "tokenHash" = $2, "expiresAt" = $3,
                "acceptedAt" = NULL, "revokedAt" = NULL, "updatedAt" = NOW()
            WHERE id = $1
            RETURNING id, "tenantId", email, "fullName", status, "expiresAt"`,
          values: [
            invitation.id,
            tokenHash,
            new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
          ],
        });
        const updated = updatedRes.rows[0];

        await tx.query({
          text: `UPDATE "TenantMembership" m
            SET "invitedAt" = $3, "acceptedAt" = NULL, "updatedAt" = NOW()
            FROM "User" u
            WHERE u.id = m."userId"
              AND m."tenantId" = $1
              AND m.role = 'ADMIN'
              AND m.status = 'INVITED'
              AND u.email = $2`,
          values: [tenantId, invitation.email, now],
        });

        await this.auditService.recordPlatformEvent(
          actorUserId,
          {
            tenantId,
            action: 'TENANT_ADMIN_INVITATION_RESENT',
            targetType: 'Invitation',
            targetId: invitation.id,
            metadata: { email: invitation.email },
          },
          tx,
        );
        return { tenant: invitation.tenant, invitation: updated };
      },
    );

    await this.invitationDeliveryService.sendWorkspaceInvitation({
      email: result.invitation.email,
      tenantName: result.tenant.name,
      roleLabel: 'Tenant Admin',
      inviteeName: result.invitation.fullName,
      invitationToken: token,
    });
    return result.invitation;
  }

  async revokeTenantAdminInvitation(
    actorUserId: string,
    tenantId: string,
    invitationId: string,
  ) {
    return this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const invRes = await tx.query<{
          id: string;
          email: string;
          status: string;
        }>({
          text: `SELECT id, email, status FROM "Invitation"
            WHERE id = $1 AND "tenantId" = $2 AND role = 'ADMIN'`,
          values: [invitationId, tenantId],
        });
        const invitation = invRes.rows[0];
        if (!invitation) {
          throw new NotFoundException('Tenant Admin invitation not found.');
        }
        if (
          invitation.status !== 'PENDING' &&
          invitation.status !== 'EXPIRED'
        ) {
          throw new ConflictException(
            'Only pending or expired invitations can be revoked.',
          );
        }

        const revokedAt = new Date();
        await tx.query({
          text: `UPDATE "Invitation"
            SET status = 'REVOKED', "revokedAt" = $2, "tokenHash" = NULL, "updatedAt" = NOW()
            WHERE id = $1`,
          values: [invitation.id, revokedAt],
        });
        await tx.query({
          text: `UPDATE "TenantMembership" m
            SET status = 'REVOKED', "revokedAt" = $3, "updatedAt" = NOW()
            FROM "User" u
            WHERE u.id = m."userId"
              AND m."tenantId" = $1
              AND m.role = 'ADMIN'
              AND m.status = 'INVITED'
              AND u.email = $2`,
          values: [tenantId, invitation.email, revokedAt],
        });
        await this.auditService.recordPlatformEvent(
          actorUserId,
          {
            tenantId,
            action: 'TENANT_ADMIN_INVITATION_REVOKED',
            targetType: 'Invitation',
            targetId: invitation.id,
            metadata: { email: invitation.email },
          },
          tx,
        );
        return { id: invitation.id, status: 'REVOKED' as const };
      },
    );
  }

  async updateTenantAdminDetails(
    actorUserId: string,
    membershipId: string,
    dto: UpdateTenantAdminDto,
  ) {
    return this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const memRes = await tx.query<{
          id: string;
          tenantId: string;
          userId: string;
          role: string;
          mobileNumber: string | null;
        }>({
          text: `SELECT id, "tenantId", "userId", role, "mobileNumber"
            FROM "TenantMembership" WHERE id = $1`,
          values: [membershipId],
        });
        const membership = memRes.rows[0];
        if (
          !membership ||
          (membership.role !== 'OWNER' && membership.role !== 'ADMIN')
        ) {
          throw new NotFoundException('Tenant Admin membership not found.');
        }

        const nextMobile =
          dto.mobileNumber !== undefined
            ? dto.mobileNumber.trim() || null
            : membership.mobileNumber;

        if (dto.fullName !== undefined && dto.fullName.trim()) {
          await tx.query({
            text: 'UPDATE "User" SET name = $2, "updatedAt" = NOW() WHERE id = $1',
            values: [membership.userId, dto.fullName.trim()],
          });
        }

        const updatedRes = await tx.query<{
          mobileNumber: string | null;
          [key: string]: unknown;
        }>({
          text: `UPDATE "TenantMembership" m
            SET "mobileNumber" = $2, "updatedAt" = NOW()
            FROM "Tenant" t, "User" u
            WHERE m.id = $1 AND t.id = m."tenantId" AND u.id = m."userId"
            RETURNING m.*,
              json_build_object('id', t.id, 'name', t.name, 'slug', t.slug) AS tenant,
              json_build_object('id', u.id, 'email', u.email, 'name', u.name) AS "user"`,
          values: [membershipId, nextMobile],
        });
        const updatedMembership = updatedRes.rows[0];

        await this.auditService.recordPlatformEvent(
          actorUserId,
          {
            tenantId: membership.tenantId,
            action: 'TENANT_ADMIN_UPDATED',
            targetType: 'TenantMembership',
            targetId: membershipId,
            metadata: { mobileNumber: updatedMembership.mobileNumber },
          },
          tx,
        );

        return updatedMembership;
      },
    );
  }

  async updateTenantAdminStatus(
    actorUserId: string,
    membershipId: string,
    status: 'ACTIVE' | 'SUSPENDED',
  ) {
    const updated = await this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const memRes = await tx.query<{
          id: string;
          tenantId: string;
          role: string;
          userId: string;
        }>({
          text: `SELECT id, "tenantId", role, "userId"
            FROM "TenantMembership" WHERE id = $1`,
          values: [membershipId],
        });
        const membership = memRes.rows[0];

        if (
          !membership ||
          (membership.role !== 'OWNER' && membership.role !== 'ADMIN')
        ) {
          throw new NotFoundException('Tenant Admin membership not found.');
        }

        const savedRes = await tx.query<{
          id: string;
          tenantId: string;
          [key: string]: unknown;
        }>({
          text: `UPDATE "TenantMembership" m
            SET status = $2, "suspendedAt" = $3, "updatedAt" = NOW()
            FROM "Tenant" t, "User" u
            WHERE m.id = $1 AND t.id = m."tenantId" AND u.id = m."userId"
            RETURNING m.*,
              json_build_object('id', t.id, 'name', t.name, 'slug', t.slug) AS tenant,
              json_build_object('id', u.id, 'email', u.email, 'name', u.name) AS "user"`,
          values: [
            membershipId,
            status,
            status === 'SUSPENDED' ? new Date() : null,
          ],
        });
        const saved = savedRes.rows[0];

        await this.auditService.recordPlatformEvent(
          actorUserId,
          {
            tenantId: membership.tenantId,
            action:
              status === 'SUSPENDED'
                ? 'TENANT_ADMIN_SUSPENDED'
                : 'TENANT_ADMIN_ACTIVATED',
            targetType: 'TenantMembership',
            targetId: membershipId,
            metadata: { userId: membership.userId, status },
          },
          tx,
        );

        return saved;
      },
    );

    await this.permissionService.invalidateMembershipPermissions(
      updated.tenantId,
      updated.id,
    );
    return updated;
  }

  async revokeTenantAdminMembership(
    actorUserId: string,
    membershipId: string,
  ) {
    const result = await this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const memRes = await tx.query<{
          id: string;
          tenantId: string;
          role: string;
          userId: string;
        }>({
          text: `SELECT id, "tenantId", role, "userId"
            FROM "TenantMembership" WHERE id = $1`,
          values: [membershipId],
        });
        const membership = memRes.rows[0];
        if (
          !membership ||
          (membership.role !== 'OWNER' && membership.role !== 'ADMIN')
        ) {
          throw new NotFoundException('Tenant Admin membership not found.');
        }

        const revokedRes = await tx.query<{
          id: string;
          tenantId: string;
          [key: string]: unknown;
        }>({
          text: `UPDATE "TenantMembership"
            SET status = 'REVOKED', "revokedAt" = NOW(), "updatedAt" = NOW()
            WHERE id = $1 RETURNING *`,
          values: [membershipId],
        });
        const revoked = revokedRes.rows[0];

        await this.auditService.recordPlatformEvent(
          actorUserId,
          {
            tenantId: membership.tenantId,
            action: 'TENANT_ADMIN_REVOKED',
            targetType: 'TenantMembership',
            targetId: membershipId,
            metadata: { userId: membership.userId },
          },
          tx,
        );

        return revoked;
      },
    );

    await this.permissionService.invalidateMembershipPermissions(
      result.tenantId,
      result.id,
    );
    return result;
  }

  async getTenantAdminActivity(actorUserId: string, membershipId: string) {
    return this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const memRes = await tx.query<{
          id: string;
          tenantId: string;
          userId: string;
          [key: string]: unknown;
        }>({
          text: `SELECT m.*,
              json_build_object('id', u.id, 'email', u.email, 'name', u.name) AS "user",
              json_build_object('id', t.id, 'name', t.name, 'slug', t.slug) AS tenant
            FROM "TenantMembership" m
            JOIN "User" u ON u.id = m."userId"
            JOIN "Tenant" t ON t.id = m."tenantId"
            WHERE m.id = $1`,
          values: [membershipId],
        });
        const membership = memRes.rows[0];

        if (!membership) {
          throw new NotFoundException('Tenant Admin membership not found.');
        }

        const logsRes = await tx.query({
          text: `SELECT * FROM "AuditLog"
            WHERE "tenantId" = $1
              AND ("actorUserId" = $2 OR "targetId" = $3)
            ORDER BY "createdAt" DESC
            LIMIT 30`,
          values: [membership.tenantId, membership.userId, membership.id],
        });

        return { membership, logs: logsRes.rows };
      },
    );
  }

  async listPlatformUsers(actorUserId: string, query: ListUsersQueryDto = {}) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    return this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const filters: string[] = ['u."deletedAt" IS NULL'];
        const values: unknown[] = [];

        if (query.status) {
          values.push(query.status);
          filters.push(`u.status = $${values.length}`);
        }
        if (query.platformRole) {
          values.push(query.platformRole);
          filters.push(`u."platformRole" = $${values.length}`);
        }
        if (query.search?.trim()) {
          values.push(`%${query.search.trim()}%`);
          const idx = values.length;
          filters.push(
            `(u.email ILIKE $${idx} OR COALESCE(u.name, '') ILIKE $${idx})`,
          );
        }

        const where = `WHERE ${filters.join(' AND ')}`;

        const [countRes, itemsRes] = await Promise.all([
          tx.query<{ total: number }>({
            text: `SELECT COUNT(*)::int AS total FROM "User" u ${where}`,
            values,
          }),
          tx.query({
            text: `SELECT u.id, u.email, u.name, u."firstName", u."lastName",
                u."mobileNumber", u."emailVerified", u."platformRole", u.status,
                u."lastSignInAt", u."suspendedAt", u."createdAt",
                COALESCE((
                  SELECT json_agg(json_build_object(
                    'id', m.id,
                    'role', m.role,
                    'status', m.status,
                    'tenant', json_build_object('id', t.id, 'name', t.name, 'slug', t.slug)
                  ))
                  FROM "TenantMembership" m
                  JOIN "Tenant" t ON t.id = m."tenantId"
                  WHERE m."userId" = u.id
                ), '[]'::json) AS memberships
              FROM "User" u
              ${where}
              ORDER BY u."createdAt" DESC
              LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
            values: [...values, pageSize, skip],
          }),
        ]);
        const total = countRes.rows[0]?.total ?? 0;

        return {
          items: itemsRes.rows,
          pagination: {
            page,
            pageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / pageSize)),
          },
        };
      },
    );
  }

  async updatePlatformUserStatus(
    actorUserId: string,
    targetUserId: string,
    status: 'ACTIVE' | 'SUSPENDED',
  ) {
    if (actorUserId === targetUserId && status === 'SUSPENDED') {
      throw new ForbiddenException(
        'Cannot suspend your own active Platform Super Admin account.',
      );
    }

    const updated = await this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const targetRes = await tx.query<{
          id: string;
          email: string;
          platformRole: string;
          deletedAt: Date | null;
          memberships: Array<{ id: string; tenantId: string }>;
        }>({
          text: `SELECT u.id, u.email, u."platformRole", u."deletedAt",
              COALESCE((
                SELECT json_agg(json_build_object('id', m.id, 'tenantId', m."tenantId"))
                FROM "TenantMembership" m
                WHERE m."userId" = u.id
              ), '[]'::json) AS memberships
            FROM "User" u WHERE u.id = $1`,
          values: [targetUserId],
        });
        const target = targetRes.rows[0];
        if (!target || target.deletedAt) {
          throw new NotFoundException('User not found.');
        }

        if (target.platformRole === 'PLATFORM_SUPER_ADMIN') {
          throw new ForbiddenException(
            'Cannot suspend a Platform Super Admin from user status controls.',
          );
        }

        const savedRes = await tx.query({
          text: `UPDATE "User"
            SET status = $2, "suspendedAt" = $3, "updatedAt" = NOW()
            WHERE id = $1
            RETURNING id, email, name, "firstName", "lastName", "mobileNumber",
              "emailVerified", "platformRole", status, "lastSignInAt",
              "suspendedAt", "createdAt", "updatedAt"`,
          values: [
            targetUserId,
            status,
            status === 'SUSPENDED' ? new Date() : null,
          ],
        });
        const saved = savedRes.rows[0];

        await this.auditService.recordPlatformEvent(
          actorUserId,
          {
            action:
              status === 'SUSPENDED' ? 'USER_SUSPENDED' : 'USER_REACTIVATED',
            targetType: 'User',
            targetId: targetUserId,
            metadata: { email: target.email, status },
          },
          tx,
        );

        return { saved, memberships: target.memberships };
      },
    );

    for (const m of updated.memberships) {
      await this.permissionService.invalidateMembershipPermissions(
        m.tenantId,
        m.id,
      );
    }

    return updated.saved;
  }

  async listAuditLogs(
    actorUserId: string,
    query: ListAuditLogsQueryDto = {},
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const skip = (page - 1) * pageSize;

    return this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const filters: string[] = [];
        const values: unknown[] = [];

        if (query.action?.trim()) {
          values.push(`%${query.action.trim()}%`);
          filters.push(`a.action ILIKE $${values.length}`);
        }
        if (query.targetType?.trim()) {
          values.push(`%${query.targetType.trim()}%`);
          filters.push(`a."targetType" ILIKE $${values.length}`);
        }
        if (query.tenantId?.trim()) {
          values.push(query.tenantId.trim());
          filters.push(`a."tenantId" = $${values.length}`);
        }
        if (query.actorUserId?.trim()) {
          values.push(query.actorUserId.trim());
          filters.push(`a."actorUserId" = $${values.length}`);
        }
        if (query.from) {
          values.push(new Date(query.from));
          filters.push(`a."createdAt" >= $${values.length}`);
        }
        if (query.to) {
          values.push(new Date(query.to));
          filters.push(`a."createdAt" <= $${values.length}`);
        }

        const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

        const [countRes, itemsRes] = await Promise.all([
          tx.query<{ total: number }>({
            text: `SELECT COUNT(*)::int AS total FROM "AuditLog" a ${where}`,
            values,
          }),
          tx.query({
            text: `SELECT a.*,
                CASE WHEN u.id IS NOT NULL
                  THEN json_build_object('id', u.id, 'email', u.email, 'name', u.name)
                  ELSE NULL END AS "actorUser",
                CASE WHEN t.id IS NOT NULL
                  THEN json_build_object('id', t.id, 'name', t.name, 'slug', t.slug)
                  ELSE NULL END AS tenant
              FROM "AuditLog" a
              LEFT JOIN "User" u ON u.id = a."actorUserId"
              LEFT JOIN "Tenant" t ON t.id = a."tenantId"
              ${where}
              ORDER BY a."createdAt" DESC
              LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
            values: [...values, pageSize, skip],
          }),
        ]);

        const total = countRes.rows[0]?.total ?? 0;

        return {
          items: itemsRes.rows,
          pagination: {
            page,
            pageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / pageSize)),
          },
        };
      },
    );
  }
}
