# Live order tracking

Shows the pickup point, the dropoff point, and the current mover position on a
map to the customer, the assigned mover, and admins while an order is
`ON_THE_WAY`.

## Data

| Field | Where | Notes |
| --- | --- | --- |
| `pickupLatitude`, `pickupLongitude`, `dropoffLatitude`, `dropoffLongitude` | `POST /bookings` body, stored on `Order` | Optional, WGS84 degrees. A latitude must be sent with its longitude. Orders created without them simply have `null` points. |
| `moverLatitude`, `moverLongitude`, `moverLocationUpdatedAt` | `Order` | Latest position reported by the assigned mover. Exposed only while `executionStage = ON_THE_WAY`. |

Only the latest position is stored (no history).

## 1. Mover reports the position

`PATCH /api/v1/mover/orders/{id}/location` (role `MOVER`, assigned mover only)

```json
{ "latitude": 33.512, "longitude": 36.277 }
```

Response `200`:

```json
{ "success": true, "message": "Request completed successfully",
  "data": { "latitude": 33.512, "longitude": 36.277, "updatedAt": "2026-12-08T10:00:00.000Z" } }
```

- `404` — the order does not exist or is assigned to another mover.
- `409` — the order is not accepted or not `ON_THE_WAY`.
- `400` — invalid coordinates.
- **Recommended rate: one request every 5 seconds** while `ON_THE_WAY` (at most
  30 requests per minute are accepted; above that the API answers `429`).
  Stop sending when the stage changes to `DELIVERED`.

## 2. Customer reads the snapshot

`GET /api/v1/bookings/{orderNumber}/tracking` (role `CUSTOMER`, owner only; `404` otherwise)

```json
{
  "success": true,
  "message": "Request completed successfully",
  "data": {
    "orderNumber": "KGB-62C97F1DB3E1C5525F11CE6F6096373F",
    "executionStage": "ON_THE_WAY",
    "pickup":  { "latitude": 36.1955, "longitude": 37.1315 },
    "dropoff": { "latitude": 36.2085, "longitude": 37.1475 },
    "moverLocation": { "latitude": 36.2, "longitude": 37.14, "updatedAt": "2026-12-08T10:00:00.000Z" }
  }
}
```

`pickup` / `dropoff` are `null` when the booking has no coordinates;
`moverLocation` is `null` unless the stage is `ON_THE_WAY` and the mover has
reported a position. Call it once to draw the map. Use it as a fallback by
polling every 5 seconds if the WebSocket cannot connect.

## 3. Live updates (WebSocket)

Socket.IO, same host and port as the API, namespace `/tracking`.

```js
import { io } from 'socket.io-client';

const socket = io('https://<api-host>/tracking', {
  auth: { token: accessToken },          // the same access token as the REST API
});

socket.on('connect', async () => {
  const ack = await socket.emitWithAck('subscribe', { orderNumber });
  // ack = { ok: true, tracking: <same object as the REST snapshot> }
  // or    { ok: false, status: 400 | 401 | 404 | 429, message }
});

socket.on('location', ({ orderNumber, executionStage, moverLocation }) => {
  // move the truck marker to moverLocation
});
socket.on('stage', ({ orderNumber, executionStage }) => {
  // show the map when 'ON_THE_WAY', hide it on 'DELIVERED'
});
```

| Direction | Event | Payload |
| --- | --- | --- |
| client → server | `subscribe` | `{ orderNumber }`, acknowledged with the snapshot |
| client → server | `unsubscribe` | `{ orderNumber }` |
| server → client | `location` | `{ orderNumber, executionStage, moverLocation: { latitude, longitude, updatedAt } }` |
| server → client | `stage` | `{ orderNumber, executionStage }` (any stage change, including admin corrections) |

Rules:

- The access token is validated like on HTTP (signature, live session, active
  user). The connection is refused with `Unauthorized` otherwise.
- The server closes the socket when the access token expires. Refresh the
  token and reconnect (`socket.on('disconnect')` / `connect_error`).
- Authorization: a customer can watch only their own orders, a mover only
  orders assigned to them, and an admin any order. Everything else is answered
  as `404 Order not found`.
- Mover positions are written only through the REST endpoint above; the socket
  is read-only for clients.
- A client can hold at most 20 subscriptions.

## Admin

Admins see the coordinates and the last mover position in
`GET /api/v1/admin/orders/{id}` and can subscribe to any order over the
WebSocket.

## Deployment notes

- Run `npx prisma migrate deploy` (migration `20261208090000_add_order_tracking_coordinates`).
- The WebSocket uses the API port; the hosting platform must allow WebSocket
  upgrades (Railway does). CORS uses the same `ALLOWED_ORIGINS` list as the REST API.
- The update fan-out is in-process, so run a single API instance, or add the
  Socket.IO Redis adapter before scaling horizontally.
