import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminRole, TrustLevel } from '@autopayradar/shared';
import { StoreService } from '../common/store.service';

@ApiTags('M13 Admin & Support Console')
@Controller('v1/admin')
export class AdminController {
  constructor(private readonly store: StoreService) {}

  private assertAdmin(adminId?: string, allowedRoles?: AdminRole[]) {
    if (!adminId) throw new ForbiddenException('Missing x-admin-id header');
    const admin = this.store.adminUsers.get(adminId);
    if (!admin || !admin.mfaActive) {
      throw new ForbiddenException('Admin MFA required or unknown admin');
    }
    if (allowedRoles && !allowedRoles.includes(admin.role)) {
      throw new ForbiddenException(`Role ${admin.role} lacks permission`);
    }
    return admin;
  }

  @Get('cases')
  listVerificationCases(@Headers('x-admin-id') adminId?: string) {
    this.assertAdmin(adminId, [
      AdminRole.SUPER_ADMIN,
      AdminRole.VERIFICATION_REVIEWER,
      AdminRole.COMPLIANCE_OFFICER,
    ]);
    // Return masked PII view only
    return Array.from(this.store.verificationCases.values()).map((c) => {
      const acc = this.store.linkedAccounts.get(c.accountId);
      return {
        caseId: c.id,
        accountId: c.accountId,
        maskedNumber: acc?.maskedNumber ?? 'XXXX',
        institution: acc?.institution ?? 'Unknown',
        nameMatchScore: c.nameMatchScore,
        signatureValid: c.signatureValid,
        result: c.result,
        createdAt: c.createdAt,
      };
    });
  }

  @Post('cases/:id/resolve')
  resolveCase(
    @Headers('x-admin-id') adminId: string | undefined,
    @Param('id') id: string,
    @Body() body: { decision: TrustLevel; note?: string },
  ) {
    const admin = this.assertAdmin(adminId, [
      AdminRole.SUPER_ADMIN,
      AdminRole.VERIFICATION_REVIEWER,
    ]);
    const vc = this.store.verificationCases.get(id);
    if (!vc) throw new NotFoundException('Verification case not found');

    vc.result = body.decision;
    vc.reviewerId = admin.id;
    const acc = this.store.linkedAccounts.get(vc.accountId);
    if (acc) {
      acc.trustLevel = body.decision;
      acc.trustWhy = body.note || `Reviewed by compliance/verification team (${body.decision}).`;
    }
    this.store.appendAuditLog({
      actor: admin.id,
      action: 'ADMIN_CASE_RESOLVED',
      entity: `VerificationCase:${id}`,
      afterHash: body.decision,
    });
    return { resolved: true, case: vc };
  }

  @Get('audit')
  getAuditLogs(@Headers('x-admin-id') adminId?: string) {
    this.assertAdmin(adminId, [AdminRole.SUPER_ADMIN, AdminRole.COMPLIANCE_OFFICER]);
    return {
      chainVerification: this.store.verifyAuditChain(),
      entries: this.store.auditLogs,
    };
  }
}
