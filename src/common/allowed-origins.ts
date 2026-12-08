/**
 * Comma-separated CORS allow list shared by the HTTP API and the WebSocket
 * server. Falls back to FRONTEND_URL, then to the local Vite dev server.
 */
export function getAllowedOrigins(): string[] {
  return (
    process.env.ALLOWED_ORIGINS ??
    process.env.FRONTEND_URL ??
    'http://localhost:5173'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}
