# Kan Go Box Backend — Implementation Status

**Last updated:** 2026-12-03

This document separates verified implementation from planned or proposed work. Treat the Prisma schema and source code as authoritative where documentation differs.

## Completed

### Database and domain model

- PostgreSQL and Prisma are configured.
- Core team ERD entities exist: `User`, `Service`, `Order`, `OrderService`, `OrderBox`, and `OrderStageLog`.
- Authentication support entities exist: `UserSession` and `PasswordResetToken`.
- The implemented enums are `UserRole`, `MoverDecision`, `ExecutionStage`, and `BoxStatus`.
- `PricingConfig` stores the box rental price used by the pricing service.
- Seed data creates one `ADMIN`, one `MOVER`, one `CUSTOMER`, and four initial services.
- Prisma migrations exist for the database history.

### Authentication

- Customer registration is implemented as `/api/v1/auth/register`.
- Login is implemented as `/api/v1/auth/login`.
- JWT access and refresh tokens are supported.
- Passwords are hashed with bcrypt.
- Refresh tokens are pre-hashed with SHA-256 before bcrypt storage.
- Refresh-token rotation and reuse detection are implemented.
- Logout, logout-all, session listing, and individual session revocation are implemented.
- Password change revokes all active sessions.
- JWT validation checks the user session, account state, and revocation state.
- Forgot/reset password endpoints and hashed, expiring reset-token handling are implemented. Reset links are sent via configurable SMTP; delivery failures invalidate the new token and do not reveal whether the account exists.

### API infrastructure

- Global `/api/v1` prefix is configured.
- Swagger is mounted at `/api/docs`.
- Strict DTO validation, non-whitelisted-field rejection, and response transformation are enabled globally.
- A global exception filter returns a consistent JSON error shape.
- Helmet, CORS, and global throttling are configured.
- JWT and role guards/decorators are available.
- `request.user` from the JWT strategy contains `id`, `email`, `role`, and `sessionId`.

### User management

- Admin-only mover creation with a bcrypt-hashed initial password
- Admin mover listing with optional active/inactive filtering
- Admin mover activation and deactivation
- Safe mover response fields; password hashes and sessions are excluded
- Focused unit tests for creation, duplicate email, filtering, and status changes

### Services, pricing, and administrative orders

- Service catalog management and admin pricing configuration are implemented.
- `PricingService` calculates estimates from box rental pricing and active service catalog prices.
- Admin order listing supports pagination and decision, execution-stage, and order-number filters.
- Admin order details include safe customer/mover details, selected services, box summaries, and relation counts.
- Admin order details include chronological stage history with previous/new stage, override reason when present, and safe actor name/role fields.
- Admins can assign or reassign active movers only while the order decision is `PENDING`.
- Order management has focused service and HTTP tests.

### Mover order decisions

- Movers can list all orders assigned to their authenticated account with pagination and lifecycle filters.
- Mover order responses exclude QR payloads and unrelated user/session fields.
- The assigned mover can accept or reject a pending order exactly once.
- A non-empty rejection reason is required and limited to 500 characters.
- Conditional updates prevent unauthorized, duplicate, or racing decisions.
- Mover order routes have focused service and HTTP tests.
- The assigned mover can advance an accepted order through the next execution stage only.
- Stage updates and `OrderStageLog` records are committed atomically, with concurrent updates rejected.
- Admins can correct an accepted order to a different stage with a required reason; previous stage, target stage, reason, actor, and timestamp are recorded atomically.

### Public order tracking

- Customers can look up an order without authentication using its high-entropy order number.
- The response exposes only the order number, mover decision status, and current execution stage.
- Unknown order numbers return `404`; contact details, addresses, box data, and internal IDs are excluded.
- REST polling is the approved update strategy; clients poll every 15 seconds while an order is non-terminal and stop after rejection or delivery.

### Boxes integration and lifecycle verification

- Authenticated users can list and read only boxes visible through their role and order ownership.
- Admins and assigned movers can update editable box details; status and identifiers are protected.
- Authenticated QR lookup returns safe box fields only; a QR payload alone does not grant access.
- The full lifecycle E2E test covers real PostgreSQL migrations, booking, mover decisions and stages, admin stage correction, box QR scanning, and public tracking.

## Not Yet Implemented or Not Verified

- SMTP delivery and password reset were verified end to end with the user's Gmail configuration; keep provider credentials only in the local `.env`.
- Unauthenticated public QR lookup is not implemented; it requires an explicitly approved public response allowlist.

## Ownership Split

### Workstream 1 — Catalog, Pricing, Booking, and Boxes

- `ServicesModule`
- `PricingModule`
- `BookingsModule`
- `BoxesModule`
- Server-authoritative estimates
- Shared booking transaction
- Price snapshot persistence
- QR token generation and authenticated QR lookup

### Workstream 2 — Identity, Users, Orders, and Operations

- Authentication, SMTP password-reset delivery, and sessions
- `UsersModule`
- `OrdersModule`
- `TrackingModule`
- Mover decision logic
- Execution-stage logic
- Mover stage transitions and audited admin corrections
- Administrative assignment and mover isolation

## Open Decisions

These decisions remain required before the final implementation contract can be considered complete:

1. Exact booking pricing formula and rounding policy.
2. Separate pickup date or a single schedule date.
3. When box details are collected.
4. Whether unauthenticated public QR lookup is needed and its response allowlist.

## Recommended Next Slice

Coordinate with Workstream 1 on the remaining pricing, scheduling, and box-detail decisions. Do not add a separate order-creation path.
