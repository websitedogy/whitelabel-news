import {
  Body,
  Controller,
  ForbiddenException,
  Post,
} from '@nestjs/common';
import { RequireRoles } from './roles.decorator.js';
import { CurrentTenant } from './tenant.decorator.js';
import type { AuthorizedTenantContext } from './tenant.middleware.js';
import {
  RequestDomainChallengeDto,
  VerifyDomainDto,
} from './custom-domain.dto.js';
import { CustomDomainService } from './custom-domain.service.js';

@Controller({ path: 'tenants/domains', version: '1' })
export class CustomDomainController {
  constructor(private readonly customDomainService: CustomDomainService) {}

  @RequireRoles('OWNER', 'ADMIN')
  @Post('challenge')
  async requestChallenge(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Body() dto: RequestDomainChallengeDto,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }

    return this.customDomainService.requestDomainChallenge(
      tenant.id,
      dto.domain,
    );
  }

  @RequireRoles('OWNER', 'ADMIN')
  @Post('verify')
  async verifyDomain(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Body() dto: VerifyDomainDto,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }

    return this.customDomainService.verifyDomainOwnership(
      tenant.id,
      dto.domain,
    );
  }
}
