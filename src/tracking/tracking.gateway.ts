import { Logger, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { SkipThrottle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { Subscription } from 'rxjs';
import type { Namespace, Socket } from 'socket.io';
import type { JwtPayload } from '../auth/strategies/jwt.strategy';
import { PrismaService } from '../prisma/prisma.service';
import { TrackingEvents } from './tracking-events';
import { buildTrackingView, trackingViewSelect } from './tracking-view';

interface SocketUser {
  id: string;
  role: UserRole;
  sessionId: string;
}

const MAX_ORDER_NUMBER_LENGTH = 64;
const MAX_ROOMS_PER_CLIENT = 20;

export const orderRoom = (orderId: string) => `order:${orderId}`;

/**
 * Live order tracking over Socket.IO (namespace `/tracking`).
 *
 * - Connect with `auth: { token: <accessToken> }`. The token and its session
 *   are validated exactly like HTTP requests; the socket is closed when the
 *   access token expires, so clients reconnect with a fresh token.
 * - Emit `subscribe` with `{ orderNumber }` (acknowledged with the current
 *   tracking snapshot) to receive `location` and `stage` events.
 * - Customers can watch their own orders, movers their assigned orders, and
 *   admins any order. Anything else is answered as "Order not found".
 */
@SkipThrottle()
@WebSocketGateway({ namespace: 'tracking' })
export class TrackingGateway implements OnGatewayInit, OnModuleDestroy {
  private readonly logger = new Logger(TrackingGateway.name);
  private readonly subscriptions = new Subscription();

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly events: TrackingEvents,
  ) {}

  afterInit(namespace: Namespace) {
    namespace.use((socket, next) => {
      this.authenticate(socket).then(
        () => next(),
        () => next(new Error('Unauthorized')),
      );
    });

    this.subscriptions.add(
      this.events.location$.subscribe(({ orderId, payload }) => {
        namespace.to(orderRoom(orderId)).emit('location', payload);
      }),
    );
    this.subscriptions.add(
      this.events.stage$.subscribe(({ orderId, payload }) => {
        namespace.to(orderRoom(orderId)).emit('stage', payload);
      }),
    );
  }

  onModuleDestroy() {
    this.subscriptions.unsubscribe();
  }

  @SubscribeMessage('subscribe')
  async onSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: unknown,
  ) {
    const orderNumber =
      typeof (body as { orderNumber?: unknown } | null)?.orderNumber ===
      'string'
        ? (body as { orderNumber: string }).orderNumber.trim()
        : '';
    if (!orderNumber || orderNumber.length > MAX_ORDER_NUMBER_LENGTH) {
      return { ok: false, status: 400, message: 'orderNumber is required.' };
    }

    const user = client.data.user as SocketUser | undefined;
    if (!user || !(await this.isSessionValid(user.id, user.sessionId))) {
      return { ok: false, status: 401, message: 'Session is no longer valid.' };
    }

    if (client.rooms.size > MAX_ROOMS_PER_CLIENT) {
      return { ok: false, status: 429, message: 'Too many subscriptions.' };
    }

    const order = await this.prisma.order.findUnique({
      where: { orderNumber },
      select: {
        ...trackingViewSelect,
        id: true,
        customerId: true,
        moverId: true,
      },
    });
    if (!order || !this.canView(order, user)) {
      return { ok: false, status: 404, message: 'Order not found.' };
    }

    await client.join(orderRoom(order.id));
    return { ok: true, tracking: buildTrackingView(order) };
  }

  @SubscribeMessage('unsubscribe')
  async onUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: unknown,
  ) {
    const orderNumber =
      typeof (body as { orderNumber?: unknown } | null)?.orderNumber ===
      'string'
        ? (body as { orderNumber: string }).orderNumber.trim()
        : '';
    const user = client.data.user as SocketUser | undefined;
    if (!orderNumber || !user) return { ok: false };

    const order = await this.prisma.order.findUnique({
      where: { orderNumber },
      select: { id: true },
    });
    if (order) await client.leave(orderRoom(order.id));
    return { ok: true };
  }

  private canView(
    order: { customerId: string | null; moverId: string | null },
    user: SocketUser,
  ): boolean {
    if (user.role === UserRole.ADMIN) return true;
    if (user.role === UserRole.MOVER) return order.moverId === user.id;
    if (user.role === UserRole.CUSTOMER) return order.customerId === user.id;
    return false;
  }

  private extractToken(socket: Socket): string | null {
    const fromAuth: unknown = socket.handshake.auth?.token;
    const raw =
      typeof fromAuth === 'string'
        ? fromAuth
        : socket.handshake.headers.authorization;
    if (typeof raw !== 'string') return null;
    const token = raw.replace(/^Bearer\s+/i, '').trim();
    return token || null;
  }

  /** Same checks as JwtStrategy: valid signature, live session, active user. */
  private async authenticate(socket: Socket): Promise<void> {
    const token = this.extractToken(socket);
    if (!token) throw new Error('Missing token');

    const payload = await this.jwtService.verifyAsync<
      JwtPayload & { exp?: number }
    >(token);
    if (!payload.sid) throw new Error('Invalid session token');

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
      include: { user: { select: { id: true, role: true, isActive: true } } },
    });
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt !== null ||
      session.expiresAt < new Date() ||
      !session.user.isActive
    ) {
      throw new Error('Session is expired or has been revoked');
    }

    socket.data.user = {
      id: session.user.id,
      role: session.user.role,
      sessionId: session.id,
    } satisfies SocketUser;

    if (typeof payload.exp === 'number') {
      const timer = setTimeout(
        () => socket.disconnect(true),
        Math.max(payload.exp * 1000 - Date.now(), 0),
      );
      socket.once('disconnect', () => clearTimeout(timer));
    }
  }

  private async isSessionValid(
    userId: string,
    sessionId: string,
  ): Promise<boolean> {
    try {
      const session = await this.prisma.userSession.findUnique({
        where: { id: sessionId },
        include: { user: { select: { isActive: true } } },
      });
      return Boolean(
        session &&
          session.userId === userId &&
          session.revokedAt === null &&
          session.expiresAt >= new Date() &&
          session.user.isActive,
      );
    } catch (error) {
      this.logger.error('Could not validate a tracking socket session.', error);
      return false;
    }
  }
}
