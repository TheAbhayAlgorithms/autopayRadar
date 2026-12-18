import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  normalizeMerchantName,
  verifyPayloadSignature,
} from '@autopayradar/shared';
import { SignedAaFetchResponse } from '@autopayradar/adapters';
import { StoreService } from '../common/store.service';
import { AutopayService } from '../m5-autopay/autopay.service';

@Injectable()
export class IngestionService {
  constructor(
    private readonly store: StoreService,
    private readonly autopayService: AutopayService,
  ) {}

  processAaWebhook(body: SignedAaFetchResponse & { accountId: string }) {
    const secret =
      process.env.AA_WEBHOOK_HMAC_SECRET || 'dev-aa-webhook-secret-change-in-prod';
    const canonical = JSON.stringify(body.payload);

    const check = verifyPayloadSignature({
      payload: canonical,
      signature: body.signature,
      secret,
      timestampMs: body.timestampMs,
      nonce: body.nonce,
    });

    if (!check.valid) {
      throw new UnauthorizedException(`Webhook signature rejected: ${check.reason}`);
    }

    if (this.store.usedNonces.has(body.nonce)) {
      // Idempotent / replay guard
      return { deduplicated: true, reason: 'duplicate_nonce' };
    }
    this.store.usedNonces.add(body.nonce);

    const fetchId = body.payload.fetchId;
    if (this.store.rawFetches.has(fetchId)) {
      return { deduplicated: true, fetchId };
    }

    const payloadHash = crypto.createHash('sha256').update(canonical).digest('hex');
    this.store.rawFetches.set(fetchId, {
      id: `rf_${crypto.randomBytes(5).toString('hex')}`,
      accountId: body.accountId,
      source: 'AA',
      consentId: body.payload.consentId,
      fetchId,
      payloadHash,
      signatureOk: true,
      fetchedAt: new Date(body.payload.fetchedAt),
    });

    let ingestedTx = 0;
    for (const tx of body.payload.transactions) {
      if (this.store.transactions.has(tx.txId)) continue;
      this.store.transactions.set(tx.txId, {
        id: `tx_${crypto.randomBytes(5).toString('hex')}`,
        accountId: body.accountId,
        externalTxId: tx.txId,
        postedAt: new Date(tx.postedAt),
        amount: tx.amount,
        type: tx.type,
        merchantRaw: tx.merchantRaw,
        merchantNorm: normalizeMerchantName(tx.merchantRaw),
        mandateRef: tx.mandateRef,
        source: 'AA',
        provenanceHash: payloadHash,
      });
      ingestedTx += 1;
    }

    const account = this.store.linkedAccounts.get(body.accountId);
    const items = account
      ? this.autopayService.ingestMandatesFromAa({
          userId: account.userId,
          accountId: account.id,
          mandates: body.payload.mandates,
        })
      : [];

    return {
      deduplicated: false,
      fetchId,
      ingestedTx,
      autopaysUpserted: items.length,
    };
  }
}
