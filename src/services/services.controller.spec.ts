import { ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { ServicesService } from './services.service';
import {
  AdminServicesController,
  ServicesController,
} from './services.controller';

describe('ServicesController access policy', () => {
  const servicesService = {
    findPublic: jest.fn<() => Promise<{ id: string; name: string }[]>>(),
  };
  const adminHandlers = (
    ['findAll', 'create', 'update', 'toggle', 'remove'] as const
  ).map((methodName) => {
    const handler = Object.getOwnPropertyDescriptor(
      AdminServicesController.prototype,
      methodName,
    )?.value;

    if (typeof handler !== 'function') {
      throw new Error(`Missing admin handler: ${methodName}`);
    }

    return handler;
  });
  let rolesGuard: RolesGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    rolesGuard = new RolesGuard(new Reflector());
  });

  it('keeps public service listing unauthenticated and delegates to the service', async () => {
    const publicServices = [{ id: 'service-id', name: 'Packing' }];
    servicesService.findPublic.mockResolvedValue(publicServices);
    const controller = new ServicesController(
      servicesService as unknown as ServicesService,
    );

    await expect(controller.findPublic()).resolves.toEqual(publicServices);
    expect(servicesService.findPublic).toHaveBeenCalledTimes(1);
    expect(
      Reflect.getMetadata(GUARDS_METADATA, ServicesController),
    ).toBeUndefined();
  });

  it('protects every admin endpoint with JWT and ADMIN role guards', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, AdminServicesController),
    ).toEqual([JwtAuthGuard, RolesGuard]);
    expect(Reflect.getMetadata(ROLES_KEY, AdminServicesController)).toEqual([
      UserRole.ADMIN,
    ]);
  });

  it.each([UserRole.CUSTOMER, UserRole.MOVER])(
    'denies %s on every admin endpoint',
    (role) => {
      for (const handler of adminHandlers) {
        expect(canActivate(handler, { role })).toBe(false);
      }
    },
  );

  it('denies unauthenticated users and allows ADMIN on admin endpoints', () => {
    for (const handler of adminHandlers) {
      expect(canActivate(handler, undefined)).toBe(false);
      expect(canActivate(handler, { role: UserRole.ADMIN })).toBe(true);
    }
  });

  function canActivate(
    handler: Function,
    user: { role: UserRole } | undefined,
  ) {
    const context = {
      getHandler: () => handler,
      getClass: () => AdminServicesController,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as ExecutionContext;

    return rolesGuard.canActivate(context);
  }
});
