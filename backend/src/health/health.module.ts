import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { QueuesModule } from '../queues/queues.module.js';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { SystemHealthController } from './system-health.controller.js';
import { SystemHealthService } from './system-health.service.js';

@Global()
@Module({
  imports: [DatabaseModule, QueuesModule],
  controllers: [HealthController, SystemHealthController],
  providers: [HealthService, SystemHealthService],
  exports: [HealthService, SystemHealthService],
})
export class HealthModule {}
