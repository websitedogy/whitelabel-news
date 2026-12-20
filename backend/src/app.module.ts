import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { SentryModule } from '@sentry/nestjs/setup';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './database/database.module.js';
import { RedisModule } from './redis/redis.module.js';
import { QueuesModule } from './queues/queues.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AuthGuard } from './auth/auth.guard.js';
import { TenantMiddleware } from './auth/tenant.middleware.js';
import { SearchModule } from './search/search.module.js';
import { StorageModule } from './storage/storage.module.js';
import { BillingModule } from './billing/billing.module.js';
import { EmailModule } from './email/email.module.js';
import { LoggingModule } from './logging/logging.module.js';
import { HealthModule } from './health/health.module.js';
import { SafeExceptionFilter } from './common/safe-exception.filter.js';
import { SuperAdminModule } from './super-admin/super-admin.module.js';
import { TenantAdminModule } from './tenant-admin/tenant-admin.module.js';
import { EditorModule } from './editor/editor.module.js';
import { PlanManagementModule } from './plans/plans.module.js';
import { SubscriptionModule } from './subscriptions/subscriptions.module.js';
import { DomainManagementModule } from './domains/domains.module.js';
import { PlatformSettingsModule } from './platform-settings/platform-settings.module.js';
import { PublicSiteModule } from './public-site/public-site.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    SentryModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 100,
      },
    ]),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        connection: {
          host: configService.get<string>('REDIS_HOST') ?? 'localhost',
          port: Number(configService.get<string>('REDIS_PORT') ?? 6379),
          password: configService.get<string>('REDIS_PASSWORD') || undefined,
          lazyConnect: true,
          maxRetriesPerRequest: null,
        },
      }),
    }),
    LoggingModule,
    DatabaseModule,
    RedisModule,
    QueuesModule,
    AuthModule,
    SearchModule,
    StorageModule,
    BillingModule,
    EmailModule,
    HealthModule,
    SuperAdminModule,
    TenantAdminModule,
    EditorModule,
    PlanManagementModule,
    SubscriptionModule,
    DomainManagementModule,
    PlatformSettingsModule,
    PublicSiteModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_FILTER,
      useClass: SafeExceptionFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(TenantMiddleware).forRoutes('*');
  }
}
