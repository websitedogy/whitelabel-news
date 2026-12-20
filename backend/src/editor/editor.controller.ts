import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { RequirePermissions } from '../auth/permissions.decorator.js';
import { RequireRoles } from '../auth/roles.decorator.js';
import { CurrentAuth, CurrentTenant } from '../auth/tenant.decorator.js';
import type {
  AuthContext,
  AuthorizedTenantContext,
} from '../auth/tenant.middleware.js';
import {
  CreateDraftArticleDto,
  UpdateDraftArticleDto,
} from './editor.dto.js';
import { EditorService } from './editor.service.js';

@RequireRoles('OWNER', 'ADMIN', 'EDITOR')
@Controller({ path: 'editor', version: '1' })
export class EditorController {
  constructor(private readonly editorService: EditorService) {}

  @Get('context')
  getContext(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant editor context required.');
    }
    return this.editorService.getEditorContext(tenant.id, auth);
  }

  @RequirePermissions('articles.view')
  @Get('articles')
  listArticles(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.listArticles(tenant.id);
  }

  @RequirePermissions('articles.view')
  @Get('articles/:id')
  getArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.getArticle(tenant.id, id);
  }

  @RequirePermissions('articles.create')
  @Post('articles')
  createArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: CreateDraftArticleDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    const isAdmin = tenant.role === 'OWNER' || tenant.role === 'ADMIN';
    const canPublish =
      isAdmin || (auth.permissions ?? []).includes('articles.publish');
    return this.editorService.createArticle(
      tenant.id,
      auth.userId,
      dto,
      canPublish,
    );
  }

  @Patch('articles/:id')
  updateArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateDraftArticleDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    const isAdmin = tenant.role === 'OWNER' || tenant.role === 'ADMIN';
    return this.editorService.updateArticle(tenant.id, auth, isAdmin, id, dto);
  }

  @RequirePermissions('articles.review')
  @Post('articles/:id/review')
  @HttpCode(HttpStatus.OK)
  reviewArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.transitionArticleAction(
      tenant.id,
      auth.userId,
      id,
      'REVIEW',
    );
  }

  @RequirePermissions('articles.approve')
  @Post('articles/:id/approve')
  @HttpCode(HttpStatus.OK)
  approveArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.transitionArticleAction(
      tenant.id,
      auth.userId,
      id,
      'APPROVE',
    );
  }

  @RequirePermissions('articles.reject')
  @Post('articles/:id/reject')
  @HttpCode(HttpStatus.OK)
  rejectArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.transitionArticleAction(
      tenant.id,
      auth.userId,
      id,
      'REJECT',
    );
  }

  @RequirePermissions('articles.publish')
  @Post('articles/:id/publish')
  @HttpCode(HttpStatus.OK)
  publishArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.transitionArticleAction(
      tenant.id,
      auth.userId,
      id,
      'PUBLISH',
    );
  }

  @Delete('articles/:id')
  deleteArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    const isAdmin = tenant.role === 'OWNER' || tenant.role === 'ADMIN';
    return this.editorService.deleteArticle(tenant.id, auth, isAdmin, id);
  }

  @RequirePermissions('media.view')
  @Get('media')
  getMedia(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return { tenantId: tenant.id, items: [] };
  }

  @RequirePermissions('categories.view')
  @Get('categories')
  getCategories(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return { tenantId: tenant.id, items: [] };
  }

  @RequirePermissions('seo.view')
  @Get('seo')
  getSeo(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return { tenantId: tenant.id };
  }

  @RequirePermissions('reports.view')
  @Get('reports')
  getReports(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return { tenantId: tenant.id, summary: { totalViews: 0 } };
  }
}
