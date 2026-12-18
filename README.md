# AutoPayRadar (`autopayradar`)

**Connect your financial accounts, verify ownership & mandate authenticity, and get anti-phishing reminders before money is debited.**

> **Read-only by design (v1)**: AutoPayRadar never stores bank login credentials, never asks for OTP/PIN/CVV, never initiates payments, and never modifies mandates.

---

## Quickstart (< 5 minutes locally)

### Prerequisites
- Node.js `>= 20` and `npm`
- Optional: Docker & Docker Compose (for PostgreSQL 16 + Redis 7)

### 1. Install dependencies & build shared packages
```bash
cp .env.example .env
npm install
npm run build
```

### 2. Run all unit & integration tests
```bash
npm test
```

### 3. Start API & Web (Local Sandbox Mode)
In two terminals:
```bash
# Terminal 1: NestJS Modular Monolith API (http://localhost:4000, Swagger: http://localhost:4000/docs)
npm run dev:api

# Terminal 2: Next.js PWA (http://localhost:3000)
npm run dev:web
```
Click **"One-Click Demo Sign-In (+91 98765 43210)"** on `http://localhost:3000` to explore the pre-seeded tricky cases (joint account, name variants, holiday-shifted debit, month-end debit, variable-amount credit-card bill, lookalike merchant `NETFLlX`, expired consent, and tampered AA payload).

### 4. Full Stack via Docker Compose
```bash
docker compose up --build
```

---

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Security Controls (OWASP ASVS L2)](docs/SECURITY.md)
- [India-First Compliance & Legal Review TODOs](docs/COMPLIANCE.md)
- [REST API & OpenAPI](docs/API.md)
- [Operations Runbook](docs/RUNBOOK.md)
