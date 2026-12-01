-- Preserve the existing rental price snapshot under its clearer name.
ALTER TABLE "Order" RENAME COLUMN "rentalUnitPrice" TO "boxRentalPrice";

-- These fields are no longer part of the rental-only pricing model.
ALTER TABLE "Order"
  DROP COLUMN "boxesUnitPrice",
  DROP COLUMN "durationUnit";

DROP TYPE "RentalDurationUnit";
