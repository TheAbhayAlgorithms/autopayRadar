import { Controller, Get, Ip, Param, Post, Body, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/auth.guard';
import { VerificationService } from './verification.service';

@ApiTags('M3 Authenticity & Verification')
@Controller('v1/accounts')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class VerificationController {
  constructor(private readonly verificationService: VerificationService) {}

  @Post(':id/verify')
  verify(
    @Req() req: { user: { userId: string } },
    @Param('id') id: string,
    @Body() body: { pennyDropIfsc?: string },
    @Ip() ip: string,
  ) {
    return this.verificationService.verifyAccount({
      userId: req.user.userId,
      accountId: id,
      pennyDropIfsc: body?.pennyDropIfsc,
      ip,
    });
  }

  @Get(':id/trust')
  getTrust(@Req() req: { user: { userId: string } }, @Param('id') id: string) {
    return this.verificationService.getAccountTrust(req.user.userId, id);
  }
}
