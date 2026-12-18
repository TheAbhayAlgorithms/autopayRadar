import { Test } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import {
  AccountSource,
  AdminRole,
  AutopayFrequency,
  ChannelType,
  ReminderStatus,
  TrustLevel,
} from '@autopayradar/shared';
import { MockAccountAggregatorAdapter } from '@autopayradar/adapters';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/m1-auth/auth.service';
import { AccountsService } from '../src/m2-accounts/accounts.service';
import { IngestionService } from '../src/m4-ingestion/ingestion.service';
import { AutopayService } from '../src/m5-autopay/autopay.service';
import { ReminderEngineService } from '../src/m6-reminders/reminder.service';
import { NotificationService } from '../src/m7-notifications/notification.service';
import { StoreService } from '../src/common/store.service';
import { AdminController } from '../src/m13-admin/admin.controller';
import { PrivacyController } from '../src/m12-privacy/privacy.controller';

describe('M4-M7 Scheduler, Anti-Phishing, Failover & M12-M13 Compliance/Admin', () => {
  let auth: AuthService;
  let accounts: AccountsService;
  let ingestion: IngestionService;
  let autopay: AutopayService;
  let reminder: ReminderEngineService;
  let notification: NotificationService;
  let store: StoreService;
  let admin: AdminController;
  let privacy: PrivacyController;

  beforeEach(async () => {
    process.env.SEED_DEMO = 'false';
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    auth = mod.get(AuthService);
    accounts = mod.get(AccountsService);
    ingestion = mod.get(IngestionService);
    autopay = mod.get(AutopayService);
    reminder = mod.get(ReminderEngineService);
    notification = mod.get(NotificationService);
    store = mod.get(StoreService);
    admin = mod.get(AdminController);
    privacy = mod.get(PrivacyController);
  });

  test('M4 & M5: rejects replayed webhook, merges manual+AA with AA winning', async () => {
    auth.requestOtp({ mobile: '+919800000001', ip: '3.3.3.3' });
    const u = auth.verifyOtp({
      mobile: '+919800000001',
      otp: '123456',
      verifiedName: 'Rajesh Kumar Sharma',
      ip: '3.3.3.3',
    });

    const linked = await accounts.linkAccount({
      userId: u.user.id,
      source: AccountSource.AA,
      type: 'BANK',
      institution: 'HDFC Bank',
      accountNumber: '50100048291823',
      holderName: 'Rajesh Kumar Sharma',
    });

    // Manual entry first
    autopay.createManualOrParsedItem({
      userId: u.user.id,
      accountId: linked.account.id,
      merchantRaw: 'NETFLIX',
      amountMin: 649,
      frequency: AutopayFrequency.MONTHLY,
      nextDebitDate: '2026-12-20',
    });

    const aa = new MockAccountAggregatorAdapter();
    const consent = await aa.createConsent({
      userId: u.user.id,
      vua: 'rajesh@onemoney',
      purpose: 'Autopay',
      scope: ['MANDATES'],
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const signed = await aa.fetchSignedData(consent.consentId);

    const res = ingestion.processAaWebhook({ ...signed, accountId: linked.account.id });
    expect(res.deduplicated).toBe(false);
    expect(res.autopaysUpserted).toBeGreaterThanOrEqual(2);

    // Duplicate webhook with same nonce -> deduplicated
    const dup = ingestion.processAaWebhook({ ...signed, accountId: linked.account.id });
    expect(dup.deduplicated).toBe(true);

    // Tampered webhook -> rejected
    const tampered = await aa.fetchSignedData(consent.consentId, { tamperSignature: true });
    expect(() =>
      ingestion.processAaWebhook({ ...tampered, accountId: linked.account.id }),
    ).toThrow(UnauthorizedException);

    // Cross-source merge: NETFLIX should now be Verified (priority 3)
    const items = autopay.listAutopays(u.user.id);
    const netflix = items.find((i) => i.merchantName === 'NETFLIX');
    expect(netflix?.trustLevel).toBe(TrustLevel.VERIFIED);
  });

  test('M6 & M7: idempotency, holiday shift, failover (push->sms), security phrase, escalation, and SLO monitor', async () => {
    auth.requestOtp({ mobile: '+919800000002', ip: '4.4.4.4' });
    const u = auth.verifyOtp({
      mobile: '+919800000002',
      otp: '123456',
      verifiedName: 'Rajesh Kumar Sharma',
      securityPhrase: 'Emerald Peacock 7',
      ip: '4.4.4.4',
    });

    const linked = await accounts.linkAccount({
      userId: u.user.id,
      source: AccountSource.AA,
      type: 'BANK',
      institution: 'HDFC Bank',
      accountNumber: '50100048291823',
      holderName: 'Rajesh Kumar Sharma',
    });

    const item = autopay.ingestMandatesFromAa({
      userId: u.user.id,
      accountId: linked.account.id,
      mandates: [
        {
          mandateRef: 'UMN-REP-26',
          merchantRaw: 'SPOTIFY',
          amountMin: 119,
          amountMax: 119,
          frequency: 'MONTHLY',
          nextDebitDate: '2026-01-26', // Republic Day holiday!
          status: 'ACTIVE',
        },
      ],
    })[0];

    reminder.configureRule(u.user.id, {
      leadDays: [1],
      timeOfDay: '10:00',
      channels: [ChannelType.PUSH, ChannelType.SMS],
    });

    const planned1 = reminder.planRemindersForItem(item);
    expect(planned1).toHaveLength(1);
    expect(planned1[0].debitDateYmd).toBe('2026-01-26'); // Reminds on earlier nominal date
    // 10:00 IST on 2026-01-25 = 04:30 UTC
    expect(planned1[0].fireAt.toISOString()).toBe('2026-01-25T04:30:00.000Z');

    // Re-planning with same key must NOT create a duplicate
    const planned2 = reminder.planRemindersForItem(item);
    expect(planned2).toHaveLength(0);

    // Missed SLO check: 10 minutes past fireAt while still scheduled
    const missedSlo = reminder.findMissedSloInstances(new Date('2026-01-25T04:40:00.000Z'));
    expect(missedSlo).toHaveLength(1);

    // Simulate Push outage -> must failover to SMS and include user's security phrase
    notification.provider.setChannelFailure(ChannelType.PUSH, true);
    const dispatch = await reminder.dispatchDueReminders(new Date('2026-01-25T04:31:00.000Z'));
    expect(dispatch.sentCount).toBe(1);
    expect(planned1[0].status).toBe(ReminderStatus.SENT);

    const smsSent = notification.provider.sentLog.find((l) => l.channel === ChannelType.SMS);
    expect(smsSent?.body).toContain('Emerald Peacock 7');
    expect(smsSent?.body).toContain('XXXX1823');

    // In-app mirror exists
    const messages = notification.listInAppMessages(u.user.id);
    expect(messages).toHaveLength(1);
    expect(messages[0].securityPhrase).toBe('Emerald Peacock 7');

    // Escalate if unacknowledged 6+ hours later and within 24h of debit
    const escCount = await reminder.escalateUnacknowledged(new Date('2026-01-25T11:00:00.000Z'));
    expect(escCount).toBe(1);
  });

  test('M12 & M13: audit hash-chain detects tampering and DPDP erasure removes user data', async () => {
    auth.requestOtp({ mobile: '+919800000003', ip: '5.5.5.5' });
    const u = auth.verifyOtp({
      mobile: '+919800000003',
      otp: '123456',
      verifiedName: 'Priya Nair',
      ip: '5.5.5.5',
    });

    const auditBefore = admin.getAuditLogs('admin-2'); // COMPLIANCE_OFFICER
    expect(auditBefore.chainVerification.intact).toBe(true);

    const erased = privacy.deleteAccountData({ user: { userId: u.user.id } });
    expect(erased.erased).toBe(true);

    // Tamper with an audit entry and verify chain catches it
    store.auditLogs[0].action = 'TAMPERED_ACTION';
    expect(store.verifyAuditChain().intact).toBe(false);
  });
});
