import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ExecutionStage, UserRole } from '@prisma/client';
import { io, Socket } from 'socket.io-client';
import { AppIoAdapter } from '../common/adapters/app-io.adapter';
import { PrismaService } from '../prisma/prisma.service';
import { TrackingEvents } from './tracking-events';
import { TrackingGateway } from './tracking.gateway';

/**
 * Starts the real gateway (Socket.IO + global ThrottlerGuard) on a random port
 * and talks to it with a real Socket.IO client.
 */
describe('TrackingGateway (real WebSocket)', () => {
  let app: INestApplication;
  let url: string;
  let jwt: JwtService;
  const clients: Socket[] = [];

  const customer = { id: 'customer-1', role: UserRole.CUSTOMER };
  const otherCustomer = { id: 'customer-2', role: UserRole.CUSTOMER };
  const mover = { id: 'mover-1', role: UserRole.MOVER };
  const otherMover = { id: 'mover-2', role: UserRole.MOVER };
  const admin = { id: 'admin-1', role: UserRole.ADMIN };
  const users = [customer, otherCustomer, mover, otherMover, admin];

  const order = {
    id: 'order-1',
    orderNumber: 'KGB-1',
    customerId: customer.id,
    moverId: mover.id,
    executionStage: ExecutionStage.ON_THE_WAY,
    pickupLatitude: 36.1955,
    pickupLongitude: 37.1315,
    dropoffLatitude: 36.2085,
    dropoffLongitude: 37.1475,
    moverLatitude: 36.2,
    moverLongitude: 37.14,
    moverLocationUpdatedAt: new Date('2026-12-08T10:00:00.000Z'),
  };

  const prisma = {
    userSession: { findUnique: jest.fn() },
    order: { findUnique: jest.fn() },
  };
  const events = new TrackingEvents();

  const tokenFor = (user: { id: string; role: UserRole }, expiresIn = '15m') =>
    jwt.signAsync(
      { sub: user.id, sid: `session-${user.id}`, email: 'x@x.com', role: user.role },
      { expiresIn: expiresIn as never },
    );

  const connect = (token?: string): Promise<Socket> =>
    new Promise((resolve, reject) => {
      const socket = io(`${url}/tracking`, {
        auth: token ? { token } : {},
        transports: ['websocket'],
        reconnection: false,
        forceNew: true,
      });
      clients.push(socket);
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', (error) => reject(error));
    });

  const subscribe = (socket: Socket, orderNumber: unknown) =>
    new Promise<{ ok: boolean; status?: number; tracking?: unknown }>(
      (resolve) => socket.emit('subscribe', { orderNumber }, resolve),
    );

  const nextEvent = <T>(socket: Socket, name: string, timeoutMs = 1500) =>
    new Promise<T | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), timeoutMs);
      socket.once(name, (payload: T) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({ secret: 'test-secret' }),
        // Same global guard as AppModule: the gateway must not be broken by it.
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 1 }]),
      ],
      providers: [
        TrackingGateway,
        { provide: PrismaService, useValue: prisma },
        { provide: TrackingEvents, useValue: events },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new AppIoAdapter(app));
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    jwt = moduleRef.get(JwtService);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.userSession.findUnique.mockImplementation(
      ({ where }: { where: { id: string } }) => {
        const user = users.find((u) => `session-${u.id}` === where.id);
        return Promise.resolve(
          user
            ? {
                id: where.id,
                userId: user.id,
                revokedAt: null,
                expiresAt: new Date(Date.now() + 3600_000),
                user: { id: user.id, role: user.role, isActive: true },
              }
            : null,
        );
      },
    );
    prisma.order.findUnique.mockImplementation(
      ({ where }: { where: { orderNumber: string } }) =>
        Promise.resolve(where.orderNumber === order.orderNumber ? order : null),
    );
  });

  afterEach(() => {
    while (clients.length) clients.pop()?.close();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('connection', () => {
    it('rejects a connection without a token', async () => {
      await expect(connect()).rejects.toThrow('Unauthorized');
    });

    it('rejects an invalid token', async () => {
      await expect(connect('not-a-jwt')).rejects.toThrow('Unauthorized');
    });

    it('rejects a token signed with another secret (e.g. the refresh secret)', async () => {
      const forged = await new JwtService({ secret: 'other' }).signAsync({
        sub: customer.id,
        sid: `session-${customer.id}`,
      });
      await expect(connect(forged)).rejects.toThrow('Unauthorized');
    });

    it('rejects a token whose session was revoked', async () => {
      prisma.userSession.findUnique.mockResolvedValue({
        id: 's',
        userId: customer.id,
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 3600_000),
        user: { id: customer.id, role: customer.role, isActive: true },
      });
      await expect(connect(await tokenFor(customer))).rejects.toThrow(
        'Unauthorized',
      );
    });

    it('rejects a deactivated user', async () => {
      prisma.userSession.findUnique.mockResolvedValue({
        id: 's',
        userId: customer.id,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 3600_000),
        user: { id: customer.id, role: customer.role, isActive: false },
      });
      await expect(connect(await tokenFor(customer))).rejects.toThrow(
        'Unauthorized',
      );
    });

    it('accepts a valid access token', async () => {
      const socket = await connect(await tokenFor(customer));
      expect(socket.connected).toBe(true);
    });

    it('closes the socket when the access token expires', async () => {
      const socket = await connect(await tokenFor(customer, '1s'));
      const reason = await new Promise<string>((resolve) =>
        socket.once('disconnect', resolve),
      );
      expect(reason).toBe('io server disconnect');
    });

    it('is not blocked by the global rate limiter', async () => {
      // The limiter above allows a single request per minute
      for (let i = 0; i < 3; i++) {
        const socket = await connect(await tokenFor(customer));
        expect(socket.connected).toBe(true);
        socket.close();
      }
    });
  });

  describe('subscribe', () => {
    it.each([
      ['the customer who owns the order', customer],
      ['the mover assigned to the order', mover],
      ['an admin', admin],
    ])('lets %s subscribe and returns the snapshot', async (_label, user) => {
      const socket = await connect(await tokenFor(user));
      const ack = await subscribe(socket, order.orderNumber);

      expect(ack).toEqual({
        ok: true,
        tracking: {
          orderNumber: 'KGB-1',
          executionStage: 'ON_THE_WAY',
          pickup: { latitude: 36.1955, longitude: 37.1315 },
          dropoff: { latitude: 36.2085, longitude: 37.1475 },
          moverLocation: {
            latitude: 36.2,
            longitude: 37.14,
            updatedAt: '2026-12-08T10:00:00.000Z',
          },
        },
      });
    });

    it.each([
      ['another customer', otherCustomer],
      ['a mover who is not assigned', otherMover],
    ])('answers "not found" to %s', async (_label, user) => {
      const socket = await connect(await tokenFor(user));
      const ack = await subscribe(socket, order.orderNumber);
      expect(ack).toMatchObject({ ok: false, status: 404 });
    });

    it('answers "not found" for an unknown order number', async () => {
      const socket = await connect(await tokenFor(customer));
      expect(await subscribe(socket, 'KGB-UNKNOWN')).toMatchObject({
        ok: false,
        status: 404,
      });
    });

    it.each([[undefined], [''], [123], ['x'.repeat(65)]])(
      'rejects an invalid orderNumber %p',
      async (value) => {
        const socket = await connect(await tokenFor(customer));
        expect(await subscribe(socket, value)).toMatchObject({
          ok: false,
          status: 400,
        });
      },
    );

    it('rejects a subscription after the session was revoked', async () => {
      const socket = await connect(await tokenFor(customer));
      prisma.userSession.findUnique.mockResolvedValue(null);
      expect(await subscribe(socket, order.orderNumber)).toMatchObject({
        ok: false,
        status: 401,
      });
    });
  });

  describe('live events', () => {
    it('pushes location updates only to authorized subscribers of that order', async () => {
      const customerSocket = await connect(await tokenFor(customer));
      const adminSocket = await connect(await tokenFor(admin));
      const strangerSocket = await connect(await tokenFor(otherCustomer));
      await subscribe(customerSocket, order.orderNumber);
      await subscribe(adminSocket, order.orderNumber);
      await subscribe(strangerSocket, order.orderNumber); // refused

      const customerEvent = nextEvent(customerSocket, 'location');
      const adminEvent = nextEvent(adminSocket, 'location');
      const strangerEvent = nextEvent(strangerSocket, 'location', 500);

      const payload = {
        orderNumber: 'KGB-1',
        executionStage: ExecutionStage.ON_THE_WAY,
        moverLocation: {
          latitude: 36.21,
          longitude: 37.15,
          updatedAt: '2026-12-08T10:00:05.000Z',
        },
      };
      events.publishLocation({ orderId: order.id, payload });

      expect(await customerEvent).toEqual(payload);
      expect(await adminEvent).toEqual(payload);
      expect(await strangerEvent).toBeNull();
    });

    it('does not deliver updates of other orders', async () => {
      const socket = await connect(await tokenFor(customer));
      await subscribe(socket, order.orderNumber);
      const received = nextEvent(socket, 'location', 500);

      events.publishLocation({
        orderId: 'another-order',
        payload: {
          orderNumber: 'KGB-2',
          executionStage: ExecutionStage.ON_THE_WAY,
          moverLocation: { latitude: 1, longitude: 2, updatedAt: 'x' },
        },
      });

      expect(await received).toBeNull();
    });

    it('pushes stage changes so the map can appear without a reload', async () => {
      const socket = await connect(await tokenFor(customer));
      await subscribe(socket, order.orderNumber);
      const received = nextEvent(socket, 'stage');

      events.publishStage({
        orderId: order.id,
        payload: { orderNumber: 'KGB-1', executionStage: ExecutionStage.DELIVERED },
      });

      expect(await received).toEqual({
        orderNumber: 'KGB-1',
        executionStage: 'DELIVERED',
      });
    });

    it('stops delivering after unsubscribe', async () => {
      const socket = await connect(await tokenFor(customer));
      await subscribe(socket, order.orderNumber);
      await new Promise((resolve) =>
        socket.emit('unsubscribe', { orderNumber: order.orderNumber }, resolve),
      );
      const received = nextEvent(socket, 'stage', 500);

      events.publishStage({
        orderId: order.id,
        payload: { orderNumber: 'KGB-1', executionStage: ExecutionStage.DELIVERED },
      });

      expect(await received).toBeNull();
    });
  });
});
