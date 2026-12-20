import { Global, Module } from '@nestjs/common';
import { ResendService } from './resend.service.js';

@Global()
@Module({
  providers: [ResendService],
  exports: [ResendService],
})
export class EmailModule {}
