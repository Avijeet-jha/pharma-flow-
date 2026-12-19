import { Response } from "express";
import {
  updateInventoryStock,
  getInventory,
  getInventoryItem,
  registerInventory,
  getLowStockItems,
} from "../services/inventory.service";
import { AuthRequest } from "../middlewares/auth.middleware";

const isValidWholeNumber = (value: unknown, allowZero = false): value is number => {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    (allowZero ? value >= 0 : value > 0)
  );
};

export const getInventoryController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(403).json({
        success: false,
        message: "Company account required",
      });
    }

    const inventory = await getInventory(companyId);
    return res.status(200).json({ success: true, data: inventory });
  } catch (error) {
    console.error("Get inventory error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch inventory",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

export const getInventoryItemController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const companyId = req.user?.companyId;
    const id = String(req.params.id);

    if (!companyId) {
      return res.status(403).json({
        success: false,
        message: "Company account required",
      });
    }
    if (!id || id === "undefined") {
      return res.status(400).json({
        success: false,
        message: "Inventory ID is required",
      });
    }

    const inventory = await getInventoryItem(id, companyId);
    if (!inventory) {
      return res.status(404).json({
        success: false,
        message: "Inventory item not found",
      });
    }

    return res.status(200).json({ success: true, data: inventory });
  } catch (error) {
    console.error("Get inventory item error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch inventory item",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

export const getLowStockController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(403).json({
        success: false,
        message: "Company account required",
      });
    }

    const inventory = await getLowStockItems(companyId);
    return res.status(200).json({ success: true, data: inventory });
  } catch (error) {
    console.error("Get low stock inventory error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch low stock inventory",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

export const createInventoryController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(403).json({
        success: false,
        message: "Company account required",
      });
    }

    const { warehouseId, batchId, quantity } = req.body;
    const parsedQuantity = Number(quantity);

    if (!warehouseId || !batchId || quantity === undefined) {
      return res.status(400).json({
        success: false,
        message: "warehouseId, batchId and quantity are required",
      });
    }

    if (!isValidWholeNumber(parsedQuantity)) {
      return res.status(400).json({
        success: false,
        message: "Stock quantity must be a positive whole number",
      });
    }

    const inventory = await registerInventory({
      companyId,
      warehouseId: String(warehouseId),
      batchId: String(batchId),
      quantity: parsedQuantity,
    });

    return res.status(201).json({
      success: true,
      message: "Stock added successfully",
      data: inventory,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = message.includes("does not belong to your company") ? 403 : 400;
    console.error("Create inventory error:", error);
    return res.status(status).json({ success: false, message });
  }
};

export const adjustInventoryController = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(403).json({
        success: false,
        message: "Company account required",
      });
    }

    const { inventoryId, quantity, type, notes } = req.body;

    if (!inventoryId || quantity === undefined || !type) {
      return res.status(400).json({
        success: false,
        message: "inventoryId, quantity and type are required",
      });
    }

    if (type !== "ADJUSTMENT" && type !== "DAMAGE") {
      return res.status(400).json({
        success: false,
        message: "Type must be ADJUSTMENT or DAMAGE",
      });
    }

    const parsedQuantity = Number(quantity);
    if (!isValidWholeNumber(parsedQuantity, type === "ADJUSTMENT")) {
      return res.status(400).json({
        success: false,
        message:
          type === "DAMAGE"
            ? "Damage quantity must be a positive whole number"
            : "Adjusted stock must be a non-negative whole number",
      });
    }

    if (notes !== undefined && typeof notes !== "string") {
      return res.status(400).json({
        success: false,
        message: "Notes must be text",
      });
    }

    const result = await updateInventoryStock({
      inventoryId: String(inventoryId),
      companyId,
      quantity: parsedQuantity,
      type,
      notes,
    });

    return res.status(200).json({
      success: true,
      message: "Inventory updated successfully",
      data: result,
    });
  } catch (error) {
    console.error("Inventory adjustment error:", error);
    return res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
