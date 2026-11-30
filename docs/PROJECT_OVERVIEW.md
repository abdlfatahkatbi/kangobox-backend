# Kan Go Box Backend - Project Overview

## Purpose

Kan Go Box is a backend for moving-box bookings and transportation services. It is built with NestJS, TypeScript, PostgreSQL, and Prisma.

The API is exposed under `/api/v1`. Swagger is available at `/api/docs`.

## Roles

- **ADMIN** manages services, users, orders, and mover assignment.
- **MOVER** views assigned orders, decides to accept or reject them, and updates execution stages.
- **CUSTOMER** registers, authenticates, creates bookings, and accesses permitted customer information.

## Current Implementation

Verified completed foundations include:

- Prisma PostgreSQL schema and migrations
- Core domain enums and entities
- Customer registration
- Login for all roles
- JWT access and refresh tokens
- Multi-device session tracking
- Refresh-token rotation and reuse detection
- Logout and session revocation
- Password change with session invalidation
- JWT and role guards
- Strict DTO validation
- Unified success/error response formatting
- Helmet, CORS, throttling, and Swagger
- Seed data for development

The Services, Pricing, Bookings, Boxes, Users, Orders, and Tracking modules are not all implemented yet. Proposed API documentation must not be mistaken for delivered functionality.

## Domain Model

The authoritative model is `prisma/schema.prisma`.

- `User` - account, role, active state, and relationships
- `Service` - bookable service and catalog price
- `Order` - booking, decision, addresses, schedule, lifecycle, and totals
- `OrderService` - service selection and booking-time unit price snapshot
- `OrderBox` - individual box, box code, QR payload, details, and status
- `OrderStageLog` - append-only stage transition audit record
- `UserSession` - independently revocable login session
- `PasswordResetToken` - hashed single-use reset token record

Relationships:

- Customer to orders: optional one-to-many through `customerId`
- Mover to assigned orders: optional one-to-many through `moverId`
- Order to services: one-to-many through `OrderService`
- Order to boxes: one-to-many through `OrderBox`
- Order to stage logs: one-to-many through `OrderStageLog`

## Booking Rules

1. Validate all request fields and required services.
2. Load active catalog prices from PostgreSQL.
3. Calculate the estimate on the backend.
4. Create `Order`, `OrderService`, and `OrderBox` records inside one Prisma transaction.
5. Persist unit prices and totals as snapshots.
6. Generate unique box codes and cryptographically random QR payloads.
7. Retry only controlled uniqueness collisions.

A partial booking must never remain in the database after a transaction failure.

## Price Integrity

Submitted prices are not trusted. Later catalog changes must not rewrite existing order snapshots. The exact formula, fees, taxes, discounts, box-price formula, and duration calculation remain open product decisions.

## Order Lifecycle

```text
PENDING -> ACCEPTED -> NOT_STARTED -> PACKING -> ON_THE_WAY -> DELIVERED
PENDING -> REJECTED
```

Rules:

- Rejected orders cannot enter execution stages.
- Stage updates require an accepted, assigned order.
- Mover decisions and stage transitions require the assigned mover.
- Stage and log writes must be atomic.
- Stage transitions must not skip or move backwards without an approved override.

## Public Tracking

Public order tracking and QR lookup must expose an explicit allowlist only. They must not expose phone numbers, full addresses, password hashes, internal identifiers, mover notes, or session data.

QR payloads must be random, non-guessable, and independent of sequential database IDs.

## Two-Workstream Split

### Workstream 1

- Services CRUD and public catalog
- Pricing estimates
- Booking transaction
- Automatic box creation
- QR generation and box lookup
- Box detail completion

### Workstream 2

- Authentication and existing session functionality
- User and mover management
- Administrative order views and assignment
- Mover decisions
- Execution stages and audit logs
- Public tracking

No two implementations may create orders independently. One named transaction entry point, such as `createBookingTransaction(dto)`, owns the complete booking write.

## Open Decisions

1. Is guest booking supported?
2. What is the exact pricing formula and rounding policy?
3. Are pickup and transport times separate?
4. When are box details collected?
5. Which fields are public in tracking and QR responses?
6. Are WebSockets or polling used for updates?
7. Can administrators override stage transitions?
8. How should password-reset delivery work in production?

## Definition of Done

- All routes use `/api/v1`, validated DTOs, and consistent responses.
- Authentication and resource ownership are enforced server-side.
- Booking records are transactional and price snapshots are stable.
- Mover actions enforce assignment and lifecycle rules.
- Public endpoints use field allowlists.
- Swagger reflects implemented routes.
- Prisma changes use reviewed migrations.
- Focused and integration tests cover security and success/error paths.
