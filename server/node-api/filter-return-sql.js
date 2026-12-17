
const fs = require("fs");

const inputFile = "return_schema_changes.sql";
const outputFile = "return_only_migration.sql";

let sql = fs.readFileSync(inputFile, "utf8");

// Remove only the unrelated PurchaseOrderItem foreign key statements
sql = sql.replace(
  /-- DropForeignKey\r?\nALTER TABLE "PurchaseOrderItem" DROP CONSTRAINT "PurchaseOrderItem_medicineId_fkey";\s*/g,
  ""
);

sql = sql.replace(
  /-- AddForeignKey\r?\nALTER TABLE "PurchaseOrderItem" ADD CONSTRAINT "PurchaseOrderItem_medicineId_fkey"[\s\S]*?;\s*/g,
  ""
);

// Remove unrelated table alterations
const unrelatedBlocks = [
  /-- AlterTable\r?\nALTER TABLE "CustomerBalance"[\s\S]*?;\s*/g,
  /-- AlterTable\r?\nALTER TABLE "DispatchItem"[\s\S]*?;\s*/g,
  /-- AlterTable\r?\nALTER TABLE "Invoice"[\s\S]*?;\s*/g,
  /-- AlterTable\r?\nALTER TABLE "InvoiceItem"[\s\S]*?;\s*/g,
  /-- AlterTable\r?\nALTER TABLE "PurchaseOrderItem"[\s\S]*?;\s*/g
];

for (const pattern of unrelatedBlocks) {
  sql = sql.replace(pattern, "");
}

fs.writeFileSync(outputFile, sql.trim() + "\n", "utf8");

console.log("Return-only SQL file created successfully.");
console.log("Output:", outputFile);
