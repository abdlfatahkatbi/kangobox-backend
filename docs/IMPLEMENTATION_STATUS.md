# Kan Go Box Backend — Implementation Status

**Last updated:** 2026-11-29  
**Current branch:** `main`

This document separates verified implementation from planned or proposed work. Treat the Prisma schema and source code as authoritative where documentation differs.

## Completed

### Database and domain model

- PostgreSQL and Prisma are configured.
- Core team ERD entities exist: `User`, `Service`, `Order`, `OrderService`, `OrderBox`, and `OrderStageLog`.
- Authentication support entities exist: `UserSession` and `PasswordResetToken`.
- The agreed enums are implemented in Prisma: `UserRole`, `MoverDecision`, `ExecutionStage`, `BoxStatus`, and `RentalDurationUnit`.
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
- Forgot/reset password endpoints and hashed, expiring reset-token handling are implemented; reset links are logged for development because no production email provider is configured.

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

## Not Yet Implemented or Not Verified

The following modules are not all present in the source tree and should be treated as planned until implemented:

- Services CRUD and public service listing
- Booking estimate and server-side pricing calculation
- Atomic booking creation
- Automatic `OrderBox` creation
- QR generation and QR lookup
- Box detail updates
- Administrative order listing/detail
- Mover assignment and reassignment
- Mover order listing
- Mover accept/reject decisions
- Execution-stage transitions and stage logs
- Public order tracking
- End-to-end integration tests for bookings and operations

## Ownership Split

### Workstream 1 — Catalog, Pricing, Booking, and Boxes

- `ServicesModule`
- `PricingModule`
- `BookingsModule`
- `BoxesModule`
- Server-authoritative estimates
- Shared booking transaction
- Price snapshot persistence
- QR token generation and public QR lookup

### Workstream 2 — Identity, Users, Orders, and Operations

- Authentication is currently implemented
- `UsersModule`
- `OrdersModule`
- `TrackingModule`
- Mover decision logic
- Execution-stage logic
- Stage audit-log writes
- Administrative assignment and mover isolation

## Open Decisions

These decisions remain required before the final implementation contract can be considered complete:

1. Guest booking versus authenticated customer booking.
2. Exact booking pricing formula and rounding policy.
3. Separate pickup date or a single schedule date.
4. When box details are collected.
5. Public tracking field allowlist.
6. QR lookup field allowlist.
7. WebSockets versus polling.
8. Whether administrators may override execution-stage transitions.
9. Password-reset delivery mechanism and endpoint behavior.

## Recommended Next Slice

Start with the Services and shared pricing foundation owned by Workstream 1, while Workstream 2 completes password-reset behavior and user/mover administration only if required for the agreed MVP. The booking module should not be started until the pricing formula and DTO contract are confirmed and a single transaction owner is named.
