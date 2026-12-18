import { Controller, ForbiddenException, Get, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import * as crypto from 'crypto';
import { JwtAuthGuard } from '../common/auth.guard';
import { StoreService } from '../common/store.service';

@ApiTags('M12 Consent, Privacy & DPDP Act 2023')
@Controller('v1')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PrivacyController {
  constructor(private readonly store: StoreService) {}

  @Get('consents')
  listConsents(@Req() req: { user: { userId: string } }) {
    return Array.from(this.store.consentLedgers.values()).filter(
      (c) => c.userId === req.user.userId,
    );
  }

  @Post('consents/:id/revoke')
  revokeConsent(@Req() req: { user: { userId: string } }, @Param('id') id: string) {
    const ledger = this.store.consentLedgers.get(id);
    if (!ledger) throw new NotFoundException('Consent record not found');
    if (ledger.userId !== req.user.userId) {
      throw new ForbiddenException('IDOR blocked: consent does not belong to user');
    }
    ledger.revokedAt = new Date();
    for (const acc of this.store.linkedAccounts.values()) {
      if (acc.userId === req.user.userId) {
        acc.status = 'STALE';
      }
    }
    this.store.appendAuditLog({
      actor: req.user.userId,
      action: 'CONSENT_REVOKED',
      entity: `ConsentLedger:${id}`,
    });
    return { revoked: true, ledger };
  }

  @Post('privacy/export')
  exportData(@Req() req: { user: { userId: string } }) {
    const userId = req.user.userId;
    const reqRecord = {
      id: `dr_${crypto.randomBytes(5).toString('hex')}`,
      userId,
      requestType: 'EXPORT' as const,
      status: 'COMPLETED' as const,
      completedAt: new Date(),
      createdAt: new Date(),
    };
    this.store.dataRequests.set(reqRecord.id, reqRecord);
    return {
      request: reqRecord,
      grievanceOfficer: process.env.GRIEVANCE_OFFICER_EMAIL || 'grievance@autopayradar.in',
      exportedAt: new Date().toISOString(),
      accounts: Array.from(this.store.linkedAccounts.values())
        .filter((a) => a.userId === userId)
        .map((a) => ({ id: a.id, institution: a.institution, maskedNumber: a.maskedNumber, trustLevel: a.trustLevel })),
      autopays: Array.from(this.store.autopayItems.values()).filter((i) => i.userId === userId),
      consents: Array.from(this.store.consentLedgers.values()).filter((c) => c.userId === userId),
    };
  }

  @Post('privacy/delete')
  deleteAccountData(@Req() req: { user: { userId: string } }) {
    const userId = req.user.userId;
    for (const [k, v] of this.store.linkedAccounts.entries()) {
      if (v.userId === userId) this.store.linkedAccounts.delete(k);
    }
    for (const [k, v] of this.store.autopayItems.entries()) {
      if (v.userId === userId) this.store.autopayItems.delete(k);
    }
    for (const [k, v] of this.store.reminderInstances.entries()) {
      if (v.userId === userId) this.store.reminderInstances.delete(k);
    }
    const reqRecord = {
      id: `dr_${crypto.randomBytes(5).toString('hex')}`,
      userId,
      requestType: 'DELETE' as const,
      status: 'COMPLETED' as const,
      completedAt: new Date(),
      createdAt: new Date(),
    };
    this.store.dataRequests.set(reqRecord.id, reqRecord);
    this.store.appendAuditLog({
      actor: userId,
      action: 'DPDP_ERASURE_COMPLETED',
      entity: `User:${userId}`,
    });
    return { erased: true, request: reqRecord };
  }
}
