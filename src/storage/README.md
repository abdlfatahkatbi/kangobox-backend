# Storage privacy

Box QR images use Cloudinary's `authenticated` delivery type. Persisted URLs
are not intended to be delivered directly. The API generates Cloudinary
signed download URLs that expire after five minutes. The Cloudinary API
secret is only used by the server-side SDK and is never returned to clients.

The storage service validates image signatures before upload and limits
buffers to 5 MB. Cloudinary credentials are required when the application
starts.
