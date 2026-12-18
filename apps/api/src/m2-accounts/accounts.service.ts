import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  AccountSource,
  TrustLevel,
  encryptField,
  maskAccountNumber,
} from '@autopayradar/shared';
import { MockAccountAggregatorAdapter } from '@autopayradar/adapters';
import { StoreService } from '../common/store.service';
import { VerificationService } from '../m3-authenticity/verification.service';

@Injectable()
export class AccountsService {
  private readonly aaAdapter = new MockAccountAggregatorAdapter();

  constructor(
    private readonly store: StoreService,
    private readonly verificationService: VerificationService,
  ) {}

  async linkAccount(params: {
    userId: string;
    source: AccountSource;
    type: 'BANK' | 'UPI_AUTOPAY' | 'CREDIT_CARD';
    institution: string;
    accountNumber: string;
    holderName: string;
    isJointAccount?: boolean;
    managedByConsent?: boolean;
    vua?: string;
    consentDays?: number;
    tamperAaSignature?: boolean;
    ip?: string;
  }) {
    const accountId = `acc_${crypto.randomBytes(6).toString('hex')}`;
    let consentId: string | undefined;
    let signedAaPayload: Awaited<ReturnType<MockAccountAggregatorAdapter['fetchSignedData']>> | undefined;

    if (params.source === AccountSource.AA) {
      const expiresAt = new Date(Date.now() + (params.consentDays ?? 90) * 86_400_000);
      const consent = await this.aaAdapter.createConsent({
        userId: params.userId,
        vua: params.vua || 'user@onemoney',
        purpose: 'Read-only autopay & mandate detection',
        scope: ['TRANSACTIONS', 'MANDATES', 'BALANCES'],
        expiresAt,
      });
      consentId = consent.consentId;

      this.store.consentArtefacts.set(consent.consentId, {
        id: `ca_${crypto.randomBytes(5).toString('hex')}`,
        userId: params.userId,
        consentId: consent.consentId,
        artefactRef: consent.artefactRef,
        provider: this.aaAdapter.providerName,
        scope: ['TRANSACTIONS', 'MANDATES', 'BALANCES'],
        status: 'APPROVED',
        expiresAt,
        createdAt: new Date(),
      });

      this.store.consentLedgers.set(`cl_${crypto.randomBytes(5).toString('hex')}`, {
        id: `cl_${crypto.randomBytes(5).toString('hex')}`,
        userId: params.userId,
        purpose: 'Read-only autopay & mandate detection via Account Aggregator',
        scope: ['TRANSACTIONS', 'MANDATES', 'BALANCES'],
        grantedAt: new Date(),
        expiresAt,
        artefactRef: consent.artefactRef,
      });

      signedAaPayload = await this.aaAdapter.fetchSignedData(consent.consentId, {
        tamperSignature: params.tamperAaSignature,
      });
    }

    const account = {
      id: accountId,
      userId: params.userId,
      institution: params.institution,
      accountNumberEnc: encryptField(params.accountNumber),
      maskedNumber: maskAccountNumber(params.accountNumber),
      holderNameEnc: encryptField(params.holderName),
      type: params.type,
      source: params.source,
      isJointAccount: Boolean(params.isJointAccount),
      managedByConsent: Boolean(params.managedByConsent),
      consentId,
      trustLevel: TrustLevel.UNCONFIRMED,
      trustWhy: 'Verification pending',
      status: 'ACTIVE' as const,
      createdAt: new Date(),
    };

    this.store.linkedAccounts.set(accountId, account);

    const verification = this.verificationService.verifyAccount({
      userId: params.userId,
      accountId,
      signedAaPayload,
      ip: params.ip,
    });

    return {
      account: this.formatAccount(account),
      verification,
      signedAaPayload,
    };
  }

  listAccounts(userId: string) {
    const accounts = Array.from(this.store.linkedAccounts.values()).filter(
      (a) => a.userId === userId,
    );
    return accounts.map((a) => this.formatAccount(a));
  }

  async revokeAccount(userId: string, accountId: string, ip?: string) {
    const account = this.store.linkedAccounts.get(accountId);
    if (!account) throw new NotFoundException('Account not found');
    if (account.userId !== userId) {
      throw new ForbiddenException('IDOR blocked: account does not belong to user');
    }

    account.status = 'REVOKED';
    if (account.consentId) {
      await this.aaAdapter.revokeConsent(account.consentId);
      const artefact = this.store.consentArtefacts.get(account.consentId);
      if (artefact) {
        artefact.status = 'REVOKED';
        artefact.revokedAt = new Date();
      }
      for (const cl of this.store.consentLedgers.values()) {
        if (artefact && cl.artefactRef === artefact.artefactRef) {
          cl.revokedAt = new Date();
        }
      }
    }

    this.store.appendAuditLog({
      actor: userId,
      action: 'ACCOUNT_REVOKED',
      entity: `LinkedAccount:${accountId}`,
      ip,
    });

    return { revoked: true, account: this.formatAccount(account) };
  }

  private formatAccount(a: any) {
    const artefact = a.consentId ? this.store.consentArtefacts.get(a.consentId) : undefined;
    let consentExpiringSoon = false;
    let status = a.status;
    if (artefact) {
      const daysLeft = (artefact.expiresAt.getTime() - Date.now()) / 86_400_000;
      if (daysLeft <= 0 || artefact.status === 'EXPIRED' || artefact.status === 'REVOKED') {
        status = 'STALE';
      } else if (daysLeft <= 7) {
        consentExpiringSoon = true;
      }
    }
    return {
      id: a.id,
      institution: a.institution,
      maskedNumber: a.maskedNumber,
      type: a.type,
      source: a.source,
      isJointAccount: a.isJointAccount,
      managedByConsent: a.managedByConsent,
      trustLevel: a.trustLevel,
      trustWhy: a.trustWhy,
      status,
      consentExpiringSoon,
      lastVerifiedAt: a.lastVerifiedAt,
    };
  }
}
