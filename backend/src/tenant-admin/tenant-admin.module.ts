import { Module } from '@nestjs/common';
import { AddonsModule } from '../addons/addons.module.js';
import { DomainManagementModule } from '../domains/domains.module.js';
import { EditorModule } from '../editor/editor.module.js';
import { TenantAdminController } from './tenant-admin.controller.js';
import { HomepageLayoutService } from './homepage-layout.service.js';
import { TenantAdminService } from './tenant-admin.service.js';
import { WebsiteConfigService } from './website-config.service.js';

@Module({
  imports: [AddonsModule, DomainManagementModule, EditorModule],
  controllers: [TenantAdminController],
  providers: [TenantAdminService, HomepageLayoutService, WebsiteConfigService],
  exports: [TenantAdminService],
})
export class TenantAdminModule {}
