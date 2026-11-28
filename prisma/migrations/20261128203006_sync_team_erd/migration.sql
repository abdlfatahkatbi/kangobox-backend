/*
  Warnings:

  - The `role` column on the `User` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the `Booking` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Box` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ChecklistTask` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Package` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Referral` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `_BookingToService` table. If the table is not empty, all the data it contains will be lost.

*/
-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'MOVER', 'CUSTOMER');

-- CreateEnum
CREATE TYPE "MoverDecision" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ExecutionStage" AS ENUM ('NOT_STARTED', 'PACKING', 'ON_THE_WAY', 'DELIVERED');

-- CreateEnum
CREATE TYPE "BoxStatus" AS ENUM ('PENDING', 'PACKED', 'IN_TRANSIT', 'DELIVERED');

-- CreateEnum
CREATE TYPE "RentalDurationUnit" AS ENUM ('DAYS', 'WEEKS');

-- DropForeignKey
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_packageId_fkey";

-- DropForeignKey
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_referralId_fkey";

-- DropForeignKey
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_userId_fkey";

-- DropForeignKey
ALTER TABLE "Box" DROP CONSTRAINT "Box_bookingId_fkey";

-- DropForeignKey
ALTER TABLE "ChecklistTask" DROP CONSTRAINT "ChecklistTask_bookingId_fkey";

-- DropForeignKey
ALTER TABLE "_BookingToService" DROP CONSTRAINT "_BookingToService_A_fkey";

-- DropForeignKey
ALTER TABLE "_BookingToService" DROP CONSTRAINT "_BookingToService_B_fkey";

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "pricingUnit" TEXT NOT NULL DEFAULT 'FIXED',
ADD COLUMN     "thumbnailUrl" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ALTER COLUMN "phone" DROP NOT NULL,
DROP COLUMN "role",
ADD COLUMN     "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER';

-- DropTable
DROP TABLE "Booking";

-- DropTable
DROP TABLE "Box";

-- DropTable
DROP TABLE "ChecklistTask";

-- DropTable
DROP TABLE "Package";

-- DropTable
DROP TABLE "Referral";

-- DropTable
DROP TABLE "_BookingToService";

-- DropEnum
DROP TYPE "BookingStatus";

-- DropEnum
DROP TYPE "PaymentStatus";

-- DropEnum
DROP TYPE "Role";

-- DropEnum
DROP TYPE "TaskPhase";

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT NOT NULL,
    "moverId" TEXT,
    "pickupAddress" TEXT NOT NULL,
    "dropoffAddress" TEXT NOT NULL,
    "pickupFloor" INTEGER,
    "dropoffFloor" INTEGER,
    "pickupHasElevator" BOOLEAN,
    "dropoffHasElevator" BOOLEAN,
    "roomsCount" INTEGER,
    "boxesCount" INTEGER NOT NULL,
    "rentalDuration" INTEGER,
    "durationUnit" "RentalDurationUnit",
    "pickupScheduledAt" TIMESTAMP(3),
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "moverDecision" "MoverDecision" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "executionStage" "ExecutionStage" NOT NULL DEFAULT 'NOT_STARTED',
    "boxesUnitPrice" DECIMAL(10,2),
    "rentalUnitPrice" DECIMAL(10,2),
    "servicesTotal" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "estimatedTotal" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderService" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitPrice" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "OrderService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderBox" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "boxCode" TEXT NOT NULL,
    "qrPayload" TEXT NOT NULL,
    "qrImageUrl" TEXT,
    "boxName" TEXT,
    "room" TEXT,
    "isFragile" BOOLEAN NOT NULL DEFAULT false,
    "contents" JSONB NOT NULL DEFAULT '[]',
    "status" "BoxStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderBox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderStageLog" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "stage" "ExecutionStage" NOT NULL,
    "changedBy" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderStageLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderNumber_key" ON "Order"("orderNumber");

-- CreateIndex
CREATE INDEX "Order_customerId_idx" ON "Order"("customerId");

-- CreateIndex
CREATE INDEX "Order_moverId_idx" ON "Order"("moverId");

-- CreateIndex
CREATE INDEX "Order_executionStage_idx" ON "Order"("executionStage");

-- CreateIndex
CREATE INDEX "OrderService_orderId_idx" ON "OrderService"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderBox_boxCode_key" ON "OrderBox"("boxCode");

-- CreateIndex
CREATE UNIQUE INDEX "OrderBox_qrPayload_key" ON "OrderBox"("qrPayload");

-- CreateIndex
CREATE INDEX "OrderBox_orderId_idx" ON "OrderBox"("orderId");

-- CreateIndex
CREATE INDEX "OrderStageLog_orderId_idx" ON "OrderStageLog"("orderId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_moverId_fkey" FOREIGN KEY ("moverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderService" ADD CONSTRAINT "OrderService_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderService" ADD CONSTRAINT "OrderService_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderBox" ADD CONSTRAINT "OrderBox_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderStageLog" ADD CONSTRAINT "OrderStageLog_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderStageLog" ADD CONSTRAINT "OrderStageLog_changedBy_fkey" FOREIGN KEY ("changedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
