import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ResendService } from '../email/resend.service.js';

export interface DeliverInvitationInput {
  email: string;
  tenantName: string;
  roleLabel: 'Tenant Admin' | 'Tenant Editor';
  inviteeName?: string | null;
  invitationToken?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Injectable()
export class InvitationDeliveryService {
  private readonly frontendAppUrl: string;

  constructor(
    private readonly resendService: ResendService,
    configService: ConfigService,
  ) {
    this.frontendAppUrl = (
      configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3000'
    )
      .trim()
      .replace(/\/+$/, '');
  }

  async sendWorkspaceInvitation(input: DeliverInvitationInput): Promise<void> {
    const email = input.email.trim().toLowerCase();
    if (!this.resendService.client) {
      throw new ServiceUnavailableException(
        'Email delivery is not configured.',
      );
    }

    const actionUrl = input.invitationToken
      ? `${this.frontendAppUrl}/invitations/accept?token=${encodeURIComponent(input.invitationToken)}`
      : `${this.frontendAppUrl}/signup?email=${encodeURIComponent(email)}`;
    const safeGreeting = input.inviteeName
      ? `Hi ${escapeHtml(input.inviteeName)},`
      : 'Hello,';
    const safeRole = escapeHtml(input.roleLabel);
    const safeTenantName = escapeHtml(input.tenantName);
    const result = await this.resendService.client.emails.send({
      from: this.resendService.defaultFrom,
      to: [email],
      subject: `Invitation to ${input.tenantName} (${input.roleLabel})`,
      html: [
        `<p>${safeGreeting}</p>`,
        `<p>You have been invited as a <strong>${safeRole}</strong> on <strong>${safeTenantName}</strong>.</p>`,
        `<p>Create your account with this email address to activate workspace access: <a href="${actionUrl}">${actionUrl}</a>.</p>`,
      ].join(''),
    });
    if (result.error) {
      throw new ServiceUnavailableException(
        'Unable to deliver workspace invitation.',
      );
    }
  }
}
