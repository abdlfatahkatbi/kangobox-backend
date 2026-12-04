# Kan Go Box Backend - Original Team Workplan

> Historical coordination plan. Some items in this document were later
> implemented differently or superseded. Use the current source, [API
> Reference](API_REFERENCE.md), [Architecture](ARCHITECTURE.md), and
> [Implementation Status](IMPLEMENTATION_STATUS.md) for the actual contract.

## Shared Contract

- REST API prefix: `/api/v1`
- Database: PostgreSQL through Prisma
- Roles: `ADMIN`, `MOVER`, `CUSTOMER`
- Authenticated user shape: `{ id, email, role, sessionId }`
- Public response: `{ success, message, data }`
- Error response: `{ success, message, errors }`
- One owner for schema and migrations
- One owner for the booking transaction
- Independent work should stop immediately if a shared contract changes

## Workstream 1 - Catalog, Pricing, Booking, and Boxes

### Own

- `ServicesModule`
- `PricingModule`
- `BookingsModule`
- `BoxesModule`
- Public and administrative service behavior
- Server-authoritative estimates
- Atomic order/service/box creation
- Price snapshot persistence
- Box code and QR generation
- Authenticated QR lookup with order-ownership checks
- Box detail updates

### Required Integration

Create only one approved entry point:

```ts
createBookingTransaction(dto)
```

This function must:

- Validate service existence and active status
- Load prices from the database
- Create `Order`, `OrderService`, and `OrderBox` records in one transaction
- Persist generated references and snapshots
- Roll back completely on failure

Workstream 2 must not create the same order records in a separate path.

## Workstream 2 - Identity, Users, Orders, and Operations

### Own

- Authentication foundations and session security
- User and mover management
- Active mover listing
- Administrative order list/detail
- Mover assignment/reassignment
- Mover assigned-order list
- Mover decisions
- Execution-stage transitions
- `OrderStageLog` writes
- Public order tracking

### Authorization Rules

- `ADMIN` may manage users, services, and orders.
- `MOVER` may only access orders assigned to that mover.
- `CUSTOMER` may access only permitted customer-owned resources.
- Public tracking uses an explicit field allowlist; QR lookup requires authentication and order ownership.
- Resource ownership checks must complement role checks.

### Mover Decision Rules

- Decision is valid only for `PENDING` and assigned orders.
- `ACCEPTED` requires no rejection reason.
- `REJECTED` requires a non-empty rejection reason.
- Accepted and rejected decisions cannot be silently overwritten.
- Rejected orders cannot proceed to execution stages.

### Stage Rules

- Only accepted, assigned orders may update stages.
- The stage sequence is `NOT_STARTED -> PACKING -> ON_THE_WAY -> DELIVERED`.
- A stage update and stage log must use the same transaction.
- Admins may correct an accepted order to a different stage only with a required, audited reason.

## Day 1 - Contracts and Foundations

### Both workstreams

- Confirm field names and enums against the Prisma schema.
- Booking creation requires an authenticated CUSTOMER; REST polling is selected for public tracking.
- Confirm remaining pricing and scheduling decisions.
- Confirm endpoint payload and error conventions.
- Name the booking transaction owner.
- Identify the files that only one workstream may edit.
- Create the shared test plan.

### Workstream 1

- Review service and booking DTO requirements.
- Confirm active-service and price-loading behavior.
- Prepare module boundaries and test files.

### Workstream 2

- Review authentication, role guards, and session behavior.
- Define user/mover administration contracts.
- Define order assignment and mover-ownership checks.

**Day 1 exit:** schema, roles, response conventions, and booking transaction ownership are stable.

## Day 2 - Catalog and Administrative Core

### Workstream 1

- Implement service catalog foundation.
- Implement estimate calculation using database prices.
- Implement DTO validation and booking preparation.

### Workstream 2

- Implement user/mover management or agree a minimum MVP scope.
- Implement active mover listing.
- Implement order list/detail.
- Implement mover assignment.

**Day 2 exit:** services and estimates exist, and administrators can list and assign orders.

## Day 3 - Transaction and Operations

### Workstream 1

- Implement the shared booking transaction.
- Create order services and individual boxes automatically.
- Generate unique box codes and QR payloads.
- Implement box lookup/update behavior.

### Workstream 2

- Implement mover decisions and rejection reasons.
- Implement stage transitions and stage logs.
- Implement public tracking.

**Day 3 exit:** the booking-to-assignment-to-execution flow is integrated end to end.

## Day 4 - Integration and Verification

### Both workstreams

- Run focused unit tests.
- Run E2E/integration tests.
- Verify that unauthenticated booking creation is denied and role/ownership checks are enforced.
- Verify public tracking and QR field allowlists.
- Verify price snapshots and transaction rollback.
- Review Swagger and API docs.
- Resolve conflicts in one shared integration branch.

**Day 4 exit:** primary flows are implemented, tested, documented, and ready for final review.

## Test Matrix

| Area | Required Cases |
|---|---|
| Auth | registration, login, inactive account, refresh, revoke, reuse detection |
| Services | public active list, admin CRUD, inactive service blocking |
| Pricing | database prices, quantity, duration, fees, rounding |
| Booking | transaction success, partial failure rollback, price snapshot |
| Boxes | unique code/QR, public allowlist, ownership |
| Orders | admin list/detail, active mover assignment, invalid mover |
| Mover | assigned-only access, accept, reject reason, repeated decision |
| Stages | accepted-only, sequence, skipped transition, log atomicity |
| Tracking | public field filtering, no private data |

## Definition of Done

- All implemented routes use `/api/v1` and validated DTOs.
- The booking transaction has one owner and no duplicate order-creation path.
- Price snapshots are stable after catalog changes.
- Mover authorization includes assigned-order ownership.
- Decisions and stages follow the agreed state rules.
- Public tracking and QR data are allowlisted.
- Unit and integration tests pass.
- Prisma migrations are reviewed and reproducible.
- Swagger and Markdown documentation match implemented behavior.
