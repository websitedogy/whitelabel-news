import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type {
  AuthContext,
  AuthenticatedRequest,
  AuthorizedTenantContext,
} from './tenant.middleware.js';

export const CurrentTenant = createParamDecorator(
  (
    _data: unknown,
    ctx: ExecutionContext,
  ): AuthorizedTenantContext | undefined => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.tenant;
  },
);

export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext | undefined => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.auth;
  },
);
