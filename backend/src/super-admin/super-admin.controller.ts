import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PlatformRoles } from '../auth/platform-roles.decorator.js';
import { UpdateAddonApprovalDto } from '../addons/addons.dto.js';
import { AddonsService } from '../addons/addons.service.js';
import { CurrentAuth } from '../auth/tenant.decorator.js';
import type { AuthContext } from '../auth/tenant.middleware.js';
import {
  CreateTenantAdminDto,
  CreateTenantAdminForTenantDto,
  CreateTenantDto,
  ListAuditLogsQueryDto,
  ListTenantsQueryDto,
  ListUsersQueryDto,
  UpdateEntityStatusDto,
  UpdateTenantAdminDto,
  UpdateTenantAdPolicyDto,
  UpdateTenantInfoDto,
} from './super-admin.dto.js';
import { SuperAdminService } from './super-admin.service.js';

@PlatformRoles('PLATFORM_SUPER_ADMIN')
@Controller({ path: 'super-admin', version: '1' })
export class SuperAdminController {
  constructor(
    private readonly superAdminService: SuperAdminService,
    private readonly addonsService: AddonsService,
  ) {}

  @Get('overview')
  getOverview(@CurrentAuth() auth: AuthContext | undefined) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.getOverview(auth.userId);
  }

  @Get('addons')
  listAddons(@CurrentAuth() auth: AuthContext | undefined) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.addonsService.listCatalog(auth.userId);
  }

  @Patch('addons/:addonId/approval')
  updateAddonApproval(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('addonId') addonId: string,
    @Body() dto: UpdateAddonApprovalDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.addonsService.updateApproval(
      auth.userId,
      addonId,
      dto.status,
    );
  }

  @Get('tenants')
  listTenants(
    @CurrentAuth() auth: AuthContext | undefined,
    @Query() query: ListTenantsQueryDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.listTenants(auth.userId, query);
  }

  @Get('tenant-onboarding/config')
  getTenantOnboardingConfig(@CurrentAuth() auth: AuthContext | undefined) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.getTenantOnboardingConfig(auth.userId);
  }

  @Get('tenants/:tenantId')
  getTenantDetail(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('tenantId') tenantId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.getTenantDetail(auth.userId, tenantId);
  }

  @Get('tenants/:tenantId/ad-policy')
  getTenantAdPolicy(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('tenantId') tenantId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.getTenantAdPolicy(auth.userId, tenantId);
  }

  @Patch('tenants/:tenantId/ad-policy')
  updateTenantAdPolicy(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('tenantId') tenantId: string,
    @Body() dto: UpdateTenantAdPolicyDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.updateTenantAdPolicy(
      auth.userId,
      tenantId,
      dto.allowedPlacements,
    );
  }

  @Post('tenants')
  createTenant(
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: CreateTenantDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.createTenant(auth.userId, dto);
  }

  @Get('tenants/:tenantId/onboarding')
  getTenantOnboarding(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('tenantId') tenantId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.getTenantOnboarding(auth.userId, tenantId);
  }

  @Post('tenants/:tenantId/admins')
  createTenantAdminForTenant(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('tenantId') tenantId: string,
    @Body() dto: CreateTenantAdminForTenantDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.createTenantAdminForTenant(
      auth.userId,
      tenantId,
      dto,
    );
  }

  @Post('tenants/:tenantId/admins/:invitationId/resend')
  resendTenantAdminInvitation(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('tenantId') tenantId: string,
    @Param('invitationId') invitationId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.resendTenantAdminInvitation(
      auth.userId,
      tenantId,
      invitationId,
    );
  }

  @Delete('tenants/:tenantId/admins/:invitationId')
  revokeTenantAdminInvitation(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('tenantId') tenantId: string,
    @Param('invitationId') invitationId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.revokeTenantAdminInvitation(
      auth.userId,
      tenantId,
      invitationId,
    );
  }

  @Patch('tenants/:tenantId')
  updateTenant(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('tenantId') tenantId: string,
    @Body() dto: UpdateTenantInfoDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.updateTenantInfo(auth.userId, tenantId, dto);
  }

  @Patch('tenants/:tenantId/status')
  updateTenantStatus(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('tenantId') tenantId: string,
    @Body() dto: UpdateEntityStatusDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.updateTenantStatus(
      auth.userId,
      tenantId,
      dto.status,
    );
  }

  @Get('tenant-admins')
  listTenantAdmins(@CurrentAuth() auth: AuthContext | undefined) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.listTenantAdmins(auth.userId);
  }

  @Post('tenant-admins')
  createTenantAdmin(
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: CreateTenantAdminDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.createOrInviteTenantAdmin(auth.userId, dto);
  }

  @Patch('tenant-admins/:membershipId')
  updateTenantAdmin(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('membershipId') membershipId: string,
    @Body() dto: UpdateTenantAdminDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.updateTenantAdminDetails(
      auth.userId,
      membershipId,
      dto,
    );
  }

  @Patch('tenant-admins/:membershipId/status')
  updateTenantAdminStatus(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('membershipId') membershipId: string,
    @Body() dto: UpdateEntityStatusDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.updateTenantAdminStatus(
      auth.userId,
      membershipId,
      dto.status,
    );
  }

  @Delete('tenant-admins/:membershipId')
  revokeTenantAdmin(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('membershipId') membershipId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.revokeTenantAdminMembership(
      auth.userId,
      membershipId,
    );
  }

  @Get('tenant-admins/:membershipId/activity')
  getTenantAdminActivity(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('membershipId') membershipId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.getTenantAdminActivity(
      auth.userId,
      membershipId,
    );
  }

  @Get('users')
  listPlatformUsers(
    @CurrentAuth() auth: AuthContext | undefined,
    @Query() query: ListUsersQueryDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.listPlatformUsers(auth.userId, query);
  }

  @Patch('users/:userId/status')
  updatePlatformUserStatus(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('userId') userId: string,
    @Body() dto: UpdateEntityStatusDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.updatePlatformUserStatus(
      auth.userId,
      userId,
      dto.status,
    );
  }

  @Get('audit-logs')
  listAuditLogs(
    @CurrentAuth() auth: AuthContext | undefined,
    @Query() query: ListAuditLogsQueryDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.superAdminService.listAuditLogs(auth.userId, query);
  }
}
