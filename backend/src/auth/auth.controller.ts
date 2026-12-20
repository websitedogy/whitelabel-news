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
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import {
  PasswordLoginDto,
  SelectTenantDto,
  UpdateProfileDto,
  RegisterDto,
  ResendVerificationDto,
  VerifyEmailCodeDto,
  RequestPasswordResetDto,
  ResetPasswordDto,
  InvitationTokenDto,
} from './auth.dto.js';
import { AuthService } from './auth.service.js';
import { Public } from './public.decorator.js';
import { CurrentAuth, CurrentTenant } from './tenant.decorator.js';
import type {
  AuthContext,
  AuthorizedTenantContext,
} from './tenant.middleware.js';
import { UserScopeOnly } from './user-scope.decorator.js';

@UserScopeOnly()
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('password-login')
  @HttpCode(HttpStatus.OK)
  async passwordLogin(
    @Body() dto: PasswordLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.authService.passwordLogin(dto, request, response);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  async verifyEmail(
    @Body() dto: VerifyEmailCodeDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.authService.verifyEmail(dto, request, response);
  }

  @Public()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post('verification/resend')
  @HttpCode(HttpStatus.OK)
  async resendVerification(@Body() dto: ResendVerificationDto) {
    return this.authService.resendVerificationCode(dto.email);
  }

  @Public()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post('password-reset/request')
  @HttpCode(HttpStatus.OK)
  async requestPasswordReset(@Body() dto: RequestPasswordResetDto) {
    return this.authService.requestPasswordReset(dto);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password-reset/confirm')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.authService.refreshSession(request, response);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.authService.logout(request, response);
  }

  @Get('session-context')
  async getSessionContext(
    @CurrentAuth() auth: AuthContext | undefined,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!auth) {
      throw new ForbiddenException('Authenticated user context required.');
    }
    return this.authService.resolveSessionContext(auth, request, response);
  }

  @Get('invitations/:token')
  async getInvitation(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('token') token: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Authenticated user context required.');
    }
    return this.authService.getInvitationForCurrentUser(auth, token);
  }

  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  async acceptInvitation(
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: InvitationTokenDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!auth) {
      throw new ForbiddenException('Authenticated user context required.');
    }
    return this.authService.acceptInvitation(auth, dto, response);
  }

  @Post('select-tenant')
  @HttpCode(HttpStatus.OK)
  async selectTenant(
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: SelectTenantDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!auth) {
      throw new ForbiddenException('Authenticated user context required.');
    }
    return this.authService.selectTenant(auth, dto.tenantId, response, request);
  }

  @Post('clear-tenant')
  @HttpCode(HttpStatus.OK)
  clearTenant(@Res({ passthrough: true }) response: Response) {
    this.authService.clearTenantCookie(response);
    return { cleared: true };
  }

  @Get('me')
  async getMe(
    @CurrentAuth() auth: AuthContext | undefined,
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
  ) {
    if (!auth) {
      throw new ForbiddenException('Authenticated user context required.');
    }
    return this.authService.getProfile(auth, tenant);
  }

  @Patch('me')
  async updateMe(
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: UpdateProfileDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Authenticated user context required.');
    }
    return this.authService.updateProfile(auth, dto);
  }

  @Get('sessions')
  async listSessions(@CurrentAuth() auth: AuthContext | undefined) {
    if (!auth) {
      throw new ForbiddenException('Authenticated user context required.');
    }
    return this.authService.listSessions(auth.userId);
  }

  @Post('sessions/:sessionId/revoke')
  async revokeSession(
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('sessionId') sessionId: string,
  ) {
    if (!auth) {
      throw new ForbiddenException('Authenticated user context required.');
    }
    return this.authService.revokeSession(auth.userId, sessionId);
  }
}
