# Wasli

Student pickup coordination for tutoring centers in Morocco. Parents request a pickup, teachers prepare the student, and reception confirms handover with a one-time PIN. A center's data stays inside that center.

This repository is the first development milestone: a local monorepo, PostgreSQL schema, and the safety rules that later pickup screens will call. It does not yet provide login, student administration, or the live pickup queue.

## Applications

| Path | Role |
| --- | --- |
| `apps/api` | NestJS API, Prisma, PostgreSQL |
| `apps/web` | Next.js dashboard shell for staff and center administrators |
| `apps/mobile` | Expo application shell for parents |
| `packages/shared` | Pickup state machine and shared copy |
| `packages/validation` | Request payload schemas |
| `packages/config` | API environment parsing |

Teacher, reception, center admin, and platform admin interfaces will share the web application. Parents use the mobile application.

## Local setup

Requirements: Node.js 22.12 or newer, npm, and Docker.

```powershell
copy apps\api\.env.example apps\api\.env
copy apps\web\.env.example apps\web\.env.local
npm install
docker compose up -d postgres
npm run db:deploy
npm test
npm run test:integration
npm run dev:api
npm run dev:web
npm run dev:mobile
```

- API liveness: `http://localhost:3001/api/v1/health`
- API readiness: `http://localhost:3001/api/v1/health/ready`
- OpenAPI: `http://localhost:3001/api/docs`
- Web: `http://localhost:3000`

Liveness reports that the process is running and names its environment: `development`, `test`, `staging`, or `production`. Readiness reports whether PostgreSQL is reachable and whether Redis is reachable when the process is configured to use it. SMTP and CAPTCHA appear there only as `configured` or `unconfigured`. Those words mean the settings are present. They do not mean a message was delivered or a CAPTCHA challenge succeeded. The response does not include hosts, URLs, or secrets.

## Staging configuration

Staging is a separate environment, not a production deployment. `APP_ENV=staging` must be paired with `NODE_ENV=production`. The variable names are listed in `infrastructure/staging.env.example`. Placeholder files do not contain credentials.

Before a migration or role setup:

1. Confirm the shell `APP_ENV` is `staging`.
2. Confirm `DATABASE_URL` and `APP_DATABASE_URL` are both set in the shell.
3. Confirm both URLs use the same host, port, and database name, and that the name contains the `staging` segment. Query parameters cannot replace the host, port, user, or password. A remote database must set `sslmode=verify-full`. With no `sslmode`, the installed node-pg client leaves TLS off. `disable`, `allow`, `prefer`, `require`, `verify-ca`, `no-verify`, `ssl=true`, and `uselibpqcompat` are rejected. A custom CA is a PEM file in `sslrootcert`; a missing or invalid file stops before a connection and does not turn verification off. `localhost`, `127.0.0.1`, and `::1` may stay plaintext. The migration engine does not understand `verify-full` and would otherwise keep `prefer` with certificate checks off, so its datasource URL is rewritten to `sslmode=require&sslaccept=strict`. The application client keeps `sslmode=verify-full`.
4. Confirm the name is not `wasli`, `wasli_qa`, or a production name.
5. Run `npm run db:deploy` only after that check. The command parses the URL and stops before connecting when the identity is unsafe. A production or staging shell ignores a database URL that appears only in `apps/api/.env`.

Staging also requires Redis with `LOGIN_RATE_LIMIT_STORE=redis`, a remote `rediss://` URL, and a non-placeholder `LOGIN_RATE_LIMIT_HMAC_KEY`. Plaintext `redis://` is accepted only for `localhost`, `127.0.0.1`, and `::1`. The memory store remains available for local development only. A web or mobile production build must set `NEXT_PUBLIC_APP_ENV` or `EXPO_PUBLIC_APP_ENV`; it does not silently become development. Mail uses `SMTP_PASSWORD`, separate `EMAIL_VERIFICATION_ORIGIN` and `PASSWORD_RESET_ORIGIN` values, and `INVITATION_DELIVERY_KEY`. Turnstile stays fail-closed: the secret is read only by the API, and web and mobile receive site keys. Actions remain `login`, `mobile_login`, and `register`.

External staging still needs a hostname, a PostgreSQL database, Redis, Cloudflare Turnstile keys, and an SMTP account. This repository does not provision those services. Local development continues to use the Compose database named `wasli` and the QA database `wasli_qa`. Neither one is the staging database.

`npm run dev:api` reads `apps/api/.env` and lets that file override a `DATABASE_URL` already present in the shell. PostgreSQL is published on port 55432 so it does not collide with another Postgres already listening on 5432. The migration role is `wasli`. The API connects as `wasli_app`, which is subject to row-level security. These passwords are local defaults. Replace them before any shared or production deployment.

`docker compose up --build` also starts the API container. Use `docker compose up -d postgres` when you want to run the API from the host.

## What this milestone enforces

- Every center-owned table carries `center_id`. Cross-center student, class, and session links are rejected by foreign keys.
- The `wasli_app` role cannot read or write another center's rows unless the transaction sets `app.center_id`, or a platform operation explicitly sets `app.bypass_rls`.
- Only one active pickup request can exist for a student in a class session.
- A platform administrator cannot be stored as a member of a center, and a center role cannot be stored without a center.
- Audit logs and pickup events cannot be updated or deleted.
- Pickup verification stores a PIN hash, not the PIN.
- The scheduler can move a request toward notification or expiry. It cannot start preparation, mark a student ready, or complete handover. Handover from `READY` requires an authorized staff member and a verified PIN. A delay requires a reason and does not release the student.

The transition rules live in `@wasli/shared` and are called by `PickupTransitionService`. Unit tests cover every actor, state, and PIN combination. Integration tests run these database rules against PostgreSQL.

## Not built yet

Authentication, center administration, academic setup, pickup requests over HTTP, queue priority, realtime updates, push notifications, and handover endpoints are later milestones. The web and mobile screens only confirm that the foundation is running. They do not show demonstration students.

Out of scope until a later decision: AI scheduling, GPS, WhatsApp, payments, advanced analytics, multiple branches, facial recognition, automatic student release, and subscription billing.

## Checks

```powershell
npm test
npm run lint
npm run typecheck
npm run build
npm run test:integration
```

GitHub Actions runs the same checks with PostgreSQL.
