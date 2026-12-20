import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { assertValidDatabaseContextId } from '../database/database.service.js';

const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'video/mp4',
  'video/webm',
  'application/pdf',
]);

@Injectable()
export class R2Service {
  readonly client: S3Client | null;
  readonly bucketName: string;
  readonly publicUrl: string | undefined;

  constructor(configService: ConfigService) {
    const accountId = configService.get<string>('R2_ACCOUNT_ID');
    const accessKeyId = configService.get<string>('R2_ACCESS_KEY_ID');
    const secretAccessKey = configService.get<string>('R2_SECRET_ACCESS_KEY');

    this.bucketName = configService.get<string>('R2_BUCKET_NAME') ?? '';
    this.publicUrl = configService.get<string>('R2_PUBLIC_URL') || undefined;

    this.client =
      accountId && accessKeyId && secretAccessKey
        ? new S3Client({
            region: 'auto',
            endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
            credentials: {
              accessKeyId,
              secretAccessKey,
            },
          })
        : null;
  }

  buildTenantObjectKey(tenantId: string, objectPath: string): string {
    const validTenantId = assertValidDatabaseContextId(tenantId);
    const trimmed = objectPath.trim();

    if (
      !trimmed ||
      trimmed.startsWith('/') ||
      trimmed.includes('\\') ||
      trimmed.includes('\0')
    ) {
      throw new BadRequestException('Invalid object path.');
    }

    const segments = trimmed.split('/').filter(Boolean);
    if (
      segments.length === 0 ||
      segments.some((seg) => seg === '.' || seg === '..')
    ) {
      throw new ForbiddenException(
        'Path traversal in object key is forbidden.',
      );
    }

    return `tenants/${validTenantId}/${segments.join('/')}`;
  }

  assertTenantKeyOwnership(tenantId: string, key: string): string {
    const validTenantId = assertValidDatabaseContextId(tenantId);
    const expectedPrefix = `tenants/${validTenantId}/`;

    if (
      !key.startsWith(expectedPrefix) ||
      key.includes('..') ||
      key.includes('\\') ||
      key.includes('\0')
    ) {
      throw new ForbiddenException(
        'Access denied: object key does not belong to this tenant.',
      );
    }

    return key;
  }

  getPublicObjectUrl(tenantId: string, key: string): string {
    const ownedKey = this.assertTenantKeyOwnership(tenantId, key);
    if (!this.publicUrl) {
      throw new ServiceUnavailableException(
        'R2_PUBLIC_URL must be configured to publish uploaded images.',
      );
    }

    let publicBase: URL;
    try {
      publicBase = new URL(this.publicUrl);
    } catch {
      throw new ServiceUnavailableException(
        'R2_PUBLIC_URL is not a valid public URL.',
      );
    }
    if (publicBase.protocol !== 'https:' && publicBase.protocol !== 'http:') {
      throw new ServiceUnavailableException(
        'R2_PUBLIC_URL must use HTTP or HTTPS.',
      );
    }

    const encodedKey = ownedKey
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    return `${publicBase.toString().replace(/\/+$/, '')}/${encodedKey}`;
  }

  async createPresignedUploadUrl(
    tenantId: string,
    objectPath: string,
    contentType: string,
    expiresInSeconds = 300,
    contentLength?: number,
  ): Promise<{ key: string; uploadUrl: string }> {
    if (!ALLOWED_UPLOAD_MIME_TYPES.has(contentType.toLowerCase())) {
      throw new BadRequestException(
        `Unsupported upload content type "${contentType}".`,
      );
    }

    if (!this.client || !this.bucketName) {
      throw new ServiceUnavailableException(
        'Cloudflare R2 is not configured for tenant media uploads.',
      );
    }

    const key = this.buildTenantObjectKey(tenantId, objectPath);
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: contentType,
      ContentLength: contentLength,
    });

    const uploadUrl = await getSignedUrl(this.client, command, {
      expiresIn: expiresInSeconds,
    });

    return { key, uploadUrl };
  }

  async createPresignedDownloadUrl(
    tenantId: string,
    key: string,
    expiresInSeconds = 300,
  ): Promise<string> {
    const ownedKey = this.assertTenantKeyOwnership(tenantId, key);

    if (!this.client || !this.bucketName) {
      throw new Error('Cloudflare R2 is not configured.');
    }

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: ownedKey,
    });

    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  async verifyUploadedObject(
    tenantId: string,
    key: string,
    expectedSize: number,
    expectedContentType: string,
  ): Promise<void> {
    const ownedKey = this.assertTenantKeyOwnership(tenantId, key);
    if (!this.client || !this.bucketName) {
      throw new ServiceUnavailableException(
        'Cloudflare R2 is not configured for tenant media uploads.',
      );
    }

    try {
      const object = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucketName,
          Key: ownedKey,
        }),
      );
      if (
        object.ContentLength !== expectedSize ||
        object.ContentType?.toLowerCase() !== expectedContentType.toLowerCase()
      ) {
        throw new BadRequestException(
          'Uploaded media does not match the declared size and content type.',
        );
      }
    } catch (error) {
      const statusCode =
        typeof error === 'object' &&
        error !== null &&
        '$metadata' in error &&
        typeof error.$metadata === 'object' &&
        error.$metadata !== null &&
        'httpStatusCode' in error.$metadata
          ? error.$metadata.httpStatusCode
          : undefined;
      if (statusCode === 404) {
        throw new BadRequestException('Uploaded media object was not found.');
      }
      throw error;
    }
  }

  async deleteObject(tenantId: string, key: string): Promise<void> {
    const ownedKey = this.assertTenantKeyOwnership(tenantId, key);

    if (!this.client || !this.bucketName) {
      throw new Error('Cloudflare R2 is not configured.');
    }

    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: ownedKey,
      }),
    );
  }

  async listTenantBucketUsage(tenantId: string): Promise<{
    configured: boolean;
    objectCount: number;
    usedBytes: number;
  }> {
    const validTenantId = assertValidDatabaseContextId(tenantId);
    if (!this.client || !this.bucketName) {
      return {
        configured: false,
        objectCount: 0,
        usedBytes: 0,
      };
    }

    const prefix = `tenants/${validTenantId}/`;
    let continuationToken: string | undefined;
    let objectCount = 0;
    let usedBytes = 0;

    do {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucketName,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );

      for (const obj of response.Contents ?? []) {
        objectCount += 1;
        usedBytes += obj.Size ?? 0;
      }

      continuationToken = response.IsTruncated
        ? response.NextContinuationToken
        : undefined;
    } while (continuationToken);

    return {
      configured: true,
      objectCount,
      usedBytes,
    };
  }
}
