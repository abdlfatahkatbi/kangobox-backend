ALTER TABLE "Order"
  DROP COLUMN "pickupHasElevator",
  DROP COLUMN "dropoffHasElevator",
  DROP COLUMN "rentalDuration",
  DROP COLUMN "durationUnit";

DROP TYPE "RentalDurationUnit";
