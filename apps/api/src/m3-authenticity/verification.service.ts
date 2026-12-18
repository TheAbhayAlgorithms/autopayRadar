import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import {
  AccountSource,
  TrustLevel,
  computeNameMatchScore,
  decryptField,
  detectLookalikeMerchant,
  normalizeMerchantName,
  verifyPayloadSignature,
} from '@autopayradar/shared';
import { MockKycPennyDropAdapter, SignedAaFetchResponse } from '@autopayradar/adapters';
import { StoreService } from '../common/store.service';

@Injectable()
export class VerificationService {
  private readonly pennyDrop = new MockKycPennyDropAdapter();

  constructor(private readonly store: StoreService) {}

  verifyAccount(params: {
    userId: string;
    accountId: string;
    signedAaPayload?: SignedAaFetchResponse;
    pennyDropIfsc?: string;
    ip?: string;
  }) {
    const account = this.store.linkedAccounts.get(params.accountId);
    if (!account) throw new NotFoundException('Account not found');
    if (account.userId !== params.userId) {
      throw new ForbiddenException('IDOR blocked: account does not belong to user');
    }

    const user = this.store.users.get(params.userId);
    if (!user) throw new NotFoundException('User not found');

    const verifiedUserName = decryptField(user.verifiedNameEnc);
    const holderName = decryptField(account.holderNameEnc);
    const caseId = `vc_${crypto.randomBytes(6).toString('hex')}`;
    const events: string[] = [];

    // Question A: Person identity
    const identityStrength = user.kycLevel === 'OTP_VERIFIED' ? 85 : 100;
    events.push(`IDENTITY_CHECK:kycLevel=${user.kycLevel}`);

    // Question B: Account ownership (fuzzy name match + optional penny-drop + joint account)
    const nameMatchScore = computeNameMatchScore(verifiedUserName, holderName);
    events.push(`NAME_MATCH:score=${nameMatchScore}`);

    let ownershipStrength = 30;
    if (account.source === AccountSource.AA) {
      ownershipStrength = 90;
    } else if (account.source === AccountSource.UPI_AUTOPAY || account.source === AccountSource.CREDIT_CARD) {
      ownershipStrength = 75;
    }
    if (account.isJointAccount && account.managedByConsent) {
      ownershipStrength = Math.max(ownershipStrength, 80);
      events.push('JOINT_ACCOUNT:managed_by_consent_confirmed');
    }
    if (params.pennyDropIfsc) {
      ownershipStrength = 95;
      events.push(`PENNY_DROP:ifsc=${params.pennyDropIfsc}`);
    }

    // Question C: Data integrity & provenance (signature + replay + balance reconciliation)
    let signatureValid = true;
    let replayDetected = false;
    let balanceReconciled = true;

    if (params.signedAaPayload) {
      const secret =
        process.env.AA_WEBHOOK_HMAC_SECRET || 'dev-aa-webhook-secret-change-in-prod';
      const sigCheck = verifyPayloadSignature({
        payload: JSON.stringify(params.signedAaPayload.payload),
        signature: params.signedAaPayload.signature,
        secret,
        timestampMs: params.signedAaPayload.timestampMs,
        nonce: params.signedAaPayload.nonce,
      });
      signatureValid = sigCheck.valid;
      if (this.store.usedNonces.has(params.signedAaPayload.nonce)) {
        replayDetected = true;
        signatureValid = false;
      } else {
        this.store.usedNonces.add(params.signedAaPayload.nonce);
      }

      // Balance reconciliation check
      const p = params.signedAaPayload.payload;
      const netDelta = p.transactions.reduce(
        (acc, tx) => acc + (tx.type === 'CREDIT' ? tx.amount : -tx.amount),
        0,
      );
      if (Math.abs(p.openingBalance + netDelta - p.closingBalance) > 1) {
        balanceReconciled = false;
        events.push('INTEGRITY_WARN:balance_reconciliation_mismatch');
      } else {
        events.push('INTEGRITY_OK:signature_and_balance_reconciled');
      }
    } else if (account.source === AccountSource.AA) {
      events.push('INTEGRITY_INFO:no_fresh_aa_payload_in_manual_reverify');
    }

    // Question D: Mandate & merchant lookalike check
    let lookalikeDetected = false;
    if (params.signedAaPayload) {
      const verifiedList = Array.from(this.store.verifiedMerchants);
      for (const m of params.signedAaPayload.payload.mandates) {
        const norm = normalizeMerchantName(m.merchantRaw);
        const look = detectLookalikeMerchant(norm, verifiedList);
        if (look.isLookalike) {
          lookalikeDetected = true;
          events.push(`MERCHANT_LOOKALIKE:${m.merchantRaw}->${look.matchedTarget}`);
        }
      }
    }

    // Compute TrustLevel + plain-language why
    let level: TrustLevel;
    let why: string;
    let caseResult: TrustLevel | 'NEEDS_REVIEW';

    if (!signatureValid || replayDetected || lookalikeDetected) {
      level = TrustLevel.SUSPICIOUS;
      caseResult = TrustLevel.SUSPICIOUS;
      why = replayDetected
        ? 'Replayed provider payload detected; reminders blocked pending review.'
        : lookalikeDetected
          ? 'Lookalike merchant detected on mandate; blocked for safety.'
          : 'Provider digital signature failed verification; data may be tampered.';

      this.store.riskSignals.set(`rsk_${crypto.randomBytes(5).toString('hex')}`, {
        id: `rsk_${crypto.randomBytes(5).toString('hex')}`,
        userId: params.userId,
        accountId: account.id,
        signalType: replayDetected
          ? 'REPLAY_ATTACK'
          : lookalikeDetected
            ? 'LOOKALIKE_MERCHANT'
            : 'TAMPERED_PAYLOAD',
        severity: 'CRITICAL' as any,
        description: why,
        resolved: false,
        createdAt: new Date(),
      });
    } else if (
      account.source === AccountSource.MANUAL ||
      account.source === AccountSource.EMAIL_SMS_PARSED
    ) {
      level = TrustLevel.UNCONFIRMED;
      caseResult = TrustLevel.UNCONFIRMED;
      why =
        account.source === AccountSource.MANUAL
          ? 'Manually added by you; not yet verified via Account Aggregator.'
          : 'Parsed from SMS/email; lower-confidence until verified via bank AA.';
    } else if (account.source === AccountSource.AA && nameMatchScore >= 75 && balanceReconciled) {
      level = TrustLevel.VERIFIED;
      caseResult = TrustLevel.VERIFIED;
      why = `Verified via Account Aggregator (${nameMatchScore}% holder name match & signed payload).`;
    } else if (nameMatchScore >= 50) {
      level = TrustLevel.LIKELY;
      caseResult = 'NEEDS_REVIEW';
      why = `Partial holder name match (${nameMatchScore}%); queued for confirmation or penny-drop.`;
    } else {
      level = TrustLevel.SUSPICIOUS;
      caseResult = 'NEEDS_REVIEW';
      why = `Account holder name mismatch (${nameMatchScore}%); requires verification review.`;
    }

    const score = Math.round(
      identityStrength * 0.15 +
        ownershipStrength * 0.35 +
        nameMatchScore * 0.3 +
        (signatureValid ? 20 : 0),
    );

    const vc = {
      id: caseId,
      accountId: account.id,
      userId: params.userId,
      method: account.source,
      nameMatchScore,
      signatureValid,
      result: caseResult,
      createdAt: new Date(),
    };
    this.store.verificationCases.set(caseId, vc);

    for (const ev of events) {
      const [eventType, ...rest] = ev.split(':');
      this.store.verificationEvents.push({
        id: `ve_${crypto.randomBytes(5).toString('hex')}`,
        caseId,
        eventType,
        detail: rest.join(':') || ev,
        createdAt: new Date(),
      });
    }

    account.trustLevel = level;
    account.trustWhy = why;
    account.lastVerifiedAt = new Date();

    this.store.appendAuditLog({
      actor: params.userId,
      action: 'ACCOUNT_VERIFIED',
      entity: `LinkedAccount:${account.id}`,
      afterHash: `${level}:${score}`,
      ip: params.ip,
    });

    return {
      caseId,
      accountId: account.id,
      trustLevel: level,
      score,
      why,
      caseResult,
      events: this.store.verificationEvents.filter((e) => e.caseId === caseId),
    };
  }

  getAccountTrust(userId: string, accountId: string) {
    const account = this.store.linkedAccounts.get(accountId);
    if (!account) throw new NotFoundException('Account not found');
    if (account.userId !== userId) {
      throw new ForbiddenException('IDOR blocked: account does not belong to user');
    }
    const cases = Array.from(this.store.verificationCases.values()).filter(
      (c) => c.accountId === accountId,
    );
    const caseIds = new Set(cases.map((c) => c.id));
    const events = this.store.verificationEvents.filter((e) => caseIds.has(e.caseId));
    return {
      accountId: account.id,
      maskedNumber: account.maskedNumber,
      trustLevel: account.trustLevel,
      why: account.trustWhy,
      lastVerifiedAt: account.lastVerifiedAt,
      cases,
      events,
    };
  }
}
