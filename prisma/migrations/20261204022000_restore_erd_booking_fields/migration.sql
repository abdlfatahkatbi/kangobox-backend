CREATE TYPE "RentalDurationUnit" AS ENUM ('DAYS', 'WEEKS');

ALTER TABLE "Order"
  ADD COLUMN "pickupHasElevator" BOOLEAN,
  ADD COLUMN "dropoffHasElevator" BOOLEAN,
  ADD COLUMN "durationUnit" "RentalDurationUnit";

UPDATE "OrderBox" AS box
SET "status" = CASE order_record."executionStage"
  WHEN 'PACKING' THEN 'PACKED'::"BoxStatus"
  WHEN 'ON_THE_WAY' THEN 'IN_TRANSIT'::"BoxStatus"
  WHEN 'DELIVERED' THEN 'DELIVERED'::"BoxStatus"
  ELSE 'PENDING'::"BoxStatus"
END
FROM "Order" AS order_record
WHERE box."orderId" = order_record."id";
