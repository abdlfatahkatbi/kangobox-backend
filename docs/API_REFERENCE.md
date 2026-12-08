# Kan Go Box Backend - API Reference

Routes use the `/api/v1` prefix. This document distinguishes implemented endpoints from proposed endpoints.

## Conventions

- Bearer JWT authentication is required for protected routes.
- `request.user` contains `id`, `email`, `role`, and `sessionId`.
- Roles are `ADMIN`, `MOVER`, and `CUSTOMER`.
- Mover routes require both role authorization and order assignment.
- Public tracking and authenticated QR lookup use field allowlists.
- Successful responses are wrapped with `success`, `message`, and `data`.
- Validation is strict; unknown DTO fields are rejected.

## Implemented Authentication and Session APIs

| Method | Endpoint                    | Access                | Description                                     |
| ------ | --------------------------- | --------------------- | ----------------------------------------------- |
| POST   | `/auth/register`            | Public                | Register a CUSTOMER account and start a session |
| POST   | `/auth/login`               | Public                | Authenticate and start a device session         |
| POST   | `/auth/refresh`             | Public, refresh token | Rotate refresh token and issue a new pair       |
| POST   | `/auth/logout`              | Authenticated         | Revoke the current device session               |
| POST   | `/auth/logout-all`          | Authenticated         | Revoke all active sessions                      |
| GET    | `/auth/sessions`            | Authenticated         | List active device sessions                     |
| DELETE | `/auth/sessions/:sessionId` | Authenticated         | Revoke a session owned by the caller            |
| PATCH  | `/auth/change-password`     | Authenticated         | Change password and revoke all sessions         |
| GET    | `/auth/me`                  | Authenticated         | Return safe profile fields                      |

Password-reset endpoints are implemented. `POST /auth/forgot-password` sends a single-use, 15-minute reset link using SMTP configured through `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, and `SMTP_FROM` (with optional paired `SMTP_USER`/`SMTP_PASS`). The response remains generic to avoid account enumeration; failed deliveries are logged and their generated tokens are invalidated.

## Implemented User Management APIs

These administrative routes require a valid bearer JWT and the `ADMIN` role.

| Method | Endpoint                   | Access | Description                                                                       |
| ------ | -------------------------- | ------ | --------------------------------------------------------------------------------- |
| POST   | `/admin/admins`            | ADMIN  | Create an admin account                                                           |
| GET    | `/admin/admins`            | ADMIN  | List admin accounts; optionally filter with `?isActive=true` or `?isActive=false` |
| PATCH  | `/admin/admins/:id/status` | ADMIN  | Activate or deactivate another admin account                                      |
| POST   | `/admin/movers`            | ADMIN  | Create a mover with an admin-provided initial password                            |
| GET    | `/admin/movers`            | ADMIN  | List movers; optionally filter with `?isActive=true` or `?isActive=false`         |
| PATCH  | `/admin/movers/:id/status` | ADMIN  | Activate or deactivate a mover                                                    |
| GET    | `/admin/customers`         | ADMIN  | List customers with safe profile fields; optionally filter by active status       |

Admin and mover responses exclude password hashes and session data. New account passwords must meet the same minimum strength rules as customer registration. Administrators cannot deactivate their own account.

## Implemented Admin Dashboard API

| Method | Endpoint           | Access | Description                                                                                                             |
| ------ | ------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/dashboard` | ADMIN  | Return total orders, counts by decision, accepted-order execution stages, and active/inactive customer and mover counts |

The endpoint returns the pre-aggregated counts needed by the dashboard home page. Use `/admin/movers` for employee details and `/admin/customers` for customer details.

## Implemented Public APIs

| Method | Endpoint                     | Access   | Description                                                 |
| ------ | ---------------------------- | -------- | ----------------------------------------------------------- |
| GET    | `/services`                  | Public   | List enabled services                                       |
| POST   | `/bookings/estimate`         | Public   | Calculate an estimate from server catalog prices            |
| POST   | `/bookings`                  | CUSTOMER | Create an atomic booking with its boxes and price snapshots |
| GET    | `/bookings`                  | CUSTOMER | List the authenticated customer's bookings                  |
| GET    | `/bookings/:id`              | CUSTOMER | Read one booking owned by the authenticated customer        |
| GET    | `/bookings/:orderNumber/tracking` | CUSTOMER | Live-tracking snapshot (pickup, dropoff, mover position) of the customer's own order |
| GET    | `/orders/track/:orderNumber` | Public   | Read the order status and execution stage for REST polling  |

Public tracking returns `{ orderNumber, status, stage }` only. Clients should poll every 15 seconds while an order is non-terminal, then stop after a `REJECTED` decision or `DELIVERED` stage. The global limit is 100 requests per 60 seconds per IP. The order number is a random, high-entropy identifier; personal contact details, addresses, box details, and internal IDs are not returned. Unknown order numbers return `404`.
Booking creation requires a bearer token for an active `CUSTOMER` account; only the estimate endpoint is public.

## Implemented Box APIs

| Method | Endpoint               | Access                                 | Description                                                        |
| ------ | ---------------------- | -------------------------------------- | ------------------------------------------------------------------ |
| GET    | `/boxes`               | ADMIN, MOVER, CUSTOMER                 | List boxes visible to the authenticated user                       |
| GET    | `/boxes/stats`         | ADMIN, MOVER, CUSTOMER                 | Count visible boxes by status                                       |
| POST   | `/boxes`               | ADMIN, MOVER, CUSTOMER                 | Add a box to an order the caller is allowed to access                |
| GET    | `/boxes/:id`           | ADMIN, MOVER, CUSTOMER                 | Read a permitted box without exposing its QR payload               |
| GET    | `/boxes/:id/qr`        | ADMIN, MOVER, CUSTOMER                 | Generate or retrieve a private, signed QR image URL                |
| GET    | `/boxes/qr/:qrPayload` | ADMIN, MOVER, CUSTOMER                 | Read safe box details after checking order ownership               |
| PATCH  | `/boxes/:id`           | ADMIN, owning CUSTOMER, assigned MOVER | Update editable box details without changing identifiers or status |

The QR payload is not authorization: the authenticated user must own or be assigned to the order. Customers can complete box name, room, fragile, and contents details after booking. The QR lookup response contains only box code, editable display details, contents, and status. No unauthenticated QR endpoint is implemented.

`GET /boxes` supports pagination and an optional status filter, and includes
safe order context such as order number and appointment dates.
`GET /boxes/stats` is scoped to the authenticated user's visible boxes.
`POST /boxes` adds a box without changing the order's `boxesCount` or quoted
price.

Each booking creates `boxesCount` boxes with `PENDING` status, empty contents, and `isFragile=false`. Box status follows the order execution stage atomically: `NOT_STARTED -> PENDING`, `PACKING -> PACKED`, `ON_THE_WAY -> IN_TRANSIT`, and `DELIVERED -> DELIVERED`. Admin stage corrections apply the same mapping.

## Implemented Administrator APIs

| Method | Endpoint                         | Access | Description                        |
| ------ | -------------------------------- | ------ | ---------------------------------- |
| GET    | `/admin/services`                | ADMIN  | List all services                  |
| POST   | `/admin/services`                | ADMIN  | Create a service                   |
| PUT    | `/admin/services/:id`            | ADMIN  | Update service details             |
| PATCH  | `/admin/services/:id/toggle`     | ADMIN  | Enable or disable a service        |
| DELETE | `/admin/services/:id`            | ADMIN  | Remove a service when allowed      |
| GET    | `/admin/orders`                  | ADMIN  | List/filter orders                 |
| GET    | `/admin/orders/:id`              | ADMIN  | Read an order                      |
| PATCH  | `/admin/orders/:id/assign-mover` | ADMIN  | Assign or reassign an active mover |

The order-management routes below are implemented:

| Method | Endpoint                         | Access | Description                                                                                                           |
| ------ | -------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/orders`                  | ADMIN  | List orders with pagination and optional decision, execution-stage, and order-number filters                          |
| GET    | `/admin/orders/:id`              | ADMIN  | Read order details, safe customer/mover details, selected services, box summaries, relation counts, and stage history |
| PATCH  | `/admin/orders/:id/assign-mover` | ADMIN  | Assign or reassign an active mover while `moverDecision` is `PENDING`                                                 |
| PATCH  | `/admin/orders/:id/stage`        | ADMIN  | Correct the stage of an accepted order; requires an audited reason                                                    |

The list endpoint accepts `page` (default `1`), `limit` (default `20`, maximum `100`), `moverDecision`, `executionStage`, and `orderNumber`. Assignment rejects missing or inactive movers and conflicts if the order is no longer pending. Box QR payloads are not included in order responses.

The order detail endpoint includes `stageLogs` ordered from oldest to newest. Each entry contains the previous stage when known, the new stage, optional admin-override reason, change timestamp, and the actor's full name and role; it does not include actor IDs or contact details. The order list does not include full stage history.

## Implemented Mover APIs

| Method | Endpoint           | Access | Description                                                                                     |
| ------ | ------------------ | ------ | ----------------------------------------------------------------------------------------------- |
| GET    | `/mover/dashboard` | MOVER  | Return the authenticated mover's assigned-order summary and a paginated list of assigned orders |

| Method | Endpoint                     | Access         | Description                                                                      |
| ------ | ---------------------------- | -------------- | -------------------------------------------------------------------------------- |
| GET    | `/mover/orders`              | MOVER          | List all orders assigned to the authenticated mover, including historical orders |
| POST   | `/mover/orders/:id/decision` | Assigned MOVER | Accept or reject a pending assigned order                                        |
| PATCH  | `/mover/orders/:id/stage`    | Assigned MOVER | Advance an accepted assigned order by one stage                                  |
| PATCH  | `/mover/orders/:id/location` | Assigned MOVER | Report the current GPS position while the order is `ON_THE_WAY`                  |

The dashboard summary includes assigned-order totals by mover decision and accepted-order execution stage. Its `orders` list supports `page` (default `1`), `limit` (default `20`, maximum `100`), `moverDecision`, and `executionStage` filters. The mover identity is taken from the access token; clients cannot provide another mover ID. Responses contain operational order, service, and box fields but exclude QR payloads and unrelated user/session data.

The decision request accepts `{"decision":"ACCEPTED"}` or `{"decision":"REJECTED","rejectionReason":"..."}`. A rejection reason is required and limited to 500 characters. Decisions are one-time: only the currently assigned mover can decide an order whose current decision is `PENDING`; duplicate or concurrent decisions return `409`.

A mover stage update is only valid for an assigned accepted order and only when the current stage permits the requested next stage.
The stage request body is `{"stage":"PACKING"}`, `{"stage":"ON_THE_WAY"}`, or `{"stage":"DELIVERED"}`. Transitions must follow `NOT_STARTED -> PACKING -> ON_THE_WAY -> DELIVERED`; skipped, repeated, and backwards transitions return `409`. Each successful transition updates the order and appends an `OrderStageLog` record in the same transaction. Only the assigned mover may advance an accepted order through the normal sequence.

Admins may correct an accepted order to any different execution stage using `PATCH /api/v1/admin/orders/:id/stage` with `{"stage":"PACKING","reason":"Correcting an incorrect stage"}`. The reason is required, trimmed, and limited to 500 characters. The correction, previous stage, new stage, reason, admin actor, and timestamp are written atomically to the stage history. Rejected orders and no-op corrections are rejected.

## Standard Errors

| Status | Meaning                                             |
| ------ | --------------------------------------------------- |
| 400    | Validation or malformed request                     |
| 401    | Missing, invalid, expired, revoked, or reused token |
| 403    | Valid identity without sufficient role or ownership |
| 404    | Resource does not exist                             |
| 409    | Invalid lifecycle state or uniqueness conflict      |
| 429    | Rate limit exceeded                                 |

## Booking Contract Decisions

1. Estimate formula: `boxRentalPrice * boxesCount + sum(service.price * quantity)`. Rental duration is not stored in the schema and does not affect the price.
2. Booking creation requires an authenticated `CUSTOMER`; estimate remains public.
3. `pickupScheduledAt` is the empty-box pickup time and `scheduledAt` is the move time.
4. Box details are completed after booking by the owning customer.
5. QR lookup requires authentication and order ownership/assignment; it returns only safe box fields.

Booking requests may include the optional floor and room-count fields.

Public status tracking (`/orders/track/:orderNumber`) remains REST polling. Live map tracking is described in [Live Tracking](LIVE_TRACKING.md): coordinates are stored with the booking, the assigned mover reports a position with `PATCH /mover/orders/:id/location`, and customers, the assigned mover, and admins receive it over a Socket.IO WebSocket (namespace `/tracking`) or by polling `GET /bookings/:orderNumber/tracking`.

Booking requests may include the optional `pickupLatitude`, `pickupLongitude`, `dropoffLatitude`, and `dropoffLongitude` fields (WGS84 degrees: latitude -90 to 90, longitude -180 to 180). A latitude and its longitude must be sent together. They are returned in booking responses, mover order lists, and admin order details.
