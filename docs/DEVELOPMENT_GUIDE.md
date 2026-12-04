# Kan Go Box Backend — Development Guide

## Prerequisites

- Node.js
- npm
- PostgreSQL
- Prisma CLI (available through project dependencies)

## Setup

```bash
npm install
npx prisma generate
```

Copy `.env.example` to `.env`. Configure `DATABASE_URL`, `JWT_SECRET`, and
`JWT_REFRESH_SECRET` for local development, then run:

```bash
npx prisma migrate dev
npx prisma db seed
npm run start:dev
```

The API runs on `http://localhost:3000/api/v1` by default. Swagger runs at `http://localhost:3000/api/docs`.
The development seed resets the known demo account credentials and should only
be run against a local development database.

## Required Environment Variables

```dotenv
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/kangobox_db?schema=public"
JWT_SECRET="a-long-random-access-secret"
JWT_EXPIRES_IN="15m"
JWT_REFRESH_SECRET="a-long-random-refresh-secret"
JWT_REFRESH_EXPIRES_IN="7d"
FRONTEND_URL="http://localhost:5173"
PORT=3000
SMTP_HOST="smtp.example.com"
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER="mailer@example.com"
SMTP_PASS="******"
SMTP_FROM="Kan Go Box <no-reply@example.com>"
```

Use separate, strong production secrets for access and refresh tokens. Never commit real credentials.
Configure SMTP with the credentials supplied by your mail provider. Use port `465` with `SMTP_SECURE=true` for implicit TLS, or port `587` with `SMTP_SECURE=false` for STARTTLS. `SMTP_USER` and `SMTP_PASS` must either both be set or both be empty.

## Commands

```bash
npm run start:dev
npm run build
npm run lint
npm run test
npm run test:e2e
npm run test:e2e:flow
npm run swagger:generate
npx prisma format
npx prisma validate
npx prisma migrate dev --name <migration_name>
npx prisma db seed
```

`npm run swagger:generate` rebuilds the project and writes `swagger.json` at
the repository root from the current controllers and DTO metadata.

## Source Structure

```text
src/
  auth/                 Authentication, tokens, sessions, and password reset
  bookings/             Estimates, booking transaction, and customer history
  boxes/                Box management, status counts, and QR operations
  dashboard/            Admin and mover dashboard summaries
  email/                Password-reset email delivery
  orders/               Admin order operations and mover lifecycle
  pricing/              Box rental pricing and estimate calculation
  prisma/               Prisma module and service
  services/             Public catalog and admin service operations
  storage/              Private image storage
  tracking/             Public order status lookup
  users/                Admin, mover, and customer account management
  common/               Shared authorization and HTTP infrastructure
  app.module.ts         Root module
  main.ts               Application bootstrap and Swagger

prisma/
  schema.prisma        Authoritative database model
  seed.ts              Development seed data
  migrations/          Applied and reviewed migrations

test/                   End-to-end tests
docs/                   Architecture, decisions, API, and setup guides
```

For a reviewer-oriented reading order, start at the repository root
[README](../README.md) or the [documentation index](README.md).

## Authentication Conventions

Use `JwtAuthGuard` for protected routes and `Roles(...roles)` for role checks.

```ts
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
```

JWT validation returns:

```ts
{
  id: string;
  email: string;
  role: UserRole;
  sessionId: string;
}
```

Resource-level checks are additional authorization requirements. A mover role does not grant access to every order; the order's `moverId` must match the authenticated user.

## DTO and Validation Rules

- Add `class-validator` decorators to every input DTO.
- Use `@Transform` for required normalization, such as trimming and lowercase email values.
- Use strict validation globally; unknown fields are rejected.
- Prefer UUID or public-reference parameters for resources.
- Never accept catalog prices or totals from the client.
- Define Swagger metadata for public DTO contracts.

## Service and Controller Rules

- Controllers should validate and route requests; services should own business rules.
- Use one service method for one meaningful use case.
- Throw NestJS HTTP exceptions instead of leaking raw Prisma errors.
- Keep a single owner for Prisma transactions involving `Order`, `OrderService`, and `OrderBox`.
- Store price snapshots at booking time.
- Return stable public DTO shapes instead of raw database entities.

## Response and Error Conventions

Successful responses are transformed into:

```json
{
  "success": true,
  "message": "Request completed successfully",
  "data": {}
}
```

Errors are transformed into:

```json
{
  "success": false,
  "message": "Human-readable error",
  "errors": []
}
```

Expected HTTP statuses:

- `400` - validation or malformed request
- `401` - unauthenticated or invalid session
- `403` - authenticated but not allowed
- `404` - resource not found
- `409` - invalid lifecycle state or uniqueness conflict
- `429` - throttled request

## Prisma Rules

- Keep `prisma/schema.prisma` as the authoritative domain model.
- One team member should own schema integration and migrations on the shared branch.
- Name migrations clearly and review generated SQL.
- Use transactions for multi-record writes.
- Use unique constraints and retry logic for public order-number and QR collisions.
- Never expose internal UUIDs through public QR or tracking responses unless approved.

## Testing

Prioritize tests for:

- Password hashing and login
- Access and refresh token validation
- Session revoke and reuse detection
- Role guard behavior
- Mover order ownership
- Booking estimate and booking transaction integrity
- Price snapshot stability
- Box code and QR uniqueness
- Mover decision rules
- Execution-stage sequence
- Atomic stage-log creation
- Public response allowlists

Run the smallest relevant tests during development, then run the build and full suite before integration.

`npm run test:e2e:flow` runs the real API against a temporary PostgreSQL database. It applies all migrations, seeds isolated test accounts, starts the built API on a temporary local port, and verifies booking, mover assignment and decisions, stage transitions and audit logs, box updates and QR scanning, and public tracking. The runner removes only its generated `kangobox_e2e_*` database after completion. The PostgreSQL role from `DATABASE_URL` must be allowed to create databases and connect to the `postgres` maintenance database; the configured application database is not used for test data.

Password reset requests send a single-use link by SMTP. Set `SMTP_HOST`, `SMTP_FROM`, and the appropriate `SMTP_PORT`/`SMTP_SECURE` values before using `/api/v1/auth/forgot-password`; credentials are optional only for relays that do not require authentication. Delivery failures are logged without exposing whether an account exists, and the failed token is invalidated.

## Git Workflow

- Create short-lived feature branches.
- Make small commits with a clear imperative subject.
- Do not change the shared Prisma schema or endpoint contracts in parallel without coordination.
- Review migrations and API DTO changes before merging.
- Never commit real `.env` credentials.
