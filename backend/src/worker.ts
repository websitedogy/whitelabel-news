import './instrument.js';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module.js';
import { AxiomLoggerService } from './logging/axiom-logger.service.js';

async function bootstrapWorker() {
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    bufferLogs: true,
  });

  const logger = app.get(AxiomLoggerService);
  app.useLogger(logger);
  app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true });

  logger.log('BullMQ Worker runtime started.', 'WorkerBootstrap');
}

await bootstrapWorker();
