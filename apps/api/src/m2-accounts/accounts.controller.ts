import { Body, Controller, Delete, Get, Ip, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccountSource } from '@autopayradar/shared';
import { JwtAuthGuard } from '../common/auth.guard';
import { AccountsService } from './accounts.service';

@ApiTags('M2 Account Connection Hub')
@Controller('v1/accounts')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Post('link')
  async link(
    @Req() req: { user: { userId: string } },
    @Body()
    body: {
      source: AccountSource;
      type: 'BANK' | 'UPI_AUTOPAY' | 'CREDIT_CARD';
      institution: string;
      accountNumber: string;
      holderName: string;
      isJointAccount?: boolean;
      managedByConsent?: boolean;
      vua?: string;
    },
    @Ip() ip: string,
  ) {
    const res = await this.accountsService.linkAccount({
      userId: req.user.userId,
      ...body,
      ip,
    });
    return { account: res.account, verification: res.verification };
  }

  @Get()
  list(@Req() req: { user: { userId: string } }) {
    return this.accountsService.listAccounts(req.user.userId);
  }

  @Delete(':id')
  revoke(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
    @Ip() ip: string,
  ) {
    return this.accountsService.revokeAccount(req.user.userId, id, ip);
  }
}
