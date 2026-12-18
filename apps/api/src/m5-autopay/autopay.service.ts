import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  AutopayConfidence,
  AutopayFrequency,
  RiskSeverity,
  TrustLevel,
  UserAutopayStatus,
  detectLookalikeMerchant,
  normalizeMerchantName,
} from '@autopayradar/shared';
import { AaMandateRecord } from '@autopayradar/adapters';
import { AutopayItemRecord, StoreService } from '../common/store.service';

@Injectable()
export class AutopayService {
  constructor(private readonly store: StoreService) {}

  ingestMandatesFromAa(params: {
    userId: string;
    accountId: string;
    mandates: AaMandateRecord[];
  }): AutopayItemRecord[] {
    const account = this.store.linkedAccounts.get(params.accountId);
    const verifiedList = Array.from(this.store.verifiedMerchants);
    const upserted: AutopayItemRecord[] = [];

    for (const m of params.mandates) {
      const merchantNorm = normalizeMerchantName(m.merchantRaw);
      const lookalike = detectLookalikeMerchant(merchantNorm, verifiedList);
      const isVerifiedMerchant = this.store.verifiedMerchants.has(merchantNorm);

      let trustLevel = account?.trustLevel ?? TrustLevel.VERIFIED;
      let trustWhy = isVerifiedMerchant
        ? `Confirmed mandate ${m.mandateRef} for verified merchant ${merchantNorm}.`
        : `Mandate ${m.mandateRef} detected via Account Aggregator.`;

      if (lookalike.isLookalike) {
        trustLevel = TrustLevel.SUSPICIOUS;
        trustWhy = lookalike.reason || 'Lookalike merchant detected.';
        const rId = `rsk_${crypto.randomBytes(5).toString('hex')}`;
        this.store.riskSignals.set(rId, {
          id: rId,
          userId: params.userId,
          accountId: params.accountId,
          signalType: 'LOOKALIKE_MERCHANT',
          severity: RiskSeverity.HIGH,
          description: `${merchantNorm} resembles ${lookalike.matchedTarget}`,
          resolved: false,
          createdAt: new Date(),
        });
      }

      // Cross-source merge: find existing item for same user + merchantNorm
      const existing = Array.from(this.store.autopayItems.values()).find(
        (item) =>
          item.userId === params.userId &&
          item.merchantName === merchantNorm &&
          item.userStatus !== UserAutopayStatus.REJECTED,
      );

      const newRecord: AutopayItemRecord = {
        id: existing ? existing.id : `ap_${crypto.randomBytes(6).toString('hex')}`,
        userId: params.userId,
        accountId: params.accountId,
        merchantName: merchantNorm,
        merchantRaw: m.merchantRaw,
        mandateRef: m.mandateRef,
        amountMin: m.amountMin,
        amountMax: m.amountMax,
        isVariable: m.amountMin !== m.amountMax,
        frequency: m.frequency as AutopayFrequency,
        nextDebitDate: new Date(`${m.nextDebitDate}T00:00:00.000Z`),
        confidence: AutopayConfidence.VERIFIED,
        trustLevel,
        trustWhy,
        userStatus: existing ? existing.userStatus : UserAutopayStatus.CONFIRMED,
        sourcePriority: 3, // AA highest priority
        createdAt: existing ? existing.createdAt : new Date(),
      };

      // Highest-trust source wins
      if (!existing || newRecord.sourcePriority >= existing.sourcePriority) {
        this.store.autopayItems.set(newRecord.id, newRecord);
        upserted.push(newRecord);
      }
    }

    return upserted;
  }

  createManualOrParsedItem(params: {
    userId: string;
    accountId: string;
    merchantRaw: string;
    amountMin: number;
    amountMax?: number;
    frequency: AutopayFrequency;
    nextDebitDate: string;
    sourcePriority?: number; // 1 for manual/parsed
  }): AutopayItemRecord {
    const account = this.store.linkedAccounts.get(params.accountId);
    if (!account) throw new NotFoundException('Account not found');
    if (account.userId !== params.userId) {
      throw new ForbiddenException('IDOR blocked: account does not belong to user');
    }

    const merchantNorm = normalizeMerchantName(params.merchantRaw);
    const existing = Array.from(this.store.autopayItems.values()).find(
      (item) =>
        item.userId === params.userId &&
        item.merchantName === merchantNorm &&
        item.userStatus !== UserAutopayStatus.REJECTED,
    );

    const priority = params.sourcePriority ?? 1;
    if (existing && existing.sourcePriority > priority) {
      // Higher-trust AA source already exists; keep AA record
      return existing;
    }

    const maxAmt = params.amountMax ?? params.amountMin;
    const item: AutopayItemRecord = {
      id: `ap_${crypto.randomBytes(6).toString('hex')}`,
      userId: params.userId,
      accountId: params.accountId,
      merchantName: merchantNorm,
      merchantRaw: params.merchantRaw,
      amountMin: params.amountMin,
      amountMax: maxAmt,
      isVariable: params.amountMin !== maxAmt,
      frequency: params.frequency,
      nextDebitDate: new Date(`${params.nextDebitDate}T00:00:00.000Z`),
      confidence: AutopayConfidence.UNCONFIRMED,
      trustLevel: TrustLevel.UNCONFIRMED,
      trustWhy: 'Added manually or from SMS/email; not yet verified via Account Aggregator.',
      userStatus: UserAutopayStatus.PENDING,
      sourcePriority: priority,
      createdAt: new Date(),
    };
    this.store.autopayItems.set(item.id, item);
    return item;
  }

  listAutopays(userId: string) {
    return Array.from(this.store.autopayItems.values())
      .filter((i) => i.userId === userId)
      .sort((a, b) => a.nextDebitDate.getTime() - b.nextDebitDate.getTime());
  }

  updateAutopay(
    userId: string,
    itemId: string,
    patch: {
      userStatus?: UserAutopayStatus;
      nextDebitDate?: string;
      amountMin?: number;
      amountMax?: number;
    },
  ) {
    const item = this.store.autopayItems.get(itemId);
    if (!item) throw new NotFoundException('Autopay item not found');
    if (item.userId !== userId) {
      throw new ForbiddenException('IDOR blocked: autopay item does not belong to user');
    }
    if (patch.userStatus) item.userStatus = patch.userStatus;
    if (patch.nextDebitDate) item.nextDebitDate = new Date(`${patch.nextDebitDate}T00:00:00.000Z`);
    if (patch.amountMin !== undefined) item.amountMin = patch.amountMin;
    if (patch.amountMax !== undefined) item.amountMax = patch.amountMax;
    item.isVariable = item.amountMin !== item.amountMax;
    return item;
  }
}
