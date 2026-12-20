import { Injectable, Optional } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { RazorpayService } from '../billing/razorpay.service.js';
import { ResendService } from '../email/resend.service.js';
import { R2Service } from '../storage/r2.service.js';
import { HealthService } from './health.service.js';

export type IntegrationState = 'UP' | 'DOWN' | 'CONFIGURED' | 'UNCONFIGURED';

export interface IntegrationHealthItem {
  name: string;
  category: 'CORE' | 'EXTERNAL';
  status: IntegrationState;
  lastCheckedAt: string;
  errorSummary: string | null;
}

@Injectable()
export class SystemHealthService {
  constructor(
    private readonly healthService: HealthService,
    private readonly configService: ConfigService,
    private readonly r2Service: R2Service,
    private readonly razorpayService: RazorpayService,
    private readonly resendService: ResendService,
    @Optional() @InjectQueue('default') private readonly defaultQueue?: Queue,
  ) {}

  async getFullSystemHealth() {
    const checkedAt = new Date().toISOString();
    const readiness = await this.healthService.checkReadiness();

    let queueMetrics: {
      available: boolean;
      workerCount: number;
      counts: Record<string, number>;
      error: string | null;
    } = {
      available: false,
      workerCount: 0,
      counts: {},
      error: 'Queue inspector unavailable',
    };

    if (this.defaultQueue) {
      try {
        const [counts, workers] = await Promise.all([
          this.defaultQueue.getJobCounts(
            'waiting',
            'active',
            'completed',
            'failed',
            'delayed',
          ),
          this.defaultQueue.getWorkers(),
        ]);
        queueMetrics = {
          available: true,
          workerCount: workers.length,
          counts,
          error: null,
        };
      } catch (err) {
        queueMetrics = {
          available: false,
          workerCount: 0,
          counts: {},
          error: err instanceof Error ? err.message : 'Queue inspection failed',
        };
      }
    }

    const r2Ready = Boolean(this.r2Service.client && this.r2Service.bucketName);
    const razorpayReady = Boolean(this.razorpayService.client);
    const nativeAuthReady = Boolean(
      this.configService.get<string>('AUTH_ACCESS_TOKEN_SECRET') &&
      this.configService.get<string>('AUTH_TOKEN_SECRET'),
    );
    const resendReady = Boolean(this.resendService.client);
    const sentryReady = Boolean(this.configService.get<string>('SENTRY_DSN'));
    const axiomReady = Boolean(
      this.configService.get<string>('AXIOM_TOKEN') &&
      this.configService.get<string>('AXIOM_DATASET'),
    );

    const services: IntegrationHealthItem[] = [
      {
        name: 'PostgreSQL',
        category: 'CORE',
        status: readiness.checks.postgres === 'up' ? 'UP' : 'DOWN',
        lastCheckedAt: checkedAt,
        errorSummary:
          readiness.checks.postgres === 'up'
            ? null
            : 'Database readiness probe failed.',
      },
      {
        name: 'Redis',
        category: 'CORE',
        status: readiness.checks.redis === 'up' ? 'UP' : 'DOWN',
        lastCheckedAt: checkedAt,
        errorSummary:
          readiness.checks.redis === 'up' ? null : 'Redis ping check failed.',
      },
      {
        name: 'Meilisearch',
        category: 'CORE',
        status: readiness.checks.meilisearch === 'up' ? 'UP' : 'DOWN',
        lastCheckedAt: checkedAt,
        errorSummary:
          readiness.checks.meilisearch === 'up'
            ? null
            : 'Meilisearch health check failed.',
      },
      {
        name: 'Cloudflare R2',
        category: 'EXTERNAL',
        status: r2Ready ? 'CONFIGURED' : 'UNCONFIGURED',
        lastCheckedAt: checkedAt,
        errorSummary: r2Ready
          ? null
          : 'R2 credentials or bucket name not configured.',
      },
      {
        name: 'Razorpay',
        category: 'EXTERNAL',
        status: razorpayReady ? 'CONFIGURED' : 'UNCONFIGURED',
        lastCheckedAt: checkedAt,
        errorSummary: razorpayReady
          ? null
          : 'Razorpay API credentials not configured.',
      },
      {
        name: 'Native Authentication',
        category: 'EXTERNAL',
        status: nativeAuthReady ? 'CONFIGURED' : 'UNCONFIGURED',
        lastCheckedAt: checkedAt,
        errorSummary: nativeAuthReady
          ? null
          : 'AUTH_ACCESS_TOKEN_SECRET or AUTH_TOKEN_SECRET not configured.',
      },
      {
        name: 'Resend Email',
        category: 'EXTERNAL',
        status: resendReady ? 'CONFIGURED' : 'UNCONFIGURED',
        lastCheckedAt: checkedAt,
        errorSummary: resendReady ? null : 'RESEND_API_KEY not configured.',
      },
      {
        name: 'Sentry',
        category: 'EXTERNAL',
        status: sentryReady ? 'CONFIGURED' : 'UNCONFIGURED',
        lastCheckedAt: checkedAt,
        errorSummary: sentryReady ? null : 'SENTRY_DSN not configured.',
      },
      {
        name: 'Axiom Logs',
        category: 'EXTERNAL',
        status: axiomReady ? 'CONFIGURED' : 'UNCONFIGURED',
        lastCheckedAt: checkedAt,
        errorSummary: axiomReady
          ? null
          : 'AXIOM_TOKEN or AXIOM_DATASET not configured.',
      },
    ];

    return {
      apiStatus: 'UP',
      databaseReadiness: readiness.checks.postgres,
      overallStatus: readiness.status,
      checkedAt,
      queue: queueMetrics,
      services,
    };
  }
}
