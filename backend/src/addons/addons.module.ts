import { Module } from '@nestjs/common';
import { AddonsService } from './addons.service.js';

@Module({
  providers: [AddonsService],
  exports: [AddonsService],
})
export class AddonsModule {}
