import { Module } from '@nestjs/common';
import { SubscriptionLifecycleService } from './subscription-lifecycle.service.js';

@Module({
  providers: [SubscriptionLifecycleService],
  exports: [SubscriptionLifecycleService],
})
export class SubscriptionLifecycleModule {}
