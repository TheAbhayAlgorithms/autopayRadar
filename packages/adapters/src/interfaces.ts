import { ChannelType } from '@autopayradar/shared';

export interface AaConsentRequest {
  userId: string;
  vua: string; // e.g., 9876543210@onemoney
  purpose: string;
  scope: string[];
  expiresAt: Date;
}

export interface AaConsentSession {
  consentId: string;
  redirectUrl: string;
  artefactRef: string;
  status: 'PENDING' | 'APPROVED' | 'REVOKED' | 'EXPIRED';
}

export interface AaTransactionRecord {
  txId: string;
  postedAt: string; // ISO
  amount: number;
  type: 'DEBIT' | 'CREDIT';
  merchantRaw: string;
  mandateRef?: string;
  narration: string;
}

export interface AaMandateRecord {
  mandateRef: string; // UMN / SI ID
  merchantRaw: string;
  amountMin: number;
  amountMax: number;
  frequency: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
  nextDebitDate: string; // YYYY-MM-DD
  status: 'ACTIVE' | 'PAUSED' | 'REVOKED';
}

export interface AaFetchPayload {
  fetchId: string;
  consentId: string;
  fetchedAt: string;
  institution: string;
  accountNumber: string;
  holderName: string;
  registeredMobile: string;
  isJointAccount?: boolean;
  openingBalance: number;
  closingBalance: number;
  transactions: AaTransactionRecord[];
  mandates: AaMandateRecord[];
}

export interface SignedAaFetchResponse {
  payload: AaFetchPayload;
  signature: string;
  timestampMs: number;
  nonce: string;
}

export interface AccountAggregatorProvider {
  readonly providerName: string;
  createConsent(req: AaConsentRequest): Promise<AaConsentSession>;
  fetchSignedData(consentId: string, opts?: { tamperSignature?: boolean }): Promise<SignedAaFetchResponse>;
  revokeConsent(consentId: string): Promise<void>;
}

export interface PennyDropRequest {
  accountNumber: string;
  ifsc: string;
  expectedName: string;
}

export interface PennyDropResult {
  verified: boolean;
  beneficiaryName: string;
  referenceId: string;
  provider: string;
}

export interface KycPennyDropProvider {
  verifyAccountOwnership(req: PennyDropRequest): Promise<PennyDropResult>;
}

export interface NotificationDispatchRequest {
  channel: ChannelType;
  recipient: string; // masked or token
  senderId: string;
  templateId: string;
  subject?: string;
  body: string;
  idempotencyKey: string;
}

export interface NotificationDispatchResult {
  delivered: boolean;
  providerMessageId: string;
  channel: ChannelType;
  error?: string;
}

export interface NotificationProvider {
  send(req: NotificationDispatchRequest): Promise<NotificationDispatchResult>;
}
