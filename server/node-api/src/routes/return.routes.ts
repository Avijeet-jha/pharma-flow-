
import { Router } from "express";

import {
  createReturnController,
  getReturnsController,
  getReturnByIdController,
  reviewReturnController,
  confirmPickupController,
  receiveReturnController,
  inspectReturnController,
  resolveReturnController,
  completeReturnController,
  cancelReturnController,
} from "../controllers/return.controller";

import {
  authenticate,
  requireCompany,
} from "../middlewares/auth.middleware";

const router = Router();

// View return records
router.get("/", authenticate, requireCompany, getReturnsController);
router.get("/:returnId", authenticate, requireCompany, getReturnByIdController);

// Buyer: Create a return request
router.post("/", authenticate, requireCompany, createReturnController);

// Seller: Approve or reject requested items
router.patch("/:returnId/review", authenticate, requireCompany, reviewReturnController);

// Buyer: Confirm medicine pickup
router.patch("/:returnId/pickup", authenticate, requireCompany, confirmPickupController);

// Seller: Receive returned medicines
router.patch("/:returnId/receive", authenticate, requireCompany, receiveReturnController);

// Seller: Inspect returned medicines
router.patch("/:returnId/inspect", authenticate, requireCompany, inspectReturnController);

// Seller: Record refund or credit note financial resolution
router.patch("/:returnId/resolve", authenticate, requireCompany, resolveReturnController);

// Complete the return
router.patch("/:returnId/complete", authenticate, requireCompany, completeReturnController);

// Buyer: Cancel an eligible return request
router.patch("/:returnId/cancel", authenticate, requireCompany, cancelReturnController);

export default router;
