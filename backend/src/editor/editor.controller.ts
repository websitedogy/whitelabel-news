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
  CreateArticleCategoryDto,
  CreateMediaUploadDto,
  CreateDraftArticleDto,
  RegisterMediaAssetDto,
  ScheduleArticleDto,
  UpdateArticleCategoryDto,
  UpdateDraftArticleDto,
  UpdateMediaAssetDto,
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

  @RequirePermissions('editors.view')
  @Get('team')
  getEditorialTeam(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.getEditorialTeam(tenant.id);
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
      tenant.role === 'OWNER' || tenant.role === 'ADMIN',
    );
  }

  @RequirePermissions('articles.schedule')
  @Post('articles/:id/schedule')
  scheduleArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
    @Body() dto: ScheduleArticleDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.scheduleArticle(
      tenant.id,
      auth.userId,
      id,
      dto.scheduledAt,
    );
  }

  @RequirePermissions('articles.schedule')
  @Delete('articles/:id/schedule')
  cancelArticleSchedule(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.cancelArticleSchedule(
      tenant.id,
      auth.userId,
      id,
    );
  }

  @RequirePermissions('articles.view')
  @Get('articles/:id/revisions')
  listArticleRevisions(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.listArticleRevisions(tenant.id, id);
  }

  @RequirePermissions('articles.edit_all')
  @Post('articles/:id/revisions/:revisionId/restore')
  restoreArticleRevision(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
    @Param('revisionId') revisionId: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.restoreArticleRevision(
      tenant.id,
      auth.userId,
      id,
      revisionId,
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
    return this.editorService
      .listMediaAssets(tenant.id)
      .then((items) => ({ tenantId: tenant.id, items }));
  }

  @RequirePermissions('media.upload')
  @Post('media/upload-url')
  createMediaUploadUrl(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Body() dto: CreateMediaUploadDto,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.createMediaUploadUrl(tenant.id, dto);
  }

  @RequirePermissions('media.upload')
  @Post('media')
  registerMediaAsset(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: RegisterMediaAssetDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.registerMediaAsset(tenant.id, auth.userId, dto);
  }

  @RequirePermissions('media.edit')
  @Patch('media/:id')
  updateMediaAsset(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateMediaAssetDto,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.updateMediaAsset(tenant.id, id, dto);
  }

  @RequirePermissions('media.delete')
  @Delete('media/:id')
  deleteMediaAsset(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.deleteMediaAsset(tenant.id, id);
  }

  @RequirePermissions('categories.view')
  @Get('categories')
  getCategories(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.listCategories(tenant.id);
  }

  @RequirePermissions('categories.create')
  @Post('categories')
  createCategory(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Body() dto: CreateArticleCategoryDto,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.createCategory(tenant.id, dto);
  }

  @RequirePermissions('categories.edit')
  @Patch('categories/:id')
  updateCategory(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateArticleCategoryDto,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.updateCategory(tenant.id, id, dto);
  }

  @RequirePermissions('categories.delete')
  @Delete('categories/:id')
  deleteCategory(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.deleteCategory(tenant.id, id);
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
