# Kan Go Box Backend - API Reference

Routes use the `/api/v1` prefix. This document distinguishes implemented endpoints from proposed endpoints.

## Conventions

- Bearer JWT is used for protected routes.
- `request.user` contains `id`, `email`, `role`, and `sessionId`.
- Roles are `ADMIN`, `MOVER`, and `CUSTOMER`.
- Mover routes require both role authorization and order assignment.
- Public tracking and QR endpoints use field allowlists.
- Successful responses are wrapped with `success`, `message`, and `data`.
- Validation is strict; unknown DTO fields are rejected.

## Implemented Authentication and Session APIs

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/auth/register` | Public | Register a CUSTOMER account and start a session |
| POST | `/auth/login` | Public | Authenticate and start a device session |
| POST | `/auth/refresh` | Public, refresh token | Rotate refresh token and issue a new pair |
| POST | `/auth/logout` | Authenticated | Revoke the current device session |
| POST | `/auth/logout-all` | Authenticated | Revoke all active sessions |
| GET | `/auth/sessions` | Authenticated | List active device sessions |
| DELETE | `/auth/sessions/:sessionId` | Authenticated | Revoke a session owned by the caller |
| PATCH | `/auth/change-password` | Authenticated | Change password and revoke all sessions |
| GET | `/auth/me` | Authenticated | Return safe profile fields |

Password-reset endpoints are implemented, but reset links are currently logged for development. A production email provider is not configured.

## Implemented User Management APIs

These administrative routes require a valid bearer JWT and the `ADMIN` role.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/admin/movers` | ADMIN | Create a mover with an admin-provided initial password |
| GET | `/admin/movers` | ADMIN | List movers; optionally filter with `?isActive=true` or `?isActive=false` |
| PATCH | `/admin/movers/:id/status` | ADMIN | Activate or deactivate a mover |

Mover responses exclude password hashes and session data. New mover passwords must meet the same minimum strength rules as customer registration.

## Implemented Public APIs

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/services` | Public | List enabled services |
| POST | `/bookings/estimate` | Public | Calculate an estimate from server catalog prices |
| POST | `/bookings` | CUSTOMER | Create an atomic booking with its boxes and price snapshots |
| GET | `/orders/track/:orderNumber` | Public | Read only the order status and execution stage |

Public tracking returns `{ orderNumber, status, stage }` only. The order number is a random, high-entropy identifier; personal contact details, addresses, box details, and internal IDs are not returned. Unknown order numbers return `404`.

## Proposed Public APIs

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/boxes/qr/:token` | Public | Look up an approved public box view |

## Proposed Administrator APIs

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/admin/services` | ADMIN | List all services |
| POST | `/admin/services` | ADMIN | Create a service |
| PUT | `/admin/services/:id` | ADMIN | Update service details |
| PATCH | `/admin/services/:id/toggle` | ADMIN | Enable or disable a service |
| DELETE | `/admin/services/:id` | ADMIN | Remove a service when allowed |
| GET | `/admin/orders` | ADMIN | List/filter orders |
| GET | `/admin/orders/:id` | ADMIN | Read an order |
| PATCH | `/admin/orders/:id/assign-mover` | ADMIN | Assign or reassign an active mover |

The order-management routes below are implemented:

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/admin/orders` | ADMIN | List orders with pagination and optional decision, execution-stage, and order-number filters |
| GET | `/admin/orders/:id` | ADMIN | Read order details, safe customer/mover details, selected services, box summaries, relation counts, and stage history |
| PATCH | `/admin/orders/:id/assign-mover` | ADMIN | Assign or reassign an active mover while `moverDecision` is `PENDING` |

The list endpoint accepts `page` (default `1`), `limit` (default `20`, maximum `100`), `moverDecision`, `executionStage`, and `orderNumber`. Assignment rejects missing or inactive movers and conflicts if the order is no longer pending. Box QR payloads are not included in order responses.

The order detail endpoint includes `stageLogs` ordered from oldest to newest. Each entry contains the stage, change timestamp, and the actor's full name and role; it does not include actor IDs or contact details. The order list does not include full stage history.

## Implemented Mover APIs

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/mover/orders` | MOVER | List all orders assigned to the authenticated mover, including historical orders |
| POST | `/mover/orders/:id/decision` | Assigned MOVER | Accept or reject a pending assigned order |
| PATCH | `/mover/orders/:id/stage` | Assigned MOVER | Advance an accepted assigned order by one stage |

The list endpoint supports `page` (default `1`), `limit` (default `20`, maximum `100`), `moverDecision`, and `executionStage` filters. The mover identity is taken from the access token; clients cannot provide another mover ID. Responses contain operational order, service, and box fields but exclude QR payloads and unrelated user/session data.

The decision request accepts `{"decision":"ACCEPTED"}` or `{"decision":"REJECTED","rejectionReason":"..."}`. A rejection reason is required and limited to 500 characters. Decisions are one-time: only the currently assigned mover can decide an order whose current decision is `PENDING`; duplicate or concurrent decisions return `409`.

A stage update is only valid for an assigned accepted order and only when the current stage permits the requested next stage.
The stage request body is `{"stage":"PACKING"}`, `{"stage":"ON_THE_WAY"}`, or `{"stage":"DELIVERED"}`. Transitions must follow `NOT_STARTED -> PACKING -> ON_THE_WAY -> DELIVERED`; skipped, repeated, and backwards transitions return `409`. Each successful transition updates the order and appends an `OrderStageLog` record in the same transaction. Only the assigned mover may advance an accepted order; administrative overrides are not implemented.

## Proposed Box APIs

Box routes must enforce both role and order ownership. Public responses must be separate from administrative or mover responses.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/boxes/:id` | ADMIN, assigned MOVER, permitted CUSTOMER | Read a permitted box record |
| PATCH | `/boxes/:id` | ADMIN or permitted MOVER/CUSTOMER | Update permitted box details |
| DELETE | `/boxes/:id` | ADMIN | Remove a box if lifecycle rules permit |

Exact box mutation permissions remain a contract decision.

## Standard Errors

| Status | Meaning |
|---|---|
| 400 | Validation or malformed request |
| 401 | Missing, invalid, expired, revoked, or reused token |
| 403 | Valid identity without sufficient role or ownership |
| 404 | Resource does not exist |
| 409 | Invalid lifecycle state or uniqueness conflict |
| 429 | Rate limit exceeded |

## Open API Contract Decisions

1. Guest booking and customer association.
2. Exact booking pricing formula and rounding policy.
3. The stable QR lookup response shape.
4. Whether real-time updates use polling or WebSockets.
5. Exact box update permissions.
6. Final password-reset routes and delivery behavior.
