import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { TenantQueueService } from './tenant-queue.service.js';

/**
 * Producer-only queue module imported by the HTTP API process.
 * BullMQ worker processors are registered exclusively in WorkerQueuesModule.
 */
@Module({
  imports: [
    BullModule.registerQueue({
      name: 'default',
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 500,
        removeOnFail: 1000,
      },
    }),
  ],
  providers: [TenantQueueService],
  exports: [BullModule, TenantQueueService],
})
export class QueuesModule {}
