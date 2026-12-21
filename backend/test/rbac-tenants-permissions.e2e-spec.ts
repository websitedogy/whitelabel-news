import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { createTestAuthToken, TEST_AUTH_SECRET } from './native-auth.helper.js';
import { configureApp } from '../src/bootstrap.config.js';
import { DatabaseService } from '../src/database/database.service.js';
import { ResendService } from '../src/email/resend.service.js';
import { RedisService } from '../src/redis/redis.service.js';

function extractCookiePair(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  if (!raw) {
    return '';
  }
  const first = Array.isArray(raw) ? raw[0] : raw;
  return first ? first.split(';')[0] : '';
}

describe('RBAC, Tenant Admin, Editor Permissions & Redirection (e2e)', () => {
  let app: NestExpressApplication;
  let database: DatabaseService;
  let redis: RedisService;
  let appPool: Pool;
  const previousAuthSecret = process.env.AUTH_ACCESS_TOKEN_SECRET;

  const suffix = Date.now().toString();

  const superAdminEmail = `sa.${suffix}@platform.example`;
  const adminAEmail = `adma.${suffix}@tenant-a.example`;
  const adminBEmail = `admb.${suffix}@tenant-b.example`;
  const editorAEmail = `editora.${suffix}@tenant-a.example`;
  const unprovEmail = `unprov.${suffix}@example.com`;
  const multiEmail = `multi.${suffix}@example.com`;

  let superAdminId = '';
  let adminAId = '';
  let adminBId = '';
  let unprovId = '';
  let multiId = '';
  let superAdminToken = '';
  let adminAToken = '';
  let adminBToken = '';
  let editorAToken = '';
  let unprovisionedToken = '';
  let multiToken = '';

  let tenantAId = '';
  let tenantBId = '';
  let editorMembershipId = '';
  const testPlanId = `rbac-plan-${suffix}`;

  beforeAll(async () => {
    process.env.AUTH_ACCESS_TOKEN_SECRET = TEST_AUTH_SECRET;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ResendService)
      .useValue({
        client: {
          emails: {
            send: async () => ({ data: { id: 'e2e-email' }, error: null }),
          },
        },
        defaultFrom: 'e2e@example.test',
      })
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({
      rawBody: true,
    });
    configureApp(app);
    await app.init();

    database = app.get(DatabaseService);
    redis = app.get(RedisService);

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error(
        'DATABASE_URL must be configured for tenant RBAC E2E tests.',
      );
    }
    appPool = new Pool({ connectionString: databaseUrl, max: 1 });

    await database.query({
      text: `INSERT INTO "Plan"
        (id, name, slug, "monthlyPrice", "annualPrice", currency,
         "maxEditors", "maxStorageMb", "maxArticles", "customDomainSupport",
         "mediaUploadLimitMb", features, status, "isDefault", "createdAt", "updatedAt")
        VALUES ($1, 'E2E Plan', $2, 0, 0, 'INR', 10, 1024, 100,
          TRUE, 25, ARRAY[]::TEXT[], 'ACTIVE', TRUE, NOW(), NOW())`,
      values: [testPlanId, testPlanId],
    });

    // Seed baseline platform users directly
    const insertUser = async (
      email: string,
      name: string,
      platformRole: 'NONE' | 'PLATFORM_SUPER_ADMIN' = 'NONE',
    ) => {
      const id = randomUUID();
      const res = await database.query<{ id: string }>({
        text: `INSERT INTO "User"
            (id, email, name, "emailVerified", "platformRole", status, "createdAt", "updatedAt")
          VALUES ($1, $2, $3, true, $4, 'ACTIVE', NOW(), NOW())
          RETURNING id`,
        values: [id, email, name, platformRole],
      });
      return res.rows[0];
    };

    const [sa, admA, admB, unprov, multi] = await Promise.all([
      insertUser(
        superAdminEmail,
        'Platform Super Admin',
        'PLATFORM_SUPER_ADMIN',
      ),
      insertUser(adminAEmail, 'Tenant A Admin'),
      insertUser(adminBEmail, 'Tenant B Admin'),
      insertUser(unprovEmail, 'Unprovisioned User'),
      insertUser(multiEmail, 'Multi Workspace User'),
    ]);

    superAdminId = sa.id;
    adminAId = admA.id;
    adminBId = admB.id;
    unprovId = unprov.id;
    multiId = multi.id;
    [
      superAdminToken,
      adminAToken,
      adminBToken,
      unprovisionedToken,
      multiToken,
    ] = await Promise.all([
      createTestAuthToken(database, superAdminId, `rbac-sa-${suffix}`),
      createTestAuthToken(database, adminAId, `rbac-admin-a-${suffix}`),
      createTestAuthToken(database, adminBId, `rbac-admin-b-${suffix}`),
      createTestAuthToken(database, unprovId, `rbac-unprovisioned-${suffix}`),
      createTestAuthToken(database, multiId, `rbac-multi-${suffix}`),
    ]);
  });

  afterAll(async () => {
    const userIds = [
      superAdminId,
      adminAId,
      adminBId,
      unprovId,
      multiId,
    ].filter(Boolean);
    if (userIds.length > 0) {
      await database.query({
        text: 'DELETE FROM "User" WHERE id = ANY($1::text[])',
        values: [userIds],
      });
    }
    await database.query({
      text: 'DELETE FROM "User" WHERE email = $1',
      values: [editorAEmail],
    });

    const tenantIds = [tenantAId, tenantBId].filter(Boolean);
    if (tenantIds.length > 0) {
      await database.query({
        text: 'DELETE FROM "Tenant" WHERE id = ANY($1::text[])',
        values: [tenantIds],
      });
    }
    await database.query({
      text: 'DELETE FROM "Plan" WHERE id = $1',
      values: [testPlanId],
    });

    await appPool.end();
    await app.close();
    process.env.AUTH_ACCESS_TOKEN_SECRET = previousAuthSecret;
  });

  it('1 & 16. Enforces 401/403 on unauthorized calls, Super Admin login redirect, and Tenant + Admin provisioning', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/super-admin/tenants')
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/super-admin/tenants')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(403);

    const saSession = await request(app.getHttpServer())
      .get('/api/v1/auth/session-context')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    expect(saSession.body.dashboardType).toBe('PLATFORM_SUPER_ADMIN');
    expect(saSession.body.redirectTo).toBe('/super-admin/dashboard');

    // Create Tenant A & invite Tenant A Admin
    const createARes = await request(app.getHttpServer())
      .post('/api/v1/super-admin/tenants')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Alpha News ${suffix}`,
        slug: `alpha-${suffix}`,
        organizationName: 'Alpha Media Corp',
        customDomain: `alpha-${suffix}.example`,
        contactEmail: `ops@alpha-${suffix}.example`,
        adminName: 'Tenant A Admin',
        adminEmail: adminAEmail,
        adminPassword: 'TestTenantAdminPass1!',
      })
      .expect(201);
    tenantAId = createARes.body.tenant.id;

    // Create Tenant B & invite Tenant B Admin
    const createBRes = await request(app.getHttpServer())
      .post('/api/v1/super-admin/tenants')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Beta News ${suffix}`,
        slug: `beta-${suffix}`,
        organizationName: 'Beta Media Corp',
        customDomain: `beta-${suffix}.example`,
        contactEmail: `ops@beta-${suffix}.example`,
        adminName: 'Tenant B Admin',
        adminEmail: adminBEmail,
        adminPassword: 'TestTenantAdminPass1!',
      })
      .expect(201);
    tenantBId = createBRes.body.tenant.id;
    await database.query({
      text: `UPDATE "Tenant" SET status = 'ACTIVE' WHERE id = $1`,
      values: [tenantAId],
    });
    await database.query({
      text: `UPDATE "Tenant" SET status = 'ACTIVE' WHERE id = $1`,
      values: [tenantBId],
    });

    // Give Multi Workspace User access to BOTH Tenant A and Tenant B
    await database.withTenantTransaction(tenantAId, (tx) =>
      tx.query({
        text: `INSERT INTO "TenantMembership"
            (id, "tenantId", "userId", role, status, "acceptedAt", "createdAt", "updatedAt")
          VALUES ($1, $2, $3, 'ADMIN', 'ACTIVE', NOW(), NOW(), NOW())`,
        values: [randomUUID(), tenantAId, multiId],
      }),
    );
    await database.withTenantTransaction(tenantBId, (tx) =>
      tx.query({
        text: `INSERT INTO "TenantMembership"
            (id, "tenantId", "userId", role, status, "acceptedAt", "createdAt", "updatedAt")
          VALUES ($1, $2, $3, 'EDITOR', 'ACTIVE', NOW(), NOW(), NOW())`,
        values: [randomUUID(), tenantBId, multiId],
      }),
    );
  });

  it('2, 4, 5 & 12. Resolves Tenant Admin redirect, denies unprovisioned users, validates multi-tenant selection, and blocks Tenant Admin from Super Admin APIs', async () => {
    // 4. Unprovisioned user -> /access-denied & 403 on protected tenant/admin APIs
    const unprovRes = await request(app.getHttpServer())
      .get('/api/v1/auth/session-context')
      .set('Authorization', `Bearer ${unprovisionedToken}`)
      .expect(200);
    expect(unprovRes.body.dashboardType).toBe('UNPROVISIONED');
    expect(unprovRes.body.redirectTo).toBe('/access-denied');

    await request(app.getHttpServer())
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${unprovisionedToken}`)
      .expect(403);

    // 2. Tenant A Admin verifies/claims invitation via session-context -> /admin/dashboard + signed HttpOnly cookie
    const admASession = await request(app.getHttpServer())
      .get('/api/v1/auth/session-context')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    expect(admASession.body.dashboardType).toBe('TENANT_ADMIN');
    expect(admASession.body.redirectTo).toBe('/admin/dashboard');
    const admACookie = extractCookiePair(admASession);
    expect(admACookie).toContain('wl_tenant_ctx=');

    // 12. Tenant Admin cannot call Super Admin endpoints
    await request(app.getHttpServer())
      .post('/api/v1/super-admin/tenants')
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('Cookie', admACookie)
      .send({
        name: 'Rogue',
        slug: `rogue-${suffix}`,
        organizationName: 'Rogue',
        primaryDomain: 'rogue.example',
        contactEmail: 'r@example.com',
        adminEmail: 'x@example.com',
        adminFullName: 'X',
      })
      .expect(403);

    // 5. Multiple active tenant memberships -> /select-tenant, then POST /auth/select-tenant validates DB membership
    const multiSession = await request(app.getHttpServer())
      .get('/api/v1/auth/session-context')
      .set('Authorization', `Bearer ${multiToken}`)
      .expect(200);
    expect(multiSession.body.dashboardType).toBe('SELECT_TENANT');
    expect(multiSession.body.redirectTo).toBe('/select-tenant');
    expect(multiSession.body.availableTenants).toHaveLength(2);

    // Spoofed/non-member tenant selection must be rejected 403
    await request(app.getHttpServer())
      .post('/api/v1/auth/select-tenant')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ tenantId: tenantBId })
      .expect(403);

    // Multi user selecting Tenant B gets EDITOR redirect & cookie
    const selB = await request(app.getHttpServer())
      .post('/api/v1/auth/select-tenant')
      .set('Authorization', `Bearer ${multiToken}`)
      .send({ tenantId: tenantBId })
      .expect(200);
    expect(selB.body.redirectTo).toBe('/editor/dashboard');
    expect(extractCookiePair(selB)).toContain('wl_tenant_ctx=');
  });

  it('6, 7, 8, 9, 10, 11, 13 & 14. Covers Editor invitation, granular permissions, immediate cache invalidation, privilege escalation prevention, suspension, and cross-tenant isolation', async () => {
    const admASession = await request(app.getHttpServer())
      .get('/api/v1/auth/session-context')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    const admACookie = extractCookiePair(admASession);

    const admBSession = await request(app.getHttpServer())
      .get('/api/v1/auth/session-context')
      .set('Authorization', `Bearer ${adminBToken}`)
      .expect(200);
    const admBCookie = extractCookiePair(admBSession);

    // Tenant Admin cannot grant disallowed / platform permissions
    await request(app.getHttpServer())
      .post('/api/v1/admin/editors')
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('Cookie', admACookie)
      .send({
        fullName: 'Bad Perm Editor',
        email: editorAEmail,
        permissions: ['articles.view', 'platform.super_admin'],
      })
      .expect(400);

    // 6. Tenant Admin creates Editor A with limited permissions (view, create, edit_own)
    const createEditorRes = await request(app.getHttpServer())
      .post('/api/v1/admin/editors')
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('Cookie', admACookie)
      .send({
        fullName: 'Editor Alpha',
        email: editorAEmail,
        mobileNumber: '+91 9999900001',
        permissions: ['articles.view', 'articles.create', 'articles.edit_own'],
      })
      .expect(201);

    expect(createEditorRes.body.status).toBe('INVITED');

    // Duplicate invitation for same email inside same tenant rejected (409)
    await request(app.getHttpServer())
      .post('/api/v1/admin/editors')
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('Cookie', admACookie)
      .send({
        fullName: 'Editor Alpha Dup',
        email: editorAEmail,
        permissions: ['articles.view'],
      })
      .expect(409);

    // 11. Tenant Admin B cannot see Tenant A's editor or mutate it (isolated by tenant)
    const tenantBEditors = await request(app.getHttpServer())
      .get('/api/v1/admin/editors')
      .set('Authorization', `Bearer ${adminBToken}`)
      .set('Cookie', admBCookie)
      .expect(200);
    expect(
      (tenantBEditors.body as Array<{ email: string }>).some(
        (e) => e.email === editorAEmail,
      ),
    ).toBe(false);

    await request(app.getHttpServer())
      .put(`/api/v1/admin/editors/${createEditorRes.body.id}/permissions`)
      .set('Authorization', `Bearer ${adminBToken}`)
      .set('Cookie', admBCookie)
      .send({ permissions: ['articles.publish'] })
      .expect(404);

    // Spoofing x-tenant-id header rejected 403
    await request(app.getHttpServer())
      .get('/api/v1/admin/editors')
      .set('Authorization', `Bearer ${adminBToken}`)
      .set('Cookie', admBCookie)
      .set('x-tenant-id', tenantAId)
      .expect(403);

    // 7. Verified Editor A signs in and claims the invitation via session-context.
    const editorUserRes = await database.query<{ id: string }>({
      text: `INSERT INTO "User"
          (id, email, name, "emailVerified", status, "createdAt", "updatedAt")
        VALUES ($1, $2, 'Editor Alpha', true, 'ACTIVE', NOW(), NOW())
        RETURNING id`,
      values: [randomUUID(), editorAEmail],
    });
    const editorUser = editorUserRes.rows[0];
    editorAToken = await createTestAuthToken(
      database,
      editorUser.id,
      `rbac-editor-a-${suffix}`,
    );

    const edSession = await request(app.getHttpServer())
      .get('/api/v1/auth/session-context')
      .set('Authorization', `Bearer ${editorAToken}`)
      .expect(200);

    expect(edSession.body.dashboardType).toBe('TENANT_EDITOR');
    expect(edSession.body.redirectTo).toBe('/editor/dashboard');
    expect(edSession.body.permissions).toEqual([
      'articles.create',
      'articles.edit_own',
      'articles.view',
    ]);
    const edCookie = extractCookiePair(edSession);

    const edCtx = await request(app.getHttpServer())
      .get('/api/v1/editor/context')
      .set('Authorization', `Bearer ${editorAToken}`)
      .set('Cookie', edCookie)
      .expect(200);
    editorMembershipId = edCtx.body.membershipId;
    expect(edCtx.body.permissions).toEqual([
      'articles.create',
      'articles.edit_own',
      'articles.view',
    ]);

    // 9. Editor A CAN create draft article (`articles.create`)
    const draftRes = await request(app.getHttpServer())
      .post('/api/v1/editor/articles')
      .set('Authorization', `Bearer ${editorAToken}`)
      .set('Cookie', edCookie)
      .send({ title: 'Permitted Draft Article' })
      .expect(201);

    // Create another author's article in Tenant A to test edit_own vs edit_all
    const otherArticleRes = await database.withTenantTransaction(
      tenantAId,
      (tx) =>
        tx.query<{ id: string }>({
          text: `INSERT INTO "Article"
              (id, "tenantId", "authorId", slug, title, "createdAt", "updatedAt")
            VALUES ($1, $2, $3, $4, 'Admin Authored Article', NOW(), NOW())
            RETURNING id`,
          values: [randomUUID(), tenantAId, adminAId, `other-${suffix}`],
        }),
    );
    const otherArticle = otherArticleRes.rows[0];

    // Editor A CANNOT edit another author's article without `articles.edit_all` -> 403
    await request(app.getHttpServer())
      .patch(`/api/v1/editor/articles/${otherArticle.id}`)
      .set('Authorization', `Bearer ${editorAToken}`)
      .set('Cookie', edCookie)
      .send({ title: 'Tamper' })
      .expect(403);

    // Editor A CANNOT publish (`articles.publish` not assigned) or approve -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/editor/articles/${draftRes.body.id}/publish`)
      .set('Authorization', `Bearer ${editorAToken}`)
      .set('Cookie', edCookie)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/editor/articles/${draftRes.body.id}/approve`)
      .set('Authorization', `Bearer ${editorAToken}`)
      .set('Cookie', edCookie)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/editor/articles/${draftRes.body.id}/review`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('Cookie', admACookie)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/editor/articles/${draftRes.body.id}/approve`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('Cookie', admACookie)
      .expect(200);

    // 10. Editor A CANNOT grant permissions or access Tenant Admin endpoints -> 403
    await request(app.getHttpServer())
      .put(`/api/v1/admin/editors/${editorMembershipId}/permissions`)
      .set('Authorization', `Bearer ${editorAToken}`)
      .set('Cookie', edCookie)
      .send({ permissions: ['articles.publish'] })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/admin/editors')
      .set('Authorization', `Bearer ${editorAToken}`)
      .set('Cookie', edCookie)
      .send({ fullName: 'SelfCreated', email: `sc.${suffix}@example.com` })
      .expect(403);

    // 14. Granting `articles.publish` takes effect IMMEDIATELY (Redis cache invalidated!)
    await request(app.getHttpServer())
      .put(`/api/v1/admin/editors/${editorMembershipId}/permissions`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('Cookie', admACookie)
      .send({
        permissions: [
          'articles.view',
          'articles.create',
          'articles.edit_own',
          'articles.publish',
        ],
      })
      .expect(200);

    // Verify Redis key was purged & immediate publish succeeds
    expect(
      await redis.getForTenant(tenantAId, 'perms', editorMembershipId),
    ).toBeNull();

    const pubRes = await request(app.getHttpServer())
      .post(`/api/v1/editor/articles/${draftRes.body.id}/publish`)
      .set('Authorization', `Bearer ${editorAToken}`)
      .set('Cookie', edCookie)
      .expect(200);
    expect(pubRes.body.status).toBe('PUBLISHED');

    // 13. Suspending Editor A immediately blocks protected APIs & resolves to /access-denied
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/editors/${editorMembershipId}/status`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('Cookie', admACookie)
      .send({ action: 'SUSPEND' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/editor/context')
      .set('Authorization', `Bearer ${editorAToken}`)
      .set('Cookie', edCookie)
      .expect(403);

    const suspendedSession = await request(app.getHttpServer())
      .get('/api/v1/auth/session-context')
      .set('Authorization', `Bearer ${editorAToken}`)
      .expect(200);
    expect(suspendedSession.body.redirectTo).toBe('/access-denied');
  });

  it('15. PostgreSQL FORCE RLS blocks unscoped and cross-tenant queries on Permission, RoleTemplate, MembershipPermission, Invitation & AuditLog', async () => {
    const rlsMeta = await appPool.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      `SELECT relname, relrowsecurity, relforcerowsecurity
       FROM pg_class
       WHERE relname IN ('RoleTemplate', 'RoleTemplatePermission', 'MembershipPermission', 'Invitation', 'AuditLog')
       ORDER BY relname`,
    );

    expect(rlsMeta.rows).toEqual([
      { relname: 'AuditLog', relrowsecurity: true, relforcerowsecurity: true },
      {
        relname: 'Invitation',
        relrowsecurity: true,
        relforcerowsecurity: true,
      },
      {
        relname: 'MembershipPermission',
        relrowsecurity: true,
        relforcerowsecurity: true,
      },
      {
        relname: 'RoleTemplate',
        relrowsecurity: true,
        relforcerowsecurity: true,
      },
      {
        relname: 'RoleTemplatePermission',
        relrowsecurity: true,
        relforcerowsecurity: true,
      },
    ]);

    // Unscoped query outside withTenantTransaction returns 0 rows
    const unscopedPerms = await database.query({
      text: `SELECT id FROM "MembershipPermission" WHERE "tenantId" = ANY($1::text[])`,
      values: [[tenantAId, tenantBId]],
    });
    expect(unscopedPerms.rows).toHaveLength(0);

    // Tenant B transaction cannot read Tenant A RoleTemplates or MembershipPermissions
    await database.withTenantTransaction(tenantBId, async (tx) => {
      const leakedTemplates = await tx.query<{ id: string }>({
        text: `SELECT "id" FROM "RoleTemplate" WHERE "tenantId" = $1`,
        values: [tenantAId],
      });
      expect(leakedTemplates.rows).toHaveLength(0);

      const leakedPerms = await tx.query<{ id: string }>({
        text: `SELECT "id" FROM "MembershipPermission" WHERE "tenantId" = $1`,
        values: [tenantAId],
      });
      expect(leakedPerms.rows).toHaveLength(0);
    });
  });
});
