import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ChannelType } from '@autopayradar/shared';
import { JwtAuthGuard } from '../common/auth.guard';
import { ReminderEngineService } from './reminder.service';
import { AutopayService } from '../m5-autopay/autopay.service';

@ApiTags('M6 Reminder Engine')
@Controller('v1/reminders')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ReminderController {
  constructor(
    private readonly reminderService: ReminderEngineService,
    private readonly autopayService: AutopayService,
  ) {}

  @Post('rules')
  configureRule(
    @Req() req: { user: { userId: string } },
    @Body()
    body: {
      itemId?: string;
      leadDays?: number[];
      timeOfDay?: string;
      channels?: ChannelType[];
      quietStart?: string;
      quietEnd?: string;
      repeatPolicy?: 'ESCALATE_6H' | 'NONE';
    },
  ) {
    const rule = this.reminderService.configureRule(req.user.userId, body);
    const items = this.autopayService.listAutopays(req.user.userId);
    for (const item of items) {
      if (!body.itemId || body.itemId === item.id) {
        this.reminderService.planRemindersForItem(item);
      }
    }
    return rule;
  }

  @Get('upcoming')
  upcoming(@Req() req: { user: { userId: string } }) {
    return this.reminderService.listUpcoming(req.user.userId);
  }

  @Post(':id/ack')
  ack(@Req() req: { user: { userId: string } }, @Param('id') id: string) {
    return this.reminderService.ackReminder(req.user.userId, id);
  }

  @Post(':id/snooze')
  snooze(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() body: { snoozeMinutes?: number },
  ) {
    return this.reminderService.snoozeReminder(req.user.userId, id, body?.snoozeMinutes);
  }
}
