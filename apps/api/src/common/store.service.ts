import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  AdminRole,
  AutopayConfidence,
  AutopayFrequency,
  ChannelType,
  ReminderStatus,
  RiskSeverity,
  TrustLevel,
  UserAutopayStatus,
  computeAuditHash,
} from '@autopayradar/shared';

export interface UserRecord {
  id: string;
  mobileHash: string;
  mobileEncrypted: string;
  emailEncrypted?: string;
  verifiedNameEnc: string;
  kycLevel: string;
  timezone: string;
  locale: string;
  securityPhraseEnc: string;
  securityPhraseHash: string;
  isMinor: boolean;
  status: string;
  createdAt: Date;
}

export interface SessionRecord {
  id: string;
  userId: string;
  deviceId: string;
  refreshTokenHash: string;
  mfaVerified: boolean;
  expiresAt: Date;
  revokedAt?: Date;
  createdAt: Date;
}

export interface DeviceRecord {
  id: string;
  userId: string;
  fingerprint: string;
  label: string;
  trusted: boolean;
  passkeyId?: string;
  lastSeenAt: Date;
}

export interface LinkedAccountRecord {
  id: string;
  userId: string;
  institution: string;
  accountNumberEnc: string;
  maskedNumber: string;
  holderNameEnc: string;
  type: 'BANK' | 'UPI_AUTOPAY' | 'CREDIT_CARD';
  source: string;
  isJointAccount: boolean;
  managedByConsent: boolean;
  consentId?: string;
  trustLevel: TrustLevel;
  trustWhy: string;
  lastVerifiedAt?: Date;
  status: 'ACTIVE' | 'STALE' | 'REVOKED' | 'DISCONNECTED';
  createdAt: Date;
}

export interface ConsentArtefactRecord {
  id: string;
  userId: string;
  consentId: string;
  artefactRef: string;
  provider: string;
  scope: string[];
  status: 'APPROVED' | 'EXPIRED' | 'REVOKED';
  expiresAt: Date;
  revokedAt?: Date;
  createdAt: Date;
}

export interface VerificationCaseRecord {
  id: string;
  accountId: string;
  userId: string;
  method: string;
  nameMatchScore: number;
  signatureValid: boolean;
  result: TrustLevel | 'NEEDS_REVIEW';
  reviewerId?: string;
  createdAt: Date;
}

export interface VerificationEventRecord {
  id: string;
  caseId: string;
  eventType: string;
  detail: string;
  createdAt: Date;
}

export interface RawFetchRecord {
  id: string;
  accountId: string;
  source: string;
  consentId?: string;
  fetchId: string;
  payloadHash: string;
  signatureOk: boolean;
  fetchedAt: Date;
}

export interface TransactionRecord {
  id: string;
  accountId: string;
  externalTxId: string;
  postedAt: Date;
  amount: number;
  type: 'DEBIT' | 'CREDIT';
  merchantRaw: string;
  merchantNorm: string;
  mandateRef?: string;
  source: string;
  provenanceHash: string;
}

export interface AutopayItemRecord {
  id: string;
  userId: string;
  accountId: string;
  merchantName: string;
  merchantRaw: string;
  mandateRef?: string;
  amountMin: number;
  amountMax: number;
  isVariable: boolean;
  frequency: AutopayFrequency;
  nextDebitDate: Date;
  confidence: AutopayConfidence;
  trustLevel: TrustLevel;
  trustWhy: string;
  userStatus: UserAutopayStatus;
  sourcePriority: number; // AA=3, UPI/CC=2, PARSED/MANUAL=1
  createdAt: Date;
}

export interface ReminderRuleRecord {
  id: string;
  userId: string;
  itemId?: string;
  leadDays: number[];
  timeOfDay: string;
  channels: ChannelType[];
  quietStart?: string;
  quietEnd?: string;
  repeatPolicy: 'ESCALATE_6H' | 'NONE';
}

export interface ReminderInstanceRecord {
  id: string;
  userId: string;
  itemId: string;
  debitDateYmd: string;
  leadDays: number;
  channel: ChannelType;
  fireAt: Date;
  status: ReminderStatus;
  idempotencyKey: string;
  snoozedUntil?: Date;
  createdAt: Date;
}

export interface DeliveryAttemptRecord {
  id: string;
  reminderId: string;
  channel: ChannelType;
  providerMessageId?: string;
  delivered: boolean;
  error?: string;
  attemptedAt: Date;
}

export interface InAppMessageRecord {
  id: string;
  userId: string;
  reminderId?: string;
  title: string;
  body: string;
  securityPhrase: string;
  readAt?: Date;
  createdAt: Date;
}

export interface RiskSignalRecord {
  id: string;
  userId: string;
  accountId?: string;
  itemId?: string;
  signalType: string;
  severity: RiskSeverity;
  description: string;
  resolved: boolean;
  createdAt: Date;
}

export interface DisputeCaseRecord {
  id: string;
  userId: string;
  riskId: string;
  status: 'OPEN' | 'RESOLVED';
  checklist: string[];
  createdAt: Date;
}

export interface ConsentLedgerRecord {
  id: string;
  userId: string;
  purpose: string;
  scope: string[];
  grantedAt: Date;
  expiresAt: Date;
  revokedAt?: Date;
  artefactRef: string;
}

export interface DataRequestRecord {
  id: string;
  userId: string;
  requestType: 'EXPORT' | 'DELETE';
  status: 'COMPLETED' | 'PENDING';
  completedAt?: Date;
  createdAt: Date;
}

export interface AuditLogRecord {
  id: string;
  actor: string;
  action: string;
  entity: string;
  beforeHash?: string;
  afterHash?: string;
  prevHash: string;
  entryHash: string;
  ip: string;
  timestamp: Date;
}

@Injectable()
export class StoreService {
  users = new Map<string, UserRecord>();
  usersByMobileHash = new Map<string, string>();
  sessions = new Map<string, SessionRecord>();
  devices = new Map<string, DeviceRecord>();
  otpChallenges = new Map<string, { code: string; expiresAt: Date; attempts: number }>();
  rateLimits = new Map<string, { count: number; resetAt: number }>();

  linkedAccounts = new Map<string, LinkedAccountRecord>();
  consentArtefacts = new Map<string, ConsentArtefactRecord>();
  verificationCases = new Map<string, VerificationCaseRecord>();
  verificationEvents: VerificationEventRecord[] = [];
  rawFetches = new Map<string, RawFetchRecord>();
  usedNonces = new Set<string>();

  transactions = new Map<string, TransactionRecord>();
  verifiedMerchants = new Set<string>([
    'NETFLIX',
    'SPOTIFY',
    'ZERODHA_COIN',
    'HDFC_BANK_CC',
    'AIRTEL',
    'TATA_POWER',
    'LIC_INDIA',
    'AMAZON_PRIME',
  ]);
  autopayItems = new Map<string, AutopayItemRecord>();
  reminderRules = new Map<string, ReminderRuleRecord>();
  reminderInstances = new Map<string, ReminderInstanceRecord>();
  idempotencyIndex = new Set<string>();
  deliveryAttempts: DeliveryAttemptRecord[] = [];
  inAppMessages: InAppMessageRecord[] = [];
  riskSignals = new Map<string, RiskSignalRecord>();
  disputeCases = new Map<string, DisputeCaseRecord>();
  consentLedgers = new Map<string, ConsentLedgerRecord>();
  dataRequests = new Map<string, DataRequestRecord>();
  adminUsers = new Map<string, { id: string; email: string; role: AdminRole; mfaActive: boolean }>();
  auditLogs: AuditLogRecord[] = [];

  constructor() {
    // Seed default admin users for M13
    this.adminUsers.set('admin-1', {
      id: 'admin-1',
      email: 'reviewer@autopayradar.in',
      role: AdminRole.VERIFICATION_REVIEWER,
      mfaActive: true,
    });
    this.adminUsers.set('admin-2', {
      id: 'admin-2',
      email: 'compliance@autopayradar.in',
      role: AdminRole.COMPLIANCE_OFFICER,
      mfaActive: true,
    });
  }

  appendAuditLog(params: {
    actor: string;
    action: string;
    entity: string;
    beforeHash?: string;
    afterHash?: string;
    ip?: string;
  }): AuditLogRecord {
    const prevHash =
      this.auditLogs.length > 0
        ? this.auditLogs[this.auditLogs.length - 1].entryHash
        : 'GENESIS';
    const timestamp = new Date();
    const id = `aud_${crypto.randomBytes(6).toString('hex')}`;
    const entryHash = computeAuditHash(prevHash, {
      id,
      actor: params.actor,
      action: params.action,
      entity: params.entity,
      beforeHash: params.beforeHash ?? null,
      afterHash: params.afterHash ?? null,
      timestamp: timestamp.toISOString(),
    });
    const record: AuditLogRecord = {
      id,
      actor: params.actor,
      action: params.action,
      entity: params.entity,
      beforeHash: params.beforeHash,
      afterHash: params.afterHash,
      prevHash,
      entryHash,
      ip: params.ip || '127.0.0.1',
      timestamp,
    };
    this.auditLogs.push(record);
    return record;
  }

  verifyAuditChain(): { intact: boolean; brokenAtIndex?: number } {
    let expectedPrev = 'GENESIS';
    for (let i = 0; i < this.auditLogs.length; i++) {
      const log = this.auditLogs[i];
      if (log.prevHash !== expectedPrev) {
        return { intact: false, brokenAtIndex: i };
      }
      const recomputed = computeAuditHash(log.prevHash, {
        id: log.id,
        actor: log.actor,
        action: log.action,
        entity: log.entity,
        beforeHash: log.beforeHash ?? null,
        afterHash: log.afterHash ?? null,
        timestamp: log.timestamp.toISOString(),
      });
      if (recomputed !== log.entryHash) {
        return { intact: false, brokenAtIndex: i };
      }
      expectedPrev = log.entryHash;
    }
    return { intact: true };
  }

  checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const existing = this.rateLimits.get(key);
    if (!existing || existing.resetAt <= now) {
      this.rateLimits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (existing.count >= maxRequests) {
      return false;
    }
    existing.count += 1;
    return true;
  }
}
