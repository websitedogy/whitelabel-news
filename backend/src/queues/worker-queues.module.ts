import { Module } from '@nestjs/common';
import { DefaultProcessor } from './default.processor.js';
import { QueuesModule } from './queues.module.js';

/**
 * Consumer module imported exclusively by WorkerModule (worker.ts).
 */
@Module({
  imports: [QueuesModule],
  providers: [DefaultProcessor],
})
export class WorkerQueuesModule {}
