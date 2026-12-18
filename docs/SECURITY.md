# AutoPayRadar Security Architecture (`SECURITY.md`)

Baseline: **OWASP ASVS Level 2**

## Non-Negotiable Security Rules
1. **Zero bank credentials**: AutoPayRadar never requests, handles, or stores bank passwords, netbanking PINs, card CVVs, or bank transaction OTPs. Account linking uses Account Aggregator (AA) bank-hosted authentication only.
2. **Field-level envelope encryption**: Sensitive PII (`mobile`, `email`, `verifiedName`), account numbers, and per-user security phrases are encrypted at rest with **AES-256-GCM** (`packages/shared/src/crypto.ts`).
3. **No PII in plain-text logs**: Logs and audit records use hashed identifiers (`hashIdentifier`) or masked account numbers (`XXXX1823`).
4. **IDOR prevention**: Every user resource endpoint (`GET/DELETE /v1/accounts/:id`, `POST /v1/accounts/:id/verify`, `PATCH /v1/autopays/:id`, `POST /v1/reminders/:id/ack|snooze`, `POST /v1/risk/:id/not-me`, `POST /v1/consents/:id/revoke`) enforces `resource.userId === req.user.userId`.
5. **Webhook signature & replay protection**: `POST /v1/webhooks/aa` and `POST /v1/webhooks/delivery` verify HMAC-SHA256 signatures with constant-time comparison, enforce a ±5 minute timestamp window, and reject replayed nonces.
6. **Rotating refresh tokens with reuse detection**: Reusing an already-rotated refresh token immediately revokes all active sessions for that user.
7. **Immutable hash-chained audit logs**: Every sensitive state transition writes a SHA-256 hash-chained `AuditLog` entry verifiable via `StoreService.verifyAuditChain()` and `GET /v1/admin/audit`.
8. **Anti-phishing controls**: Every reminder includes the user's secret **security phrase**, masks account numbers to the last 4 digits, uses fixed sender IDs, contains zero credential-asking links, and is mirrored in the in-app message centre.
