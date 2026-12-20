import { resolveTxt } from 'node:dns/promises';
import { Global, Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { AuditService } from './audit.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthGuard } from './auth.guard.js';
import { CorsOriginService } from './cors-origin.service.js';
import { CustomDomainController } from './custom-domain.controller.js';
import {
  CustomDomainService,
  DNS_TXT_RESOLVER,
} from './custom-domain.service.js';
import { InvitationClaimService } from './invitation-claim.service.js';
import { InvitationDeliveryService } from './invitation-delivery.service.js';
import { PermissionService } from './permission.service.js';
import { TenantMiddleware } from './tenant.middleware.js';

@Global()
@Module({
  imports: [EmailModule],
  controllers: [AuthController, CustomDomainController],
  providers: [
    PermissionService,
    AuditService,
    InvitationClaimService,
    InvitationDeliveryService,
    AuthGuard,
    TenantMiddleware,
    CorsOriginService,
    {
      provide: DNS_TXT_RESOLVER,
      useValue: resolveTxt,
    },
    CustomDomainService,
    AuthService,
  ],
  exports: [
    PermissionService,
    AuditService,
    InvitationClaimService,
    InvitationDeliveryService,
    AuthGuard,
    TenantMiddleware,
    CorsOriginService,
    CustomDomainService,
    AuthService,
  ],
})
export class AuthModule {}
