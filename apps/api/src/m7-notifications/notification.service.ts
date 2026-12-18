import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  ChannelType,
  TrustLevel,
  decryptField,
  verifyPayloadSignature,
} from '@autopayradar/shared';
import { MockNotificationAdapter } from '@autopayradar/adapters';
import {
  AutopayItemRecord,
  ReminderInstanceRecord,
  StoreService,
} from '../common/store.service';

const FAILOVER_ORDER: ChannelType[] = [
  ChannelType.PUSH,
  ChannelType.SMS,
  ChannelType.WHATSAPP,
  ChannelType.EMAIL,
];

@Injectable()
export class NotificationService {
  public readonly provider = new MockNotificationAdapter();

  constructor(private readonly store: StoreService) {}

  async deliverReminder(
    reminder: ReminderInstanceRecord,
    item: AutopayItemRecord,
    preferredChannels?: ChannelType[],
  ): Promise<{ delivered: boolean; usedChannel?: ChannelType; messageId?: string }> {
    const user = this.store.users.get(reminder.userId);
    const account = this.store.linkedAccounts.get(item.accountId);
    if (!user || !account) {
      return { delivered: false };
    }

    const securityPhrase = decryptField(user.securityPhraseEnc);
    const appDomain = process.env.APP_DOMAIN || 'https://app.autopayradar.in';
    const amountText = item.isVariable
      ? `Estimated ₹${item.amountMin}–₹${item.amountMax}`
      : `₹${item.amountMin}`;
    const confirmNote =
      item.trustLevel === TrustLevel.LIKELY ? ' Please confirm this autopay.' : '';
    const unconfirmedTag =
      item.trustLevel === TrustLevel.UNCONFIRMED ? ' [Unconfirmed source]' : '';

    // Anti-phishing: includes user security phrase, masked account (last 4), verified domain only, zero credential prompts
    const title = `AutoPayRadar: ${item.merchantName} (${amountText})`;
    const body = `[Security Phrase: ${securityPhrase}] Upcoming debit for ${item.merchantName} (${amountText}) on ${reminder.debitDateYmd} from A/C ${account.maskedNumber}.${confirmNote}${unconfirmedTag} Review: ${appDomain}/dashboard?item=${item.id} (We never ask for OTP, PIN, or CVV.)`;

    // Mirror in-app first so user can always cross-check
    const alreadyMirrored = this.store.inAppMessages.some(
      (m) => m.reminderId === reminder.id,
    );
    if (!alreadyMirrored) {
      this.store.inAppMessages.push({
        id: `msg_${crypto.randomBytes(5).toString('hex')}`,
        userId: user.id,
        reminderId: reminder.id,
        title,
        body,
        securityPhrase,
        createdAt: new Date(),
      });
    }

    const startIdx = FAILOVER_ORDER.indexOf(reminder.channel);
    const chain = [
      reminder.channel,
      ...(preferredChannels ?? []).filter((c) => c !== reminder.channel),
      ...FAILOVER_ORDER.slice(startIdx >= 0 ? startIdx + 1 : 0),
    ].filter((c, idx, arr) => arr.indexOf(c) === idx);

    for (const ch of chain) {
      const res = await this.provider.send({
        channel: ch,
        recipient: ch === ChannelType.PUSH ? `dev_${user.id}` : account.maskedNumber,
        senderId: ch === ChannelType.SMS ? 'APRADR' : 'AutoPayRadar',
        templateId: 'AUTOPAY_REMINDER_V1',
        subject: title,
        body,
        idempotencyKey: reminder.idempotencyKey,
      });

      this.store.deliveryAttempts.push({
        id: `da_${crypto.randomBytes(5).toString('hex')}`,
        reminderId: reminder.id,
        channel: ch,
        providerMessageId: res.providerMessageId,
        delivered: res.delivered,
        error: res.error,
        attemptedAt: new Date(),
      });

      if (res.delivered) {
        return { delivered: true, usedChannel: ch, messageId: res.providerMessageId };
      }
    }

    return { delivered: false };
  }

  handleDeliveryWebhook(body: {
    payload: { reminderId: string; status: string; providerMessageId: string };
    signature: string;
    timestampMs: number;
    nonce: string;
  }) {
    const secret =
      process.env.DELIVERY_WEBHOOK_HMAC_SECRET || 'dev-delivery-webhook-secret-change-in-prod';
    const check = verifyPayloadSignature({
      payload: JSON.stringify(body.payload),
      signature: body.signature,
      secret,
      timestampMs: body.timestampMs,
      nonce: body.nonce,
    });
    if (!check.valid) {
      throw new UnauthorizedException(`Delivery webhook rejected: ${check.reason}`);
    }
    return { acknowledged: true, reminderId: body.payload.reminderId };
  }

  listInAppMessages(userId: string) {
    return this.store.inAppMessages
      .filter((m) => m.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}
