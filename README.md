# Kan Go Box Backend

REST API for moving-box bookings and delivery operations. The service is built
with NestJS, TypeScript, PostgreSQL, and Prisma.

## Start here

The system architecture diagram below shows how the client, API modules,
database, and external services communicate. Open the
[full-size architecture guide](docs/SYSTEM_ARCHITECTURE.md) for descriptions.

```mermaid
flowchart LR
    Client["Frontend / API client<br/>(external)"]
    API["NestJS REST API<br/>/api/v1"]
    Pipeline["Global request pipeline<br/>Security · rate limit · validation"]
    Auth["Authentication<br/>JWT · sessions · roles"]
    Modules["Feature modules<br/>Bookings · pricing · services<br/>boxes · orders · users<br/>dashboards · tracking"]
    Prisma["Prisma"]
    DB[("PostgreSQL")]
    Email["Email module"]
    SMTP["SMTP"]
    Storage["Storage module"]
    Cloudinary["Cloudinary"]
    Swagger["Swagger UI<br/>/api/docs"]

    Client -->|"REST / JSON"| API
    API --> Pipeline
    Pipeline --> Auth
    Pipeline --> Modules
    Modules --> Prisma
    Auth --> Prisma
    Modules --> Email
    Email --> SMTP
    Modules --> Storage
    Storage --> Cloudinary
    Prisma --> DB
    Client -. "API exploration" .-> Swagger
```

1. Read the [project overview](docs/PROJECT_OVERVIEW.md) for product scope and
   domain concepts.
2. Read the [architecture guide](docs/ARCHITECTURE.md) for module boundaries
   and request/data flows.
3. Review the [system architecture diagram](docs/SYSTEM_ARCHITECTURE.md) for
   the component and integration overview.
4. Review [engineering decisions](docs/DECISIONS.md) for the reasoning behind
   API, security, pricing, and lifecycle choices.
5. Use the [API reference](docs/API_REFERENCE.md) or run Swagger locally for
   endpoint contracts.
6. Follow the [development guide](docs/DEVELOPMENT_GUIDE.md) to install,
   configure, migrate, seed, and test the project.
7. Check [implementation status](docs/IMPLEMENTATION_STATUS.md) for what is
   implemented and what remains out of scope.

The [documentation index](docs/README.md) contains the complete guide list.
The Prisma schema and current source code are authoritative if an older
planning document differs from the implementation.

## Quick start

Prerequisites: Node.js, npm, and a local PostgreSQL database.

```bash
npm install
npx prisma generate
```

Copy `.env.example` to `.env`, set `DATABASE_URL`, `JWT_SECRET`, and
`JWT_REFRESH_SECRET`, then run:

```bash
npx prisma migrate dev
npx prisma db seed
npm run start:dev
```

The API defaults to `http://localhost:3000/api/v1`; Swagger is available at
`http://localhost:3000/api/docs`.

The seed creates local development accounts and reference data. It resets the
password, role, and active state of its three named demo accounts every time it
runs. Do not run it against production or a shared database.

## Repository map

```text
src/
  auth/       Registration, login, tokens, sessions, password reset
  bookings/   Estimates, customer bookings, atomic order creation
  boxes/      Box listing, status counts, creation, details, QR
  dashboard/  Admin and mover dashboard summaries
  orders/     Admin order management and mover decisions/stages
  services/   Public catalog and admin service management
  pricing/    Box rental price and server-side estimate calculations
  tracking/   Public order tracking
  users/      Admin, mover, and customer account management
  common/     Shared guards, decorators, filters, and interceptors
  email/      Password-reset email delivery
  storage/    Private image storage and signed access URLs
  prisma/     Prisma connection lifecycle
prisma/
  schema.prisma
  migrations/
  seed.ts
test/         End-to-end tests, including the full order lifecycle
docs/         Architecture, decisions, API, setup, and project references
```

## Quality checks

```bash
npm run build
npm run lint
npm test -- --runInBand
npm run test:e2e
```

`npm run test:e2e:flow` runs the full lifecycle against a temporary PostgreSQL
database. See the [development guide](docs/DEVELOPMENT_GUIDE.md) before running
it; the PostgreSQL role must be allowed to create and drop the test database.

## API conventions

- All application routes use the `/api/v1` prefix.
- Swagger is generated from the controller and DTO metadata at `/api/docs`.
- Successful responses use `{ success, message, data }`.
- Errors use `{ success, message, errors }`.
- DTO validation rejects unknown fields.
- Protected operations enforce authentication, role, and resource ownership as
  applicable.
- Booking prices are calculated on the server and captured as order snapshots.

For detailed contracts, see the [API reference](docs/API_REFERENCE.md).
