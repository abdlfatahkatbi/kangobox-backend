# Project overview

Kan Go Box Backend is a REST API for booking moving boxes and coordinating
their delivery and move lifecycle. It is built with NestJS, TypeScript,
PostgreSQL, and Prisma.

## Product roles

- **CUSTOMER** registers, creates and tracks bookings, and manages permitted
  details for their boxes.
- **MOVER** sees orders assigned to them, accepts or rejects pending work, and
  advances accepted orders through execution stages.
- **ADMIN** manages accounts, services, pricing, orders, mover assignment, and
  audited stage corrections.

## Main capabilities

- JWT authentication with refresh-token rotation and per-device sessions.
- Admin and mover account administration plus safe customer listing.
- Server-calculated booking estimates and atomic booking creation.
- Service and box-rental pricing snapshots on orders.
- Customer booking history and order detail access.
- Box creation, scoped listing and status counts, detail updates, and protected
  QR lookup.
- Separate admin and mover dashboard summaries.
- Mover decisions, sequential execution stages, and audited admin corrections.
- Public order tracking through REST polling.

See [Implementation Status](IMPLEMENTATION_STATUS.md) for the current inventory
and [API Reference](API_REFERENCE.md) for endpoint contracts.

## Domain model

The authoritative schema is `prisma/schema.prisma`.

| Model | Purpose |
| --- | --- |
| `User` | Customer, mover, or admin identity and account state |
| `UserSession` | Independently revocable device session |
| `PasswordResetToken` | Hashed, single-use password reset token |
| `Service` | Bookable service and current catalog price |
| `PricingConfig` | Current box rental price |
| `Order` | Booking, assignment, appointments, lifecycle, and totals |
| `OrderService` | Selected service and booking-time unit-price snapshot |
| `OrderBox` | Individual box, details, QR references, and status |
| `OrderStageLog` | Append-only stage transition and admin correction history |

## Core invariants

- Booking creation requires an authenticated `CUSTOMER`; price estimation is
  public.
- Prices are read from the database, calculated server-side, and stored as
  snapshots.
- Order, service, and initial box creation is atomic.
- The empty-box pickup time (`pickupScheduledAt`) is distinct from the move time
  (`scheduledAt`).
- Movers can operate only on orders assigned to their authenticated account.
- QR lookup requires authentication and order access; the payload alone grants
  no authorization.
- Order stage, stage log, and box status changes remain consistent through
  transactions.

For rationale and code pointers, see [Engineering Decisions](DECISIONS.md).
