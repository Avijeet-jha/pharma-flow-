-- Each return line must retain the exact delivery/dispatch it came from.
ALTER TABLE "ReturnItem" ADD COLUMN "dispatchId" TEXT;

-- Preserve existing return records by copying their request-level dispatch.
UPDATE "ReturnItem" AS item
SET "dispatchId" = request."dispatchId"
FROM "ReturnRequest" AS request
WHERE item."returnRequestId" = request."id"
  AND item."dispatchId" IS NULL;

-- Existing records must all have a source dispatch before making the field mandatory.
ALTER TABLE "ReturnItem" ALTER COLUMN "dispatchId" SET NOT NULL;

CREATE INDEX "ReturnItem_dispatchId_idx" ON "ReturnItem"("dispatchId");

ALTER TABLE "ReturnItem"
ADD CONSTRAINT "ReturnItem_dispatchId_fkey"
FOREIGN KEY ("dispatchId") REFERENCES "Dispatch"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
