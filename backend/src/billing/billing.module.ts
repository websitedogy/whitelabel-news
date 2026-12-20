import { Global, Module } from '@nestjs/common';
import { BillingManagementService } from './billing-management.service.js';
import { RazorpayWebhookController } from './razorpay-webhook.controller.js';
import { RazorpayService } from './razorpay.service.js';
import { SuperAdminBillingController } from './super-admin-billing.controller.js';
import { TenantBillingController } from './tenant-billing.controller.js';
import { TenantBillingService } from './tenant-billing.service.js';

@Global()
@Module({
  controllers: [
    RazorpayWebhookController,
    SuperAdminBillingController,
    TenantBillingController,
  ],
  providers: [RazorpayService, BillingManagementService, TenantBillingService],
  exports: [RazorpayService, BillingManagementService, TenantBillingService],
})
export class BillingModule {}
