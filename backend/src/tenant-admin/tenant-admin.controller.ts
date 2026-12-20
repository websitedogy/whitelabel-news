import {
  BadRequestException,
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
  Put,
  Query,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { UpdateTenantAddonDto } from '../addons/addons.dto.js';
import { AddonsService } from '../addons/addons.service.js';
import { RequireRoles } from '../auth/roles.decorator.js';
import { CurrentAuth, CurrentTenant } from '../auth/tenant.decorator.js';
import type {
  AuthContext,
  AuthorizedTenantContext,
} from '../auth/tenant.middleware.js';
import { DomainManagementService } from '../domains/domains.service.js';
import { R2Service } from '../storage/r2.service.js';
import {
  CreateArticleCategoryDto,
  CreateDraftArticleDto,
  CreateMediaUploadDto,
  RegisterMediaAssetDto,
  ScheduleArticleDto,
  UpdateArticleCategoryDto,
  UpdateDraftArticleDto,
  UpdateMediaAssetDto,
} from '../editor/editor.dto.js';
import { EditorService } from '../editor/editor.service.js';
import {
  CreateArticleFeaturedImageUploadDto,
  CreateEditorDto,
  CreateRoleTemplateDto,
  CreateTenantLogoUploadDto,
  UpdateEditorDto,
  UpdateEditorPermissionsDto,
  UpdateEditorStatusDto,
  UpdateRoleTemplateDto,
  UpdateTenantSettingsDto,
} from './tenant-admin.dto.js';
import { UpdateHomepageLayoutDto } from './homepage-layout.dto.js';
import { HomepageLayoutService } from './homepage-layout.service.js';
import { TenantAdminService } from './tenant-admin.service.js';
import {
  UpdateWebsiteConfigDto,
  VisualPagePayloadDto,
} from './website-config.dto.js';
import { WebsiteConfigService } from './website-config.service.js';

@RequireRoles('OWNER', 'ADMIN')
@Controller({ path: 'admin', version: '1' })
export class TenantAdminController {
  constructor(
    private readonly tenantAdminService: TenantAdminService,
    private readonly domainsService: DomainManagementService,
    private readonly editorService: EditorService,
    private readonly homepageLayoutService: HomepageLayoutService,
    private readonly websiteConfigService: WebsiteConfigService,
    private readonly r2Service: R2Service,
    private readonly addonsService: AddonsService,
  ) {}

  @Get('overview')
  getOverview(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.getOverview(tenant.id, auth.userId);
  }

  @Get('addons')
  listAddons(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.addonsService.listTenantAddons(tenant.id);
  }

  @Put('addons/:addonId')
  updateAddon(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('addonId') addonId: string,
    @Body() dto: UpdateTenantAddonDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.addonsService.updateTenantAddon(
      tenant.id,
      auth.userId,
      addonId,
      dto.enabled,
      dto.config,
    );
  }

  @Get('editors')
  listEditors(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.listEditors(tenant.id);
  }

  @Post('editors')
  createEditor(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: CreateEditorDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.createEditor(tenant.id, auth.userId, dto);
  }

  @Get('editors/:id')
  getEditor(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.getEditorDetail(tenant.id, id);
  }

  @Patch('editors/:id')
  updateEditor(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateEditorDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.updateEditorProfile(
      tenant.id,
      auth.userId,
      id,
      dto,
    );
  }

  @Put('editors/:id/permissions')
  updateEditorPermissions(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateEditorPermissionsDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.updateEditorPermissions(
      tenant.id,
      auth.userId,
      id,
      dto,
    );
  }

  @Patch('editors/:id/status')
  updateEditorStatus(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateEditorStatusDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.updateEditorStatus(
      tenant.id,
      auth.userId,
      id,
      dto.action,
    );
  }

  @Get('permissions/catalog')
  getPermissionCatalog(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.getPermissionCatalog(tenant.id);
  }

  @Get('roles')
  listRoles(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.listRoleTemplates(tenant.id);
  }

  @Post('roles')
  createRole(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: CreateRoleTemplateDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.createRoleTemplate(
      tenant.id,
      auth.userId,
      dto,
    );
  }

  @Patch('roles/:templateId')
  updateRole(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('templateId') templateId: string,
    @Body() dto: UpdateRoleTemplateDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.updateRoleTemplate(
      tenant.id,
      auth.userId,
      templateId,
      dto,
    );
  }

  @Get('activity-logs')
  listActivityLogs(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Query('limit') limit?: string,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    const parsedLimit = limit ? Number(limit) : 50;
    return this.tenantAdminService.listActivityLogs(
      tenant.id,
      Number.isFinite(parsedLimit) ? parsedLimit : 50,
    );
  }

  @Get('settings')
  getSettings(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.getTenantSettings(tenant.id);
  }

  @Patch('settings')
  updateSettings(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: UpdateTenantSettingsDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.tenantAdminService.updateTenantSettings(
      tenant.id,
      auth.userId,
      dto,
    );
  }

  @Post('settings/logo-upload')
  async createLogoUpload(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Body() dto: CreateTenantLogoUploadDto,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    await this.tenantAdminService.assertCustomBrandingEnabled(tenant.id);
    const extensionByContentType: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/avif': 'avif',
    };
    const extension = extensionByContentType[dto.contentType];
    if (!extension) {
      throw new BadRequestException('Unsupported tenant logo image type.');
    }

    const objectPath = `brand/logo/${randomUUID()}.${extension}`;
    return this.r2Service
      .createPresignedUploadUrl(
        tenant.id,
        objectPath,
        dto.contentType,
        300,
        dto.fileSize,
      )
      .then(({ key, uploadUrl }) => ({
        key,
        uploadUrl,
        publicUrl: this.r2Service.getPublicObjectUrl(tenant.id, key),
        contentType: dto.contentType,
      }));
  }

  @Post('articles/featured-image-upload')
  createArticleFeaturedImageUpload(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Body() dto: CreateArticleFeaturedImageUploadDto,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    const extensionByContentType: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/avif': 'avif',
    };
    const extension = extensionByContentType[dto.contentType];
    if (!extension) {
      throw new BadRequestException('Unsupported featured image type.');
    }

    const objectPath = `articles/featured/${randomUUID()}.${extension}`;
    return this.r2Service
      .createPresignedUploadUrl(
        tenant.id,
        objectPath,
        dto.contentType,
        300,
        dto.fileSize,
      )
      .then(({ key, uploadUrl }) => ({
        key,
        uploadUrl,
        publicUrl: this.r2Service.getPublicObjectUrl(tenant.id, key),
        contentType: dto.contentType,
      }));
  }

  @Get('homepage-layout')
  getHomepageLayout(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.homepageLayoutService.getLayout(tenant.id);
  }

  @Put('homepage-layout')
  updateHomepageLayout(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: UpdateHomepageLayoutDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.homepageLayoutService.updateLayout(tenant.id, auth.userId, dto);
  }

  @Get('website-config')
  getWebsiteConfig(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.websiteConfigService.getConfig(tenant.id);
  }

  @Put('website-config')
  updateWebsiteConfig(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: UpdateWebsiteConfigDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.websiteConfigService.updateConfig(tenant.id, auth.userId, dto);
  }

  @Get('ads/report')
  getAdReport(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Query('days') days?: string,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.websiteConfigService.getAdReport(
      tenant.id,
      days === undefined ? 30 : Number(days),
    );
  }

  @Put('website-config/visual/draft')
  saveVisualPageDraft(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: VisualPagePayloadDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.websiteConfigService.saveVisualDraft(
      tenant.id,
      auth.userId,
      dto.targetType,
      dto.targetId,
      dto.title ?? dto.targetId,
      dto.draftCanvas,
    );
  }

  @Post('website-config/visual/publish')
  publishVisualPage(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: VisualPagePayloadDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.websiteConfigService.publishVisualDraft(
      tenant.id,
      auth.userId,
      dto.targetType,
      dto.targetId,
      dto.title ?? dto.targetId,
      dto.draftCanvas,
    );
  }

  @Get('website-config/visual/revisions')
  listVisualPageRevisions(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Query('targetType') targetType: string,
    @Query('targetId') targetId: string,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.websiteConfigService.listVisualRevisions(
      tenant.id,
      targetType,
      targetId,
    );
  }

  @Post('website-config/visual/revisions/:revisionId/restore')
  restoreVisualPageRevision(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('revisionId') revisionId: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.websiteConfigService.restoreVisualRevision(
      tenant.id,
      auth.userId,
      revisionId,
    );
  }

  @Put('homepage-layout/draft')
  saveHomepageDraft(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: UpdateHomepageLayoutDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.homepageLayoutService.saveDraft(tenant.id, auth.userId, dto);
  }

  @Post('homepage-layout/publish')
  publishHomepageLayout(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: UpdateHomepageLayoutDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.homepageLayoutService.publishLayout(tenant.id, auth.userId, dto);
  }

  @Get('homepage-layout/revisions')
  listHomepagePublishRevisions(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.homepageLayoutService.listPublishRevisions(tenant.id);
  }

  @Post('homepage-layout/revisions/:revisionId/restore')
  restoreHomepagePublishRevision(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('revisionId') revisionId: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.homepageLayoutService.restorePublishedRevision(
      tenant.id,
      auth.userId,
      revisionId,
    );
  }

  @Get('categories')
  listArticleCategories(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.listCategories(tenant.id);
  }

  @Post('categories')
  createArticleCategory(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Body() dto: CreateArticleCategoryDto,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.createCategory(tenant.id, dto);
  }

  @Patch('categories/:id')
  updateArticleCategory(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateArticleCategoryDto,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.updateCategory(tenant.id, id, dto);
  }

  @Delete('categories/:id')
  deleteArticleCategory(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Param('id') id: string,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.deleteCategory(tenant.id, id);
  }

  @Get('editorial-team')
  getEditorialTeam(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
  ) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.getEditorialTeam(tenant.id);
  }

  @Get('media')
  listMediaAssets(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.listMediaAssets(tenant.id);
  }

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

  @Get('articles')
  listArticles(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.listArticles(tenant.id);
  }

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

  @Post('articles')
  createArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: CreateDraftArticleDto,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.editorService.createArticle(tenant.id, auth.userId, dto, true);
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
    return this.editorService.updateArticle(tenant.id, auth, true, id, dto);
  }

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
      true,
    );
  }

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

  @Post('articles/:id/schedule')
  @HttpCode(HttpStatus.OK)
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

  @Post('articles/:id/unpublish')
  @HttpCode(HttpStatus.OK)
  unpublishArticle(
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
      'UNPUBLISH',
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
    return this.editorService.deleteArticle(tenant.id, auth, true, id);
  }

  @Get('domains')
  listDomains(@CurrentTenant() tenant: AuthorizedTenantContext | undefined) {
    if (!tenant || tenant.isPublicCandidate) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.domainsService.listTenantDomains(tenant.id);
  }

  @Post('domains/:domainId/verify')
  @HttpCode(HttpStatus.OK)
  verifyDomain(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('domainId') domainId: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.domainsService.verifyDomain(auth.userId, domainId, tenant.id);
  }

  @Post('domains/:domainId/challenge')
  @HttpCode(HttpStatus.OK)
  renewDomainChallenge(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('domainId') domainId: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.domainsService.renewDomainChallenge(
      auth.userId,
      domainId,
      tenant.id,
    );
  }

  @Post('domains/:domainId/readiness')
  @HttpCode(HttpStatus.OK)
  checkDomainReadiness(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @CurrentAuth() auth: AuthContext | undefined,
    @Param('domainId') domainId: string,
  ) {
    if (!tenant || tenant.isPublicCandidate || !auth) {
      throw new ForbiddenException('Authorized tenant context required.');
    }
    return this.domainsService.checkDomainReadiness(
      auth.userId,
      domainId,
      tenant.id,
    );
  }
}
