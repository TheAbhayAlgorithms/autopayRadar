import { Controller, ForbiddenException, Get, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import * as crypto from 'crypto';
import { JwtAuthGuard } from '../common/auth.guard';
import { StoreService } from '../common/store.service';

@ApiTags('M11 Fraud & Risk Detection')
@Controller('v1/risk')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class RiskController {
  constructor(private readonly store: StoreService) {}

  @Get('alerts')
  listAlerts(@Req() req: { user: { userId: string } }) {
    return Array.from(this.store.riskSignals.values()).filter(
      (r) => r.userId === req.user.userId,
    );
  }

  @Post(':id/not-me')
  markNotMe(@Req() req: { user: { userId: string } }, @Param('id') id: string) {
    const risk = this.store.riskSignals.get(id);
    if (!risk) throw new NotFoundException('Risk alert not found');
    if (risk.userId !== req.user.userId) {
      throw new ForbiddenException('IDOR blocked: risk alert does not belong to user');
    }

    const dispute = {
      id: `dsp_${crypto.randomBytes(5).toString('hex')}`,
      userId: req.user.userId,
      riskId: risk.id,
      status: 'OPEN' as const,
      checklist: [
        '1. Open your bank or UPI app and revoke the suspect mandate immediately.',
        '2. Do NOT share any OTP, PIN, or CVV with callers claiming to cancel it.',
        '3. Report unauthorised e-mandate to your bank grievance desk & NPCI/RBI Ombudsman if debited.',
        '4. AutoPayRadar has suppressed all reminders for this suspect item.',
      ],
      createdAt: new Date(),
    };
    this.store.disputeCases.set(dispute.id, dispute);
    risk.resolved = true;

    this.store.appendAuditLog({
      actor: req.user.userId,
      action: 'RISK_MARKED_NOT_ME',
      entity: `RiskSignal:${risk.id}`,
    });

    return dispute;
  }
}
