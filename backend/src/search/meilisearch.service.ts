import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Meilisearch, type SearchParams } from 'meilisearch';
import { assertValidDatabaseContextId } from '../database/database.service.js';

export const ARTICLES_INDEX = 'articles';

export interface TenantIndexedDocument extends Record<string, unknown> {
  id: string;
  tenantId: string;
}

@Injectable()
export class MeilisearchService {
  readonly client: Meilisearch;

  constructor(configService: ConfigService) {
    const host =
      configService.get<string>('MEILISEARCH_HOST') ?? 'http://localhost:7700';
    const apiKey =
      configService.get<string>('MEILISEARCH_API_KEY') || undefined;

    this.client = new Meilisearch({ host, apiKey });
  }

  async ensureArticleIndexSettings(): Promise<void> {
    const index = this.client.index(ARTICLES_INDEX);
    try {
      await index.getRawInfo();
    } catch {
      await this.client
        .createIndex(ARTICLES_INDEX, { primaryKey: 'id' })
        .waitTask();
    }

    const settingsTask = await index.updateSettings({
      filterableAttributes: ['tenantId', 'status'],
      sortableAttributes: ['publishedAt', 'createdAt'],
    });
    await this.client.tasks.waitForTask(settingsTask);
  }

  buildTenantFilter(tenantId: string, additionalFilter?: string): string {
    const validTenantId = assertValidDatabaseContextId(tenantId);
    const tenantClause = `tenantId = "${validTenantId}"`;

    if (!additionalFilter?.trim()) {
      return tenantClause;
    }

    return `(${tenantClause}) AND (${additionalFilter})`;
  }

  async indexDocumentForTenant<
    T extends Record<string, unknown> & { id: string },
  >(indexName: string, tenantId: string, document: T & { tenantId?: string }) {
    const validTenantId = assertValidDatabaseContextId(tenantId);

    if (document.tenantId && document.tenantId !== validTenantId) {
      throw new ForbiddenException(
        'Cannot index a document belonging to a different tenant.',
      );
    }

    const scopedDoc: TenantIndexedDocument = {
      ...document,
      tenantId: validTenantId,
    };

    return this.client
      .index(indexName)
      .addDocuments([scopedDoc], { primaryKey: 'id' });
  }

  async searchForTenant<
    T extends Record<string, unknown> = TenantIndexedDocument,
  >(
    indexName: string,
    tenantId: string,
    query: string,
    options: Omit<SearchParams, 'filter'> & { filter?: string } = {},
  ) {
    const filter = this.buildTenantFilter(tenantId, options.filter);
    return this.client.index<T>(indexName).search(query, {
      ...options,
      filter,
    });
  }

  async deleteDocumentForTenant(
    indexName: string,
    tenantId: string,
    documentId: string,
  ) {
    const validTenantId = assertValidDatabaseContextId(tenantId);
    const index = this.client.index<TenantIndexedDocument>(indexName);
    const existing = await index.getDocument(documentId, {
      fields: ['id', 'tenantId'],
    });

    if (existing.tenantId !== validTenantId) {
      throw new ForbiddenException(
        'Cannot delete search document owned by another tenant.',
      );
    }

    return index.deleteDocument(documentId);
  }
}
