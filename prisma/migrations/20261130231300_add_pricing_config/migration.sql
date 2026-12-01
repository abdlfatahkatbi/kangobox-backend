CREATE TABLE "PricingConfig" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "boxRentalPrice" DECIMAL(10,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "PricingConfig_pkey" PRIMARY KEY ("id")
);
