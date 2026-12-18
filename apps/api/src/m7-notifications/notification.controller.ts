import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/auth.guard';
import { NotificationService } from './notification.service';

@ApiTags('M7 Notifications & Anti-Phishing')
@Controller('v1')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Post('webhooks/delivery')
  deliveryWebhook(@Body() body: any) {
    return this.notificationService.handleDeliveryWebhook(body);
  }

  @Get('messages')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  listMessages(@Req() req: { user: { userId: string } }) {
    return this.notificationService.listInAppMessages(req.user.userId);
  }
}
