import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';

/** Enforces role-based access control (RBAC) using @Roles() metadata. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [
      context.getHandler(),
      context.getClass(),
      ],
    );
    if (!requiredRoles) return true;

    const { user } = context.switchToHttp().getRequest();
    return Boolean(user && requiredRoles.includes(user.role));
  }
}
