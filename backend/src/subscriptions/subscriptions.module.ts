import { Module } from '@nestjs/common';
import { SubscriptionController } from './subscriptions.controller.js';
import { SubscriptionLifecycleModule } from './subscription-lifecycle.module.js';
import { SubscriptionService } from './subscriptions.service.js';

@Module({
  imports: [SubscriptionLifecycleModule],
  controllers: [SubscriptionController],
  providers: [SubscriptionService],
  exports: [SubscriptionService, SubscriptionLifecycleModule],
})
export class SubscriptionModule {}
