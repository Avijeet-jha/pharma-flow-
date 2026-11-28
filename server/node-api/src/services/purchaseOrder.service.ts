import {
  getPurchaseOrdersByCompany,
  getPurchaseOrderById,
  createPurchaseOrder,
  updatePurchaseOrderStatus,
  confirmPharmaPurchaseOrder,
} from "../repositories/purchaseOrder.repository";

import { getAvailableStockForMedicine } from "../repositories/inventory.repository";

// =========================================================
// GET ALL PURCHASE ORDERS
// =========================================================

export const getPurchaseOrders = async (companyId: string) => {
  return getPurchaseOrdersByCompany(companyId);
};

// =========================================================
// GET PURCHASE ORDER BY ID
// =========================================================

export const getPurchaseOrder = async (
  purchaseOrderId: string,
  companyId: string,
) => {
  return getPurchaseOrderById(purchaseOrderId, companyId);
};

// =========================================================
// CREATE PURCHASE ORDER
// =========================================================
//
// Wholesaler creates the order.
//
// Price and batch are NOT provided here.
// Pharma determines them during confirmation.
//

export const registerPurchaseOrder = async (data: {
  orderNumber?: string;
  buyerCompanyId: string;
  sellerCompanyId: string;
  expectedDate?: Date;
  notes?: string;
  items: {
    medicineId?: string | null;
    medicineName?: string;
    quantity: number;
  }[];
}) => {
  return createPurchaseOrder(data);
};

// =========================================================
// UPDATE PURCHASE ORDER STATUS
// =========================================================

export const changePurchaseOrderStatus = async (
  purchaseOrderId: string,
  companyId: string,
  status:
    | "DRAFT"
    | "PENDING"
    | "APPROVED"
    | "DISPATCHED"
    | "DELIVERED"
    | "CANCELLED"
    | "REJECTED",
) => {
  return updatePurchaseOrderStatus(purchaseOrderId, companyId, status);
};

// =========================================================
// CHECK PURCHASE ORDER STOCK AVAILABILITY
// =========================================================
//
// Used by Pharma while reviewing a wholesaler's
// PENDING purchase order.
//
// This does NOT approve the order.
//


export const checkPurchaseOrderAvailability = async (
  purchaseOrderId: string,
  pharmaCompanyId: string,
) => {
  const purchaseOrder = await getPurchaseOrderById(
    purchaseOrderId,
    pharmaCompanyId,
  );

  if (!purchaseOrder) {
    throw new Error("Purchase order not found");
  }

  if (purchaseOrder.sellerCompanyId !== pharmaCompanyId) {
    throw new Error("Only the Pharma company can check this purchase order");
  }

  if (purchaseOrder.status !== "PENDING") {
    throw new Error(
      `Only PENDING purchase orders can be checked. Current status: ${purchaseOrder.status}`,
    );
  }

  const items = [];

  for (const item of purchaseOrder.items) {
    const requestedQuantity = item.requestedQuantity;

    const minimumRequiredQuantity = Math.ceil(
      requestedQuantity / 3,
    );

    if (!item.medicineId) {
      items.push({
        medicineId: null,
        medicineName: item.requestedMedicineName,
        requestedQuantity,
        availableQuantity: 0,
        minimumRequiredQuantity,
        eligible: false,
        requiresCatalogueMapping: true,
      });

      continue;
    }

    const medicineId = item.medicineId;

    const availableQuantity = await getAvailableStockForMedicine(
      pharmaCompanyId,
      medicineId,
    );

    items.push({
      medicineId,
      medicineName:
        item.medicine?.medicineName ?? item.requestedMedicineName,
      requestedQuantity,
      availableQuantity,
      minimumRequiredQuantity,
      eligible: availableQuantity >= minimumRequiredQuantity,
      requiresCatalogueMapping: false,
    });
  }

  return {
    purchaseOrderId: purchaseOrder.id,
    orderNumber: purchaseOrder.orderNumber,
    status: purchaseOrder.status,
    buyerCompany: purchaseOrder.buyerCompany.companyName,
    sellerCompany: purchaseOrder.sellerCompany.companyName,
    items,
  };
};


// =========================================================
// CONFIRM PHARMA PURCHASE ORDER
// =========================================================
//
// Pharma finalizes:
// - approved quantity
// - batch
// - unit price
//
// The repository will:
// - calculate order total
// - update CustomerBalance
// - move PO to APPROVED
//
// =========================================================

export const confirmPharmaOrder = async (
  companyId: string,
  orderId: string,
  items: any[],
) => {
  return confirmPharmaPurchaseOrder(orderId, companyId, items);
};
