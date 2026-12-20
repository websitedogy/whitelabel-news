import {
  Controller,
  Get,
  NotFoundException,
  Param,
} from '@nestjs/common';
import { Public } from '../auth/public.decorator.js';
import { CurrentTenant } from '../auth/tenant.decorator.js';
import type { AuthorizedTenantContext } from '../auth/tenant.middleware.js';
import { PublicSiteService } from './public-site.service.js';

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
    return this.publicSiteService.getHomepage(tenant.id);
  }

  @Get('articles/:slug')
  getArticle(
    @CurrentTenant() tenant: AuthorizedTenantContext | undefined,
    @Param('slug') slug: string,
  ) {
    if (!tenant?.isPublicCandidate) {
      throw new NotFoundException('Public tenant site was not found.');
    }
    return this.publicSiteService.getArticleBySlug(tenant.id, slug);
  }
}
