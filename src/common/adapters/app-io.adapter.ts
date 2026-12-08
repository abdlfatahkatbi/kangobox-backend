import { IoAdapter } from '@nestjs/platform-socket.io';
import { getAllowedOrigins } from '../allowed-origins';

/**
 * Socket.IO adapter that reads the CORS allow list when the server starts
 * (not at import time), so values from `.env` are already loaded.
 */
export class AppIoAdapter extends IoAdapter {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createIOServer(port: number, options?: any) {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: getAllowedOrigins(), credentials: true },
    });
  }
}
