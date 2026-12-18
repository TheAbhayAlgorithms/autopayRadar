import * as crypto from 'crypto';
import { ChannelType } from '@autopayradar/shared';
import {
  NotificationDispatchRequest,
  NotificationDispatchResult,
  NotificationProvider,
} from './interfaces';

/**
 * Deterministic mock multi-channel notification adapter for local dev & chaos testing.
 * Supports simulating channel outages via `failingChannels`.
 */
export class MockNotificationAdapter implements NotificationProvider {
  public readonly sentLog: NotificationDispatchRequest[] = [];
  private failingChannels = new Set<ChannelType>();

  setChannelFailure(channel: ChannelType, shouldFail: boolean): void {
    if (shouldFail) {
      this.failingChannels.add(channel);
    } else {
      this.failingChannels.delete(channel);
    }
  }

  async send(req: NotificationDispatchRequest): Promise<NotificationDispatchResult> {
    if (this.failingChannels.has(req.channel)) {
      return {
        delivered: false,
        providerMessageId: '',
        channel: req.channel,
        error: `MOCK_${req.channel.toUpperCase()}_PROVIDER_OUTAGE`,
      };
    }

    this.sentLog.push(req);
    return {
      delivered: true,
      providerMessageId: `msg_${req.channel}_${crypto.randomBytes(4).toString('hex')}`,
      channel: req.channel,
    };
  }
}
