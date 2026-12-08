import { Injectable } from '@nestjs/common';
import { ExecutionStage } from '@prisma/client';
import { Observable, Subject } from 'rxjs';
import { MoverLocation } from './tracking-view';

export interface LocationEvent {
  /** Internal order id; used only to pick the WebSocket room. */
  orderId: string;
  payload: {
    orderNumber: string;
    executionStage: ExecutionStage;
    moverLocation: MoverLocation;
  };
}

export interface StageEvent {
  orderId: string;
  payload: {
    orderNumber: string;
    executionStage: ExecutionStage;
  };
}

/**
 * In-process event bus between the order services (which write) and the
 * WebSocket gateway (which pushes to connected clients). It keeps the order
 * code free of any Socket.IO dependency.
 */
@Injectable()
export class TrackingEvents {
  private readonly locations = new Subject<LocationEvent>();
  private readonly stages = new Subject<StageEvent>();

  readonly location$: Observable<LocationEvent> = this.locations.asObservable();
  readonly stage$: Observable<StageEvent> = this.stages.asObservable();

  publishLocation(event: LocationEvent) {
    this.locations.next(event);
  }

  publishStage(event: StageEvent) {
    this.stages.next(event);
  }
}
