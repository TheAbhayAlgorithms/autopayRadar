import { Module } from '@nestjs/common';
import { ReminderEngineService } from './reminder.service';
import { ReminderController } from './reminder.controller';
import { NotificationsModule } from '../m7-notifications/notifications.module';
import { AutopayModule } from '../m5-autopay/autopay.module';

@Module({
  imports: [NotificationsModule, AutopayModule],
  providers: [ReminderEngineService],
  controllers: [ReminderController],
  exports: [ReminderEngineService],
})
export class RemindersModule {}
