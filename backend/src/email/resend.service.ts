import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

@Injectable()
export class ResendService {
  readonly client: Resend | null;
  readonly defaultFrom: string;

  constructor(configService: ConfigService) {
    const apiKey = configService.get<string>('RESEND_API_KEY');
    this.defaultFrom =
      configService.get<string>('RESEND_FROM_EMAIL') ?? 'noreply@example.com';

    this.client = apiKey ? new Resend(apiKey) : null;
  }
}
