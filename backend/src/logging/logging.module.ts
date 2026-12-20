import { Global, Module } from '@nestjs/common';
import { AxiomLoggerService } from './axiom-logger.service.js';

@Global()
@Module({
  providers: [AxiomLoggerService],
  exports: [AxiomLoggerService],
})
export class LoggingModule {}
