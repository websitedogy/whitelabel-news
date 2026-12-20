import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PlatformRoles } from '../auth/platform-roles.decorator.js';
import { CurrentAuth } from '../auth/tenant.decorator.js';
import type { AuthContext } from '../auth/tenant.middleware.js';
import {
  AssignSubscriptionDto,
  ListSubscriptionsQueryDto,
  UpdateSubscriptionDto,
} from './subscriptions.dto.js';
import { SubscriptionService } from './subscriptions.service.js';

@PlatformRoles('PLATFORM_SUPER_ADMIN')
@Controller({ path: 'super-admin/subscriptions', version: '1' })
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @Get()
  listSubscriptions(
    @CurrentAuth() auth: AuthContext | undefined,
    @Query() query: ListSubscriptionsQueryDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.subscriptionService.listSubscriptions(auth.userId, query);
  }

  @Post()
  assignSubscription(
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: AssignSubscriptionDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.subscriptionService.assignPlanToTenant(auth.userId, dto);
  }

  @Patch(':subscriptionId')
  updateSubscription(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('subscriptionId') subscriptionId: string,
    @Body() dto: UpdateSubscriptionDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.subscriptionService.updateSubscription(
      auth.userId,
      subscriptionId,
      dto,
    );
  }

  @Get(':subscriptionId/history')
  getHistory(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('subscriptionId') subscriptionId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.subscriptionService.getSubscriptionHistory(
      auth.userId,
      subscriptionId,
    );
  }
}
