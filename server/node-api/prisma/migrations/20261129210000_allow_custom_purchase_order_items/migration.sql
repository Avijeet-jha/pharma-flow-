
BEGIN;

-- Allow custom medicine requests without a catalogue medicine ID.
ALTER TABLE "PurchaseOrderItem"
ALTER COLUMN "medicineId" DROP NOT NULL;

-- Add the original medicine name requested by the buyer.
ALTER TABLE "PurchaseOrderItem"
ADD COLUMN "requestedMedicineName" TEXT;

-- Preserve names for existing purchase order items.
UPDATE "PurchaseOrderItem" AS poi
SET "requestedMedicineName" = m."medicineName"
FROM "Medicine" AS m
WHERE poi."medicineId" = m."id";

-- Make the requested medicine name mandatory.
ALTER TABLE "PurchaseOrderItem"
ALTER COLUMN "requestedMedicineName" SET NOT NULL;

COMMIT;
