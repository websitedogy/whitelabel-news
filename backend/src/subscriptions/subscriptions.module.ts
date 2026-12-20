import { Module } from '@nestjs/common';
import { SubscriptionController } from './subscriptions.controller.js';
import { SubscriptionService } from './subscriptions.service.js';

@Module({
  controllers: [SubscriptionController],
  providers: [SubscriptionService],
  exports: [SubscriptionService],
})
export class SubscriptionModule {}
