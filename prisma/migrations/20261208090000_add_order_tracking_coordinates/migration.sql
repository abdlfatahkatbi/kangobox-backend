-- AlterTable
ALTER TABLE "Order"
  ADD COLUMN "pickupLatitude" DOUBLE PRECISION,
  ADD COLUMN "pickupLongitude" DOUBLE PRECISION,
  ADD COLUMN "dropoffLatitude" DOUBLE PRECISION,
  ADD COLUMN "dropoffLongitude" DOUBLE PRECISION,
  ADD COLUMN "moverLatitude" DOUBLE PRECISION,
  ADD COLUMN "moverLongitude" DOUBLE PRECISION,
  ADD COLUMN "moverLocationUpdatedAt" TIMESTAMP(3);
