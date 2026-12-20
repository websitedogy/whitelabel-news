import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator.js';
import { CurrentTenant } from '../auth/tenant.decorator.js';
import type { AuthorizedTenantContext } from '../auth/tenant.middleware.js';
import { PublicSiteService } from './public-site.service.js';
import { TrackAdEventDto } from './public-site.dto.js';

@Public()
@Controller({ path: 'public/site', version: '1' })
export class PublicSiteController {
  constructor(private readonly publicSiteService: PublicSiteService) {}

  @Get()
  getHomepage(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
  ) {
    if (!tenant?.isPublicCandidate) {
      throw new NotFoundException('Public tenant site was not found.');
    }
    return this.publicSiteService.getHomepage(tenant.id, tenant.host);
  }

  @Get('articles/:slug')
  getArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Param('slug') slug: string,
  ) {
    if (!tenant?.isPublicCandidate) {
      throw new NotFoundException('Public tenant site was not found.');
    }
    return this.publicSiteService.getArticleBySlug(
      tenant.id,
      slug,
      tenant.host,
    );
  }

  @Get('seo')
  getSeoResources(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
  ) {
    if (!tenant?.isPublicCandidate) {
      throw new NotFoundException('Public tenant site was not found.');
    }
    return this.publicSiteService.getSeoResources(tenant.id, tenant.host);
  }

  @Post('ads/events')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  trackAdEvent(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Body() dto: TrackAdEventDto,
  ) {
    if (!tenant?.isPublicCandidate) {
      throw new NotFoundException('Public tenant site was not found.');
    }
    return this.publicSiteService.trackAdEvent(
      tenant.id,
      dto.adId,
      dto.eventType,
    );
  }
}
