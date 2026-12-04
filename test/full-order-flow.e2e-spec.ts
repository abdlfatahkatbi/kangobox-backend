import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import {
  BoxStatus,
  ExecutionStage,
  MoverDecision,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import request from 'supertest';

describe('Full order lifecycle (PostgreSQL e2e)', () => {
  const prisma = new PrismaClient();
  const baseUrl = process.env.E2E_BASE_URL;
  let customerToken: string;
  let adminToken: string;
  let moverToken: string;
  let customerId: string;
  let moverId: string;
  let orderId: string;
  let orderNumber: string;
  let boxId: string;
  let qrPayload: string;

  const login = async (email: string, password: string) => {
    const response = await request(baseUrl!)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    return response.body.data.accessToken as string;
  };

  const bearer = (token: string) => ({
    Authorization: `Bearer ${token}`,
  });

  beforeAll(async () => {
    if (!baseUrl) {
      throw new Error(
        'E2E_BASE_URL must point to the isolated test API server.',
      );
    }

    const customer = await prisma.user.findUniqueOrThrow({
      where: { email: 'customer@kangobox.com' },
      select: { id: true },
    });
    const mover = await prisma.user.findUniqueOrThrow({
      where: { email: 'mover@kangobox.com' },
      select: { id: true },
    });

    customerId = customer.id;
    moverId = mover.id;
    customerToken = await login('customer@kangobox.com', 'Customer123!');
    adminToken = await login('admin@kangobox.com', 'Admin123!');
    moverToken = await login('mover@kangobox.com', 'Mover123!');
  }, 60_000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates, assigns, executes, audits, boxes, and publicly tracks one order', async () => {
    const bookingResponse = await request(baseUrl!)
      .post('/api/v1/bookings')
      .set(bearer(customerToken))
      .send({
        customerName: 'E2E Test Customer',
        customerPhone: '+963912345678',
        pickupAddress: '10 E2E Pickup Street',
        dropoffAddress: '20 E2E Dropoff Street',
        pickupScheduledAt: '2027-01-14T08:00:00.000Z',
        boxesCount: 2,
        scheduledAt: '2027-01-15T08:00:00.000Z',
        services: [],
      })
      .expect(201);

    orderNumber = bookingResponse.body.data.orderNumber as string;
    expect(bookingResponse.body.data.boxesCount).toBe(2);
    expect(bookingResponse.body.data.moverDecision).toBe(MoverDecision.PENDING);

    const order = await prisma.order.findUniqueOrThrow({
      where: { orderNumber },
      select: {
        id: true,
        customerId: true,
        moverId: true,
        pickupScheduledAt: true,
        estimatedTotal: true,
        boxes: {
          orderBy: { boxCode: 'asc' },
          select: {
            id: true,
            qrPayload: true,
            status: true,
          },
        },
      },
    });
    orderId = order.id;
    expect(order.customerId).toBe(customerId);
    expect(order.moverId).toBeNull();
    expect(order.pickupScheduledAt?.toISOString()).toBe(
      '2027-01-14T08:00:00.000Z',
    );
    expect(order.estimatedTotal.toFixed(2)).toBe('100.00');
    expect(order.boxes).toHaveLength(2);
    expect(new Set(order.boxes.map((box) => box.qrPayload)).size).toBe(2);
    expect(
      order.boxes.every(
        (box) =>
          box.qrPayload.length === 64 && box.status === BoxStatus.PENDING,
      ),
    ).toBe(true);

    boxId = order.boxes[0].id;
    qrPayload = order.boxes[0].qrPayload;

    const customerBoxUpdate = await request(baseUrl!)
      .patch(`/api/v1/boxes/${boxId}`)
      .set(bearer(customerToken))
      .send({ boxName: 'Customer Kitchen Box', room: 'Kitchen' })
      .expect(200);
    expect(customerBoxUpdate.body.data.boxName).toBe('Customer Kitchen Box');

    const customerBoxResponse = await request(baseUrl!)
      .get(`/api/v1/boxes/${boxId}`)
      .set(bearer(customerToken))
      .expect(200);
    expect(customerBoxResponse.body.data.qrPayload).toBeUndefined();

    const pendingTracking = await request(baseUrl!)
      .get(`/api/v1/orders/track/${orderNumber}`)
      .expect(200);
    expect(pendingTracking.body.data).toEqual({
      orderNumber,
      status: MoverDecision.PENDING,
      stage: ExecutionStage.NOT_STARTED,
    });

    await request(baseUrl!)
      .patch(`/api/v1/admin/orders/${orderId}/assign-mover`)
      .set(bearer(adminToken))
      .send({ moverId })
      .expect(200);

    const moverOrders = await request(baseUrl!)
      .get('/api/v1/mover/orders')
      .set(bearer(moverToken))
      .expect(200);
    expect(
      moverOrders.body.data.items.some(
        (item: { id: string }) => item.id === orderId,
      ),
    ).toBe(true);

    await request(baseUrl!)
      .post(`/api/v1/mover/orders/${orderId}/decision`)
      .set(bearer(moverToken))
      .send({ decision: MoverDecision.ACCEPTED })
      .expect(201);

    for (const stage of [
      ExecutionStage.PACKING,
      ExecutionStage.ON_THE_WAY,
      ExecutionStage.DELIVERED,
    ]) {
      await request(baseUrl!)
        .patch(`/api/v1/mover/orders/${orderId}/stage`)
        .set(bearer(moverToken))
        .send({ stage })
        .expect(200);
    }
    const deliveredBoxes = await prisma.orderBox.findMany({
      where: { orderId },
      select: { status: true },
    });
    expect(
      deliveredBoxes.every((box) => box.status === BoxStatus.DELIVERED),
    ).toBe(true);

    await request(baseUrl!)
      .patch(`/api/v1/mover/orders/${orderId}/stage`)
      .set(bearer(moverToken))
      .send({ stage: ExecutionStage.DELIVERED })
      .expect(409);

    const boxUpdate = await request(baseUrl!)
      .patch(`/api/v1/boxes/${boxId}`)
      .set(bearer(moverToken))
      .send({
        boxName: 'E2E Kitchen Box',
        room: 'Kitchen',
        isFragile: true,
        contents: ['Plates', 'Glasses'],
      })
      .expect(200);
    expect(boxUpdate.body.data.boxName).toBe('E2E Kitchen Box');
    expect(boxUpdate.body.data.qrPayload).toBeUndefined();

    const qrScan = await request(baseUrl!)
      .get(`/api/v1/boxes/qr/${qrPayload}`)
      .set(bearer(moverToken))
      .expect(200);
    expect(qrScan.body.data).toEqual({
      boxCode: `${orderNumber}-BOX-1`,
      boxName: 'E2E Kitchen Box',
      room: 'Kitchen',
      isFragile: true,
      contents: ['Plates', 'Glasses'],
      status: BoxStatus.DELIVERED,
    });
    expect(JSON.stringify(qrScan.body)).not.toContain(qrPayload);

    const finalTracking = await request(baseUrl!)
      .get(`/api/v1/orders/track/${orderNumber}`)
      .expect(200);
    expect(finalTracking.body.data).toEqual({
      orderNumber,
      status: MoverDecision.ACCEPTED,
      stage: ExecutionStage.DELIVERED,
    });
    expect(JSON.stringify(finalTracking.body)).not.toContain(customerId);
    expect(JSON.stringify(finalTracking.body)).not.toContain(
      'E2E Test Customer',
    );
    expect(JSON.stringify(finalTracking.body)).not.toContain(
      '10 E2E Pickup Street',
    );

    const adminDetails = await request(baseUrl!)
      .get(`/api/v1/admin/orders/${orderId}`)
      .set(bearer(adminToken))
      .expect(200);
    expect(adminDetails.body.data.stageLogs).toHaveLength(3);
    expect(
      adminDetails.body.data.stageLogs.map(
        (log: { stage: ExecutionStage }) => log.stage,
      ),
    ).toEqual([
      ExecutionStage.PACKING,
      ExecutionStage.ON_THE_WAY,
      ExecutionStage.DELIVERED,
    ]);
    expect(adminDetails.body.data.stageLogs[0].actor).toEqual({
      fullName: 'Khaled Al-Shami',
      role: UserRole.MOVER,
    });
    expect(adminDetails.body.data.stageLogs[0].actor.id).toBeUndefined();
    expect(adminDetails.body.data.stageLogs[0]).toMatchObject({
      previousStage: ExecutionStage.NOT_STARTED,
      reason: null,
    });

    await request(baseUrl!)
      .patch(`/api/v1/admin/orders/${orderId}/stage`)
      .set(bearer(adminToken))
      .send({
        stage: ExecutionStage.PACKING,
        reason: 'Correcting a stage entered incorrectly.',
      })
      .expect(200);

    const correctedTracking = await request(baseUrl!)
      .get(`/api/v1/orders/track/${orderNumber}`)
      .expect(200);
    expect(correctedTracking.body.data.stage).toBe(ExecutionStage.PACKING);

    const correctedAdminDetails = await request(baseUrl!)
      .get(`/api/v1/admin/orders/${orderId}`)
      .set(bearer(adminToken))
      .expect(200);
    expect(correctedAdminDetails.body.data.stageLogs).toHaveLength(4);
    expect(correctedAdminDetails.body.data.stageLogs[3]).toMatchObject({
      previousStage: ExecutionStage.DELIVERED,
      stage: ExecutionStage.PACKING,
      reason: 'Correcting a stage entered incorrectly.',
      actor: {
        fullName: 'Kan Go Box Admin',
        role: UserRole.ADMIN,
      },
    });

    const persistedOrder = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        moverDecision: true,
        executionStage: true,
        _count: { select: { boxes: true, stageLogs: true } },
      },
    });
    expect(persistedOrder).toEqual({
      moverDecision: MoverDecision.ACCEPTED,
      executionStage: ExecutionStage.PACKING,
      _count: { boxes: 2, stageLogs: 4 },
    });
    const correctedBoxes = await prisma.orderBox.findMany({
      where: { orderId },
      select: { status: true },
    });
    expect(correctedBoxes.every((box) => box.status === BoxStatus.PACKED)).toBe(
      true,
    );
  }, 60_000);
});
