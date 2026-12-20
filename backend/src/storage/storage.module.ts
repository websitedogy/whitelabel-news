import { Global, Module } from '@nestjs/common';
import { CloudflareImagesService } from './cloudflare-images.service.js';
import { R2Service } from './r2.service.js';
import { StorageMonitoringController } from './storage-monitoring.controller.js';
import { StorageMonitoringService } from './storage-monitoring.service.js';

@Global()
@Module({
  controllers: [StorageMonitoringController],
  providers: [R2Service, CloudflareImagesService, StorageMonitoringService],
  exports: [R2Service, CloudflareImagesService, StorageMonitoringService],
})
export class StorageModule {}
