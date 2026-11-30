/*
  Warnings:

  - You are about to drop the column `dropoffHasElevator` on the `Order` table. All the data in the column will be lost.
  - You are about to drop the column `pickupHasElevator` on the `Order` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[orderId,serviceId]` on the table `OrderService` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Order" DROP COLUMN "dropoffHasElevator",
DROP COLUMN "pickupHasElevator";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "refreshTokenHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "OrderService_orderId_serviceId_key" ON "OrderService"("orderId", "serviceId");
