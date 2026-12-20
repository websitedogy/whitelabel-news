import { Module } from '@nestjs/common';
import { SubscriptionLifecycleModule } from '../subscriptions/subscription-lifecycle.module.js';
import { DefaultProcessor } from './default.processor.js';
import { QueuesModule } from './queues.module.js';

/**
 * Consumer module imported exclusively by WorkerModule (worker.ts).
 */
@Module({
  imports: [QueuesModule, SubscriptionLifecycleModule],
  providers: [DefaultProcessor],
})
export class WorkerQueuesModule {}
