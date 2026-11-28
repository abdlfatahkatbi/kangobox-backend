import { SetMetadata } from '@nestjs/common';
import { UserRole } from '@prisma/client';

export const ROLES_KEY = 'roles';

/** Attaches allowed UserRole metadata to a route handler or controller. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
