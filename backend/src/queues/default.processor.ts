import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit, Optional } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Job } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import { SubscriptionLifecycleService } from '../subscriptions/subscription-lifecycle.service.js';
import {
  TenantQueueService,
  type TenantJobPayload,
} from './tenant-queue.service.js';

@Processor('default')
export class DefaultProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(DefaultProcessor.name);

  constructor(
    private readonly tenantQueueService: TenantQueueService,
    private readonly subscriptionLifecycleService: SubscriptionLifecycleService,
    @InjectQueue('default') private readonly defaultQueue: Queue,
    @Optional() private readonly database?: DatabaseService,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    await this.defaultQueue.upsertJobScheduler(
      'subscriptions-process-due',
      { every: 15 * 60 * 1000 },
      {
        name: 'subscriptions.process-due',
        data: {},
      },
    );
  }

  async process(job: Job<TenantJobPayload>): Promise<void> {
    if (job.name === 'subscriptions.process-due') {
      await this.subscriptionLifecycleService.processDueSubscriptions();
      this.logger.log('Processed due subscription lifecycle transitions.');
      return;
    }

    const { tenantId } =
      await this.tenantQueueService.verifyTenantJobAuthorization(job.data);

    if (job.name === 'article.publish-scheduled') {
      if (!this.database) {
        throw new Error('Database service is unavailable for scheduled publishing.');
      }
      const articleId = job.data.data.articleId;
      if (typeof articleId !== 'string' || !articleId) {
        throw new Error('Scheduled article job is missing its article ID.');
      }

      const result = await this.database.withTenantTransaction(
        tenantId,
        async (tx) => {
          const article = await tx.query<{
            id: string;
            scheduledAt: Date;
            authorId: string | null;
          }>({
            text: `SELECT id, "scheduledAt", "authorId" FROM "Article"
              WHERE id = $1 AND "tenantId" = $2 AND status = 'SCHEDULED'`,
            values: [articleId, tenantId],
          });
          const scheduledArticle = article.rows[0];
          if (!scheduledArticle?.scheduledAt) {
            return { published: false, rescheduled: false };
          }
          if (new Date(scheduledArticle.scheduledAt).getTime() > Date.now()) {
            return {
              published: false,
              rescheduled: true,
              scheduledAt: scheduledArticle.scheduledAt,
            };
          }
          const published = await tx.query<{ id: string }>({
            text: `UPDATE "Article" SET status = 'PUBLISHED',
                "publishedAt" = NOW(), "scheduledAt" = NULL, "updatedAt" = NOW()
              WHERE id = $1 AND "tenantId" = $2 AND status = 'SCHEDULED'
                AND "scheduledAt" <= NOW()
              RETURNING id`,
            values: [articleId, tenantId],
          });
          if (published.rows[0]) {
            await tx.query({
              text: `INSERT INTO "AuditLog"
                  (id, "tenantId", "actorUserId", action, "targetType", "targetId", metadata)
                VALUES ($1, $2, $3, 'ARTICLE_SCHEDULED_PUBLISHED',
                  'Article', $4, '{}'::jsonb)`,
              values: [
                randomUUID(),
                tenantId,
                job.data.initiatedByUserId ?? scheduledArticle.authorId,
                articleId,
              ],
            });
          }
          return { published: Boolean(published.rows[0]), rescheduled: false };
        },
      );

      if (result.rescheduled && result.scheduledAt) {
        await this.tenantQueueService.enqueueForTenant(
          'article.publish-scheduled',
          tenantId,
          { articleId, scheduledAt: result.scheduledAt },
          job.data.initiatedByUserId,
          {
            delay: Math.max(0, new Date(result.scheduledAt).getTime() - Date.now()),
            jobId: `article-publish-${articleId}-${randomUUID()}`,
          },
        );
      }
      this.logger.log(
        `${result.published ? 'Published' : 'Skipped'} scheduled article ${articleId} for tenant ${tenantId}`,
      );
      return;
    }

    this.logger.log(
      `Processed job ${job.id} (${job.name}) for tenant ${tenantId}`,
    );
  }
}
