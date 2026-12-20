import { Module } from '@nestjs/common';
import { PlanManagementController } from './plans.controller.js';
import { PlanManagementService } from './plans.service.js';

@Module({
  controllers: [PlanManagementController],
  providers: [PlanManagementService],
  exports: [PlanManagementService],
})
export class PlanManagementModule {}
