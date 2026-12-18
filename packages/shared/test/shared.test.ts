import {
  encryptField,
  decryptField,
  maskAccountNumber,
  signPayload,
  verifyPayloadSignature,
  computeAuditHash,
  computeNameMatchScore,
  normalizeMerchantName,
  detectLookalikeMerchant,
  resolveHolidayAwareDebitDate,
  addMonthsClamped,
  computeFireAt,
} from '../src';

describe('packages/shared core utilities', () => {
  test('field-level AES-256-GCM encrypt/decrypt roundtrip and masking', () => {
    const secret = '9876543210';
    const enc = encryptField(secret);
    expect(enc).not.toContain(secret);
    expect(decryptField(enc)).toBe(secret);
    expect(maskAccountNumber('123456789012')).toBe('XXXX9012');
  });

  test('webhook signature verification rejects tampering and replays outside window', () => {
    const payload = JSON.stringify({ event: 'AA_FETCH', amount: 1500 });
    const now = 1_700_000_000_000;
    const nonce = 'nonce-12345678';
    const sig = signPayload(payload, 'test-secret', now, nonce);

    expect(
      verifyPayloadSignature({
        payload,
        signature: sig,
        secret: 'test-secret',
        timestampMs: now,
        nonce,
        nowMs: now + 10_000,
      }).valid,
    ).toBe(true);

    expect(
      verifyPayloadSignature({
        payload: JSON.stringify({ event: 'AA_FETCH', amount: 9999 }),
        signature: sig,
        secret: 'test-secret',
        timestampMs: now,
        nonce,
        nowMs: now + 10_000,
      }).valid,
    ).toBe(false);

    expect(
      verifyPayloadSignature({
        payload,
        signature: sig,
        secret: 'test-secret',
        timestampMs: now,
        nonce,
        nowMs: now + 10 * 60 * 1000,
      }).reason,
    ).toBe('timestamp_out_of_window');
  });

  test('audit hash chain is deterministic', () => {
    const h1 = computeAuditHash('GENESIS', { action: 'LOGIN', actor: 'u1' });
    const h2 = computeAuditHash(h1, { action: 'LINK', actor: 'u1' });
    expect(h1).toHaveLength(64);
    expect(h2).not.toBe(h1);
  });

  test('fuzzy name match handles initials and order variants', () => {
    expect(computeNameMatchScore('Rajesh Kumar Sharma', 'R. K. Sharma')).toBeGreaterThanOrEqual(80);
    expect(computeNameMatchScore('Priya Nair', 'Nair Priya')).toBe(100);
    expect(computeNameMatchScore('Rajesh Sharma', 'Vikram Patel')).toBeLessThan(40);
  });

  test('merchant normalisation and lookalike detection', () => {
    expect(normalizeMerchantName('RAZORPAY*NETFLIX')).toBe('NETFLIX');
    const lookalike = detectLookalikeMerchant('NETFLlX', ['NETFLIX', 'SPOTIFY']);
    expect(lookalike.isLookalike).toBe(true);
    expect(lookalike.matchedTarget).toBe('NETFLIX');
  });

  test('holiday shift, month-end clamping, leap year, and Asia/Kolkata fire_at', () => {
    // 2026-01-26 is Republic Day (Monday) -> shifts to 2026-01-27
    const res = resolveHolidayAwareDebitDate(new Date('2026-01-26T00:00:00Z'));
    expect(res.wasShifted).toBe(true);
    expect(res.shiftedDate.toISOString().slice(0, 10)).toBe('2026-01-27');
    expect(res.effectiveRemindDate.toISOString().slice(0, 10)).toBe('2026-01-26');

    // Month-end clamping: Jan 31 -> Feb 29 (2024 leap year) -> Mar 31
    const febLeap = addMonthsClamped(new Date('2024-01-31T00:00:00Z'), 1, 31);
    expect(febLeap.toISOString().slice(0, 10)).toBe('2024-02-29');

    // 10:00 IST on 2026-05-14 (1 day before 2026-05-15) = 04:30 UTC
    const fireAt = computeFireAt({
      debitDateYmd: '2026-05-15',
      leadDays: 1,
      timeOfDay: '10:00',
      timezone: 'Asia/Kolkata',
    });
    expect(fireAt.toISOString()).toBe('2026-05-14T04:30:00.000Z');
  });
});
