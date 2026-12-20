import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Query,
} from '@nestjs/common';
import { PlatformRoles } from '../auth/platform-roles.decorator.js';
import { CurrentAuth } from '../auth/tenant.decorator.js';
import type { AuthContext } from '../auth/tenant.middleware.js';
import { BillingManagementService } from './billing-management.service.js';
import {
  ListTransactionsQueryDto,
  SyncRazorpayPaymentDto,
} from './billing.dto.js';

@PlatformRoles('PLATFORM_SUPER_ADMIN')
@Controller({ path: 'super-admin/billing', version: '1' })
export class SuperAdminBillingController {
  constructor(
    private readonly billingManagementService: BillingManagementService,
  ) {}

  @Get('summary')
  getSummary(@CurrentAuth() auth: AuthContext | undefined) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.billingManagementService.getSummary(auth.userId);
  }

  @Get('transactions')
  listTransactions(
    @CurrentAuth() auth: AuthContext | undefined,
    @Query() query: ListTransactionsQueryDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.billingManagementService.listTransactions(auth.userId, query);
  }

  @Post('sync')
  syncFromRazorpay(
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: SyncRazorpayPaymentDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.billingManagementService.syncPaymentFromRazorpay(
      auth.userId,
      dto,
    );
  }
}
