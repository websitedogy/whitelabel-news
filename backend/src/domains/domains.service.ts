import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../auth/audit.service.js';
import { CorsOriginService } from '../auth/cors-origin.service.js';
import { CustomDomainService } from '../auth/custom-domain.service.js';
import { DatabaseService } from '../database/database.service.js';
import type {
  CreateTenantDomainDto,
  ListDomainsQueryDto,
} from './domains.dto.js';

@Injectable()
export class DomainManagementService {
  constructor(
    private readonly database: DatabaseService,
    private readonly customDomainService: CustomDomainService,
    private readonly corsOriginService: CorsOriginService,
    private readonly auditService: AuditService,
  ) {}

  private runDomainTransaction<T>(
    actorUserId: string,
    scopeTenantId: string | undefined,
    callback: (tx: import('pg').PoolClient) => Promise<T>,
  ): Promise<T> {
    return scopeTenantId
      ? this.database.withTenantTransaction(scopeTenantId, callback)
      : this.database.withPlatformAdminTransaction(actorUserId, callback);
  }

  async listTenantDomains(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const [tenantRes, domainsRes] = await Promise.all([
        tx.query<{
          id: string;
          name: string;
          status: string;
          primaryDomain: string | null;
          customDomain: string | null;
        }>({
          text: `SELECT id, name, status, "primaryDomain", "customDomain"
            FROM "Tenant" WHERE id = $1`,
          values: [tenantId],
        }),
        tx.query({
          text: `SELECT d.*,
            COALESCE((
              SELECT json_agg(v ORDER BY v."checkedAt" DESC)
              FROM (
                SELECT * FROM "DomainVerificationHistory"
                WHERE "domainId" = d.id ORDER BY "checkedAt" DESC LIMIT 5
              ) v
            ), '[]'::json) AS verifications
            FROM "TenantDomain" d
            WHERE d."tenantId" = $1
            ORDER BY d."isPrimary" DESC, d."createdAt" ASC`,
          values: [tenantId],
        }),
      ]);

      return {
        tenant: tenantRes.rows[0] ?? null,
        items: domainsRes.rows.map((item) => ({
          ...item,
          routingInstructions: this.customDomainService.getRoutingInstructions(
            item.domain,
            item.routingMethod === 'APEX' ? 'APEX' : 'CNAME',
          ),
        })),
      };
    });
  }

  async listDomains(actorUserId: string, query: ListDomainsQueryDto = {}) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const filters: string[] = [];
      const values: unknown[] = [];
      if (query.status) {
        values.push(query.status);
        filters.push(`d.status = $${values.length}`);
      }
      if (query.tenantId?.trim()) {
        values.push(query.tenantId.trim());
        filters.push(`d."tenantId" = $${values.length}`);
      }
      if (query.search?.trim()) {
        values.push(`%${query.search.trim().toLowerCase()}%`);
        filters.push(`d.domain ILIKE $${values.length}`);
      }
      const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

      const [countResult, rowsResult] = await Promise.all([
        tx.query({
          text: `SELECT COUNT(*)::int AS total FROM "TenantDomain" d ${where}`,
          values,
        }),
        tx.query({
          text: `SELECT d.*,
            json_build_object('id', t.id, 'name', t.name, 'slug', t.slug,
              'status', t.status) AS tenant,
            COALESCE((
              SELECT json_agg(v ORDER BY v."checkedAt" DESC)
              FROM (
                SELECT * FROM "DomainVerificationHistory"
                WHERE "domainId" = d.id ORDER BY "checkedAt" DESC LIMIT 5
              ) v
            ), '[]'::json) AS verifications
            FROM "TenantDomain" d JOIN "Tenant" t ON t.id = d."tenantId"
            ${where}
            ORDER BY d."isPrimary" DESC, d."createdAt" DESC
            LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
          values: [...values, pageSize, skip],
        }),
      ]);
      const total = countResult.rows[0]?.total ?? 0;
      const items = rowsResult.rows;

      return {
        items: items.map((item) => ({
          ...item,
          routingInstructions: this.customDomainService.getRoutingInstructions(
            item.domain,
            item.routingMethod === 'APEX' ? 'APEX' : 'CNAME',
          ),
        })),
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
      };
    });
  }

  async addCustomDomain(actorUserId: string, dto: CreateTenantDomainDto) {
    const aliases = this.customDomainService.getCustomDomainAliases(
      dto.domain,
      dto.routingMethod ?? 'APEX',
    );
    const challenges = aliases.map((alias) =>
      this.customDomainService.createChallenge(
        alias.domain,
        alias.routingMethod,
      ),
    );

    const tenant = await this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const result = await tx.query({
          text: `SELECT id, name, status FROM "Tenant" WHERE id = $1`,
          values: [dto.tenantId],
        });
        const row = result.rows[0];
        if (!row) {
          return null;
        }
        const plan = await tx.query<{ customDomainSupport: boolean }>({
          text: `SELECT p."customDomainSupport"
            FROM "TenantSubscription" s
            JOIN "Plan" p ON p.id = s."planId"
            WHERE s."tenantId" = $1
              AND (
                s.status IN ('ACTIVE', 'TRIAL')
                OR (s.status = 'PAST_DUE' AND s."gracePeriodEndsAt" > NOW())
              )
            ORDER BY s."createdAt" DESC LIMIT 1`,
          values: [dto.tenantId],
        });
        return {
          ...row,
          customDomainAllowed:
            plan.rows[0]?.customDomainSupport === true,
        };
      },
    );
    if (!tenant) {
      throw new NotFoundException('Target tenant not found.');
    }
    if (tenant.status === 'SUSPENDED') {
      throw new BadRequestException(
        'Cannot configure a domain for a suspended tenant.',
      );
    }
    if (!tenant.customDomainAllowed) {
      throw new BadRequestException(
        'The tenant subscription plan does not include custom domain support.',
      );
    }
    try {
      const created = await this.database.withPlatformAdminTransaction(
        actorUserId,
        async (tx) => {
          for (const alias of [...aliases].sort((a, b) =>
            a.domain.localeCompare(b.domain),
          )) {
            await tx.query({
              text: `SELECT pg_advisory_xact_lock(hashtext($1))`,
              values: [alias.domain],
            });
          }

          const existingResult = await tx.query({
            text: `SELECT domain FROM "TenantDomain" WHERE domain = ANY($1::text[])`,
            values: [aliases.map((alias) => alias.domain)],
          });
          const existing = existingResult.rows;
          if (existing.length > 0) {
            throw new ConflictException(
              'A domain or alias is already registered.',
            );
          }

          const results: Array<{ domain: Record<string, unknown>; challenge: typeof challenges[number] }> = [];
          for (const [index, alias] of aliases.entries()) {
            const challenge = challenges[index];
            const domainResult = await tx.query({
              text: `INSERT INTO "TenantDomain"
                (id, "tenantId", domain, type, status, "isPrimary",
                 "isPrimaryOnActivation", "verificationStatus", "routingMethod",
                 "routingStatus", "dnsTxtHost", "dnsTxtToken",
                 "challengeExpiresAt", "sslStatus")
                VALUES ($1, $2, $3, 'CUSTOM', 'PENDING', FALSE, $4,
                 'PENDING_DNS', $5, 'PENDING', $6, $7, $8, 'PENDING')
                RETURNING *`,
              values: [
                randomUUID(),
                tenant.id,
                alias.domain,
                Boolean(dto.isPrimary) && index === 0,
                alias.routingMethod,
                challenge.txtHost,
                challenge.txtValue,
                new Date(challenge.challengeExpiresAt),
              ],
            });
            const domain = domainResult.rows[0];
            domain.tenant = { id: tenant.id, name: tenant.name };
            await tx.query({
              text: `INSERT INTO "DomainVerificationHistory"
                (id, "tenantId", "domainId", status, message)
                VALUES ($1, $2, $3, 'CHALLENGE_ISSUED', $4)`,
              values: [
                randomUUID(),
                tenant.id,
                domain.id,
                `TXT record required at ${challenge.txtHost}; routing is not active until DNS and TLS are verified.`,
              ],
            });
            await this.recordAudit(tx, actorUserId, tenant.id,
              'DOMAIN_CHALLENGE_CREATED', domain.id, { domain: domain.domain });
            results.push({ domain, challenge });
          }
          return results;
        },
      );

      await Promise.all(
        aliases.map((alias) =>
          this.corsOriginService.invalidateDomainCache(alias.domain),
        ),
      );
      return {
        domains: created.map((entry) => entry.domain),
        challenges: created.map((entry) => entry.challenge),
      };
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException('A domain or alias is already registered.');
      }
      throw error;
    }
  }

  async renewDomainChallenge(
    actorUserId: string,
    domainId: string,
    scopeTenantId?: string,
  ) {
    const result = await this.runDomainTransaction(
      actorUserId,
      scopeTenantId,
      async (tx) => {
        await tx.query({
          text: `SELECT pg_advisory_xact_lock(hashtext($1))`,
          values: [domainId],
        });
        const recordResult = await tx.query({
          text: scopeTenantId
            ? `SELECT * FROM "TenantDomain" WHERE id = $1 AND "tenantId" = $2 FOR UPDATE`
            : `SELECT * FROM "TenantDomain" WHERE id = $1 FOR UPDATE`,
          values: scopeTenantId ? [domainId, scopeTenantId] : [domainId],
        });
        const record = recordResult.rows[0];
        if (!record) {
          throw new NotFoundException('Domain record not found.');
        }
        if (record.status === 'ACTIVE') {
          throw new ConflictException(
            'An active custom domain cannot have its challenge replaced.',
          );
        }
        const challenge = this.customDomainService.createChallenge(
          record.domain,
          record.routingMethod === 'APEX' ? 'APEX' : 'CNAME',
        );
        const savedResult = await tx.query({
          text: `UPDATE "TenantDomain" SET status = 'PENDING',
            "verificationStatus" = 'PENDING_DNS', "dnsTxtHost" = $2,
            "dnsTxtToken" = $3, "challengeExpiresAt" = $4, "verifiedAt" = NULL,
            "expiresAt" = NULL, "routingStatus" = 'PENDING', "sslStatus" = 'PENDING',
            "lastCheckedAt" = NULL, "updatedAt" = NOW()
            WHERE id = $1 RETURNING *`,
          values: [
            record.id,
            challenge.txtHost,
            challenge.txtValue,
            new Date(challenge.challengeExpiresAt),
          ],
        });
        const saved = savedResult.rows[0];
        await tx.query({
          text: `INSERT INTO "DomainVerificationHistory"
            (id, "tenantId", "domainId", status, message)
            VALUES ($1, $2, $3, 'CHALLENGE_REISSUED', $4)`,
          values: [
            randomUUID(),
            record.tenantId,
            record.id,
            `New TXT record required at ${challenge.txtHost}.`,
          ],
        });
        await this.recordAudit(tx, actorUserId, record.tenantId,
          'DOMAIN_CHALLENGE_REISSUED', record.id, { domain: record.domain });
        return { domain: saved, challenge, hostname: record.domain };
      },
    );
    await this.corsOriginService.invalidateDomainCache(result.hostname);
    return { domain: result.domain, challenge: result.challenge };
  }

  async verifyDomain(
    actorUserId: string,
    domainId: string,
    scopeTenantId?: string,
  ) {
    const record = await this.runDomainTransaction(
      actorUserId,
      scopeTenantId,
      async (tx) => {
        const result = await tx.query({
          text: scopeTenantId
            ? `SELECT * FROM "TenantDomain" WHERE id = $1 AND "tenantId" = $2`
            : `SELECT * FROM "TenantDomain" WHERE id = $1`,
          values: scopeTenantId ? [domainId, scopeTenantId] : [domainId],
        });
        return result.rows[0];
      },
    );

    if (!record) {
      throw new NotFoundException('Domain record not found.');
    }

    if (record.verificationStatus === 'VERIFICATION_EXPIRED') {
      throw new BadRequestException(
        'Domain verification challenge expired. Create a new challenge before retrying.',
      );
    }

    let verified: Awaited<
      ReturnType<CustomDomainService['verifyDomainRecordOwnership']>
    >;
    try {
      verified = await this.customDomainService.verifyDomainRecordOwnership({
        domain: record.domain,
        token: record.dnsTxtToken ?? '',
        challengeExpiresAt: record.challengeExpiresAt,
      });
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : 'DNS TXT verification failed.';

      await this.runDomainTransaction(
        actorUserId,
        scopeTenantId,
        async (tx) => {
          await tx.query({
            text: `SELECT pg_advisory_xact_lock(hashtext($1))`,
            values: [record.id],
          });
          const latestResult = await tx.query({
            text: `SELECT * FROM "TenantDomain" WHERE id = $1 FOR UPDATE`,
            values: [record.id],
          });
          const latest = latestResult.rows[0];
          if (
            !latest ||
            latest.updatedAt.getTime() !== record.updatedAt.getTime()
          ) {
            throw new ConflictException(
              'Domain challenge changed during verification. Retry with the current challenge.',
            );
          }
          const verificationStatus =
            latest.challengeExpiresAt && latest.challengeExpiresAt <= new Date()
              ? 'VERIFICATION_EXPIRED'
              : 'DNS_FAILED';
          await tx.query({
            text: `UPDATE "TenantDomain" SET "verificationStatus" = $2,
              "lastCheckedAt" = NOW(), "updatedAt" = NOW() WHERE id = $1`,
            values: [latest.id, verificationStatus],
          });

          await tx.query({
            text: `INSERT INTO "DomainVerificationHistory"
              (id, "tenantId", "domainId", status, message)
              VALUES ($1, $2, $3, $4, $5)`,
            values: [randomUUID(), latest.tenantId, latest.id, verificationStatus, reason],
          });

          await this.recordAudit(tx, actorUserId, latest.tenantId,
            'DOMAIN_VERIFICATION_FAILED', record.id, { domain: latest.domain, reason });
        },
      );

      throw error;
    }

    const updated = await this.runDomainTransaction(
      actorUserId,
      scopeTenantId,
      async (tx) => {
        await tx.query({
          text: `SELECT pg_advisory_xact_lock(hashtext($1))`,
          values: [record.id],
        });
        const latestResult = await tx.query({
          text: `SELECT * FROM "TenantDomain" WHERE id = $1 FOR UPDATE`,
          values: [record.id],
        });
        const latest = latestResult.rows[0];
        if (
          !latest ||
          latest.updatedAt.getTime() !== record.updatedAt.getTime()
        ) {
          throw new ConflictException(
            'Domain challenge changed during verification. Retry with the current challenge.',
          );
        }
        const savedResult = await tx.query({
          text: `UPDATE "TenantDomain" SET "verificationStatus" = 'VERIFIED',
            "verifiedAt" = $2, "expiresAt" = $3, "lastCheckedAt" = NOW(),
            "routingStatus" = 'PENDING', "sslStatus" = 'PENDING',
            "dnsTxtToken" = NULL, "updatedAt" = NOW()
            WHERE id = $1 RETURNING *`,
          values: [latest.id, new Date(verified.verifiedAt), new Date(verified.expiresAt)],
        });
        const saved = savedResult.rows[0];

        await tx.query({
          text: `INSERT INTO "DomainVerificationHistory"
            (id, "tenantId", "domainId", status, message)
            VALUES ($1, $2, $3, 'VERIFIED', $4)`,
          values: [
            randomUUID(), latest.tenantId, latest.id,
            `Verified TXT record at _whitelabel-challenge.${latest.domain}`,
          ],
        });

        await this.recordAudit(tx, actorUserId, latest.tenantId,
          'DOMAIN_VERIFIED', latest.id, { domain: latest.domain });
        return saved;
      },
    );

    return { domain: updated, verification: verified };
  }

  async checkDomainReadiness(
    actorUserId: string,
    domainId: string,
    scopeTenantId?: string,
  ) {
    const record = await this.runDomainTransaction(
      actorUserId,
      scopeTenantId,
      async (tx) => {
        const result = await tx.query({
          text: scopeTenantId
            ? `SELECT d.*, json_build_object('status', t.status) AS tenant
               FROM "TenantDomain" d JOIN "Tenant" t ON t.id = d."tenantId"
               WHERE d.id = $1 AND d."tenantId" = $2`
            : `SELECT d.*, json_build_object('status', t.status) AS tenant
               FROM "TenantDomain" d JOIN "Tenant" t ON t.id = d."tenantId"
               WHERE d.id = $1`,
          values: scopeTenantId ? [domainId, scopeTenantId] : [domainId],
        });
        return result.rows[0];
      },
    );
    if (!record) {
      throw new NotFoundException('Domain record not found.');
    }
    if (
      record.verificationStatus !== 'VERIFIED' ||
      !record.expiresAt ||
      record.expiresAt <= new Date()
    ) {
      throw new BadRequestException(
        'Verify current domain ownership before checking routing and SSL.',
      );
    }
    if (record.tenant.status === 'SUSPENDED') {
      throw new BadRequestException(
        'Cannot activate a domain for a suspended tenant.',
      );
    }

    const readiness = await this.customDomainService.checkRoutingAndSsl(
      record.domain,
      record.routingMethod === 'APEX' ? 'APEX' : 'CNAME',
    );
    const now = new Date();
    const active = readiness.routingReady && readiness.sslReady;
    const updated = await this.runDomainTransaction(
      actorUserId,
      scopeTenantId,
      async (tx) => {
        await tx.query({
          text: `SELECT pg_advisory_xact_lock(hashtext($1))`,
          values: [record.id],
        });
        const latestResult = await tx.query({
          text: `SELECT d.*, json_build_object('status', t.status) AS tenant
            FROM "TenantDomain" d JOIN "Tenant" t ON t.id = d."tenantId"
            WHERE d.id = $1 FOR UPDATE OF d`,
          values: [record.id],
        });
        const latest = latestResult.rows[0];
        if (!latest) {
          throw new NotFoundException('Domain record not found.');
        }
        if (latest.updatedAt.getTime() !== record.updatedAt.getTime()) {
          throw new ConflictException(
            'Domain settings changed during the readiness check. Retry the check.',
          );
        }
        if (
          latest.verificationStatus !== 'VERIFIED' ||
          !latest.expiresAt ||
          latest.expiresAt <= new Date()
        ) {
          throw new ConflictException(
            'Domain ownership verification expired during the readiness check.',
          );
        }
        if (latest.tenant.status === 'SUSPENDED') {
          throw new ConflictException(
            'Tenant was suspended during the readiness check.',
          );
        }
        const makePrimary = latest.isPrimaryOnActivation || latest.isPrimary;
        const savedResult = await tx.query({
          text: `UPDATE "TenantDomain" SET status = $2, "isPrimary" = $3,
            "isPrimaryOnActivation" = $4, "routingStatus" = $5,
            "sslStatus" = $6, "lastCheckedAt" = $7, "updatedAt" = NOW()
            WHERE id = $1 RETURNING *`,
          values: [
            latest.id,
            active ? 'ACTIVE' : 'PENDING',
            active ? makePrimary : latest.isPrimary,
            active ? false : latest.isPrimaryOnActivation,
            readiness.routingReady ? 'READY' : 'PENDING',
            readiness.sslStatus,
            now,
          ],
        });
        const saved = savedResult.rows[0];

        if (active) {
          if (makePrimary) {
            await tx.query({
              text: `UPDATE "TenantDomain" SET "isPrimary" = FALSE,
                "updatedAt" = NOW()
                WHERE "tenantId" = $1 AND id <> $2 AND "isPrimary" = TRUE`,
              values: [latest.tenantId, latest.id],
            });
          }
          await tx.query({
            text: `UPDATE "Tenant" SET
              "primaryDomain" = CASE WHEN $2 THEN $3 ELSE "primaryDomain" END,
              "customDomain" = $3, "customDomainVerifiedAt" = $4,
              "customDomainExpiresAt" = $5,
              status = CASE WHEN $6 AND status = 'PENDING_ONBOARDING'
                THEN 'ACTIVE' ELSE status END,
              "updatedAt" = NOW()
              WHERE id = $1`,
            values: [
              latest.tenantId,
              makePrimary,
              latest.domain,
              latest.verifiedAt,
              latest.expiresAt,
              makePrimary,
            ],
          });
        }

        await tx.query({
          text: `INSERT INTO "DomainVerificationHistory"
            (id, "tenantId", "domainId", status, message)
            VALUES ($1, $2, $3, $4, $5)`,
          values: [
            randomUUID(),
            latest.tenantId,
            latest.id,
            active
              ? 'ACTIVE'
              : readiness.routingReady
                ? 'SSL_PENDING'
                : 'ROUTING_PENDING',
            `${readiness.routingMessage} ${readiness.sslMessage}`,
          ],
        });
        await this.recordAudit(tx, actorUserId, latest.tenantId,
          active ? 'DOMAIN_ACTIVATED' : 'DOMAIN_READINESS_CHECKED',
          latest.id, {
            domain: latest.domain,
            routingReady: readiness.routingReady,
            sslReady: readiness.sslReady,
          });
        return saved;
      },
    );

    await this.corsOriginService.invalidateDomainCache(updated.domain);
    return { domain: updated, readiness };
  }

  async updateDomainStatus(
    actorUserId: string,
    domainId: string,
    status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REMOVED',
  ) {
    const updated = await this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        await tx.query({
          text: `SELECT pg_advisory_xact_lock(hashtext($1))`,
          values: [domainId],
        });
        const recordResult = await tx.query({
          text: `SELECT * FROM "TenantDomain" WHERE id = $1 FOR UPDATE`,
          values: [domainId],
        });
        const record = recordResult.rows[0];
        if (!record) {
          throw new NotFoundException('Domain record not found.');
        }
        if (
          status === 'ACTIVE' &&
          (record.verificationStatus !== 'VERIFIED' ||
            record.routingStatus !== 'READY' ||
            record.sslStatus !== 'ACTIVE' ||
            !record.expiresAt ||
            record.expiresAt <= new Date())
        ) {
          throw new BadRequestException(
            'A domain can only be activated after ownership, routing, and SSL are verified.',
          );
        }

        const savedResult = await tx.query({
          text: `UPDATE "TenantDomain" SET status = $2, "isPrimary" = $3,
            "updatedAt" = NOW() WHERE id = $1 RETURNING *`,
          values: [domainId, status, status === 'ACTIVE' ? record.isPrimary : false],
        });
        const saved = savedResult.rows[0];

        if (
          status === 'SUSPENDED' ||
          status === 'REMOVED' ||
          status === 'PENDING'
        ) {
          await tx.query({
            text: `UPDATE "Tenant" SET "customDomain" = NULL,
              "customDomainVerifiedAt" = NULL, "customDomainExpiresAt" = NULL,
              "updatedAt" = NOW()
              WHERE id = $1 AND "customDomain" = $2`,
            values: [record.tenantId, record.domain],
          });
        } else if (
          status === 'ACTIVE' &&
          record.verificationStatus === 'VERIFIED'
        ) {
          await tx.query({
            text: `UPDATE "Tenant" SET "customDomain" = $2,
              "customDomainVerifiedAt" = $3, "customDomainExpiresAt" = $4,
              "updatedAt" = NOW() WHERE id = $1`,
            values: [record.tenantId, record.domain, record.verifiedAt, record.expiresAt],
          });
        }

        await this.recordAudit(tx, actorUserId, record.tenantId,
          `DOMAIN_${status}`, record.id, { domain: record.domain, status });

        return saved;
      },
    );

    await this.corsOriginService.invalidateDomainCache(updated.domain);
    return updated;
  }

  async setPrimaryDomain(actorUserId: string, domainId: string) {
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      await tx.query({
        text: `SELECT pg_advisory_xact_lock(hashtext($1))`,
        values: [domainId],
      });
      const recordResult = await tx.query({
        text: `SELECT * FROM "TenantDomain" WHERE id = $1 FOR UPDATE`,
        values: [domainId],
      });
      const record = recordResult.rows[0];
      if (!record || record.status !== 'ACTIVE') {
        throw new NotFoundException('Active domain record not found.');
      }
      if (
        record.verificationStatus !== 'VERIFIED' ||
        record.routingStatus !== 'READY' ||
        record.sslStatus !== 'ACTIVE' ||
        !record.expiresAt ||
        record.expiresAt <= new Date()
      ) {
        throw new BadRequestException(
          'Domain must pass ownership, routing, and SSL verification before setting as primary.',
        );
      }

      await tx.query({
        text: `UPDATE "TenantDomain" SET "isPrimary" = FALSE, "updatedAt" = NOW()
          WHERE "tenantId" = $1 AND "isPrimary" = TRUE`,
        values: [record.tenantId],
      });

      const updatedResult = await tx.query({
        text: `UPDATE "TenantDomain" SET "isPrimary" = TRUE, "updatedAt" = NOW()
          WHERE id = $1 RETURNING *`,
        values: [record.id],
      });
      const updated = updatedResult.rows[0];

      await tx.query({
        text: `UPDATE "Tenant" SET "primaryDomain" = $2, "updatedAt" = NOW()
          WHERE id = $1`,
        values: [record.tenantId, record.domain],
      });

      await this.recordAudit(tx, actorUserId, record.tenantId,
        'DOMAIN_SET_PRIMARY', record.id, { domain: record.domain });

      return updated;
    });
  }

  private async recordAudit(
    tx: import('pg').PoolClient,
    actorUserId: string,
    tenantId: string,
    action: string,
    targetId: string,
    metadata: Record<string, unknown>,
  ) {
    await tx.query({
      text: `INSERT INTO "AuditLog"
        (id, "tenantId", "actorUserId", action, "targetType", "targetId", metadata)
        VALUES ($1, $2, $3, $4, 'TenantDomain', $5, $6::jsonb)`,
      values: [
        randomUUID(),
        tenantId,
        actorUserId,
        action,
        targetId,
        JSON.stringify(metadata),
      ],
    });
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}
