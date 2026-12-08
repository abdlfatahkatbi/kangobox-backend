# Engineering decisions

This document records decisions that shape the current implementation. It is
intentionally limited to decisions visible in the repository; it does not
replace product or deployment configuration.

## 1. Modular NestJS application

**Decision:** Organize the API into NestJS feature modules with controllers for
HTTP contracts and services for business rules.

**Reason:** Authentication, booking, boxes, order operations, dashboards, and
catalog management have different authorization and lifecycle responsibilities.
Explicit module boundaries make those responsibilities easier to review and
test.

**Where to review:** `src/app.module.ts`, then the corresponding `*.module.ts`,
controller, service, and spec files under `src/`.

## 2. REST polling for tracking

**Decision:** Public order tracking uses REST polling. Live map tracking
(mover position) additionally uses an authenticated Socket.IO WebSocket; see
[Live Tracking](LIVE_TRACKING.md).

**Reason:** Order status is exposed as a small, allowlisted snapshot and can be
refreshed by the client without maintaining a persistent connection.

**Where to review:** `src/tracking/` and `GET /api/v1/orders/track/:orderNumber`
in [API Reference](API_REFERENCE.md).

## 3. Server-authoritative booking prices

**Decision:** The client submits service IDs and quantities, never prices or
totals. The backend reads the current catalog and box rental price, calculates
the estimate, and stores booking-time price snapshots.

**Formula:** `boxRentalPrice * boxesCount + sum(service.price * quantity)`.

**Reason:** A client must not be able to change the price, and later catalog
edits must not rewrite existing orders.

**Where to review:** `src/pricing/pricing.service.ts`,
`src/bookings/bookings.service.ts`, and the `OrderService` model in
`prisma/schema.prisma`.

## 4. Booking requires an authenticated customer

**Decision:** Cost estimation is public; creating a booking requires an active
`CUSTOMER` account.

**Reason:** An order must be associated with an authenticated owner so customer
booking history, box access, and ownership checks have a trusted identity.

**Where to review:** `src/bookings/bookings.controller.ts` and
`BookingsService.create()`.

## 5. Booking and lifecycle writes are transactional

**Decision:** Order, service snapshots, and initial boxes are created in one
Prisma transaction. Stage changes, audit logs, and synchronized box statuses
are also written atomically.

**Reason:** Partial bookings and order/box lifecycle disagreement are not valid
states.

**Where to review:** `src/bookings/bookings.service.ts`,
`src/orders/orders.service.ts`, and their tests.

## 6. Separate pickup and moving appointments

**Decision:** `pickupScheduledAt` represents empty-box pickup; `scheduledAt`
represents the move appointment. Box rental duration is not part of the current
pricing formula.

**Reason:** Box delivery/pickup and the actual move are distinct operations;
keeping their times separate avoids overloading one field.

**Where to review:** booking DTOs, `Order` in `prisma/schema.prisma`, and the
booking API examples.

## 7. Role checks do not replace ownership checks

**Decision:** Protected endpoints enforce the role and, where resources are
user-specific, verify the authenticated user owns the resource or is assigned
to it.

**Reason:** A valid role alone must not grant access to another customer's
orders or another mover's assignments.

**Where to review:** `src/common/guards/`, `src/boxes/boxes.service.ts`, and
`src/orders/orders.service.ts`.

## 8. QR payloads are not authorization

**Decision:** QR lookup requires authentication and checks customer ownership
or mover assignment. QR responses expose an allowlisted set of safe fields.

**Reason:** A scanned or copied token must not bypass access control or reveal
private order data.

**Where to review:** `src/boxes/boxes.service.ts` and the QR endpoints in
`src/boxes/boxes.controller.ts`.

## 9. Strict request and response boundaries

**Decision:** DTO validation rejects fields not declared by the endpoint.
Successful responses use a common envelope, while error responses use the
global exception filter.

**Reason:** Stable, explicit API contracts reduce accidental field acceptance
and make frontend integration predictable.

**Where to review:** `src/main.ts`,
`src/common/interceptors/response.interceptor.ts`, and
`src/common/filters/http-exception.filter.ts`.

## 10. Development seed accounts are not production credentials

**Decision:** The seed provides local test accounts and starter catalog data.
Running it resets the role, active state, profile fields, and password for the
three named demo users.

**Reason:** Repeatable local testing needs known credentials; the same behavior
would be unsafe on a shared or production database.

**Where to review:** `prisma/seed.ts` and the warning in the root
[README](../README.md).
