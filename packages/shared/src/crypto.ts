import * as crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function resolveKey(keyHex?: string): Buffer {
  const raw =
    keyHex ||
    process.env.FIELD_ENCRYPTION_KEY ||
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const buf = Buffer.from(raw, 'hex');
  if (buf.length !== 32) {
    throw new Error('FIELD_ENCRYPTION_KEY must be a 32-byte (64 hex chars) key');
  }
  return buf;
}

/**
 * Encrypts sensitive PII, account identifiers, or tokens at the field level using AES-256-GCM.
 */
export function encryptField(plaintext: string, keyHex?: string): string {
  const key = resolveKey(keyHex);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a field-level AES-256-GCM ciphertext.
 */
export function decryptField(ciphertext: string, keyHex?: string): string {
  const parts = ciphertext.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted field format');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const key = resolveKey(keyHex);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

/**
 * Deterministic SHA-256 hash for lookups (e.g., mobile lookup without storing plaintext).
 */
export function hashIdentifier(value: string, salt = 'autopayradar-id-v1'): string {
  return crypto.createHmac('sha256', salt).update(value.trim().toLowerCase()).digest('hex');
}

/**
 * Masks an account number to its last 4 digits (anti-phishing & PII rule).
 */
export function maskAccountNumber(accountNumber: string): string {
  const digits = accountNumber.replace(/\s+/g, '');
  if (digits.length <= 4) return `XXXX${digits}`;
  return `XXXX${digits.slice(-4)}`;
}

/**
 * Signs a webhook/provider payload with HMAC-SHA256 over timestamp + nonce + canonical body.
 */
export function signPayload(
  payload: string,
  secret: string,
  timestampMs: number,
  nonce: string,
): string {
  const message = `${timestampMs}.${nonce}.${payload}`;
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

/**
 * Verifies a provider webhook signature with constant-time comparison and replay window check.
 */
export function verifyPayloadSignature(params: {
  payload: string;
  signature: string;
  secret: string;
  timestampMs: number;
  nonce: string;
  nowMs?: number;
  maxSkewMs?: number;
}): { valid: boolean; reason?: string } {
  const now = params.nowMs ?? Date.now();
  const maxSkew = params.maxSkewMs ?? 5 * 60 * 1000; // 5 minutes default
  if (!Number.isFinite(params.timestampMs) || Math.abs(now - params.timestampMs) > maxSkew) {
    return { valid: false, reason: 'timestamp_out_of_window' };
  }
  if (!params.nonce || params.nonce.length < 8) {
    return { valid: false, reason: 'invalid_nonce' };
  }
  const expected = signPayload(params.payload, params.secret, params.timestampMs, params.nonce);
  const sigBuf = Buffer.from(params.signature || '', 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: 'signature_mismatch' };
  }
  return { valid: true };
}

/**
 * Computes a SHA-256 hash chain entry for immutable AuditLog records.
 */
export function computeAuditHash(prevHash: string, entryPayload: Record<string, unknown>): string {
  const canonical = JSON.stringify(entryPayload, Object.keys(entryPayload).sort());
  return crypto.createHash('sha256').update(`${prevHash}:${canonical}`).digest('hex');
}
