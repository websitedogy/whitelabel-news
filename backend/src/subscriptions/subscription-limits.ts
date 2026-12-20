import { ForbiddenException } from '@nestjs/common';
import type { PoolClient } from 'pg';

type SubscriptionCapacity = {
  effectiveMaxEditors: number;
  effectiveMaxArticles: number | null;
};

async function lockUsableSubscription(
  tx: PoolClient,
  tenantId: string,
): Promise<SubscriptionCapacity> {
  const result = await tx.query<SubscriptionCapacity>({
    text: `SELECT "effectiveMaxEditors", "effectiveMaxArticles"
      FROM "TenantSubscription"
      WHERE "tenantId" = $1
        AND (
          (status IN ('ACTIVE', 'TRIAL') AND "currentPeriodEnd" > NOW())
          OR (status = 'PAST_DUE' AND "gracePeriodEndsAt" > NOW())
        )
      ORDER BY "createdAt" DESC
      LIMIT 1
      FOR UPDATE`,
    values: [tenantId],
  });
  const subscription = result.rows[0];
  if (!subscription) {
    throw new ForbiddenException(
      'An active subscription or payment grace period is required.',
    );
  }
  return subscription;
}

export async function assertCanCreateArticle(
  tx: PoolClient,
  tenantId: string,
): Promise<void> {
  const subscription = await lockUsableSubscription(tx, tenantId);
  if (subscription.effectiveMaxArticles === null) {
    return;
  }

  const result = await tx.query<{ count: number }>({
    text: `SELECT COUNT(*)::int AS count
      FROM "Article" WHERE "tenantId" = $1`,
    values: [tenantId],
  });
  if ((result.rows[0]?.count ?? 0) >= subscription.effectiveMaxArticles) {
    throw new ForbiddenException(
      'The article limit for this subscription has been reached.',
    );
  }
}

export async function assertCanInviteEditor(
  tx: PoolClient,
  tenantId: string,
): Promise<void> {
  const subscription = await lockUsableSubscription(tx, tenantId);
  const result = await tx.query<{ count: number }>({
    text: `SELECT COUNT(*)::int AS count
      FROM (
        SELECT lower(u.email) AS email
        FROM "TenantMembership" m
        JOIN "User" u ON u.id = m."userId"
        WHERE m."tenantId" = $1 AND m.role = 'EDITOR'
          AND m.status IN ('ACTIVE', 'INVITED')
        UNION
        SELECT lower(i.email) AS email
        FROM "Invitation" i
        WHERE i."tenantId" = $1 AND i.role = 'EDITOR'
          AND i.status = 'PENDING'
      ) editor_seats`,
    values: [tenantId],
  });
  if ((result.rows[0]?.count ?? 0) >= subscription.effectiveMaxEditors) {
    throw new ForbiddenException(
      'The editor limit for this subscription has been reached.',
    );
  }
}
