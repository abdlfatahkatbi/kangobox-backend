# Kan Go Box Backend — Prisma Schema Guide

## Source of Truth

The authoritative model is `prisma/schema.prisma`. This guide explains its invariants and extension rules.

## Enums

### `UserRole`

- `ADMIN`
- `MOVER`
- `CUSTOMER`

### `MoverDecision`

- `PENDING`
- `ACCEPTED`
- `REJECTED`

### `ExecutionStage`

- `NOT_STARTED`
- `PACKING`
- `ON_THE_WAY`
- `DELIVERED`

### `BoxStatus`

- `PENDING`
- `PACKED`
- `IN_TRANSIT`
- `DELIVERED`

## Entity Rules

### `User`

- `email` is unique.
- `passwordHash` must never be exposed.
- `role` determines base authorization.
- `isActive` must block authentication and assignment eligibility.
- Sessions and password-reset records cascade with the user.

### `UserSession`

- One row represents one device/session.
- `refreshTokenHash` stores only a hash; it is not a plaintext token.
- `revokedAt` is the logout/revocation marker.
- Access-token validation must check both session and account state.

### `PasswordResetToken`

- Store only a SHA-256 token hash.
- Tokens expire after a short agreed lifetime.
- `usedAt` prevents reuse.
- Reset links are sent via SMTP; live delivery still requires provider configuration and verification.

### `Service`

- `name` is unique.
- `price` is a two-decimal PostgreSQL decimal value.
- `isActive` controls whether public booking uses the service.
- Updates must not mutate existing order snapshots.

### `Order`

- `orderNumber` is unique and suitable for public tracking.
- `customerId` is nullable in the schema, but API-created bookings require an authenticated CUSTOMER and persist that identity.
- `moverId` is optional until assignment.
- `customerName` and `customerPhone` remain required booking contact fields.
- `pickupScheduledAt` is the empty-box pickup time; `scheduledAt` is the move time.
- `moverDecision` defaults to `PENDING`.
- `executionStage` defaults to `NOT_STARTED`.
- `estimatedTotal` stores the server-calculated booking total.
- The estimate is `boxRentalPrice * boxesCount + selected service prices multiplied by quantity`.
- `servicesTotal` and other summary fields are snapshots or server summaries.

### `OrderService`

- The pair `[orderId, serviceId]` is unique.
- `quantity` defaults to `1`.
- `unitPrice` is the snapshot captured at booking time.
- Existing snapshot prices must not change when a service is edited.

### `OrderBox`

- `boxCode` and `qrPayload` are unique.
- One row represents one individual box.
- `contents` defaults to an empty JSON array.
- `isFragile` defaults to `false`.
- `status` defaults to `PENDING`.
- Box status follows the order execution stage and is updated in the same transaction as mover transitions or audited admin corrections.
- The owning customer can complete editable box details after booking; status and identifiers are not customer-editable.
- QR payloads must be cryptographically random and non-guessable.

### `OrderStageLog`

- Every row records an order stage and actor.
- `previousStage` records the state before a stage change when known.
- Admin corrections store a required reason of up to 500 characters; ordinary mover transitions leave it null.
- It is append-only in application logic.
- It should be created in the same transaction as the stage update.
- Mover transitions must follow the lifecycle; admin corrections may set a different stage on accepted orders when an audit reason is provided.

## Required Invariants

- Rejected orders cannot enter execution stages.
- Execution-stage updates require `moverDecision = ACCEPTED`.
- Mover stage transitions must not skip or move backwards; admin corrections require a reason and audit record.
- A mover decision or stage update requires the assigned mover identity.
- Mover reassignment must not bypass decision/lifecycle constraints.
- Booking creation must be a transaction across order, services, and boxes.
- Public tracking must not expose private or internal fields.

## Migration Workflow

```bash
npx prisma format
npx prisma validate
npx prisma migrate dev --name descriptive_migration_name
npx prisma generate
```

Before a shared migration:

1. Confirm field and enum names with the team.
2. Export or review the migration SQL.
3. Identify destructive changes and required data backfills.
4. Run migrations locally.
5. Run schema-dependent builds and tests.

Avoid one-off database edits outside Prisma migrations.
