import { Router } from "express";

import {
  getInventoryController,
  getInventoryItemController,
  createInventoryController,
  adjustInventoryController,
  getLowStockController,
} from "../controllers/inventory.controller";

import {
  authenticate,
  authorize,
  requireCompany,
} from "../middlewares/auth.middleware";

const router = Router();

// Company roles can view only their own inventory.
router.get(
  "/",
  authenticate,
  requireCompany,
  getInventoryController
);

router.get(
  "/low-stock",
  authenticate,
  requireCompany,
  getLowStockController
);

router.get(
  "/:id",
  authenticate,
  requireCompany,
  getInventoryItemController
);

// Manual stock additions and corrections are limited to company roles.
// Super Admin remains read-only and cannot use these write endpoints.
router.post(
  "/",
  authenticate,
  requireCompany,
  authorize("PHARMA", "WHOLESALER", "RETAILER"),
  createInventoryController
);

router.patch(
  "/adjust",
  authenticate,
  requireCompany,
  authorize("PHARMA", "WHOLESALER", "RETAILER"),
  adjustInventoryController
);

// Intentionally no PUT /:id route: direct quantity replacement bypassed
// inventory transaction history. Use the audited /adjust endpoint instead.

export default router;
