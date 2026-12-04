# Architecture

## Runtime request flow

```text
HTTP client
  -> NestJS route (/api/v1)
  -> global throttling, Helmet, and CORS
  -> strict DTO validation and transformation
  -> JWT authentication (protected routes)
  -> role and resource-ownership checks
  -> feature controller
  -> feature service and Prisma transaction/query
  -> PostgreSQL
  -> response interceptor or global exception filter
```

Swagger is generated from the current controllers and DTOs at `/api/docs`.
Successful results are wrapped by `ResponseInterceptor`; errors are normalized
by `AllExceptionsFilter`.

## Application composition

`src/app.module.ts` is the composition root. It registers configuration,
global throttling, Prisma, and the feature modules:

| Module | Responsibility |
| --- | --- |
| `auth` | Registration, login, JWT/refresh tokens, sessions, password reset |
| `users` | Admin, mover, and customer account management |
| `services` | Public catalog and admin service operations |
| `pricing` | Box rental configuration and server-side cost calculation |
| `bookings` | Estimate, customer booking creation, booking history |
| `boxes` | Scoped box access, status counts, manual creation, QR and details |
| `orders` | Admin order operations and assigned mover decisions/stages |
| `dashboard` | Admin-wide and authenticated-mover dashboard summaries |
| `tracking` | Public, allowlisted order status lookup |
| `email` | Password-reset email delivery |
| `storage` | Private QR image upload and signed access URLs |
| `prisma` | Prisma client lifecycle |

Within a feature, controllers define HTTP routes and DTO metadata; services
contain domain behavior and persistence operations; specs verify the behavior.
Shared authorization and response handling live under `src/common/`.

## Booking and price boundary

`POST /api/v1/bookings/estimate` and booking creation use
`PricingService.calculateEstimate()`. The calculation reads prices from
PostgreSQL; the client cannot supply a unit price or total.

`BookingsService.create()` runs the complete booking write in one Prisma
transaction:

```text
validate/load current prices
  -> create Order with owner and price snapshots
  -> create selected OrderService snapshots
  -> create the requested OrderBox records
  -> return the public order number and booking summary
```

Any failure rolls back the transaction. Existing order snapshots are not
recalculated when the catalog changes.

## Authentication and authorization boundary

Authentication validates the JWT and current session/account state.
`RolesGuard` checks endpoint role metadata. These checks do not replace
resource-level authorization:

- Customers may access only their own bookings and boxes.
- Movers may access or update only orders assigned to their authenticated user
  ID.
- Admin routes require the `ADMIN` role.
- Dashboard summaries derive identity from the access token; clients cannot
  select another mover's data.

Review `src/auth/strategies/jwt.strategy.ts`, `src/common/guards/`, and the
service-level ownership checks in `src/bookings/`, `src/boxes/`, and `src/orders/`.

## Order and box lifecycle

Mover decisions start at `PENDING`:

```text
PENDING -> ACCEPTED
PENDING -> REJECTED
```

Only accepted orders can advance through execution:

```text
NOT_STARTED -> PACKING -> ON_THE_WAY -> DELIVERED
```

Movers can advance one stage at a time. Admin corrections require an audit
reason. An order update, stage log, and corresponding box status updates are
committed atomically.

| Execution stage | Box status |
| --- | --- |
| `NOT_STARTED` | `PENDING` |
| `PACKING` | `PACKED` |
| `ON_THE_WAY` | `IN_TRANSIT` |
| `DELIVERED` | `DELIVERED` |

## Public data and storage boundary

Tracking and QR responses use explicit field selections rather than returning
database records. QR payloads are random identifiers, not credentials: QR
lookup still requires a valid user and order access. Uploaded QR images are
private and returned through short-lived signed URLs.

## Persistence

`prisma/schema.prisma` is the authoritative model. Schema changes are captured
in `prisma/migrations/`; deployments should apply committed migrations rather
than edit the database schema manually. Read [Prisma Schema Guide](PRISMA_SCHEMA_GUIDE.md)
for entity invariants and the migration workflow.

## Live updates

Order tracking uses REST polling; WebSockets are outside the current scope.
See [Engineering Decisions](DECISIONS.md) and
`GET /api/v1/orders/track/:orderNumber` in the API reference.
