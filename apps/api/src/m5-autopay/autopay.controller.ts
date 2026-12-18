import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AutopayFrequency, UserAutopayStatus } from '@autopayradar/shared';
import { JwtAuthGuard } from '../common/auth.guard';
import { AutopayService } from './autopay.service';

@ApiTags('M5 Autopay Registry')
@Controller('v1/autopays')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AutopayController {
  constructor(private readonly autopayService: AutopayService) {}

  @Get()
  list(@Req() req: { user: { userId: string } }) {
    return this.autopayService.listAutopays(req.user.userId);
  }

  @Post()
  createManual(
    @Req() req: { user: { userId: string } },
    @Body()
    body: {
      accountId: string;
      merchantRaw: string;
      amountMin: number;
      amountMax?: number;
      frequency: AutopayFrequency;
      nextDebitDate: string;
    },
  ) {
    return this.autopayService.createManualOrParsedItem({
      userId: req.user.userId,
      ...body,
    });
  }

  @Patch(':id')
  patch(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body()
    body: {
      userStatus?: UserAutopayStatus;
      nextDebitDate?: string;
      amountMin?: number;
      amountMax?: number;
    },
  ) {
    return this.autopayService.updateAutopay(req.user.userId, id, body);
  }
}
