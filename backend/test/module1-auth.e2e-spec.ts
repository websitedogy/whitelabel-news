import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.config.js';

describe('Native authentication routes (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('fails closed on protected routes without an access token', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/auth/session-context')
      .expect(401);
  });

  it('rejects malformed login and refresh requests without creating a session', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/password-login')
      .send({ email: 'not-an-email', password: 'short' })
      .expect(400);

    await request(app.getHttpServer()).post('/api/v1/auth/refresh').expect(401);
  });
});
