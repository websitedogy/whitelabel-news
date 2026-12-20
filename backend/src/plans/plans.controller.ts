import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { PlatformRoles } from '../auth/platform-roles.decorator.js';
import { CurrentAuth } from '../auth/tenant.decorator.js';
import type { AuthContext } from '../auth/tenant.middleware.js';
import {
  CreatePlanDto,
  UpdatePlanDto,
  UpdatePlanStatusDto,
} from './plans.dto.js';
import { PlanManagementService } from './plans.service.js';

@PlatformRoles('PLATFORM_SUPER_ADMIN')
@Controller({ path: 'super-admin/plans', version: '1' })
export class PlanManagementController {
  constructor(private readonly plansService: PlanManagementService) {}

  @Get()
  listPlans(@CurrentAuth() auth: AuthContext | undefined) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.plansService.listPlans(auth.userId);
  }

  @Post()
  createPlan(
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: CreatePlanDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.plansService.createPlan(auth.userId, dto);
  }

  @Patch(':planId')
  updatePlan(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('planId') planId: string,
    @Body() dto: UpdatePlanDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.plansService.updatePlan(auth.userId, planId, dto);
  }

  @Patch(':planId/status')
  updatePlanStatus(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('planId') planId: string,
    @Body() dto: UpdatePlanStatusDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.plansService.updatePlanStatus(
      auth.userId,
      planId,
      dto.status,
    );
  }

  @Get(':planId/subscribers')
  listSubscribers(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('planId') planId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.plansService.listPlanSubscribers(auth.userId, planId);
  }
}
