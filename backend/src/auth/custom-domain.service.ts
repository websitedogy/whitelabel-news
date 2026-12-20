import { randomBytes, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import {
  lookup,
  resolve4,
  resolve6,
  resolveCname,
  resolveTxt,
} from 'node:dns/promises';
import { connect as connectTls } from 'node:tls';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service.js';
import { CorsOriginService } from './cors-origin.service.js';

export const DNS_TXT_RESOLVER = 'DNS_TXT_RESOLVER';
export type DnsTxtResolver = (hostname: string) => Promise<string[][]>;
export const DNS_ROUTING_RESOLVER = 'DNS_ROUTING_RESOLVER';
export const TLS_CERTIFICATE_CHECKER = 'TLS_CERTIFICATE_CHECKER';

export interface DnsRoutingResolver {
  resolveCname(hostname: string): Promise<string[]>;
  resolve4(hostname: string): Promise<string[]>;
  resolve6(hostname: string): Promise<string[]>;
  lookup(hostname: string): Promise<Array<{ address: string; family: number }>>;
}

export type TlsCertificateChecker = (hostname: string) => Promise<boolean>;

const DOMAIN_VERIFICATION_TTL_DAYS = 30;
const DOMAIN_CHALLENGE_TTL_HOURS = 48;

@Injectable()
export class CustomDomainService {
  private readonly platformDomain: string;
  private readonly resolveTxtRecords: DnsTxtResolver;
  private readonly dnsRoutingResolver: DnsRoutingResolver;
  private readonly tlsCertificateChecker: TlsCertificateChecker;
  private readonly customDomainCnameTarget: string;
  private readonly customDomainApexIpv4: string[];
  private readonly customDomainApexIpv6: string[];

  constructor(
    private readonly database: DatabaseService,
    private readonly corsOriginService: CorsOriginService,
    configService: ConfigService,
    @Optional() @Inject(DNS_TXT_RESOLVER) resolver?: DnsTxtResolver,
    @Optional()
    @Inject(DNS_ROUTING_RESOLVER)
    dnsResolver?: DnsRoutingResolver,
    @Optional()
    @Inject(TLS_CERTIFICATE_CHECKER)
    tlsChecker?: TlsCertificateChecker,
  ) {
    this.platformDomain = (
      configService.get<string>('PLATFORM_DOMAIN') ?? 'localhost'
    )
      .trim()
      .toLowerCase()
      .replace(/\.$/, '');
    this.resolveTxtRecords = resolver ?? resolveTxt;
    this.dnsRoutingResolver = dnsResolver ?? {
      resolveCname,
      resolve4,
      resolve6,
      async lookup(hostname) {
        return lookup(hostname, { all: true, verbatim: true });
      },
    };
    this.tlsCertificateChecker = tlsChecker ?? verifyPublicTlsCertificate;
    this.customDomainCnameTarget = normalizeDnsTarget(
      configService.get<string>('CUSTOM_DOMAIN_CNAME_TARGET') ?? '',
    );
    this.customDomainApexIpv4 = parseConfiguredDnsValues(
      configService.get<string>('CUSTOM_DOMAIN_APEX_IPV4') ?? '',
    );
    this.customDomainApexIpv6 = parseConfiguredDnsValues(
      configService.get<string>('CUSTOM_DOMAIN_APEX_IPV6') ?? '',
    );
  }

  normalizeDomain(rawDomain: string): string {
    const normalized = normalizeHostname(rawDomain);
    if (
      !normalized ||
      isIP(normalized) !== 0 ||
      normalized === 'localhost' ||
      normalized === this.platformDomain ||
      normalized.endsWith(`.${this.platformDomain}`)
    ) {
      throw new BadRequestException(
        'Cannot register platform or localhost domains as custom domains.',
      );
    }
    return normalized;
  }

  getCustomDomainAliases(
    rawDomain: string,
    rootRoutingMethod: 'CNAME' | 'APEX' = 'APEX',
  ) {
    const normalized = this.normalizeDomain(rawDomain);
    if (normalized.startsWith('www.www.')) {
      throw new BadRequestException('Enter the root domain, not a nested www alias.');
    }

    const rootDomain = normalized.startsWith('www.')
      ? normalized.slice(4)
      : normalized;
    const wwwDomain = this.normalizeDomain(`www.${rootDomain}`);

    return [
      { domain: rootDomain, routingMethod: rootRoutingMethod },
      { domain: wwwDomain, routingMethod: 'CNAME' as const },
    ];
  }

  async requestDomainChallenge(
    tenantId: string,
    rawDomain: string,
    routingMethod: 'CNAME' | 'APEX' = 'APEX',
  ) {
    const aliases = this.getCustomDomainAliases(rawDomain, routingMethod);
    const challenges = aliases.map((alias) =>
      this.createChallenge(alias.domain, alias.routingMethod),
    );

    try {
      await this.database.withTenantTransaction(tenantId, async (tx) => {
        for (const alias of [...aliases].sort((a, b) =>
          a.domain.localeCompare(b.domain),
        )) {
          await tx.query(
            'SELECT pg_advisory_xact_lock(hashtext($1))',
            [alias.domain],
          );
        }
        for (const [index, alias] of aliases.entries()) {
          const challenge = challenges[index];
          const existingResult = await tx.query<{
            id: string;
            tenantId: string;
            type: string;
            status: string;
          }>({
            text: `SELECT id, "tenantId", type, status FROM "TenantDomain"
              WHERE domain = $1`,
            values: [alias.domain],
          });
          const existing = existingResult.rows[0];
          if (existing && existing.type !== 'CUSTOM') {
            throw new ConflictException(
              'This hostname is reserved for an existing platform domain.',
            );
          }
          if (existing && existing.tenantId !== tenantId) {
            throw new ConflictException(
              'A domain or alias is already claimed by another tenant.',
            );
          }
          if (existing?.status === 'ACTIVE') {
            throw new ConflictException(
              'An active custom domain cannot have its challenge replaced.',
            );
          }

          if (existing) {
            await tx.query({
              text: `UPDATE "TenantDomain" SET
                  status = 'PENDING',
                  "isPrimaryOnActivation" = $2,
                  "verificationStatus" = 'PENDING_DNS',
                  "routingMethod" = $3,
                  "routingStatus" = 'PENDING',
                  "dnsTxtHost" = $4,
                  "dnsTxtToken" = $5,
                  "challengeExpiresAt" = $6,
                  "verifiedAt" = NULL,
                  "expiresAt" = NULL,
                  "sslStatus" = 'PENDING',
                  "updatedAt" = NOW()
                WHERE id = $1 AND "tenantId" = $7`,
              values: [
                existing.id,
                index === 0,
                alias.routingMethod,
                challenge.txtHost,
                challenge.txtValue,
                new Date(challenge.challengeExpiresAt),
                tenantId,
              ],
            });
          } else {
            await tx.query({
              text: `INSERT INTO "TenantDomain"
                  (id, "tenantId", domain, type, status, "isPrimaryOnActivation",
                   "verificationStatus", "routingMethod", "routingStatus",
                   "dnsTxtHost", "dnsTxtToken", "challengeExpiresAt",
                   "verifiedAt", "expiresAt", "sslStatus", "createdAt", "updatedAt")
                VALUES ($1, $2, $3, 'CUSTOM', 'PENDING', $4, 'PENDING_DNS',
                   $5, 'PENDING', $6, $7, $8, NULL, NULL, 'PENDING', NOW(), NOW())`,
              values: [
                randomUUID(),
                tenantId,
                alias.domain,
                index === 0,
                alias.routingMethod,
                challenge.txtHost,
                challenge.txtValue,
                new Date(challenge.challengeExpiresAt),
              ],
            });
          }
        }
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException(
          'A domain or alias is already registered.',
        );
      }
      throw error;
    }

    await Promise.all(
      aliases.map((alias) =>
        this.corsOriginService.invalidateDomainCache(alias.domain),
      ),
    );

    return {
      domains: aliases.map((alias) => alias.domain),
      challenges,
    };
  }

  createChallenge(rawDomain: string, routingMethod: 'CNAME' | 'APEX') {
    const domain = this.normalizeDomain(rawDomain);
    const now = new Date();
    const challengeExpiresAt = new Date(
      now.getTime() + DOMAIN_CHALLENGE_TTL_HOURS * 60 * 60 * 1000,
    );
    const txtValue = `wl-verify-${randomBytes(32).toString('hex')}`;
    const routingInstructions = this.getRoutingInstructions(domain, routingMethod);

    return {
      domain,
      txtHost: `_whitelabel-challenge.${domain}`,
      txtValue,
      challengeExpiresAt: challengeExpiresAt.toISOString(),
      routingInstructions,
      sslReadiness: 'PENDING',
    };
  }

  getRoutingInstructions(
    domain: string,
    routingMethod: 'CNAME' | 'APEX',
  ) {
    if (routingMethod === 'CNAME') {
      const target = this.customDomainCnameTarget;
      return {
        configured: Boolean(target),
        records: target ? [{ type: 'CNAME', name: domain, value: target }] : [],
        message: target
          ? 'Create this CNAME record with your DNS provider.'
          : 'The deployment DNS target is not configured. Set the appropriate CNAME target on the backend before provisioning DNS.',
      };
    }

    const records = [
      ...this.customDomainApexIpv4.map((value) => ({
        type: 'A',
        name: '@',
        value,
      })),
      ...this.customDomainApexIpv6.map((value) => ({
        type: 'AAAA',
        name: '@',
        value,
      })),
    ];
    return {
      configured: records.length > 0,
      records,
      message:
        records.length > 0
          ? 'Create the configured apex A/AAAA records. Do not use a fixed IP unless it is supplied by the deployment provider.'
          : 'The deployment provider has not configured apex A/AAAA targets. Set CUSTOM_DOMAIN_APEX_IPV4 and/or CUSTOM_DOMAIN_APEX_IPV6 before routing this apex domain.',
    };
  }

  async verifyDomainRecordOwnership(input: {
    domain: string;
    token: string;
    challengeExpiresAt: Date | null;
  }) {
    if (!input.challengeExpiresAt || input.challengeExpiresAt <= new Date()) {
      throw new BadRequestException('Domain verification token has expired.');
    }

    const txtHost = `_whitelabel-challenge.${input.domain}`;
    let records: string[][];
    try {
      records = await this.resolveTxtRecords(txtHost);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'DNS TXT lookup failed.';
      throw new BadRequestException(
        `DNS TXT lookup failed for ${txtHost}: ${message}`,
      );
    }

    const flattened = records.map((chunks) => chunks.join('').trim());
    if (!flattened.includes(input.token)) {
      throw new BadRequestException('DNS TXT verification token mismatch.');
    }

    const now = new Date();
    return {
      verified: true,
      domain: input.domain,
      verifiedAt: now.toISOString(),
      expiresAt: new Date(
        now.getTime() + DOMAIN_VERIFICATION_TTL_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString(),
      sslReadiness: 'PENDING',
    };
  }

  async checkRoutingAndSsl(
    domain: string,
    routingMethod: 'CNAME' | 'APEX',
  ) {
    const instructions = this.getRoutingInstructions(domain, routingMethod);
    if (!instructions.configured) {
      return {
        routingReady: false,
        routingMessage: instructions.message,
        sslReady: false,
        sslStatus: 'PENDING',
        sslMessage:
          'TLS verification is unavailable until routing configuration is set.',
      };
    }

    try {
      if (routingMethod === 'CNAME') {
        const target = this.customDomainCnameTarget;
        const records = await this.dnsRoutingResolver.resolveCname(domain);
        const routingReady = records.some(
          (record) => normalizeDnsTarget(record) === target,
        );
        if (!routingReady) {
          return {
            routingReady: false,
            routingMessage: `CNAME at ${domain} does not resolve to the configured target ${target}.`,
            sslReady: false,
            sslStatus: 'PENDING',
            sslMessage:
              'TLS verification is unavailable until routing is ready.',
          };
        }
      } else {
        const [ipv4, ipv6] = await Promise.all([
          this.dnsRoutingResolver.resolve4(domain).catch(() => []),
          this.dnsRoutingResolver.resolve6(domain).catch(() => []),
        ]);
        const actual = new Set([...ipv4, ...ipv6].map(normalizeDnsTarget));
        const expected = [
          ...this.customDomainApexIpv4,
          ...this.customDomainApexIpv6,
        ];
        const expectedSet = new Set(expected);
        const routingMatches =
          actual.size === expectedSet.size &&
          [...expectedSet].every((record) => actual.has(record));
        if (!routingMatches) {
          return {
            routingReady: false,
            routingMessage: `A/AAAA records for ${domain} do not match the configured deployment targets.`,
            sslReady: false,
            sslStatus: 'PENDING',
            sslMessage:
              'TLS verification is unavailable until routing is ready.',
          };
        }
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'DNS routing lookup failed.';
      return {
        routingReady: false,
        routingMessage: `DNS routing lookup failed for ${domain}: ${message}`,
        sslReady: false,
        sslStatus: 'PENDING',
        sslMessage: 'TLS verification is unavailable until routing is ready.',
      };
    }

    let sslReady = false;
    try {
      sslReady = await this.tlsCertificateChecker(domain);
    } catch {
      sslReady = false;
    }
    return {
      routingReady: true,
      routingMessage: `DNS routing for ${domain} matches the configured deployment target.`,
      sslReady,
      sslStatus: sslReady ? 'ACTIVE' : 'SSL_FAILED',
      sslMessage: sslReady
        ? 'A valid TLS certificate was verified.'
        : 'No valid TLS certificate could be verified for this hostname.',
    };
  }

  async verifyDomainOwnership(tenantId: string, rawDomain: string) {
    const domainName = this.normalizeDomain(rawDomain);
    const domain = await this.database.withTenantTransaction(
      tenantId,
      async (tx) => {
        const result = await tx.query<{
          id: string;
          domain: string;
          dnsTxtToken: string | null;
          challengeExpiresAt: Date | null;
        }>({
          text: `SELECT id, domain, "dnsTxtToken", "challengeExpiresAt"
            FROM "TenantDomain"
            WHERE "tenantId" = $1 AND domain = $2 AND type = 'CUSTOM'
              AND status = 'PENDING' AND "verificationStatus" <> 'VERIFIED'
            ORDER BY "updatedAt" DESC LIMIT 1`,
          values: [tenantId, domainName],
        });
        return result.rows[0] ?? null;
      },
    );
    if (!domain?.dnsTxtToken) {
      throw new NotFoundException(
        'No pending custom domain verification challenge found for this hostname.',
      );
    }

    const now = new Date();
    try {
      const verified = await this.verifyDomainRecordOwnership({
        domain: domain.domain,
        token: domain.dnsTxtToken,
        challengeExpiresAt: domain.challengeExpiresAt,
      });
      await this.database.withTenantTransaction(tenantId, async (tx) => {
        await tx.query({
          text: `UPDATE "TenantDomain" SET
              "verificationStatus" = 'VERIFIED', "verifiedAt" = $2,
              "expiresAt" = $3, "challengeExpiresAt" = NULL,
              "dnsTxtToken" = NULL, "lastCheckedAt" = $4,
              "routingStatus" = 'PENDING', "sslStatus" = 'PENDING',
              "updatedAt" = NOW()
            WHERE id = $1 AND "tenantId" = $5`,
          values: [
            domain.id,
            new Date(verified.verifiedAt),
            new Date(verified.expiresAt),
            now,
            tenantId,
          ],
        });
        await tx.query({
          text: `INSERT INTO "DomainVerificationHistory"
              (id, "tenantId", "domainId", status, message, "checkedAt")
            VALUES ($1, $2, $3, 'VERIFIED', $4, NOW())`,
          values: [
            randomUUID(),
            tenantId,
            domain.id,
            `TXT ownership verified for ${domain.domain}; routing and SSL remain pending.`,
          ],
        });
      });

      return verified;
    } catch (error) {
      const verificationStatus =
        domain.challengeExpiresAt && domain.challengeExpiresAt <= now
          ? 'VERIFICATION_EXPIRED'
          : 'DNS_FAILED';
      await this.database.withTenantTransaction(tenantId, async (tx) => {
        await tx.query({
          text: `UPDATE "TenantDomain" SET
              "verificationStatus" = $2, "lastCheckedAt" = $3,
              "updatedAt" = NOW()
            WHERE id = $1 AND "tenantId" = $4`,
          values: [domain.id, verificationStatus, now, tenantId],
        });
        await tx.query({
          text: `INSERT INTO "DomainVerificationHistory"
              (id, "tenantId", "domainId", status, message, "checkedAt")
            VALUES ($1, $2, $3, $4, $5, NOW())`,
          values: [
            randomUUID(),
            tenantId,
            domain.id,
            verificationStatus,
            error instanceof Error ? error.message : 'DNS verification failed.',
          ],
        });
      });
      throw error;
    }
  }
}

function normalizeHostname(rawHostname: string): string {
  const hostname = rawHostname.trim().toLowerCase().replace(/\.$/, '');
  const labels = hostname.split('.');
  if (
    !hostname ||
    hostname.length > 253 ||
    labels.length < 2 ||
    !labels.every((label) =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label),
    )
  ) {
    throw new BadRequestException('Invalid domain hostname.');
  }
  return hostname;
}

function normalizeDnsTarget(rawTarget: string): string {
  return rawTarget.trim().toLowerCase().replace(/\.$/, '');
}

function parseConfiguredDnsValues(rawValues: string): string[] {
  return rawValues
    .split(',')
    .map((value) => normalizeDnsTarget(value))
    .filter(Boolean);
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

async function verifyPublicTlsCertificate(hostname: string): Promise<boolean> {
  const resolved = await lookup(hostname, { all: true, verbatim: true });
  const publicAddresses = resolved.filter((entry) => isPublicIp(entry.address));
  if (
    publicAddresses.length === 0 ||
    publicAddresses.length !== resolved.length
  ) {
    return false;
  }

  for (const entry of publicAddresses) {
    const valid = await new Promise<boolean>((resolve) => {
      const socket = connectTls({
        host: entry.address,
        port: 443,
        servername: hostname,
        rejectUnauthorized: true,
        timeout: 5000,
      });
      let settled = false;
      const finish = (result: boolean) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(result);
      };
      socket.once('secureConnect', () => finish(socket.authorized));
      socket.once('error', () => finish(false));
      socket.once('timeout', () => finish(false));
    });
    if (valid) return true;
  }
  return false;
}

function isPublicIp(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    const parts = address.split('.').map(Number);
    if (parts.length !== 4 || parts.some((part) => part < 0 || part > 255)) {
      return false;
    }
    const [first, second] = parts;
    return !(
      first === 0 ||
      first === 10 ||
      first === 127 ||
      (first === 100 && second >= 64 && second <= 127) ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && (second === 0 || second === 168)) ||
      (first === 198 && (second === 18 || second === 19)) ||
      (first === 203 && second === 0) ||
      first >= 224
    );
  }
  if (family === 6) {
    if (address.includes('%') || address.toLowerCase().startsWith('::ffff:')) {
      return false;
    }
    const firstSegment = Number.parseInt(address.split(':')[0] || '0', 16);
    return firstSegment >= 0x2000 && firstSegment <= 0x3fff;
  }
  return false;
}
