import { Module } from '@nestjs/common';
import { AutopayService } from './autopay.service';
import { AutopayController } from './autopay.controller';

@Module({
  providers: [AutopayService],
  controllers: [AutopayController],
  exports: [AutopayService],
})
export class AutopayModule {}
