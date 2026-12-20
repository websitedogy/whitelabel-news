import { Global, Module } from '@nestjs/common';
import { BillingManagementService } from './billing-management.service.js';
import { RazorpayWebhookController } from './razorpay-webhook.controller.js';
import { RazorpayService } from './razorpay.service.js';
import { SuperAdminBillingController } from './super-admin-billing.controller.js';

@Global()
@Module({
  controllers: [RazorpayWebhookController, SuperAdminBillingController],
  providers: [RazorpayService, BillingManagementService],
  exports: [RazorpayService, BillingManagementService],
})
export class BillingModule {}
