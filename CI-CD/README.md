# CI/CD Pipeline

```mermaid
flowchart LR
  A[Push / Pull Request] --> B[Install] --> C[Prisma generate] --> D[Lint] --> E[Build] --> F[Unit tests] --> G[E2E tests]
  G -.-> H[Deploy: proposed, not automated]
```

## Build

`npm ci`, `npx prisma generate`, `npm run build`

## Testing

- Unit: `npm test -- --runInBand`
- E2E in CI: bookings and boxes
- Not in CI: `app.e2e-spec.ts` (known Jest/ESM loading issue) and the full order flow (`npm run test:e2e:flow`, needs PostgreSQL)

## Deployment (proposed, manual)

The project currently runs locally and is not deployed to a server. The steps below describe a proposed manual deployment.

1. Set the environment variables listed in `.env.example`
2. `npm ci`
3. `npx prisma generate`
4. `npm run build`
5. `npx prisma migrate deploy`
6. `npm run start:prod`

## Live demo

- API: https://kangobox-backend-production.up.railway.app/api/v1
- Swagger: https://kangobox-backend-production.up.railway.app/api/docs
