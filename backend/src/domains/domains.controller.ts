import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PlatformRoles } from '../auth/platform-roles.decorator.js';
import { CurrentAuth } from '../auth/tenant.decorator.js';
import type { AuthContext } from '../auth/tenant.middleware.js';
import {
  CreateTenantDomainDto,
  ListDomainsQueryDto,
  UpdateDomainStatusDto,
} from './domains.dto.js';
import { DomainManagementService } from './domains.service.js';

@PlatformRoles('PLATFORM_SUPER_ADMIN')
@Controller({ path: 'super-admin/domains', version: '1' })
export class DomainManagementController {
  constructor(private readonly domainsService: DomainManagementService) {}

  @Get()
  listDomains(
    @CurrentAuth() auth: AuthContext | undefined,
    @Query() query: ListDomainsQueryDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.domainsService.listDomains(auth.userId, query);
  }

  @Post()
  addDomain(
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: CreateTenantDomainDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.domainsService.addCustomDomain(auth.userId, dto);
  }

  @Post(':domainId/verify')
  @HttpCode(HttpStatus.OK)
  verifyDomain(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('domainId') domainId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.domainsService.verifyDomain(auth.userId, domainId);
  }

  @Post(':domainId/challenge')
  @HttpCode(HttpStatus.OK)
  renewChallenge(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('domainId') domainId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.domainsService.renewDomainChallenge(auth.userId, domainId);
  }

  @Post(':domainId/readiness')
  @HttpCode(HttpStatus.OK)
  checkReadiness(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('domainId') domainId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.domainsService.checkDomainReadiness(auth.userId, domainId);
  }

  @Patch(':domainId/status')
  updateStatus(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('domainId') domainId: string,
    @Body() dto: UpdateDomainStatusDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.domainsService.updateDomainStatus(
      auth.userId,
      domainId,
      dto.status,
    );
  }

  @Patch(':domainId/primary')
  setPrimary(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('domainId') domainId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.domainsService.setPrimaryDomain(auth.userId, domainId);
  }
}
