import { Test } from '@nestjs/testing';
import { ForbiddenException, HttpException, UnauthorizedException } from '@nestjs/common';
import { AccountSource, TrustLevel } from '@autopayradar/shared';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/m1-auth/auth.service';
import { AccountsService } from '../src/m2-accounts/accounts.service';
import { VerificationService } from '../src/m3-authenticity/verification.service';

describe('M1 Auth, M2 Account Hub & M3 Authenticity Corpus', () => {
  let auth: AuthService;
  let accounts: AccountsService;
  let verification: VerificationService;

  beforeEach(async () => {
    process.env.SEED_DEMO = 'false';
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    auth = mod.get(AuthService);
    accounts = mod.get(AccountsService);
    verification = mod.get(VerificationService);
  });

  test('M1: blocks minors (DPDP 2023), enforces OTP rate limits, and revokes all sessions on refresh token reuse', () => {
    expect(() =>
      auth.requestOtp({ mobile: '+919999900001', ip: '1.1.1.1', isMinor: true }),
    ).toThrow(ForbiddenException);

    const otpRes = auth.requestOtp({ mobile: '+919999900002', ip: '1.1.1.2' });
    expect(otpRes.mockOtpHint).toBe('123456');

    const login = auth.verifyOtp({
      mobile: '+919999900002',
      otp: '123456',
      verifiedName: 'Rajesh Kumar Sharma',
      securityPhrase: 'Mango Tree 99',
      ip: '1.1.1.2',
    });
    expect(login.user.securityPhrase).toBe('Mango Tree 99');

    // Rotate once
    const rotated = auth.refreshSession(login.refreshToken, '1.1.1.2');
    expect(rotated.refreshToken).not.toBe(login.refreshToken);

    // Reuse old refresh token -> must throw and revoke rotated session too
    expect(() => auth.refreshSession(login.refreshToken, '1.1.1.2')).toThrow(UnauthorizedException);
    expect(() => auth.refreshSession(rotated.refreshToken, '1.1.1.2')).toThrow(UnauthorizedException);

    // Rate limit on OTP
    for (let i = 0; i < 5; i++) {
      auth.requestOtp({ mobile: '+919999900003', ip: `10.0.0.${i}` });
    }
    expect(() =>
      auth.requestOtp({ mobile: '+919999900003', ip: '10.0.0.99' }),
    ).toThrow(HttpException);
  });

  test('M2 & M3: verifies name variants & joint accounts, blocks IDOR, and flags tampered AA payloads as Suspicious', async () => {
    auth.requestOtp({ mobile: '+919876500001', ip: '2.2.2.2' });
    const u1 = auth.verifyOtp({
      mobile: '+919876500001',
      otp: '123456',
      verifiedName: 'Rajesh Kumar Sharma',
      ip: '2.2.2.2',
    });

    auth.requestOtp({ mobile: '+919876500002', ip: '2.2.2.3' });
    const u2 = auth.verifyOtp({
      mobile: '+919876500002',
      otp: '123456',
      verifiedName: 'Other User',
      ip: '2.2.2.3',
    });

    // Name variant "R. K. Sharma" -> Verified
    const aaLink = await accounts.linkAccount({
      userId: u1.user.id,
      source: AccountSource.AA,
      type: 'BANK',
      institution: 'HDFC Bank',
      accountNumber: '50100048291823',
      holderName: 'R. K. Sharma',
    });
    expect(aaLink.verification.trustLevel).toBe(TrustLevel.VERIFIED);
    expect(aaLink.account.maskedNumber).toBe('XXXX1823');

    // IDOR check: u2 cannot read u1's trust or revoke u1's account
    expect(() => verification.getAccountTrust(u2.user.id, aaLink.account.id)).toThrow(
      ForbiddenException,
    );
    await expect(accounts.revokeAccount(u2.user.id, aaLink.account.id)).rejects.toThrow(
      ForbiddenException,
    );

    // Joint account with explicit consent -> Verified
    const joint = await accounts.linkAccount({
      userId: u1.user.id,
      source: AccountSource.AA,
      type: 'BANK',
      institution: 'ICICI Joint',
      accountNumber: '00040155928411',
      holderName: 'Meera & Rajesh Kumar Sharma',
      isJointAccount: true,
      managedByConsent: true,
    });
    expect(joint.verification.trustLevel).toBe(TrustLevel.VERIFIED);

    // Tampered AA signature -> Suspicious
    const tampered = await accounts.linkAccount({
      userId: u1.user.id,
      source: AccountSource.AA,
      type: 'BANK',
      institution: 'Axis Bank',
      accountNumber: '91100011223344',
      holderName: 'Rajesh Kumar Sharma',
      tamperAaSignature: true,
    });
    expect(tampered.verification.trustLevel).toBe(TrustLevel.SUSPICIOUS);
  });
});
