import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  TenantQueueService,
  type TenantJobPayload,
} from './tenant-queue.service.js';

@Processor('default')
export class DefaultProcessor extends WorkerHost {
  private readonly logger = new Logger(DefaultProcessor.name);

  constructor(private readonly tenantQueueService: TenantQueueService) {
    super();
  }

  async process(job: Job<TenantJobPayload>): Promise<void> {
    const { tenantId } =
      await this.tenantQueueService.verifyTenantJobAuthorization(job.data);

    this.logger.log(
      `Processed job ${job.id} (${job.name}) for tenant ${tenantId}`,
    );
  }
}
