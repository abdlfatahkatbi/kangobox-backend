CREATE TYPE "BoxPhotoType" AS ENUM ('BEFORE_DELIVERY', 'AFTER_RETURN');

ALTER TABLE "OrderBox"
ADD COLUMN "qrImagePublicId" TEXT;

CREATE TABLE "BoxPhoto" (
    "id" TEXT NOT NULL,
    "boxId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "photoType" "BoxPhotoType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoxPhoto_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BoxPhoto_boxId_photoType_key"
ON "BoxPhoto"("boxId", "photoType");

ALTER TABLE "BoxPhoto"
ADD CONSTRAINT "BoxPhoto_boxId_fkey"
FOREIGN KEY ("boxId") REFERENCES "OrderBox"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
