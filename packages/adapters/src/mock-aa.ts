import * as crypto from 'crypto';
import { signPayload } from '@autopayradar/shared';
import {
  AccountAggregatorProvider,
  AaConsentRequest,
  AaConsentSession,
  AaFetchPayload,
  SignedAaFetchResponse,
} from './interfaces';

export class MockAccountAggregatorAdapter implements AccountAggregatorProvider {
  readonly providerName = 'MOCK_AA_FINVU_SANDBOX';
  private consents = new Map<string, AaConsentSession & { req: AaConsentRequest }>();
  private webhookSecret: string;

  constructor(webhookSecret?: string) {
    this.webhookSecret =
      webhookSecret || process.env.AA_WEBHOOK_HMAC_SECRET || 'dev-aa-webhook-secret-change-in-prod';
  }

  async createConsent(req: AaConsentRequest): Promise<AaConsentSession> {
    const consentId = `aa_consent_${crypto.randomBytes(6).toString('hex')}`;
    const session: AaConsentSession & { req: AaConsentRequest } = {
      consentId,
      redirectUrl: `https://aa-sandbox.autopayradar.local/consent/${consentId}`,
      artefactRef: `ART-${consentId.toUpperCase()}`,
      status: 'APPROVED', // Auto-approved in local sandbox
      req,
    };
    this.consents.set(consentId, session);
    return {
      consentId: session.consentId,
      redirectUrl: session.redirectUrl,
      artefactRef: session.artefactRef,
      status: session.status,
    };
  }

  async fetchSignedData(
    consentId: string,
    opts?: { tamperSignature?: boolean },
  ): Promise<SignedAaFetchResponse> {
    const session = this.consents.get(consentId);
    if (session && session.status === 'REVOKED') {
      throw new Error('AA_CONSENT_REVOKED');
    }

    const payload: AaFetchPayload = {
      fetchId: `fetch_${crypto.randomBytes(6).toString('hex')}`,
      consentId,
      fetchedAt: new Date().toISOString(),
      institution: 'HDFC Bank (Mock AA)',
      accountNumber: '50100048291823',
      holderName: 'Rajesh Kumar Sharma',
      registeredMobile: '+919876543210',
      isJointAccount: false,
      openingBalance: 50000,
      closingBalance: 47851,
      transactions: [
        {
          txId: 'tx_netflix_01',
          postedAt: '2026-11-15T04:30:00.000Z',
          amount: 649,
          type: 'DEBIT',
          merchantRaw: 'RAZORPAY*NETFLIX',
          mandateRef: 'UMN-NETFLIX-001',
          narration: 'UPI-AUTOPAY-NETFLIX',
        },
        {
          txId: 'tx_sip_01',
          postedAt: '2026-11-05T05:00:00.000Z',
          amount: 1500,
          type: 'DEBIT',
          merchantRaw: 'BILLDESK*ZERODHA_COIN',
          mandateRef: 'SI-ZERODHA-991',
          narration: 'E-MANDATE-SIP',
        },
      ],
      mandates: [
        {
          mandateRef: 'UMN-NETFLIX-001',
          merchantRaw: 'RAZORPAY*NETFLIX',
          amountMin: 649,
          amountMax: 649,
          frequency: 'MONTHLY',
          nextDebitDate: '2026-12-20',
          status: 'ACTIVE',
        },
        {
          mandateRef: 'SI-ZERODHA-991',
          merchantRaw: 'BILLDESK*ZERODHA_COIN',
          amountMin: 1500,
          amountMax: 1500,
          frequency: 'MONTHLY',
          nextDebitDate: '2026-12-22',
          status: 'ACTIVE',
        },
      ],
    };

    const timestampMs = Date.now();
    const nonce = crypto.randomBytes(8).toString('hex');
    const canonical = JSON.stringify(payload);
    const signature = opts?.tamperSignature
      ? 'tampered-invalid-signature-0000'
      : signPayload(canonical, this.webhookSecret, timestampMs, nonce);

    return { payload, signature, timestampMs, nonce };
  }

  async revokeConsent(consentId: string): Promise<void> {
    const existing = this.consents.get(consentId);
    if (existing) {
      existing.status = 'REVOKED';
    }
  }
}
