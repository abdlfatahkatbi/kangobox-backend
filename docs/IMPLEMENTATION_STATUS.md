# Kan Go Box Backend — Implementation Status

**Last updated:** 2026-12-05

This document separates verified implementation from planned or proposed work. Treat the Prisma schema and source code as authoritative where documentation differs.

## Completed

### Database and domain model

- PostgreSQL and Prisma are configured.
- Core team ERD entities exist: `User`, `Service`, `Order`, `OrderService`, `OrderBox`, and `OrderStageLog`.
- Authentication support entities exist: `UserSession` and `PasswordResetToken`.
- The implemented enums are `UserRole`, `MoverDecision`, `ExecutionStage`, and `BoxStatus`.
- `PricingConfig` stores the box rental price used by the pricing service.
- The estimate formula is `boxRentalPrice * boxesCount + sum(service.price * quantity)`; rental duration is not stored in the schema and is not priced.
- Seed data creates one `ADMIN`, one `MOVER`, one `CUSTOMER`, four services, and the default box rental price. Re-running it resets the three local demo accounts; never run it against production or shared data.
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
- Admin-only admin account creation, listing, activation, and deactivation
- Admin-only customer listing with safe profile fields and optional status filtering
- Admin dashboard summary with order decision/stage counts and active/inactive customer and mover counts
- Administrators cannot deactivate their own account
- Safe admin and mover response fields; password hashes and sessions are excluded
- Focused unit tests for creation, duplicate email, filtering, and status changes

### Services, pricing, and administrative orders

- Service catalog management and admin pricing configuration are implemented.
- `PricingService` calculates estimates from box rental pricing and active service catalog prices.
- Estimates use database prices only and include box rental plus selected services; no client-supplied prices are accepted.
- Admin order listing supports pagination and decision, execution-stage, and order-number filters.
- Admin order details include safe customer/mover details, selected services, box summaries, and relation counts.
- Admin order details include chronological stage history with previous/new stage, override reason when present, and safe actor name/role fields.
- Admins can assign or reassign active movers only while the order decision is `PENDING`.
- Order management has focused service and HTTP tests.

### Mover order decisions

- Mover dashboard returns summary counts for the authenticated mover's assigned orders and a paginated assigned-order list.
- Movers can list all orders assigned to their authenticated account with pagination and lifecycle filters.
- Mover order responses exclude QR payloads and unrelated user/session fields.
- The assigned mover can accept or reject a pending order exactly once.
- A non-empty rejection reason is required and limited to 500 characters.
- Conditional updates prevent unauthorized, duplicate, or racing decisions.
- Mover order routes have focused service and HTTP tests.
- The assigned mover can advance an accepted order through the next execution stage only.
- Stage updates and `OrderStageLog` records are committed atomically, with concurrent updates rejected.
- Admins can correct an accepted order to a different stage with a required reason; previous stage, target stage, reason, actor, and timestamp are recorded atomically.
- Every mover transition and admin correction synchronizes all order-box statuses atomically with the execution stage.

### Public order tracking

- Customers can look up an order without authentication using its high-entropy order number.
- The response exposes only the order number, mover decision status, and current execution stage.
- Unknown order numbers return `404`; contact details, addresses, box data, and internal IDs are excluded.
- REST polling is the selected tracking approach. WebSockets are outside the current scope.

### Boxes integration and lifecycle verification

- Authenticated users can list and read only boxes visible through their role and order ownership.
- Box listings support status filtering and safe order/appointment context; scoped status counts are available for dashboards.
- Authorized admins, assigned movers, and owning customers can manually add a box to an accessible order without changing its quoted count or price.
- Admins, assigned movers, and owning customers can update editable box details; customers can complete box details after booking. Status and identifiers are protected.
- Authenticated QR lookup returns safe box fields only; a QR payload alone does not grant access.
- The owning customer can list their bookings and read an individual owned booking.
- The full lifecycle E2E test covers real PostgreSQL migrations, booking, mover decisions and stages, admin stage correction, box QR scanning, and public tracking.

### Live map tracking

- Bookings can store pickup and dropoff GPS coordinates (optional, validated).
- The assigned mover reports the current position with `PATCH /mover/orders/:id/location` while the order is `ON_THE_WAY`; only the latest position is stored.
- Customers read `GET /bookings/:orderNumber/tracking`; customers, the assigned mover, and admins receive live `location` and `stage` events over an authenticated Socket.IO WebSocket (`/tracking`). See [Live Tracking](LIVE_TRACKING.md).

## Not Yet Implemented or Not Verified

- External deployment configuration and production environment settings are not managed by the application's repository code. Verify them in the hosting environment before deployment.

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

## Booking Contract Decisions

- Booking creation requires an authenticated `CUSTOMER`; the estimate endpoint is public.
- `pickupScheduledAt` is the empty-box pickup time, while `scheduledAt` is the move time.
- Box details are completed after booking by the owning customer.
- QR lookup requires authentication and verifies ownership or mover assignment.
