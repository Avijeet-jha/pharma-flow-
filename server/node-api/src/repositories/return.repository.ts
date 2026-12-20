import prisma from "../config/prisma";
import { Prisma } from "../generated/prisma";

const runSerializableTransaction = async <T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    try { return await prisma.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }); }
    catch (error) { const code = (error as { code?: string }).code; if (code !== "P2034" || attempt >= 3) throw error; }
  }
};

type ReturnReason =
  | "WRONG_QUANTITY_OR_MEDICINE"
  | "DAMAGED_OR_DEFECTIVE"
  | "EXPIRED_MEDICINE"
  | "OTHER";

type CreateReturnInput = {
  dispatchId: string;
  sourceWarehouseId: string;
  notes?: string;
  items: {
    batchId: string;
    quantity: number;
    reason: ReturnReason;
    description?: string;
  }[];
};

type ReviewReturnInput = {
  items: {
    returnItemId: string;
    approvedQuantity: number;
    pickupDeadline?: string;
    notes?: string;
  }[];
  remarks?: string;
};

type ReceiveReturnInput = {
  destinationWarehouseId: string;
  items: {
    returnItemId: string;
    receivedQuantity: number;
  }[];
  remarks?: string;
};

type InspectReturnInput = {
  items: {
    returnItemId: string;
    acceptedQuantity: number;
    defectiveQuantity: number;
    expiredQuantity: number;
    quarantinedQuantity: number;
    notes?: string;
  }[];
  remarks?: string;
};

const returnDetails = {
  buyerCompany: {
    select: {
      id: true,
      companyName: true,
      companyType: true,
      email: true,
      phone: true,
      gstNumber: true,
      drugLicenseNumber: true,
      address: true,
      city: true,
      state: true,
      pincode: true,
      status: true,
      isVerified: true,
      createdAt: true,
      updatedAt: true,
    },
  },
  sellerCompany: {
    select: {
      id: true,
      companyName: true,
      companyType: true,
      email: true,
      phone: true,
      gstNumber: true,
      drugLicenseNumber: true,
      address: true,
      city: true,
      state: true,
      pincode: true,
      status: true,
      isVerified: true,
      createdAt: true,
      updatedAt: true,
    },
  },
  sourceWarehouse: true,
  destinationWarehouse: true,
  dispatch: {
    include: {
      purchaseOrder: true,
      sourceWarehouse: true,
      destinationWarehouse: true,
      items: {
        include: {
          batch: {
            include: { medicine: true },
          },
        },
      },
    },
  },
  items: {
    include: {
      batch: {
        include: {
          medicine: true,
        },
      },
    },
  },
  statusHistory: {
    orderBy: {
      createdAt: "asc" as const,
    },
  },
  resolution: true,
};

// ======================================================
// GET RETURNS FOR BUYER OR SELLER
// ======================================================

export const getReturnsByCompany = async (companyId: string) => {
  return prisma.returnRequest.findMany({
    where: {
      OR: [{ buyerCompanyId: companyId }, { sellerCompanyId: companyId }],
    },
    include: returnDetails,
    orderBy: {
      createdAt: "desc",
    },
  });
};

// ======================================================
// GET SINGLE RETURN
// ======================================================

export const getReturnById = async (returnId: string, companyId: string) => {
  const returnRequest = await prisma.returnRequest.findFirst({
    where: {
      id: returnId,
      OR: [{ buyerCompanyId: companyId }, { sellerCompanyId: companyId }],
    },
    include: returnDetails,
  });

  if (!returnRequest) {
    throw new Error("Return request not found");
  }

  return returnRequest;
};

// ======================================================
// CREATE RETURN REQUEST - BUYER
// ======================================================

export const createReturnRequest = async (
  companyId: string,
  userId: string,
  data: CreateReturnInput,
) => {
  return runSerializableTransaction(async (tx) => {
    if (!data.dispatchId || !data.sourceWarehouseId) {
      throw new Error("Dispatch and source warehouse are required");
    }

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new Error("At least one return item is required");
    }

    const dispatch = await tx.dispatch.findFirst({
      where: {
        id: data.dispatchId,
        status: "DELIVERED",
        purchaseOrder: {
          is: {
            buyerCompanyId: companyId,
          },
        },
      },
      include: {
        purchaseOrder: true,
        items: true,
        returns: {
          where: {
            status: {
              notIn: ["CANCELLED", "REJECTED"],
            },
          },
          include: {
            items: true,
          },
        },
      },
    });

    if (!dispatch) {
      throw new Error("Delivered dispatch not found for this buyer");
    }

    if (data.sourceWarehouseId !== dispatch.destinationWarehouseId) {
  throw new Error(
    "Return must originate from the warehouse that received the original dispatch",
  );
}

    const sourceWarehouse = await tx.warehouse.findFirst({
      where: {
        id: data.sourceWarehouseId,
        companyId,
      },
    });

    if (!sourceWarehouse) {
      throw new Error(
        "Selected source warehouse does not belong to your company",
      );
    }

    const requestedByBatch = new Map<string, number>();
    for (const item of data.items) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) throw new Error("Return quantity must be a positive whole number");
      requestedByBatch.set(item.batchId, (requestedByBatch.get(item.batchId) ?? 0) + item.quantity);
    }

    const deliveredDispatches = await tx.dispatch.findMany({
      where: { purchaseOrderId: dispatch.purchaseOrderId, status: "DELIVERED" },
      include: { items: true },
    });
    const relatedReturns = await tx.returnRequest.findMany({
      where: { dispatch: { purchaseOrderId: dispatch.purchaseOrderId }, status: { not: "REJECTED" } },
      include: { items: true },
    });
    for (const [batchId, requestedQuantity] of requestedByBatch) {
      const deliveredQuantity = deliveredDispatches.reduce((sum, row) =>
        sum + row.items.filter((entry) => entry.batchId === batchId).reduce((v, entry) => v + entry.quantity, 0), 0);
      const deliveredToSourceWarehouse = deliveredDispatches
        .filter((row) => row.destinationWarehouseId === sourceWarehouse.id)
        .reduce((sum, row) => sum + row.items.filter((entry) => entry.batchId === batchId)
          .reduce((v, entry) => v + entry.quantity, 0), 0);

      const reservedQuantity = relatedReturns.reduce((sum, row) =>
        sum + row.items.filter((entry) => entry.batchId === batchId).reduce((v, entry) => {
          if (row.status === "CANCELLED") return v + entry.pickedUpQuantity;
          if (row.status === "REQUESTED") return v + entry.quantity;
          if (row.status === "APPROVED") return v + Math.max(0, entry.approvedQuantity - entry.cancelledQuantity);
          return v + entry.pickedUpQuantity;
        }, 0), 0);
      const reservedAtSourceWarehouse = relatedReturns
        .filter((row) => row.sourceWarehouseId === sourceWarehouse.id)
        .reduce((sum, row) => sum + row.items.filter((entry) => entry.batchId === batchId)
          .reduce((v, entry) => {
            if (row.status === "CANCELLED") return v + entry.pickedUpQuantity;
            if (row.status === "REQUESTED") return v + entry.quantity;
            if (row.status === "APPROVED") return v + Math.max(0, entry.approvedQuantity - entry.cancelledQuantity);
            return v + entry.pickedUpQuantity;
          }, 0), 0);

      const availableAcrossPurchaseOrder = Math.max(0, deliveredQuantity - reservedQuantity);
      const availableAtSourceWarehouse = Math.max(0, deliveredToSourceWarehouse - reservedAtSourceWarehouse);
      const available = Math.min(availableAcrossPurchaseOrder, availableAtSourceWarehouse);
      if (requestedQuantity > available) throw new Error(
        `Return quantity for batch ${batchId} exceeds the remaining delivered quantity. Available from selected warehouse: ${available}`);
    }

    const returnRequest = await tx.returnRequest.create({
      data: {
        returnNumber: `RET-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        dispatchId: dispatch.id,
        buyerCompanyId: dispatch.purchaseOrder.buyerCompanyId,
        sellerCompanyId: dispatch.purchaseOrder.sellerCompanyId,
        sourceWarehouseId: sourceWarehouse.id,
        notes: data.notes,
        status: "REQUESTED",
        items: {
          create: data.items.map((item) => ({
            batchId: item.batchId,
            quantity: item.quantity,
            reason: item.reason,
            description: item.description,
          })),
        },
        statusHistory: {
          create: {
            previousStatus: null,
            newStatus: "REQUESTED",
            changedBy: userId,
            remarks: data.notes ?? "Return request created",
          },
        },
      },
      include: returnDetails,
    });

    await tx.notification.create({ data: { senderCompanyId: dispatch.purchaseOrder.buyerCompanyId, recipientCompanyId: dispatch.purchaseOrder.sellerCompanyId, title: "New return request", message: `A return request ${returnRequest.returnNumber} was submitted for your purchase order.`, type: "RETURN_REQUEST" } });
    return returnRequest;
  });
};

// ======================================================
// REVIEW RETURN - SELLER
// ======================================================

export const reviewReturnRequest = async (
  returnId: string,
  companyId: string,
  userId: string,
  data: ReviewReturnInput,
) => {
  return runSerializableTransaction(async (tx) => {
    const returnRequest = await tx.returnRequest.findFirst({
      where: {
        id: returnId,
        sellerCompanyId: companyId,
      },
      include: {
        items: true,
      },
    });

    if (!returnRequest) {
      throw new Error("Return request not found for this seller");
    }

    if (returnRequest.status !== "REQUESTED") {
      throw new Error("Only requested returns can be reviewed");
    }

    if (!Array.isArray(data.items) || data.items.length !== returnRequest.items.length) {
      throw new Error("Seller must review every item in the return request");
    }

    const submittedIds = new Set<string>();

    for (const reviewItem of data.items) {
      if (submittedIds.has(reviewItem.returnItemId)) {
        throw new Error("Duplicate return item in review");
      }

      submittedIds.add(reviewItem.returnItemId);

      const existingItem = returnRequest.items.find(
        (item) => item.id === reviewItem.returnItemId,
      );

      if (!existingItem) {
        throw new Error("Return item does not belong to this request");
      }

      if (reviewItem.approvedQuantity !== 0 && reviewItem.approvedQuantity !== existingItem.quantity) {
        throw new Error("Each return item must be fully accepted or fully rejected. Partial approval is not allowed.");
      }

      if (reviewItem.approvedQuantity > 0 && !reviewItem.pickupDeadline) {
        throw new Error("Pickup deadline is required for every accepted item");
      }
      if (reviewItem.approvedQuantity > 0 && Number.isNaN(Date.parse(reviewItem.pickupDeadline!))) {
        throw new Error("Invalid pickup deadline");
      }
    }

    let approvedCount = 0;

    for (const reviewItem of data.items) {
      if (reviewItem.approvedQuantity > 0) {
        approvedCount++;
      }

      await tx.returnItem.update({
        where: {
          id: reviewItem.returnItemId,
        },
        data: {
          approvedQuantity: reviewItem.approvedQuantity,
          pickupDeadline:
            reviewItem.approvedQuantity > 0 && reviewItem.pickupDeadline
              ? new Date(reviewItem.pickupDeadline)
              : null,
          notes: reviewItem.notes ?? null,
        },
      });
    }

    const newStatus = approvedCount > 0 ? "APPROVED" : "REJECTED";

    await tx.returnRequest.update({
      where: {
        id: returnId,
      },
      data: {
        status: newStatus,
        approvedAt: newStatus === "APPROVED" ? new Date() : null,
        rejectedAt: newStatus === "REJECTED" ? new Date() : null,
      },
    });

    await tx.returnStatusHistory.create({
      data: {
        returnRequestId: returnId,
        previousStatus: "REQUESTED",
        newStatus,
        changedBy: userId,
        remarks: data.remarks ?? "Seller reviewed the return request",
      },
    });

    await tx.notification.create({ data: { senderCompanyId: companyId, recipientCompanyId: returnRequest.buyerCompanyId, title: `Return ${newStatus.toLowerCase()}`, message: `The seller reviewed return ${returnRequest.returnNumber}: ${newStatus.toLowerCase()}.`, type: "RETURN_REVIEW" } });
    return tx.returnRequest.findUnique({ where: { id: returnId }, include: returnDetails });
  });
};

// ======================================================
// CONFIRM PICKUP - BUYER
// ======================================================

export const confirmReturnPickup = async (
  returnId: string,
  companyId: string,
  userId: string,
  items: {
    returnItemId: string;
    pickedUpQuantity: number;
  }[],
) => {
  return runSerializableTransaction(async (tx) => {
    const returnRequest = await tx.returnRequest.findFirst({
      where: {
        id: returnId,
        buyerCompanyId: companyId,
      },
      include: {
        items: true,
      },
    });

    if (!returnRequest) {
      throw new Error("Return request not found for this buyer");
    }

    if (returnRequest.status !== "APPROVED") {
      throw new Error("Pickup is allowed only while the return is approved");
    }

    if (!returnRequest.sourceWarehouseId) {
      throw new Error("Return source warehouse is missing");
    }

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("Pickup item details are required");
    }

    let totalPickedUp = 0;
    const submittedPickupIds = new Set<string>();

    for (const pickupItem of items) {
      if (submittedPickupIds.has(pickupItem.returnItemId)) {
        throw new Error("Duplicate return item in pickup");
      }
      submittedPickupIds.add(pickupItem.returnItemId);
      const item = returnRequest.items.find(
        (entry) => entry.id === pickupItem.returnItemId,
      );

      if (!item) {
        throw new Error("Return item does not belong to this request");
      }

      if (
        !Number.isInteger(pickupItem.pickedUpQuantity) ||
        pickupItem.pickedUpQuantity <= 0 ||
        pickupItem.pickedUpQuantity >
          item.approvedQuantity - item.pickedUpQuantity - item.cancelledQuantity
      ) {
        throw new Error(`Invalid pickup quantity for return item ${item.id}`);
      }

      const inventory = await tx.inventory.findUnique({
        where: {
          warehouseId_batchId: {
            warehouseId: returnRequest.sourceWarehouseId,
            batchId: item.batchId,
          },
        },
      });

      if (!inventory || inventory.quantity < pickupItem.pickedUpQuantity) {
        throw new Error(
          `Insufficient buyer inventory for batch ${item.batchId}`,
        );
      }

      const stockUpdate = await tx.inventory.updateMany({
        where: {
          id: inventory.id,
          quantity: { gte: pickupItem.pickedUpQuantity },
        },
        data: {
          quantity: { decrement: pickupItem.pickedUpQuantity },
        },
      });

      if (stockUpdate.count !== 1) {
        throw new Error(`Insufficient buyer inventory for batch ${item.batchId}`);
      }

      await tx.inventoryTransaction.create({
        data: {
          inventoryId: inventory.id,
          type: "RETURN",
          quantity: pickupItem.pickedUpQuantity,
          referenceId: returnId,
          notes: `Buyer inventory deducted for return ${returnRequest.returnNumber}`,
        },
      });

      await tx.returnItem.update({
        where: { id: item.id },
        data: {
          pickedUpQuantity: {
            increment: pickupItem.pickedUpQuantity,
          },
          pickedUpAt: new Date(),
        },
      });

      totalPickedUp += pickupItem.pickedUpQuantity;
    }

    if (totalPickedUp <= 0) {
      throw new Error("No return items were picked up");
    }

    const updatedItems = await tx.returnItem.findMany({
      where: { returnRequestId: returnId },
    });
    const pickupCompleted = updatedItems.every(
      (item) => item.pickedUpQuantity + item.cancelledQuantity >= item.approvedQuantity,
    );

    if (pickupCompleted) {
      await tx.returnRequest.update({
        where: { id: returnId },
        data: {
          status: "IN_TRANSIT",
          pickupConfirmedAt: new Date(),
          dispatchedAt: new Date(),
        },
      });

      await tx.returnStatusHistory.create({
        data: {
          returnRequestId: returnId,
          previousStatus: "APPROVED",
          newStatus: "IN_TRANSIT",
          changedBy: userId,
          remarks: "All approved return quantities have been picked up",
        },
      });
    }

    await tx.notification.create({ data: { senderCompanyId: companyId, recipientCompanyId: returnRequest.sellerCompanyId, title: "Return pickup confirmed", message: `Buyer confirmed pickup quantities for return ${returnRequest.returnNumber}.`, type: "RETURN_PICKUP" } });
    return tx.returnRequest.findUnique({ where: { id: returnId }, include: returnDetails });
  });
};

// ======================================================
// RECEIVE RETURN - SELLER
// ======================================================

export const receiveReturn = async (
  returnId: string,
  companyId: string,
  userId: string,
  data: ReceiveReturnInput,
) => {
  return runSerializableTransaction(async (tx) => {
    const returnRequest = await tx.returnRequest.findFirst({
      where: {
        id: returnId,
        sellerCompanyId: companyId,
      },
      include: {
        items: true,
      },
    });

    if (!returnRequest) {
      throw new Error("Return request not found for this seller");
    }

    if (returnRequest.status !== "IN_TRANSIT") {
      throw new Error("Only in-transit returns can be received");
    }

    const destinationWarehouse = await tx.warehouse.findFirst({
      where: {
        id: data.destinationWarehouseId,
        companyId,
      },
    });

    if (!destinationWarehouse) {
      throw new Error(
        "Selected destination warehouse does not belong to your company",
      );
    }

    if (returnRequest.destinationWarehouseId && returnRequest.destinationWarehouseId !== destinationWarehouse.id) {
      throw new Error("All partial receiving for one return must use the same destination warehouse");
    }

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new Error("Received item details are required");
    }

    const submittedReceiveIds = new Set<string>();

    for (const receivedItem of data.items) {
      if (submittedReceiveIds.has(receivedItem.returnItemId)) {
        throw new Error("Duplicate return item in receiving");
      }
      submittedReceiveIds.add(receivedItem.returnItemId);

      const item = returnRequest.items.find(
        (entry) => entry.id === receivedItem.returnItemId,
      );

      if (!item) {
        throw new Error("Return item does not belong to this request");
      }

      const remaining = item.pickedUpQuantity - item.receivedQuantity;

      if (
        !Number.isInteger(receivedItem.receivedQuantity) ||
        receivedItem.receivedQuantity <= 0 ||
        receivedItem.receivedQuantity > remaining
      ) {
        throw new Error(
          `Received quantity cannot exceed the remaining picked-up quantity for ${item.id}`,
        );
      }

      const inventory = await tx.inventory.upsert({
        where: {
          warehouseId_batchId: {
            warehouseId: destinationWarehouse.id,
            batchId: item.batchId,
          },
        },
        create: {
          warehouseId: destinationWarehouse.id,
          batchId: item.batchId,
          quantity: 0,
          quarantineQuantity: receivedItem.receivedQuantity,
        },
        update: {
          quarantineQuantity: {
            increment: receivedItem.receivedQuantity,
          },
        },
      });

      await tx.inventoryTransaction.create({
        data: {
          inventoryId: inventory.id,
          type: "RETURN",
          quantity: receivedItem.receivedQuantity,
          referenceId: returnId,
          notes: `Returned goods received into quarantine: ${returnRequest.returnNumber}`,
        },
      });

      await tx.returnItem.update({
        where: { id: item.id },
        data: {
          receivedQuantity: {
            increment: receivedItem.receivedQuantity,
          },
        },
      });
    }

    const updatedItems = await tx.returnItem.findMany({
      where: { returnRequestId: returnId },
    });
    const receivingCompleted = updatedItems.every(
      (item) => item.receivedQuantity >= item.pickedUpQuantity,
    );
    const inspectionCompleted = receivingCompleted && updatedItems.every(
      (item) => item.inspectedQuantity >= item.receivedQuantity,
    );
    const nextStatus = inspectionCompleted ? "INSPECTED" : "RECEIVED";

    if (receivingCompleted) {
      await tx.returnRequest.update({
        where: { id: returnId },
        data: {
          status: nextStatus,
          destinationWarehouseId: destinationWarehouse.id,
          receivedAt: new Date(),
          ...(inspectionCompleted ? { inspectedAt: new Date() } : {}),
        },
      });
      await tx.returnStatusHistory.create({
        data: {
          returnRequestId: returnId,
          previousStatus: "IN_TRANSIT",
          newStatus: nextStatus,
          changedBy: userId,
          remarks: data.remarks ?? (inspectionCompleted
            ? "All picked-up medicines received and inspected"
            : "All picked-up medicines have been received"),
        },
      });
    } else {
      await tx.returnRequest.update({
        where: { id: returnId },
        data: { destinationWarehouseId: destinationWarehouse.id },
      });
    }

    await tx.notification.create({ data: { senderCompanyId: companyId, recipientCompanyId: returnRequest.buyerCompanyId, title: "Returned medicines received", message: `Seller received returned medicines for ${returnRequest.returnNumber}.`, type: "RETURN_RECEIVED" } });
    return tx.returnRequest.findUnique({ where: { id: returnId }, include: returnDetails });
  });
};

// ======================================================
// INSPECT RETURN - SELLER
// ======================================================

export const inspectReturn = async (
  returnId: string,
  companyId: string,
  userId: string,
  data: InspectReturnInput,
) => {
  return runSerializableTransaction(async (tx) => {
    const returnRequest = await tx.returnRequest.findFirst({
      where: {
        id: returnId,
        sellerCompanyId: companyId,
      },
      include: {
        items: true,
      },
    });

    if (!returnRequest) {
      throw new Error("Return request not found for this seller");
    }

    if (returnRequest.status !== "RECEIVED" && returnRequest.status !== "IN_TRANSIT") {
      throw new Error("Only received return quantities can be inspected");
    }

    if (!returnRequest.destinationWarehouseId) {
      throw new Error("Return destination warehouse is missing");
    }

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new Error("Inspection item details are required");
    }

    const submittedInspectionIds = new Set<string>();

    for (const inspection of data.items) {
      if (submittedInspectionIds.has(inspection.returnItemId)) {
        throw new Error("Duplicate return item in inspection");
      }
      submittedInspectionIds.add(inspection.returnItemId);

      const item = returnRequest.items.find(
        (entry) => entry.id === inspection.returnItemId,
      );

      if (!item) {
        throw new Error("Return item does not belong to this request");
      }

      const quantities = [inspection.acceptedQuantity, inspection.defectiveQuantity, inspection.expiredQuantity, inspection.quarantinedQuantity];
      if (quantities.some((quantity) => !Number.isInteger(quantity) || quantity < 0)) throw new Error("Inspection quantities must be non-negative whole numbers");
      const total = quantities.reduce((sum, quantity) => sum + quantity, 0);
      const remaining = item.receivedQuantity - item.inspectedQuantity;
      if (total <= 0 || total > remaining) throw new Error(`Inspection quantity must be positive and cannot exceed uninspected received quantity (${remaining}) for item ${item.id}`);

      const inventory = await tx.inventory.findUnique({
        where: { warehouseId_batchId: { warehouseId: returnRequest.destinationWarehouseId!, batchId: item.batchId } },
      });
      const quarantineRelease = inspection.acceptedQuantity + inspection.defectiveQuantity;
      if (!inventory || inventory.quarantineQuantity < quarantineRelease) throw new Error(`Quarantine inventory is inconsistent for batch ${item.batchId}`);

      await tx.inventory.update({
        where: { id: inventory.id },
        data: {
          quantity: { increment: inspection.acceptedQuantity },
          quarantineQuantity: { decrement: quarantineRelease },
          defectiveQuantity: { increment: inspection.defectiveQuantity },
        },
      });
      const inspectedAfter = item.inspectedQuantity + total;
      await tx.returnItem.update({
        where: { id: item.id },
        data: {
          inspectedQuantity: { increment: total },
          acceptedQuantity: { increment: inspection.acceptedQuantity },
          defectiveQuantity: { increment: inspection.defectiveQuantity },
          expiredQuantity: { increment: inspection.expiredQuantity },
          quarantinedQuantity: { increment: inspection.quarantinedQuantity },
          inspectionStatus: inspectedAfter >= item.receivedQuantity ? "INSPECTED" : "PENDING",
          notes: inspection.notes ?? item.notes,
        },
      });
      if (inspection.acceptedQuantity > 0) await tx.inventoryTransaction.create({
        data: { inventoryId: inventory.id, type: "RETURN", quantity: inspection.acceptedQuantity, referenceId: returnId,
          notes: `Accepted return quantity added to sellable stock: ${returnRequest.returnNumber}` },
      });
      if (inspection.defectiveQuantity > 0) await tx.inventoryTransaction.create({
        data: { inventoryId: inventory.id, type: "DAMAGE", quantity: inspection.defectiveQuantity, referenceId: returnId,
          notes: `Defective returned medicines: ${returnRequest.returnNumber}` },
      });
    }

    const updatedItems = await tx.returnItem.findMany({ where: { returnRequestId: returnId } });
    const allReceived = updatedItems.every((item) => item.receivedQuantity >= item.pickedUpQuantity);
    const allInspected = updatedItems.every((item) => item.inspectedQuantity >= item.receivedQuantity);
    if (allReceived && allInspected) {
      await tx.returnRequest.update({ where: { id: returnId }, data: { status: "INSPECTED", inspectedAt: new Date() } });
      await tx.returnStatusHistory.create({
        data: { returnRequestId: returnId, previousStatus: returnRequest.status, newStatus: "INSPECTED",
          changedBy: userId, remarks: data.remarks ?? "All received return quantities have been inspected" },
      });
    } else if (allReceived && returnRequest.status === "IN_TRANSIT") {
      await tx.returnRequest.update({ where: { id: returnId }, data: { status: "RECEIVED", receivedAt: new Date() } });
      await tx.returnStatusHistory.create({
        data: { returnRequestId: returnId, previousStatus: "IN_TRANSIT", newStatus: "RECEIVED",
          changedBy: userId, remarks: data.remarks ?? "All picked-up medicines received; inspection is in progress" },
      });
    }

    await tx.notification.create({ data: { senderCompanyId: companyId, recipientCompanyId: returnRequest.buyerCompanyId, title: "Return inspection updated", message: `Inspection progress was updated for return ${returnRequest.returnNumber}.`, type: "RETURN_INSPECTION" } });
    return tx.returnRequest.findUnique({ where: { id: returnId }, include: returnDetails });
  });
};

// ======================================================
// RESOLVE RETURN - SELLER
// ======================================================

export const resolveReturn = async (
  returnId: string,
  companyId: string,
  userId: string,
  data: {
    type: "REFUND" | "CREDIT_NOTE";
    amount?: number;
    referenceNumber?: string;
    notes?: string;
  },
) => {
  return runSerializableTransaction(async (tx) => {
    const returnRequest = await tx.returnRequest.findFirst({
      where: {
        id: returnId,
        sellerCompanyId: companyId,
      },
    });

    if (!returnRequest) {
      throw new Error("Return request not found for this seller");
    }

    if (returnRequest.status !== "INSPECTED") {
      throw new Error("Only fully inspected returns can be resolved");
    }

    if (data.type !== "REFUND" && data.type !== "CREDIT_NOTE") {
      throw new Error("Return resolution must be either REFUND or CREDIT_NOTE. New medicine requests must use a new Purchase Order.");
    }

    const existingResolution = await tx.returnResolution.findUnique({
      where: { returnRequestId: returnId },
    });
    if (existingResolution) {
      throw new Error("A resolution has already been recorded for this return");
    }

    if (
      data.amount !== undefined &&
      (!Number.isFinite(data.amount) || data.amount < 0)
    ) {
      throw new Error("Resolution amount must be zero or greater");
    }

    if (data.amount !== undefined) {
      const returnWithOrder = await tx.returnRequest.findUnique({
        where: { id: returnId },
        include: {
          items: { include: { batch: true } },
          dispatch: { include: { purchaseOrder: { include: { items: true } } } },
        },
      });

      if (!returnWithOrder) {
        throw new Error("Return request not found");
      }

      let maximumAmount = 0;
      for (const item of returnWithOrder.items) {
        if (item.acceptedQuantity <= 0) continue;
        const orderItem = returnWithOrder.dispatch.purchaseOrder.items.find(
          (entry) =>
            entry.batchId === item.batchId ||
            (entry.medicineId && entry.medicineId === item.batch.medicineId),
        );
        if (!orderItem) {
          throw new Error("Cannot validate resolution amount because the original item price is missing");
        }
        maximumAmount += item.acceptedQuantity * Number(orderItem.unitPrice);
      }

      if (data.amount > maximumAmount) {
        throw new Error(
          `Resolution amount cannot exceed the accepted returned goods value (${maximumAmount.toFixed(2)})`,
        );
      }
    }

    await tx.returnResolution.create({
      data: {
        returnRequestId: returnId,
        type: data.type,
        amount: data.amount,
        referenceNumber: data.referenceNumber,
        notes: data.notes,
        processedAt: new Date(),
      },
    });

    await tx.returnRequest.update({
      where: { id: returnId },
      data: {
        status: "RESOLVED",
        resolutionType: data.type,
        resolutionNotes: data.notes,
      },
    });

    await tx.returnStatusHistory.create({
      data: {
        returnRequestId: returnId,
        previousStatus: "INSPECTED",
        newStatus: "RESOLVED",
        changedBy: userId,
        remarks: data.notes ?? `Return resolved using ${data.type}`,
      },
    });

    await tx.notification.create({ data: { senderCompanyId: companyId, recipientCompanyId: returnRequest.buyerCompanyId, title: "Return resolution saved", message: `Seller recorded a ${data.type.toLowerCase()} resolution for return ${returnRequest.returnNumber}.`, type: "RETURN_RESOLUTION" } });
    return tx.returnRequest.findUnique({ where: { id: returnId }, include: returnDetails });
  });
};

// ======================================================
// COMPLETE RETURN - SELLER
// ======================================================

export const completeReturn = async (
  returnId: string,
  companyId: string,
  userId: string,
) => {
  return runSerializableTransaction(async (tx) => {
    const returnRequest = await tx.returnRequest.findFirst({
      where: {
        id: returnId,
        sellerCompanyId: companyId,
      },
    });

    if (!returnRequest) {
      throw new Error("Return request not found for this seller");
    }

    if (returnRequest.status !== "RESOLVED") {
      throw new Error("Only resolved returns can be completed");
    }

    await tx.returnRequest.update({
      where: { id: returnId },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
      },
    });

    await tx.returnStatusHistory.create({
      data: {
        returnRequestId: returnId,
        previousStatus: "RESOLVED",
        newStatus: "COMPLETED",
        changedBy: userId,
        remarks: "Return process completed",
      },
    });

    await tx.notification.create({ data: { senderCompanyId: companyId, recipientCompanyId: returnRequest.buyerCompanyId, title: "Return completed", message: `Return ${returnRequest.returnNumber} has been marked completed.`, type: "RETURN_COMPLETED" } });
    return tx.returnRequest.findUnique({ where: { id: returnId }, include: returnDetails });
  });
};

// ======================================================
// CANCEL RETURN - BUYER
// ======================================================

export const cancelReturn = async (
  returnId: string,
  companyId: string,
  userId: string,
  remarks?: string,
) => {
  return runSerializableTransaction(async (tx) => {
    const returnRequest = await tx.returnRequest.findFirst({
      where: { id: returnId, buyerCompanyId: companyId }, include: { items: true },
    });
    if (!returnRequest) throw new Error("Return request not found for this buyer");
    if (returnRequest.status !== "REQUESTED" && returnRequest.status !== "APPROVED") {
      throw new Error("Only requested or approved returns can cancel their unpicked quantities");
    }
    let pickedUpTotal = 0;
    for (const item of returnRequest.items) {
      const cancellable = returnRequest.status === "REQUESTED"
        ? item.quantity
        : Math.max(0, item.approvedQuantity - item.pickedUpQuantity - item.cancelledQuantity);
      if (cancellable > 0) await tx.returnItem.update({
        where: { id: item.id }, data: { cancelledQuantity: { increment: cancellable } },
      });
      pickedUpTotal += item.pickedUpQuantity;
    }
    const updatedItems = await tx.returnItem.findMany({ where: { returnRequestId: returnId } });
    const nonePicked = updatedItems.every((item) => item.pickedUpQuantity === 0);
    const pickupSettled = updatedItems.every((item) =>
      item.pickedUpQuantity + item.cancelledQuantity >= item.approvedQuantity);
    const newStatus = nonePicked ? "CANCELLED" : pickupSettled ? "IN_TRANSIT" : "APPROVED";
    if (newStatus !== returnRequest.status) {
      await tx.returnRequest.update({
        where: { id: returnId },
        data: { status: newStatus, ...(newStatus === "IN_TRANSIT" ? { pickupConfirmedAt: new Date(), dispatchedAt: new Date() } : {}) },
      });
    }

    await tx.returnStatusHistory.create({
      data: {
        returnRequestId: returnId,
        previousStatus: returnRequest.status,
        newStatus,
        changedBy: userId,
        remarks: remarks ?? (pickedUpTotal > 0
          ? "Unpicked quantities cancelled; picked-up quantities remain active"
          : "Buyer cancelled the return request"),
      },
    });

    await tx.notification.create({
      data: {
        senderCompanyId: companyId,
        recipientCompanyId: returnRequest.sellerCompanyId,
        title: newStatus === "CANCELLED" ? "Return request cancelled" : "Return quantity updated",
        message: newStatus === "CANCELLED"
          ? `Buyer cancelled return ${returnRequest.returnNumber}.`
          : `Buyer cancelled the unpicked balance of return ${returnRequest.returnNumber}. Picked-up quantities remain active.`,
        type: "RETURN_CANCELLATION",
      },
    });

    return tx.returnRequest.findUnique({ where: { id: returnId }, include: returnDetails });
  });
};
