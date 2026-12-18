# AutoPayRadar REST API (`/v1`)

Interactive OpenAPI/Swagger documentation is served at `/docs` when `apps/api` is running (`http://localhost:4000/docs`).

## Endpoints by Module
- **M1 Auth**: `POST /v1/auth/otp`, `POST /v1/auth/verify`, `POST /v1/auth/passkey`, `POST /v1/auth/refresh`, `POST /v1/auth/logout`, `GET /v1/auth/me`
- **M2 Accounts**: `POST /v1/accounts/link`, `GET /v1/accounts`, `DELETE /v1/accounts/:id`
- **M3 Authenticity**: `POST /v1/accounts/:id/verify`, `GET /v1/accounts/:id/trust`
- **M4 Ingestion**: `POST /v1/webhooks/aa`
- **M5 Autopays**: `GET /v1/autopays`, `POST /v1/autopays`, `PATCH /v1/autopays/:id`
- **M6 Reminders**: `POST /v1/reminders/rules`, `GET /v1/reminders/upcoming`, `POST /v1/reminders/:id/ack`, `POST /v1/reminders/:id/snooze`
- **M7 Notifications**: `POST /v1/webhooks/delivery`, `GET /v1/messages`
- **M10 Dashboard**: `GET /v1/dashboard/summary?days=7|30`, `GET /v1/calendar/ics`
- **M11 Risk**: `GET /v1/risk/alerts`, `POST /v1/risk/:id/not-me`
- **M12 Privacy**: `GET /v1/consents`, `POST /v1/consents/:id/revoke`, `POST /v1/privacy/export`, `POST /v1/privacy/delete`
- **M13 Admin**: `GET /v1/admin/cases`, `POST /v1/admin/cases/:id/resolve`, `GET /v1/admin/audit`
- **M16 Health**: `GET /v1/health`
