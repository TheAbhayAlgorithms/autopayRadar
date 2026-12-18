import { Injectable, OnModuleInit } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  AccountSource,
  AutopayConfidence,
  AutopayFrequency,
  RiskSeverity,
  TrustLevel,
  UserAutopayStatus,
  encryptField,
  hashIdentifier,
  maskAccountNumber,
} from '@autopayradar/shared';
import { StoreService } from './common/store.service';
import { ReminderEngineService } from './m6-reminders/reminder.service';

@Injectable()
export class DemoSeedService implements OnModuleInit {
  constructor(
    private readonly store: StoreService,
    private readonly reminderService: ReminderEngineService,
  ) {}

  onModuleInit() {
    if (process.env.SEED_DEMO !== 'false') {
      this.seedTrickyCases();
    }
  }

  seedTrickyCases() {
    const mobile = '+919876543210';
    const mobileHash = hashIdentifier(mobile);
    if (this.store.usersByMobileHash.has(mobileHash)) return;

    const userId = 'usr_demo_rajesh';
    const phrase = 'Blue Lotus 42';
    this.store.users.set(userId, {
      id: userId,
      mobileHash,
      mobileEncrypted: encryptField(mobile),
      emailEncrypted: encryptField('rajesh.sharma@example.in'),
      verifiedNameEnc: encryptField('Rajesh Kumar Sharma'),
      kycLevel: 'DIGILOCKER_VERIFIED',
      timezone: 'Asia/Kolkata',
      locale: 'en',
      securityPhraseEnc: encryptField(phrase),
      securityPhraseHash: hashIdentifier(phrase),
      isMinor: false,
      status: 'ACTIVE',
      createdAt: new Date(),
    });
    this.store.usersByMobileHash.set(mobileHash, userId);

    // 1. Verified AA Bank Account (Name variant: "R. K. Sharma" vs "Rajesh Kumar Sharma")
    const acc1Id = 'acc_hdfc_aa';
    this.store.linkedAccounts.set(acc1Id, {
      id: acc1Id,
      userId,
      institution: 'HDFC Bank (AA Verified)',
      accountNumberEnc: encryptField('50100048291823'),
      maskedNumber: maskAccountNumber('50100048291823'),
      holderNameEnc: encryptField('R. K. Sharma'),
      type: 'BANK',
      source: AccountSource.AA,
      isJointAccount: false,
      managedByConsent: false,
      consentId: 'aa_consent_demo_1',
      trustLevel: TrustLevel.VERIFIED,
      trustWhy: 'Verified via Account Aggregator (94% fuzzy name match & signed payload).',
      lastVerifiedAt: new Date(),
      status: 'ACTIVE',
      createdAt: new Date(),
    });

    // 2. Joint Account ("managed by me" with holder consent)
    const acc2Id = 'acc_icici_joint';
    this.store.linkedAccounts.set(acc2Id, {
      id: acc2Id,
      userId,
      institution: 'ICICI Joint Savings',
      accountNumberEnc: encryptField('00040155928411'),
      maskedNumber: maskAccountNumber('00040155928411'),
      holderNameEnc: encryptField('Meera Sharma & Rajesh Sharma'),
      type: 'BANK',
      source: AccountSource.AA,
      isJointAccount: true,
      managedByConsent: true,
      consentId: 'aa_consent_demo_2',
      trustLevel: TrustLevel.VERIFIED,
      trustWhy: 'Joint account managed with explicit holder consent.',
      lastVerifiedAt: new Date(),
      status: 'ACTIVE',
      createdAt: new Date(),
    });

    // 3. Expired Consent Account (Stale data warning)
    const acc3Id = 'acc_sbi_expired';
    this.store.linkedAccounts.set(acc3Id, {
      id: acc3Id,
      userId,
      institution: 'SBI Savings (Expired Consent)',
      accountNumberEnc: encryptField('30981234567890'),
      maskedNumber: maskAccountNumber('30981234567890'),
      holderNameEnc: encryptField('Rajesh Kumar Sharma'),
      type: 'BANK',
      source: AccountSource.AA,
      isJointAccount: false,
      managedByConsent: false,
      consentId: 'aa_consent_expired',
      trustLevel: TrustLevel.LIKELY,
      trustWhy: 'AA consent expired mid-cycle; re-consent required for accurate reminders.',
      lastVerifiedAt: new Date(Date.now() - 45 * 86_400_000),
      status: 'STALE',
      createdAt: new Date(),
    });
    this.store.consentArtefacts.set('aa_consent_expired', {
      id: 'ca_expired',
      userId,
      consentId: 'aa_consent_expired',
      artefactRef: 'ART-EXPIRED-001',
      provider: 'MOCK_AA_FINVU_SANDBOX',
      scope: ['TRANSACTIONS', 'MANDATES'],
      status: 'EXPIRED',
      expiresAt: new Date(Date.now() - 86_400_000),
      createdAt: new Date(Date.now() - 91 * 86_400_000),
    });

    this.store.consentLedgers.set('cl_demo_1', {
      id: 'cl_demo_1',
      userId,
      purpose: 'Read-only autopay & mandate detection via Account Aggregator',
      scope: ['TRANSACTIONS', 'MANDATES', 'BALANCES'],
      grantedAt: new Date(Date.now() - 10 * 86_400_000),
      expiresAt: new Date(Date.now() + 80 * 86_400_000),
      artefactRef: 'ART-HDFC-001',
    });

    // Autopay Items covering tricky cases
    const items = [
      {
        id: 'ap_netflix_verified',
        userId,
        accountId: acc1Id,
        merchantName: 'NETFLIX',
        merchantRaw: 'RAZORPAY*NETFLIX',
        mandateRef: 'UMN-NETFLIX-001',
        amountMin: 649,
        amountMax: 649,
        isVariable: false,
        frequency: AutopayFrequency.MONTHLY,
        nextDebitDate: new Date('2026-12-20T00:00:00.000Z'), // Sunday -> holiday shifted
        confidence: AutopayConfidence.VERIFIED,
        trustLevel: TrustLevel.VERIFIED,
        trustWhy: 'Confirmed UPI AutoPay UMN-NETFLIX-001 (weekend shift-aware).',
        userStatus: UserAutopayStatus.CONFIRMED,
        sourcePriority: 3,
        createdAt: new Date(),
      },
      {
        id: 'ap_cc_variable',
        userId,
        accountId: acc1Id,
        merchantName: 'HDFC_BANK_CC',
        merchantRaw: 'HDFC BANK CREDIT CARD',
        mandateRef: 'SI-HDFC-CC-882',
        amountMin: 14500,
        amountMax: 22800,
        isVariable: true,
        frequency: AutopayFrequency.MONTHLY,
        nextDebitDate: new Date('2026-12-28T00:00:00.000Z'),
        confidence: AutopayConfidence.VERIFIED,
        trustLevel: TrustLevel.VERIFIED,
        trustWhy: 'Variable-amount credit card bill; showing estimated range.',
        userStatus: UserAutopayStatus.CONFIRMED,
        sourcePriority: 3,
        createdAt: new Date(),
      },
      {
        id: 'ap_monthend_sip',
        userId,
        accountId: acc2Id,
        merchantName: 'ZERODHA_COIN',
        merchantRaw: 'BILLDESK*ZERODHA_COIN',
        mandateRef: 'SI-ZERODHA-991',
        amountMin: 5000,
        amountMax: 5000,
        isVariable: false,
        frequency: AutopayFrequency.MONTHLY,
        nextDebitDate: new Date('2026-12-31T00:00:00.000Z'), // Month-end 31st
        confidence: AutopayConfidence.VERIFIED,
        trustLevel: TrustLevel.VERIFIED,
        trustWhy: 'Joint account SIP mandate verified with holder consent.',
        userStatus: UserAutopayStatus.CONFIRMED,
        sourcePriority: 3,
        createdAt: new Date(),
      },
      {
        id: 'ap_sms_unconfirmed',
        userId,
        accountId: acc3Id,
        merchantName: 'TATA_POWER',
        merchantRaw: 'TATA POWER MUMBAI',
        amountMin: 1850,
        amountMax: 2400,
        isVariable: true,
        frequency: AutopayFrequency.MONTHLY,
        nextDebitDate: new Date('2026-12-24T00:00:00.000Z'),
        confidence: AutopayConfidence.UNCONFIRMED,
        trustLevel: TrustLevel.UNCONFIRMED,
        trustWhy: 'Parsed from SMS; never used for balance-shortfall claims.',
        userStatus: UserAutopayStatus.PENDING,
        sourcePriority: 1,
        createdAt: new Date(),
      },
      {
        id: 'ap_lookalike_suspicious',
        userId,
        accountId: acc1Id,
        merchantName: 'NETFLlX',
        merchantRaw: 'UPI/NETFLlX_SUB',
        mandateRef: 'UMN-FAKE-999',
        amountMin: 1999,
        amountMax: 1999,
        isVariable: false,
        frequency: AutopayFrequency.MONTHLY,
        nextDebitDate: new Date('2026-12-23T00:00:00.000Z'),
        confidence: AutopayConfidence.LIKELY,
        trustLevel: TrustLevel.SUSPICIOUS,
        trustWhy: 'Homoglyph lookalike of verified merchant NETFLIX; reminders blocked.',
        userStatus: UserAutopayStatus.PENDING,
        sourcePriority: 2,
        createdAt: new Date(),
      },
    ];

    for (const item of items) {
      this.store.autopayItems.set(item.id, item);
      this.reminderService.planRemindersForItem(item);
    }

    // Seed RiskSignals (Lookalike + Tampered Payload)
    this.store.riskSignals.set('rsk_lookalike_1', {
      id: 'rsk_lookalike_1',
      userId,
      accountId: acc1Id,
      itemId: 'ap_lookalike_suspicious',
      signalType: 'LOOKALIKE_MERCHANT',
      severity: RiskSeverity.CRITICAL,
      description: 'Mandate merchant "NETFLlX" is a homoglyph lookalike of verified "NETFLIX".',
      resolved: false,
      createdAt: new Date(),
    });
    this.store.riskSignals.set('rsk_tampered_1', {
      id: 'rsk_tampered_1',
      userId,
      accountId: acc3Id,
      signalType: 'TAMPERED_PAYLOAD',
      severity: RiskSeverity.HIGH,
      description: 'Rejected AA webhook payload with invalid HMAC signature.',
      resolved: false,
      createdAt: new Date(),
    });

    // Seed in-app message mirror sample
    this.store.inAppMessages.push({
      id: `msg_${crypto.randomBytes(4).toString('hex')}`,
      userId,
      title: 'AutoPayRadar: NETFLIX (₹649)',
      body: `[Security Phrase: ${phrase}] Upcoming debit for NETFLIX (₹649) on 2026-12-20 from A/C XXXX1823. (We never ask for OTP, PIN, or CVV.)`,
      securityPhrase: phrase,
      createdAt: new Date(),
    });

    this.store.appendAuditLog({
      actor: 'SYSTEM_SEED',
      action: 'DEMO_CORPUS_INITIALIZED',
      entity: `User:${userId}`,
    });
  }
}
