import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import {
  decryptField,
  encryptField,
  hashIdentifier,
  maskAccountNumber,
} from '@autopayradar/shared';
import { StoreService, UserRecord } from '../common/store.service';

@Injectable()
export class AuthService {
  constructor(private readonly store: StoreService) {}

  requestOtp(params: { mobile: string; ip: string; isMinor?: boolean }) {
    if (params.isMinor) {
      throw new ForbiddenException(
        'AutoPayRadar does not onboard minors in v1 (DPDP Act 2023 compliance).',
      );
    }
    const mobileNormalized = params.mobile.replace(/\s+/g, '');
    if (!/^\+?[0-9]{10,13}$/.test(mobileNormalized)) {
      throw new BadRequestException('Invalid mobile number format');
    }

    const mobileHash = hashIdentifier(mobileNormalized);
    if (!this.store.checkRateLimit(`otp:ip:${params.ip}`, 20, 60_000)) {
      throw new HttpException('Too many OTP requests from this IP', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!this.store.checkRateLimit(`otp:mobile:${mobileHash}`, 5, 60_000)) {
      throw new HttpException(
        'Too many OTP requests for this mobile number',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Deterministic dev OTP '123456' when NODE_ENV=test/development, or random 6-digit
    const code =
      process.env.NODE_ENV === 'production'
        ? String(crypto.randomInt(100000, 999999))
        : '123456';

    this.store.otpChallenges.set(mobileHash, {
      code,
      expiresAt: new Date(Date.now() + 5 * 60_000),
      attempts: 0,
    });

    this.store.appendAuditLog({
      actor: mobileHash.slice(0, 12),
      action: 'AUTH_OTP_REQUESTED',
      entity: 'AuthEvent',
      ip: params.ip,
    });

    return {
      sent: true,
      expiresInSeconds: 300,
      // Only expose mockOtpHint in non-production local sandbox
      ...(process.env.NODE_ENV !== 'production' ? { mockOtpHint: code } : {}),
    };
  }

  verifyOtp(params: {
    mobile: string;
    otp: string;
    verifiedName?: string;
    email?: string;
    securityPhrase?: string;
    deviceFingerprint?: string;
    deviceLabel?: string;
    ip: string;
  }) {
    const mobileNormalized = params.mobile.replace(/\s+/g, '');
    const mobileHash = hashIdentifier(mobileNormalized);
    const challenge = this.store.otpChallenges.get(mobileHash);

    if (!challenge || challenge.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('OTP expired or not requested');
    }
    if (challenge.attempts >= 5) {
      throw new HttpException('OTP locked due to too many failed attempts', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (challenge.code !== params.otp) {
      challenge.attempts += 1;
      throw new UnauthorizedException('Invalid OTP');
    }
    this.store.otpChallenges.delete(mobileHash);

    let userId = this.store.usersByMobileHash.get(mobileHash);
    let user: UserRecord | undefined = userId ? this.store.users.get(userId) : undefined;

    if (!user) {
      userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
      const phrase = (params.securityPhrase || 'Blue Lotus 42').trim();
      user = {
        id: userId,
        mobileHash,
        mobileEncrypted: encryptField(mobileNormalized),
        emailEncrypted: params.email ? encryptField(params.email) : undefined,
        verifiedNameEnc: encryptField(params.verifiedName || 'Rajesh Kumar Sharma'),
        kycLevel: 'OTP_VERIFIED',
        timezone: 'Asia/Kolkata',
        locale: 'en',
        securityPhraseEnc: encryptField(phrase),
        securityPhraseHash: hashIdentifier(phrase),
        isMinor: false,
        status: 'ACTIVE',
        createdAt: new Date(),
      };
      this.store.users.set(userId, user);
      this.store.usersByMobileHash.set(mobileHash, userId);
    }

    // Bind device
    const fp = params.deviceFingerprint || `fp_${crypto.randomBytes(4).toString('hex')}`;
    const deviceId = `dev_${crypto.randomBytes(5).toString('hex')}`;
    this.store.devices.set(deviceId, {
      id: deviceId,
      userId: user.id,
      fingerprint: fp,
      label: params.deviceLabel || 'Web Browser',
      trusted: true,
      lastSeenAt: new Date(),
    });

    const tokens = this.issueSessionTokens(user.id, deviceId, true);
    this.store.appendAuditLog({
      actor: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      entity: `Session:${tokens.sessionId}`,
      ip: params.ip,
    });

    return {
      user: this.sanitizeUser(user),
      deviceId,
      ...tokens,
    };
  }

  registerOrVerifyPasskey(params: { userId: string; deviceId: string; passkeyId: string }) {
    const device = this.store.devices.get(params.deviceId);
    if (!device || device.userId !== params.userId) {
      throw new ForbiddenException('Device does not belong to user');
    }
    device.passkeyId = params.passkeyId;
    device.trusted = true;
    device.lastSeenAt = new Date();
    return { passkeyBound: true, deviceId: device.id };
  }

  refreshSession(refreshToken: string, ip: string) {
    const refreshHash = hashIdentifier(refreshToken);
    const existing = Array.from(this.store.sessions.values()).find(
      (s) => s.refreshTokenHash === refreshHash,
    );
    if (!existing) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    // Reuse detection: if already revoked, revoke all active sessions for this user!
    if (existing.revokedAt) {
      for (const s of this.store.sessions.values()) {
        if (s.userId === existing.userId && !s.revokedAt) {
          s.revokedAt = new Date();
        }
      }
      this.store.appendAuditLog({
        actor: existing.userId,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        entity: `Session:${existing.id}`,
        ip,
      });
      throw new UnauthorizedException('Refresh token reuse detected; all sessions revoked');
    }
    if (existing.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Refresh token expired');
    }

    existing.revokedAt = new Date();
    return this.issueSessionTokens(existing.userId, existing.deviceId, existing.mfaVerified);
  }

  logout(sessionId: string, userId: string) {
    const session = this.store.sessions.get(sessionId);
    if (session && session.userId === userId) {
      session.revokedAt = new Date();
    }
    return { loggedOut: true };
  }

  getProfile(userId: string) {
    const user = this.store.users.get(userId);
    if (!user) throw new UnauthorizedException('User not found');
    return this.sanitizeUser(user);
  }

  private issueSessionTokens(userId: string, deviceId: string, mfaVerified: boolean) {
    const sessionId = `ses_${crypto.randomBytes(6).toString('hex')}`;
    const rawRefresh = crypto.randomBytes(32).toString('hex');
    const accessSecret =
      process.env.JWT_ACCESS_SECRET || 'dev-access-secret-change-in-prod-min-32-chars';
    const accessTtl = Number(process.env.JWT_ACCESS_TTL_SECONDS || 900);
    const refreshTtl = Number(process.env.JWT_REFRESH_TTL_SECONDS || 604800);

    this.store.sessions.set(sessionId, {
      id: sessionId,
      userId,
      deviceId,
      refreshTokenHash: hashIdentifier(rawRefresh),
      mfaVerified,
      expiresAt: new Date(Date.now() + refreshTtl * 1000),
      createdAt: new Date(),
    });

    const accessToken = jwt.sign({ userId, sessionId, deviceId }, accessSecret, {
      expiresIn: accessTtl,
    });

    return { sessionId, accessToken, refreshToken: rawRefresh, expiresIn: accessTtl };
  }

  private sanitizeUser(user: UserRecord) {
    const mobile = decryptField(user.mobileEncrypted);
    const verifiedName = decryptField(user.verifiedNameEnc);
    const securityPhrase = decryptField(user.securityPhraseEnc);
    return {
      id: user.id,
      maskedMobile: maskAccountNumber(mobile),
      verifiedName,
      kycLevel: user.kycLevel,
      timezone: user.timezone,
      locale: user.locale,
      securityPhrase,
      status: user.status,
    };
  }
}
