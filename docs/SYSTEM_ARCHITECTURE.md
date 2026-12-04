# System Architecture

This diagram shows the implemented backend components and the main request and
data flows. It reflects the current NestJS module composition; it does not
represent a separately deployed microservice architecture.

```mermaid
flowchart LR
    Client["Frontend / API client<br/>(outside this backend repository)"]
    API["NestJS REST API<br/>/api/v1"]
    Middleware["Global request pipeline<br/>Helmet · CORS · rate limit<br/>DTO validation · response/error handling"]

    subgraph Features["NestJS feature modules"]
        Auth["Auth<br/>JWT · sessions · roles"]
        Bookings["Bookings"]
        Pricing["Pricing"]
        Services["Services catalog"]
        Boxes["Boxes and QR"]
        Orders["Orders and lifecycle"]
        Users["Users and administration"]
        Dashboard["Dashboards"]
        Tracking["Public tracking"]
    end

    Prisma["Prisma service"]
    DB[("PostgreSQL")]
    Email["Email module"]
    SMTP["SMTP provider"]
    Storage["Storage module"]
    Cloudinary["Cloudinary"]
    Swagger["Swagger UI<br/>/api/docs"]

    Client -->|"HTTPS / JSON"| API
    API --> Middleware
    Middleware -->|"Protected routes"| Auth
    Middleware -->|"Route dispatch"| Features
    Auth -->|"Validate user and session"| Prisma
    Auth -->|"Password-reset email"| Email
    Email -->|"SMTP delivery"| SMTP

    Bookings -->|"Read current prices"| Pricing
    Bookings -->|"Create order, service snapshots, boxes<br/>in one transaction"| Prisma
    Pricing -->|"Read service and rental prices"| Prisma
    Services --> Prisma
    Boxes -->|"Authorize and persist box data"| Prisma
    Boxes -->|"Private QR image upload / signed URL"| Storage
    Storage --> Cloudinary
    Orders -->|"Assignments, decisions, stages,<br/>audit logs and box status"| Prisma
    Users --> Prisma
    Dashboard --> Prisma
    Tracking -->|"Allowlisted order status lookup"| Prisma
    Prisma --> DB

    Client -. "Browse API contract" .-> Swagger
```

## How to read the diagram

- The frontend/client is an external consumer, not part of this backend
  repository. It sends REST requests to one NestJS application; the feature
  modules are modules in that application, not independent services.
- Global security, throttling, validation, and response handling surround
  request dispatch. Protected routes additionally use JWT/session validation,
  role checks, and resource-ownership checks as appropriate.
- The Prisma service is the application's database access layer. Booking
  creation uses one database transaction to persist its order, selected
  service-price snapshots, and initial boxes.
- Email delivery and private QR-image storage are the two external integrations
  shown. Public tracking reads only its explicitly selected status fields.
- Swagger documents the REST API for developers; it is not part of the
  application data path.

See the [detailed architecture guide](ARCHITECTURE.md), [API reference](API_REFERENCE.md),
and [engineering decisions](DECISIONS.md) for implementation details.
