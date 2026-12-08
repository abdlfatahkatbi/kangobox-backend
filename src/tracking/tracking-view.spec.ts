import { ExecutionStage } from '@prisma/client';
import { buildTrackingView, TrackingViewSource } from './tracking-view';

describe('buildTrackingView', () => {
  const base: TrackingViewSource = {
    orderNumber: 'KGB-1',
    executionStage: ExecutionStage.ON_THE_WAY,
    pickupLatitude: 36.1955,
    pickupLongitude: 37.1315,
    dropoffLatitude: 36.2085,
    dropoffLongitude: 37.1475,
    moverLatitude: 36.2,
    moverLongitude: 37.14,
    moverLocationUpdatedAt: new Date('2026-12-08T10:00:00.000Z'),
  };

  it('returns pickup, dropoff and the mover position while ON_THE_WAY', () => {
    expect(buildTrackingView(base)).toEqual({
      orderNumber: 'KGB-1',
      executionStage: 'ON_THE_WAY',
      pickup: { latitude: 36.1955, longitude: 37.1315 },
      dropoff: { latitude: 36.2085, longitude: 37.1475 },
      moverLocation: {
        latitude: 36.2,
        longitude: 37.14,
        updatedAt: '2026-12-08T10:00:00.000Z',
      },
    });
  });

  it.each([
    ExecutionStage.NOT_STARTED,
    ExecutionStage.PACKING,
    ExecutionStage.DELIVERED,
  ])('hides the mover position when the stage is %s', (executionStage) => {
    expect(buildTrackingView({ ...base, executionStage }).moverLocation).toBe(
      null,
    );
  });

  it('returns null when the mover has not reported a position yet', () => {
    const view = buildTrackingView({
      ...base,
      moverLatitude: null,
      moverLongitude: null,
      moverLocationUpdatedAt: null,
    });
    expect(view.moverLocation).toBeNull();
  });

  it('returns null points for orders booked without coordinates', () => {
    const view = buildTrackingView({
      ...base,
      pickupLatitude: null,
      pickupLongitude: null,
      dropoffLatitude: null,
      dropoffLongitude: null,
    });
    expect(view.pickup).toBeNull();
    expect(view.dropoff).toBeNull();
  });
});
