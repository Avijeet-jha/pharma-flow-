-- CreateEnum
CREATE TYPE "ReturnReason" AS ENUM ('WRONG_QUANTITY_OR_MEDICINE', 'DAMAGED_OR_DEFECTIVE', 'EXPIRED_MEDICINE', 'OTHER');

-- CreateEnum
CREATE TYPE "ReturnRequestStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'IN_TRANSIT', 'RECEIVED', 'INSPECTED', 'RESOLVED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReturnInspectionStatus" AS ENUM ('PENDING', 'INSPECTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReturnResolutionType" AS ENUM ('REFUND', 'CREDIT_NOTE', 'REPLACEMENT');

-- DropForeignKey
ALTER TABLE "PurchaseOrderItem" DROP CONSTRAINT "PurchaseOrderItem_medicineId_fkey";

-- AlterTable
ALTER TABLE "CustomerBalance" ALTER COLUMN "totalAmount" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "paidAmount" SET DATA TYPE DECIMAL(65,30);

-- AlterTable
ALTER TABLE "DispatchItem" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "Inventory" ADD COLUMN     "defectiveQuantity" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "quarantineQuantity" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Invoice" ALTER COLUMN "subtotal" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "discountAmount" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "taxableAmount" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "cgstAmount" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "sgstAmount" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "igstAmount" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "totalGst" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "totalAmount" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "paidAmount" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "balanceDue" SET DATA TYPE DECIMAL(65,30);

-- AlterTable
ALTER TABLE "InvoiceItem" ALTER COLUMN "unitPrice" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "discountPercent" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "taxableValue" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "gstPercent" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "gstAmount" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "amount" SET DATA TYPE DECIMAL(65,30);

-- AlterTable
ALTER TABLE "PurchaseOrderItem" ALTER COLUMN "requestedQuantity" DROP DEFAULT;

-- CreateTable
CREATE TABLE "ReturnStatusHistory" (
    "id" TEXT NOT NULL,
    "returnRequestId" TEXT NOT NULL,
    "previousStatus" "ReturnRequestStatus",
    "newStatus" "ReturnRequestStatus" NOT NULL,
    "changedBy" TEXT NOT NULL,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReturnStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReturnResolution" (
    "id" TEXT NOT NULL,
    "returnRequestId" TEXT NOT NULL,
    "type" "ReturnResolutionType" NOT NULL,
    "amount" DECIMAL(12,2),
    "referenceNumber" TEXT,
    "notes" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReturnResolution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReturnRequest" (
    "id" TEXT NOT NULL,
    "returnNumber" TEXT NOT NULL,
    "dispatchId" TEXT NOT NULL,
    "buyerCompanyId" TEXT NOT NULL,
    "sellerCompanyId" TEXT NOT NULL,
    "status" "ReturnRequestStatus" NOT NULL DEFAULT 'REQUESTED',
    "notes" TEXT,
    "sourceWarehouseId" TEXT,
    "destinationWarehouseId" TEXT,
    "pickupConfirmedAt" TIMESTAMP(3),
    "transporterName" TEXT,
    "trackingNumber" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "dispatchedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "inspectedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "resolutionType" "ReturnResolutionType",
    "resolutionNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReturnRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReturnItem" (
    "id" TEXT NOT NULL,
    "returnRequestId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" "ReturnReason" NOT NULL,
    "description" TEXT,
    "approvedQuantity" INTEGER NOT NULL DEFAULT 0,
    "pickupDeadline" TIMESTAMP(3),
    "pickedUpAt" TIMESTAMP(3),
    "pickedUpQuantity" INTEGER NOT NULL DEFAULT 0,
    "receivedQuantity" INTEGER NOT NULL DEFAULT 0,
    "inspectionStatus" "ReturnInspectionStatus" NOT NULL DEFAULT 'PENDING',
    "acceptedQuantity" INTEGER NOT NULL DEFAULT 0,
    "defectiveQuantity" INTEGER NOT NULL DEFAULT 0,
    "expiredQuantity" INTEGER NOT NULL DEFAULT 0,
    "quarantinedQuantity" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReturnItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReturnStatusHistory_returnRequestId_idx" ON "ReturnStatusHistory"("returnRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "ReturnResolution_returnRequestId_key" ON "ReturnResolution"("returnRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "ReturnRequest_returnNumber_key" ON "ReturnRequest"("returnNumber");

-- CreateIndex
CREATE INDEX "ReturnRequest_dispatchId_idx" ON "ReturnRequest"("dispatchId");

-- CreateIndex
CREATE INDEX "ReturnRequest_buyerCompanyId_idx" ON "ReturnRequest"("buyerCompanyId");

-- CreateIndex
CREATE INDEX "ReturnRequest_sellerCompanyId_idx" ON "ReturnRequest"("sellerCompanyId");

-- CreateIndex
CREATE INDEX "ReturnRequest_status_idx" ON "ReturnRequest"("status");

-- CreateIndex
CREATE INDEX "ReturnRequest_sourceWarehouseId_idx" ON "ReturnRequest"("sourceWarehouseId");

-- CreateIndex
CREATE INDEX "ReturnRequest_destinationWarehouseId_idx" ON "ReturnRequest"("destinationWarehouseId");

-- CreateIndex
CREATE INDEX "ReturnItem_returnRequestId_idx" ON "ReturnItem"("returnRequestId");

-- CreateIndex
CREATE INDEX "ReturnItem_batchId_idx" ON "ReturnItem"("batchId");

-- CreateIndex
CREATE INDEX "ReturnItem_inspectionStatus_idx" ON "ReturnItem"("inspectionStatus");

-- AddForeignKey
ALTER TABLE "PurchaseOrderItem" ADD CONSTRAINT "PurchaseOrderItem_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnStatusHistory" ADD CONSTRAINT "ReturnStatusHistory_returnRequestId_fkey" FOREIGN KEY ("returnRequestId") REFERENCES "ReturnRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnResolution" ADD CONSTRAINT "ReturnResolution_returnRequestId_fkey" FOREIGN KEY ("returnRequestId") REFERENCES "ReturnRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnRequest" ADD CONSTRAINT "ReturnRequest_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "Dispatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnRequest" ADD CONSTRAINT "ReturnRequest_buyerCompanyId_fkey" FOREIGN KEY ("buyerCompanyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnRequest" ADD CONSTRAINT "ReturnRequest_sellerCompanyId_fkey" FOREIGN KEY ("sellerCompanyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnRequest" ADD CONSTRAINT "ReturnRequest_sourceWarehouseId_fkey" FOREIGN KEY ("sourceWarehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnRequest" ADD CONSTRAINT "ReturnRequest_destinationWarehouseId_fkey" FOREIGN KEY ("destinationWarehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnItem" ADD CONSTRAINT "ReturnItem_returnRequestId_fkey" FOREIGN KEY ("returnRequestId") REFERENCES "ReturnRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnItem" ADD CONSTRAINT "ReturnItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MedicineBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
