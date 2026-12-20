import { Module } from '@nestjs/common';
import { DomainManagementController } from './domains.controller.js';
import { DomainManagementService } from './domains.service.js';

@Module({
  controllers: [DomainManagementController],
  providers: [DomainManagementService],
  exports: [DomainManagementService],
})
export class DomainManagementModule {}
