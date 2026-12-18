export enum TrustLevel {
  VERIFIED = 'Verified',
  LIKELY = 'Likely',
  UNCONFIRMED = 'Unconfirmed',
  SUSPICIOUS = 'Suspicious',
}

export enum AccountSource {
  AA = 'AA',
  UPI_AUTOPAY = 'UPI_AUTOPAY',
  CREDIT_CARD = 'CREDIT_CARD',
  EMAIL_SMS_PARSED = 'PARSED',
  MANUAL = 'MANUAL',
}

export enum AccountStatus {
  ACTIVE = 'ACTIVE',
  STALE = 'STALE',
  REVOKED = 'REVOKED',
  DISCONNECTED = 'DISCONNECTED',
}

export enum AutopayFrequency {
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
  YEARLY = 'YEARLY',
  ONE_TIME = 'ONE_TIME',
}

export enum AutopayConfidence {
  VERIFIED = 'Verified',
  LIKELY = 'Likely',
  UNCONFIRMED = 'Unconfirmed',
}

export enum UserAutopayStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  PAUSED = 'PAUSED',
  REJECTED = 'REJECTED',
}

export enum ReminderStatus {
  SCHEDULED = 'scheduled',
  SENT = 'sent',
  ACK = 'ack',
  MISSED = 'missed',
  CANCELLED = 'cancelled',
}

export enum ChannelType {
  PUSH = 'push',
  SMS = 'sms',
  WHATSAPP = 'whatsapp',
  EMAIL = 'email',
}

export enum RiskSeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum AdminRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  COMPLIANCE_OFFICER = 'COMPLIANCE_OFFICER',
  VERIFICATION_REVIEWER = 'VERIFICATION_REVIEWER',
  SUPPORT_AGENT = 'SUPPORT_AGENT',
}

export interface TrustScoreBreakdown {
  level: TrustLevel;
  score: number; // 0..100
  why: string;
  factors: {
    identityStrength: number;
    ownershipStrength: number;
    nameMatchScore: number;
    signatureValid: boolean;
    dataFreshness: number;
    mandateRefMatch: boolean;
    merchantVerified: boolean;
    lookalikeFlag: boolean;
  };
}
