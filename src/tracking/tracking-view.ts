import { ExecutionStage, Prisma } from '@prisma/client';

/** Order fields needed to build the live-tracking view. */
export const trackingViewSelect = {
  orderNumber: true,
  executionStage: true,
  pickupLatitude: true,
  pickupLongitude: true,
  dropoffLatitude: true,
  dropoffLongitude: true,
  moverLatitude: true,
  moverLongitude: true,
  moverLocationUpdatedAt: true,
} satisfies Prisma.OrderSelect;

export type TrackingViewSource = Prisma.OrderGetPayload<{
  select: typeof trackingViewSelect;
}>;

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface MoverLocation extends GeoPoint {
  updatedAt: string;
}

export interface TrackingView {
  orderNumber: string;
  executionStage: ExecutionStage;
  pickup: GeoPoint | null;
  dropoff: GeoPoint | null;
  moverLocation: MoverLocation | null;
}

function toPoint(
  latitude: number | null,
  longitude: number | null,
): GeoPoint | null {
  return latitude === null || longitude === null
    ? null
    : { latitude, longitude };
}

/**
 * Builds the tracking response. The mover position is exposed only while the
 * order is ON_THE_WAY, so it is hidden before the trip and after delivery.
 */
export function buildTrackingView(order: TrackingViewSource): TrackingView {
  const moverPoint = toPoint(order.moverLatitude, order.moverLongitude);
  const moverLocation =
    order.executionStage === ExecutionStage.ON_THE_WAY &&
    moverPoint &&
    order.moverLocationUpdatedAt
      ? { ...moverPoint, updatedAt: order.moverLocationUpdatedAt.toISOString() }
      : null;

  return {
    orderNumber: order.orderNumber,
    executionStage: order.executionStage,
    pickup: toPoint(order.pickupLatitude, order.pickupLongitude),
    dropoff: toPoint(order.dropoffLatitude, order.dropoffLongitude),
    moverLocation,
  };
}
