# AutoPayRadar (`autopayradar`)

Verified, anti-phishing autopay and mandate reminder platform (India-first, read-only v1).

## Key Features

- **Read-Only Mandate Tracking**: Monitors upcoming autopay debits and verifies mandate authenticity without storing bank credentials or initiating payments.
- **Account Aggregator & Webhook Verification**: HMAC-signed webhook verification for Account Aggregator and notification delivery events.
- **Envelope Encryption & Auth**: Field-level encryption (`packages/shared/src/crypto.ts`) and JWT access/refresh authentication.
- **In-Memory Dev Mode**: Runs with an in-memory store (`USE_IN_MEMORY_STORE=true`) when Redis is not running locally.

## Tech Stack

- **Monorepo**: npm workspaces (`apps/api`, `apps/web`, `packages/shared`, `packages/adapters`)
- **Runtime**: Node.js >= 20, TypeScript
- **Infrastructure**: PostgreSQL 16 + Redis 7 (optional via `docker-compose.yml`)

## Prerequisites

- Node.js `>= 20` and `npm`
- Optional: Docker & Docker Compose (for PostgreSQL 16 and Redis 7)

## Installation & Running

```bash
git clone https://github.com/TheAbhayAlgorithms/autopayRadar.git
cd autopayRadar
cp .env.example .env
npm install
npm run build
```

Start the API and web apps in separate terminals:

```bash
npm run dev:api
npm run dev:web
```

Available scripts in `package.json`:

- `npm run dev:api` — Start API development server (`apps/api`)
- `npm run dev:web` — Start Web development server (`apps/web`)
- `npm run build` — Build shared packages, API, and web apps
- `npm test` — Run tests in `packages/shared`, `packages/adapters`, and `apps/api`
- `npm run test:e2e` — Run E2E tests in `apps/web`
- `npm run lint` / `npm run typecheck` — Lint and typecheck workspaces
- `npm run seed` — Seed demo data (`apps/api`)

## Environment Variables

See `.env.example` for all configuration options:

| Variable | Purpose |
| :--- | :--- |
| `NODE_ENV` / `APP_NAME` / `APP_DOMAIN` | Environment and public app domain (`http://localhost:3000`) |
| `API_PORT` / `WEB_PORT` | API (`4000`) and Web (`3000`) ports |
| `NEXT_PUBLIC_API_URL` | API base URL used by `apps/web` (`http://localhost:4000/v1`) |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` / `USE_IN_MEMORY_STORE` | Redis URL or in-memory store fallback (`true`) |
| `FIELD_ENCRYPTION_KEY` | 32-byte hex key for field-level encryption |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | JWT signing secrets |
| `JWT_ACCESS_TTL_SECONDS` / `JWT_REFRESH_TTL_SECONDS` | Token lifetimes |
| `AA_WEBHOOK_HMAC_SECRET` / `DELIVERY_WEBHOOK_HMAC_SECRET` | Webhook HMAC verification secrets |
| `SEED_DEMO` | Enable/disable demo seeding (`false` in tests) |
| `DEFAULT_TIMEZONE` / `DEFAULT_LOCALE` / `REMINDER_SLO_MINUTES` | India-first reminder defaults (`Asia/Kolkata`) |
| `GRIEVANCE_OFFICER_EMAIL` | Privacy/grievance contact email |

## Tests

```bash
npm test
npm run test:e2e
```

## Folder Structure

```text
.
├── apps/
│   ├── api/            # Backend API, scheduler, verification, and seed scripts
│   └── web/            # Frontend Next.js web application
├── packages/
│   ├── adapters/       # Mock AA and external provider adapters
│   └── shared/         # Shared types and crypto utilities
├── docs/               # Architecture and domain documentation
├── infra/              # Infrastructure configuration
└── docker-compose.yml  # Local PostgreSQL 16 + Redis 7 services
```

## Design Decisions & Known Limitations

- **Development fallback secrets**: `FIELD_ENCRYPTION_KEY`, `JWT_ACCESS_SECRET`, and webhook HMAC secrets have dev-only fallbacks in code; replace all of them in production.

## Contributing

1. Fork the repository and create a feature branch.
2. Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` before opening a pull request.
