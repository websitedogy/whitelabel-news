import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from './audit.service.js';
import { AuthService } from './auth.service.js';
import { InvitationClaimService } from './invitation-claim.service.js';
import { PermissionService } from './permission.service.js';
import { DatabaseService } from '../database/database.service.js';
import { ResendService } from '../email/resend.service.js';
import {
  createAccessToken,
  createEmailCode,
  createRefreshToken,
  hashEmailCode,
  hashPassword,
  hashRefreshToken,
  safeEqualHex,
  verifyAccessToken,
  verifyPassword,
} from './native-auth-crypto.js';

describe('Native authentication security', () => {
  it('hashes passwords with unique salts and verifies only the matching password', async () => {
    const firstHash = await hashPassword('StrongPassword123!');
    const secondHash = await hashPassword('StrongPassword123!');

    expect(firstHash).not.toBe(secondHash);
    await expect(verifyPassword('StrongPassword123!', firstHash)).resolves.toBe(
      true,
    );
    await expect(verifyPassword('WrongPassword123!', firstHash)).resolves.toBe(
      false,
    );
    await expect(verifyPassword('StrongPassword123!', 'invalid')).resolves.toBe(
      false,
    );
  });

  it('signs short-lived access tokens and rejects tampering and expiration', () => {
    const token = createAccessToken(
      'user_1',
      'session_1',
      'test-secret',
      1_000,
    );

    expect(verifyAccessToken(token, 'test-secret', 1_000)).toMatchObject({
      sub: 'user_1',
      sid: 'session_1',
    });
    expect(verifyAccessToken(`${token}x`, 'test-secret', 1_000)).toBeNull();
    expect(verifyAccessToken(token, 'wrong-secret', 1_000)).toBeNull();
    expect(verifyAccessToken(token, 'test-secret', 602_000)).toBeNull();
  });

  it('generates opaque refresh tokens and verifies email-code hashes safely', () => {
    const token = createRefreshToken();
    expect(token).not.toBe(createRefreshToken());
    expect(hashRefreshToken(token)).toHaveLength(64);

    const code = createEmailCode();
    expect(code).toMatch(/^\d{6}$/);
    const hash = hashEmailCode('user_1', 'EMAIL_VERIFICATION', code, 'secret');
    expect(
      safeEqualHex(
        hash,
        hashEmailCode('user_1', 'EMAIL_VERIFICATION', code, 'secret'),
      ),
    ).toBe(true);
    expect(
      safeEqualHex(
        hash,
        hashEmailCode('user_2', 'EMAIL_VERIFICATION', code, 'secret'),
      ),
    ).toBe(false);
    expect(safeEqualHex(hash, 'malformed')).toBe(false);
  });

  it('requires a valid verification code even for an already-verified account', async () => {
    const user = {
      id: 'user_1',
      email: 'user@example.com',
      status: 'ACTIVE',
      deletedAt: null,
      emailVerified: true,
    };
    const query = vi.fn(async ({ text }: { text: string }) => ({
      rows: text.includes('FROM "User"') ? [user] : [],
      rowCount: text.includes('FROM "User"') ? 1 : 0,
    }));
    const database = { query } as unknown as DatabaseService;
    const auth = new AuthService(
      database,
      new ConfigService({ AUTH_TOKEN_SECRET: 'test-secret' }),
      {} as ResendService,
      {} as InvitationClaimService,
      {} as PermissionService,
      {} as AuditService,
    );

    await expect(
      auth.verifyEmail(
        { email: user.email, code: '123456' },
        { header: () => undefined } as never,
        { cookie: vi.fn() } as never,
      ),
    ).rejects.toThrow(UnauthorizedException);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0].text).toContain('FROM "AuthToken"');
  });

  it('counts failed email-code attempts and excludes locked codes from future checks', async () => {
    const secret = 'test-secret';
    const user = {
      id: 'user_1',
      email: 'user@example.com',
      status: 'ACTIVE',
      deletedAt: null,
      emailVerified: false,
    };
    const query = vi.fn(async ({ text }: { text: string }) => {
      if (text.includes('FROM "User"')) {
        return { rows: [user], rowCount: 1 };
      }
      if (text.includes('FROM "AuthToken"')) {
        return {
          rows: [{
            id: 'auth-token-1',
            tokenHash: hashEmailCode(
              'user_1',
              'EMAIL_VERIFICATION',
              '123456',
              secret,
            ),
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 1 };
    });
    const database = { query } as unknown as DatabaseService;
    const auth = new AuthService(
      database,
      new ConfigService({ AUTH_TOKEN_SECRET: secret }),
      {} as ResendService,
      {} as InvitationClaimService,
      {} as PermissionService,
      {} as AuditService,
    );

    await expect(
      auth.verifyEmail(
        { email: 'user@example.com', code: '654321' },
        { header: () => undefined } as never,
        { cookie: vi.fn() } as never,
      ),
    ).rejects.toThrow(UnauthorizedException);
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[1][0].text).toContain('"attemptCount" < 5');
    expect(query.mock.calls[2][0].text).toContain('"attemptCount" = "attemptCount" + 1');
    expect(query.mock.calls[2][0].values).toEqual(['auth-token-1']);
  });
});
