import { ChannelType, verifyPayloadSignature } from '@autopayradar/shared';
import {
  MockAccountAggregatorAdapter,
  MockKycPennyDropAdapter,
  MockNotificationAdapter,
} from '../src';

describe('packages/adapters mock providers', () => {
  test('MockAccountAggregatorAdapter creates consent and returns verifiable signed payload', async () => {
    const aa = new MockAccountAggregatorAdapter('secret-123');
    const consent = await aa.createConsent({
      userId: 'u1',
      vua: '9876543210@onemoney',
      purpose: 'Autopay detection',
      scope: ['TRANSACTIONS', 'MANDATES'],
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    expect(consent.status).toBe('APPROVED');

    const res = await aa.fetchSignedData(consent.consentId);
    const check = verifyPayloadSignature({
      payload: JSON.stringify(res.payload),
      signature: res.signature,
      secret: 'secret-123',
      timestampMs: res.timestampMs,
      nonce: res.nonce,
    });
    expect(check.valid).toBe(true);

    const tampered = await aa.fetchSignedData(consent.consentId, { tamperSignature: true });
    const badCheck = verifyPayloadSignature({
      payload: JSON.stringify(tampered.payload),
      signature: tampered.signature,
      secret: 'secret-123',
      timestampMs: tampered.timestampMs,
      nonce: tampered.nonce,
    });
    expect(badCheck.valid).toBe(false);
  });

  test('MockKycPennyDropAdapter validates IFSC and account length', async () => {
    const kyc = new MockKycPennyDropAdapter();
    const ok = await kyc.verifyAccountOwnership({
      accountNumber: '50100048291823',
      ifsc: 'HDFC0001234',
      expectedName: 'Rajesh Kumar Sharma',
    });
    expect(ok.verified).toBe(true);
  });

  test('MockNotificationAdapter simulates channel outage and recovery', async () => {
    const notif = new MockNotificationAdapter();
    notif.setChannelFailure(ChannelType.PUSH, true);
    const fail = await notif.send({
      channel: ChannelType.PUSH,
      recipient: 'device-1',
      senderId: 'AUTOPAYRADAR',
      templateId: 'REMINDER_1D',
      body: 'Test',
      idempotencyKey: 'k1',
    });
    expect(fail.delivered).toBe(false);

    const ok = await notif.send({
      channel: ChannelType.SMS,
      recipient: '+919876543210',
      senderId: 'APRADR',
      templateId: 'REMINDER_1D',
      body: 'Test',
      idempotencyKey: 'k1',
    });
    expect(ok.delivered).toBe(true);
  });
});
