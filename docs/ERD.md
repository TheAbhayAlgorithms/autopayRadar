# AutoPayRadar — Entity Relationship Diagram (ERD)

Generated from `apps/api/prisma/schema.prisma`.

```mermaid
erDiagram
    User ||--o{ Session : has
    User ||--o{ Device : binds
    User ||--o{ LinkedAccount : owns
    User ||--o{ ReminderRule : configures
    User ||--o{ ConsentLedger : grants
    User ||--o{ DataRequest : submits

    LinkedAccount ||--o{ VerificationCase : undergoes
    LinkedAccount ||--o{ AutopayItem : contains

    VerificationCase ||--o{ VerificationEvent : logs

    AutopayItem ||--o{ ReminderInstance : schedules
    ReminderInstance ||--o{ DeliveryAttempt : records

    Role ||--o{ AdminUser : assigned
```

## Field-Level Encryption & RLS
- **Encrypted at rest (AES-256-GCM)**: `User.mobileEncrypted`, `User.emailEncrypted`, `User.verifiedNameEnc`, `LinkedAccount.accountNumberEnc`, `LinkedAccount.holderNameEnc`, `User.securityPhraseEnc`.
- **PostgreSQL Row-Level Security (RLS)**: Enforced on `LinkedAccount`, `AutopayItem`, `ReminderRule`, `ReminderInstance`, `ConsentLedger`, and `DataRequest` via `apps/api/prisma/migrations/0001_init_rls/migration.sql`.
