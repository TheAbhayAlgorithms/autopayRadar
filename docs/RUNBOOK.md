# AutoPayRadar Operations Runbook (`RUNBOOK.md`)

## 1. SLOs & Health Checks
- **Reminder Delivery SLO**: 99.9% of reminders delivered within 5 minutes of `fire_at`.
- **Health Endpoint**: `GET /v1/health` reports:
  - `status`: `healthy` | `degraded`
  - `slo.missedRemindersOver5Min`: count of `scheduled` instances > 5m past `fire_at`
  - `auditChainIntact`: `true` if SHA-256 audit log chain is untampered

## 2. Incident Playbooks
1. **Missed Reminder Alert (`missedRemindersOver5Min > 0`)**:
   - Check Redis/BullMQ worker liveness and notification provider status.
   - `NotificationService` automatically fails over `push -> sms -> whatsapp -> email`.
2. **Audit Chain Tamper Alert (`auditChainIntact === false`)**:
   - Immediately freeze admin sessions, inspect `GET /v1/admin/audit` for `brokenAtIndex`, and escalate to Security & Compliance Officer.
3. **AA Provider Outage / Webhook Signature Failures**:
   - Accounts remain visible with `lastVerifiedAt` timestamp; stale-data banner warns users if consent expires.
