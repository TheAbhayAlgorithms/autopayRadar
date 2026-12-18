# AutoPayRadar Compliance & Regulatory Checklist (`COMPLIANCE.md`)

> **Disclaimer**: These items are summarised for engineering planning only and do **not** constitute legal advice. Confirm every item with qualified Indian legal/compliance counsel before production launch.

## India-First Regulatory Checklist & Legal-Review TODOs

### 1. Digital Personal Data Protection Act, 2023 (DPDP Act)
- [x] Plain-language consent notice & purpose-bound `ConsentLedger` (`M12`).
- [x] Granular consent revocation (`POST /v1/consents/:id/revoke`).
- [x] Right to access/export (`POST /v1/privacy/export`) and erasure (`POST /v1/privacy/delete`).
- [x] Minor onboarding block (`isMinor: true` rejected in `M1`).
- [ ] **Legal TODO**: Finalise privacy notice wording in English & Hindi with counsel.
- [ ] **Legal TODO**: Appoint and publish official Data Protection / Grievance Officer contact details.
- [ ] **Legal TODO**: Validate breach-notification SLA templates (CERT-In / DPB).

### 2. RBI Account Aggregator (AA) Framework
- [x] `AccountAggregatorProvider` interface isolated from core business logic (`packages/adapters`).
- [x] Consent artefact scope, expiry, and revocation honoured (`M2`, `M12`).
- [ ] **Legal TODO**: Complete FIU/TSP onboarding with a licensed RBI-registered AA (e.g., Finvu, OneMoney, CAMSFinServ) before replacing `MockAccountAggregatorAdapter`.

### 3. Payments & Messaging Context
- [x] Strictly read-only in v1: no payment initiation or mandate modification.
- [ ] **Legal TODO**: Register SMS Entity ID, Header (`APRADR`), and DLT templates with TRAI DLT portal.
- [ ] **Legal TODO**: Obtain WhatsApp Business API opt-in & template approvals.
- [x] India data residency (`ap-south-1` in `infra/terraform/main.tf`).
