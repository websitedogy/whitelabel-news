import './instrument.js';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './bootstrap.config.js';
import { AxiomLoggerService } from './logging/axiom-logger.service.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });

  const logger = app.get(AxiomLoggerService);
  app.useLogger(logger);
  app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true });

  configureApp(app);

  await app.listen(process.env.PORT ?? 4000);
  logger.log(
    `API runtime listening on port ${process.env.PORT ?? 4000}.`,
    'Bootstrap',
  );
}

await bootstrap();
