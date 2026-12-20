import { Module } from '@nestjs/common';
import { AddonsModule } from '../addons/addons.module.js';
import { PublicSiteController } from './public-site.controller.js';
import { PublicSiteService } from './public-site.service.js';

@Module({
  imports: [AddonsModule],
  controllers: [PublicSiteController],
  providers: [PublicSiteService],
})
export class PublicSiteModule {}
