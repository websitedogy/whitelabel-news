import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface CloudflareDirectUploadResponse {
  id: string;
  uploadURL: string;
}

@Injectable()
export class CloudflareImagesService {
  private readonly accountId: string | undefined;
  private readonly apiToken: string | undefined;
  private readonly accountHash: string | undefined;

  constructor(configService: ConfigService) {
    this.accountId =
      configService.get<string>('CLOUDFLARE_ACCOUNT_ID') || undefined;
    this.apiToken =
      configService.get<string>('CLOUDFLARE_IMAGES_API_TOKEN') || undefined;
    this.accountHash =
      configService.get<string>('CLOUDFLARE_IMAGES_ACCOUNT_HASH') || undefined;
  }

  getDeliveryUrl(imageId: string, variant = 'public'): string {
    if (!this.accountHash) {
      return imageId;
    }

    return `https://imagedelivery.net/${this.accountHash}/${imageId}/${variant}`;
  }

  async createDirectUploadUrl(): Promise<CloudflareDirectUploadResponse> {
    if (!this.accountId || !this.apiToken) {
      throw new Error('Cloudflare Images is not configured.');
    }

    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/images/v2/direct_upload`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiToken}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error(
        `Cloudflare Images direct upload failed (${response.status})`,
      );
    }

    const payload = (await response.json()) as {
      result: CloudflareDirectUploadResponse;
    };

    return payload.result;
  }
}
