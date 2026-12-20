import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
} from '@nestjs/common';
import { RequireRoles } from '../auth/roles.decorator.js';
import { CurrentAuth, CurrentTenant } from '../auth/tenant.decorator.js';
import type {
  AuthContext,
  AuthorizedTenantContext,
} from '../auth/tenant.middleware.js';
import {
  ChangeSubscriptionPlanDto,
  StartSubscriptionCheckoutDto,
} from './tenant-billing.dto.js';
import { TenantBillingService } from './tenant-billing.service.js';

@RequireRoles('OWNER', 'ADMIN')
@Controller({ path: 'admin/billing', version: '1' })
export class TenantBillingController {
  constructor(private readonly tenantBillingService: TenantBillingService) {}

  @Get()
  getBillingState(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantBillingService.getBillingState(tenant.id);
  }

  @Post('checkout')
  startCheckout(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: StartSubscriptionCheckoutDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantBillingService.startCheckout(
      tenant.id,
      auth.userId,
      dto,
    );
  }

  @Post('plan-change')
  requestPlanChange(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: ChangeSubscriptionPlanDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantBillingService.requestPlanChange(
      tenant.id,
      auth.userId,
      dto,
    );
  }
}
