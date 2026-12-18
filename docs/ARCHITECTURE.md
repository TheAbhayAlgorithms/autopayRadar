# AutoPayRadar (`autopayradar`) — System Architecture

> **Design assumption**: Launch market is India (UPI AutoPay, e-mandates, RBI Account Aggregator framework, DPDP Act 2023). Platform is **read-only by design** in v1 — it never stores bank credentials, never initiates payments, and never modifies mandates.

## 1. Modular Monolith & Monorepo
- `apps/api`: NestJS modular monolith (`m1-auth` .. `m16-observability`), REST `/v1` + OpenAPI `/docs`, Prisma ORM + PostgreSQL RLS, BullMQ-ready scheduler.
- `apps/web`: Next.js (App Router, React, TypeScript), Tailwind CSS, PWA, English + Hindi i18n.
- `packages/shared`: AES-256-GCM field encryption, HMAC signature/replay verification, SHA-256 audit hash chain, fuzzy name matching, homoglyph/edit-distance lookalike detection, Indian bank-holiday & month-end/leap-year scheduler math.
- `packages/adapters`: Provider interfaces + deterministic local mock adapters (`MockAccountAggregatorAdapter`, `MockKycPennyDropAdapter`, `MockNotificationAdapter`).

## 2. Account Authenticity Framework (Core — M3)
Answers 4 questions for every account and autopay:
1. **A. Is the user real?** — Mobile OTP, optional DigiLocker/PAN KYC, minor block (`isMinor`).
2. **B. Does this account belong to this user?** — AA bank-authenticated consent, fuzzy holder name match (handles initials like `R. K. Sharma`), optional penny-drop, joint-account explicit consent.
3. **C. Is the data genuine and untampered?** — HMAC signature + timestamp/nonce replay protection, balance reconciliation, `RawFetch` provenance hash.
4. **D. Is this autopay real and legitimate?** — Mandate ref (`UMN`/`SI ID`) cross-check, verified merchant directory, homoglyph/edit-distance lookalike detection.

Trust Levels: `Verified` | `Likely` | `Unconfirmed` | `Suspicious` (no reminders sent for `Suspicious`).
