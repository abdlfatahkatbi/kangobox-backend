# Kan Go Box Backend — Architecture

## Runtime Architecture

```text
Client
  |
  | HTTP /api/v1
  v
NestJS
  |- Global ValidationPipe
  |- JWT / Role / Ownership authorization
  |- Response interceptor
  |- Exception filter
  |- Feature modules
  |
  v
PrismaService
  |
  v
PostgreSQL
```

The application also exposes Swagger documentation at `/api/docs`.

## Cross-cutting Infrastructure

- `AppModule` registers configuration, throttling, Prisma, and feature modules.
- `main.ts` configures Helmet, CORS, validation, response wrapping, exception handling, and Swagger.
- `PrismaService` owns PostgreSQL connection lifecycle.
- `JwtStrategy` validates access tokens and live user-session state.
- `JwtAuthGuard` protects authenticated routes.
- `RolesGuard` enforces role metadata.
- `CurrentUser` exposes the validated current user to controllers.

## Feature Boundaries

### Workstream 1

- `services` — catalog CRUD and public catalog reads
- `pricing` — server-authoritative estimates
- `bookings` — booking DTOs and transaction entry point
- `boxes` — box records, updates, and QR lookup

This workstream is the owner of the atomic booking transaction that creates `Order`, `OrderService`, and `OrderBox` records.

### Workstream 2

- `auth` — implemented login/register/session functionality
- `users` — administrative accounts and active mover listing
- `orders` — administrative order views, assignment, and mover actions
- `tracking` — public order tracking

This workstream owns order lifecycle decisions and must consume the shared booking transaction rather than duplicate it.

## Booking Transaction Boundary

The only approved design for booking creation is:

```text
POST /api/v1/bookings
  -> BookingsService
  -> createBookingTransaction(dto)
  -> Prisma $transaction
       -> create Order
       -> create OrderService rows
       -> create OrderBox rows
```

The transaction must validate services and catalog prices before writes. It must not use client-supplied prices or return an estimate that differs from persisted totals.

## Authorization Boundary

Authentication answers: "Who is this request from?"

Role authorization answers: "Does this role allow the endpoint?"

Ownership authorization answers: "Does this resource belong to this user?"

A mover endpoint must require all three as applicable:

1. Valid JWT and active session
2. `MOVER` role
3. Matching `moverId` on the target order

## Lifecycle State Boundary

The mover decision transition starts from `PENDING`.

```text
PENDING -> ACCEPTED
PENDING -> REJECTED
```

Only `ACCEPTED` orders may enter execution stages:

```text
NOT_STARTED -> PACKING -> ON_THE_WAY -> DELIVERED
```

Mover stage updates and `OrderStageLog` writes must be in the same transaction. Admins may correct an accepted order to a different stage only with a required reason; the previous stage, new stage, reason, actor, and timestamp are audited in that same transaction. Rejected orders must not enter execution stages.

## Public Information Boundary

Public tracking and QR lookup are untrusted API surfaces. Use explicit allowlists and never return database entities directly.

Typical public fields are limited to:

- Public order number
- Approved lifecycle state
- Approved public stage
- Permitted box status
- Non-sensitive display names

Do not expose customer phone numbers, full addresses, password fields, internal identifiers, mover-only notes, or credential/session information.

## Consistency and Concurrency

- Use database unique constraints for public order numbers and QR payloads.
- Retry rare public-reference collisions.
- Make mover stage updates conditional on the current accepted state and assigned mover; admin corrections must be conditional on the accepted state and current stage.
- Persist catalog price snapshots before completion of booking creation.
- Use Prisma transactions for order, services, boxes, stage updates, and audit logs.

## Real-time Updates

REST polling is the approved tracking update strategy; WebSockets are not used. Clients should poll `GET /api/v1/orders/track/:orderNumber` every 15 seconds while an order is non-terminal, then stop after the mover rejects the order or the execution stage reaches `DELIVERED`. The endpoint remains limited to its public response allowlist and is covered by the global limit of 100 requests per 60 seconds per IP.
