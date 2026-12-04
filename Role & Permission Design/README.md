# Role & Permission Design

The system uses role-based access control (RBAC). Each user has one role (`User.role`).
There are no separate permission tables: permissions are defined in code by
`@Roles()` on controllers and by ownership checks in services.

## 1. Role management
![Role management](role-management.png)

## 2. Roles and permissions
![Roles and permissions](roles-permissions.png)

## 3. Authorization flow
![Authorization flow](authorization-flow.png)

| Layer | Where |
|---|---|
| Authentication | `src/common/guards/jwt-auth.guard.ts`, `src/auth/strategies/jwt.strategy.ts` |
| Role check | `src/common/guards/roles.guard.ts`, `src/common/decorators/roles.decorator.ts` |
| Box ownership | `assertOrderAccess` and `scopeToUser` in `src/boxes/boxes.service.ts` |
| Order ownership | `src/bookings/bookings.service.ts`, `src/orders/orders.service.ts` |
