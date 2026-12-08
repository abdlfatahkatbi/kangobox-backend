# Documentation index

This index is ordered for someone reviewing the repository without prior
project context.

## Reviewer path

1. [Project overview](PROJECT_OVERVIEW.md) — product scope, roles, and domain.
2. [Architecture](ARCHITECTURE.md) — runtime, modules, and core data flows.
3. [System architecture diagram](SYSTEM_ARCHITECTURE.md) — visual component
   map and the main communication paths.
4. [Engineering decisions](DECISIONS.md) — decisions and why they were made.
5. [API reference](API_REFERENCE.md) — implemented routes and contracts.
   See also [Live tracking](LIVE_TRACKING.md) for the map/WebSocket contract.
6. [Prisma schema guide](PRISMA_SCHEMA_GUIDE.md) — data model and invariants.
7. [Implementation status](IMPLEMENTATION_STATUS.md) — implemented behavior
   and explicitly out-of-scope work.
8. [Development guide](DEVELOPMENT_GUIDE.md) — local setup, commands, and
   testing.

## Team reference

- [Team workplan](TEAM_WORKPLAN.md) is the original coordination plan. It is
  historical context, not a substitute for the current source, API reference,
  or implementation status.

## Sources of truth

When references disagree, use this order:

1. Current application code and DTOs for runtime/API behavior.
2. `prisma/schema.prisma` and committed migrations for the database contract.
3. `docs/IMPLEMENTATION_STATUS.md` for a concise implementation inventory.
4. Other docs for explanation and historical context.

Do not treat examples in historical planning documents as implemented
contracts unless they also appear in current code or the API reference.
