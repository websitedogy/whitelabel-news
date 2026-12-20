import {
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
} from '../src/auth/native-auth-crypto.js';
import type { DatabaseService } from '../src/database/database.service.js';

export const TEST_AUTH_SECRET = 'native-auth-e2e-secret-for-tests';

export async function createTestAuthToken(
  database: DatabaseService,
  userId: string,
  sessionLabel: string,
): Promise<string> {
  const refreshToken = createRefreshToken();
  const sessionId = `test-session-${sessionLabel}`.slice(0, 64);
  await database.query({
    text: `INSERT INTO "AuthSession"
      ("id", "userId", "refreshHash", "expiresAt")
      VALUES ($1, $2, $3, $4)`,
    values: [
      sessionId,
      userId,
      hashRefreshToken(refreshToken),
      new Date(Date.now() + 60 * 60 * 1000),
    ],
  });
  return createAccessToken(userId, sessionId, TEST_AUTH_SECRET);
}
