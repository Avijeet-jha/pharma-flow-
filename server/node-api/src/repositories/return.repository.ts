import prisma from "../config/prisma";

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
  return prisma.$transaction(async (tx) => {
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
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new Error("Return quantity must be a positive whole number");
      }

      requestedByBatch.set(
        item.batchId,
        (requestedByBatch.get(item.batchId) ?? 0) + item.quantity,
      );
    }

    for (const [batchId, requestedQuantity] of requestedByBatch) {
      const dispatchItem = dispatch.items.find(
        (item) => item.batchId === batchId,
      );

      if (!dispatchItem) {
        throw new Error(
          `Batch ${batchId} does not belong to this delivered dispatch`,
        );
      }

      const alreadyReturned = dispatch.returns.reduce(
        (total, returnRequest) => {
          const returnedForBatch = returnRequest.items
            .filter((item) => item.batchId === batchId)
            .reduce((sum, item) => sum + item.quantity, 0);

          return total + returnedForBatch;
        },
        0,
      );

      const remainingQuantity = dispatchItem.quantity - alreadyReturned;

      if (requestedQuantity > remainingQuantity) {
        throw new Error(
          `Return quantity exceeds remaining delivered quantity for batch ${batchId}. Available: ${remainingQuantity}`,
        );
      }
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

    return returnRequest;
  }, {
    isolationLevel: "Serializable",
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
  return prisma.$transaction(async (tx) => {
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

      if (
        !Number.isInteger(reviewItem.approvedQuantity) ||
        reviewItem.approvedQuantity < 0 ||
        reviewItem.approvedQuantity > existingItem.quantity
      ) {
        throw new Error(
          `Approved quantity must be between 0 and ${existingItem.quantity}`,
        );
      }

      if (
        reviewItem.approvedQuantity > 0 &&
        reviewItem.pickupDeadline &&
        Number.isNaN(Date.parse(reviewItem.pickupDeadline))
      ) {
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

    return tx.returnRequest.findUnique({
      where: { id: returnId },
      include: returnDetails,
    });
  }, {
    isolationLevel: "Serializable",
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
  return prisma.$transaction(async (tx) => {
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
          item.approvedQuantity - item.pickedUpQuantity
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
      (item) => item.pickedUpQuantity >= item.approvedQuantity,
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

    return tx.returnRequest.findUnique({
      where: { id: returnId },
      include: returnDetails,
    });
  }, {
    isolationLevel: "Serializable",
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
  return prisma.$transaction(async (tx) => {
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

    if (receivingCompleted) {
      await tx.returnRequest.update({
        where: { id: returnId },
        data: {
          status: "RECEIVED",
          destinationWarehouseId: destinationWarehouse.id,
          receivedAt: new Date(),
        },
      });

      await tx.returnStatusHistory.create({
        data: {
          returnRequestId: returnId,
          previousStatus: "IN_TRANSIT",
          newStatus: "RECEIVED",
          changedBy: userId,
          remarks: data.remarks ?? "All picked-up medicines have been received",
        },
      });
    } else {
      await tx.returnRequest.update({
        where: { id: returnId },
        data: { destinationWarehouseId: destinationWarehouse.id },
      });
    }

    return tx.returnRequest.findUnique({
      where: { id: returnId },
      include: returnDetails,
    });
  }, {
    isolationLevel: "Serializable",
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
  return prisma.$transaction(async (tx) => {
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

    if (returnRequest.status !== "RECEIVED") {
      throw new Error("Only received returns can be inspected");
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

      if (item.inspectionStatus === "INSPECTED") {
        throw new Error("This return item has already been inspected");
      }

      const quantities = [
        inspection.acceptedQuantity,
        inspection.defectiveQuantity,
        inspection.expiredQuantity,
        inspection.quarantinedQuantity,
      ];

      if (
        quantities.some(
          (quantity) => !Number.isInteger(quantity) || quantity < 0,
        )
      ) {
        throw new Error(
          "Inspection quantities must be non-negative whole numbers",
        );
      }

      const total = quantities.reduce((sum, quantity) => sum + quantity, 0);

      if (total !== item.receivedQuantity) {
        throw new Error(
          `Inspection quantities must total the received quantity (${item.receivedQuantity}) for item ${item.id}`,
        );
      }

      const inventory = await tx.inventory.findUnique({
        where: {
          warehouseId_batchId: {
            warehouseId: returnRequest.destinationWarehouseId,
            batchId: item.batchId,
          },
        },
      });

      if (
        !inventory ||
        inventory.quarantineQuantity <
          inspection.acceptedQuantity + inspection.defectiveQuantity
      ) {
        throw new Error(
          `Quarantine inventory is inconsistent for batch ${item.batchId}`,
        );
      }

      await tx.inventory.update({
        where: { id: inventory.id },
        data: {
          quantity: {
            increment: inspection.acceptedQuantity,
          },
          quarantineQuantity: {
            decrement:
              inspection.acceptedQuantity + inspection.defectiveQuantity,
          },
          defectiveQuantity: {
            increment: inspection.defectiveQuantity,
          },
        },
      });

      await tx.returnItem.update({
        where: { id: item.id },
        data: {
          acceptedQuantity: inspection.acceptedQuantity,
          defectiveQuantity: inspection.defectiveQuantity,
          expiredQuantity: inspection.expiredQuantity,
          quarantinedQuantity: inspection.quarantinedQuantity,
          inspectionStatus: "INSPECTED",
          notes: inspection.notes ?? null,
        },
      });

      if (inspection.acceptedQuantity > 0) {
        await tx.inventoryTransaction.create({
          data: {
            inventoryId: inventory.id,
            type: "RETURN",
            quantity: inspection.acceptedQuantity,
            referenceId: returnId,
            notes: `Accepted return quantity added to sellable stock: ${returnRequest.returnNumber}`,
          },
        });
      }

      if (inspection.defectiveQuantity > 0) {
        await tx.inventoryTransaction.create({
          data: {
            inventoryId: inventory.id,
            type: "DAMAGE",
            quantity: inspection.defectiveQuantity,
            referenceId: returnId,
            notes: `Defective returned medicines: ${returnRequest.returnNumber}`,
          },
        });
      }
    }

    const updatedItems = await tx.returnItem.findMany({
      where: { returnRequestId: returnId },
    });
    const inspectionCompleted = updatedItems.every(
      (item) =>
        item.receivedQuantity === 0 ||
        item.inspectionStatus === "INSPECTED",
    );

    if (inspectionCompleted) {
      await tx.returnRequest.update({
        where: { id: returnId },
        data: {
          status: "INSPECTED",
          inspectedAt: new Date(),
        },
      });

      await tx.returnStatusHistory.create({
        data: {
          returnRequestId: returnId,
          previousStatus: "RECEIVED",
          newStatus: "INSPECTED",
          changedBy: userId,
          remarks: data.remarks ?? "All received return items have been inspected",
        },
      });
    }

    return tx.returnRequest.findUnique({
      where: { id: returnId },
      include: returnDetails,
    });
  }, {
    isolationLevel: "Serializable",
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
    type: "REFUND" | "CREDIT_NOTE" | "REPLACEMENT";
    amount?: number;
    referenceNumber?: string;
    notes?: string;
  },
) => {
  return prisma.$transaction(async (tx) => {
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

    if (data.amount !== undefined && data.type !== "REPLACEMENT") {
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

    return tx.returnRequest.findUnique({
      where: { id: returnId },
      include: returnDetails,
    });
  }, {
    isolationLevel: "Serializable",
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
  return prisma.$transaction(async (tx) => {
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

    return tx.returnRequest.findUnique({
      where: { id: returnId },
      include: returnDetails,
    });
  }, {
    isolationLevel: "Serializable",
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
  return prisma.$transaction(async (tx) => {
    const returnRequest = await tx.returnRequest.findFirst({
      where: {
        id: returnId,
        buyerCompanyId: companyId,
      },
    });

    if (!returnRequest) {
      throw new Error("Return request not found for this buyer");
    }

    if (
      returnRequest.status !== "REQUESTED" &&
      returnRequest.status !== "APPROVED"
    ) {
      throw new Error(
        "A return can only be cancelled before pickup is confirmed",
      );
    }

    await tx.returnRequest.update({
      where: { id: returnId },
      data: {
        status: "CANCELLED",
      },
    });

    await tx.returnStatusHistory.create({
      data: {
        returnRequestId: returnId,
        previousStatus: returnRequest.status,
        newStatus: "CANCELLED",
        changedBy: userId,
        remarks: remarks ?? "Buyer cancelled the return request",
      },
    });

    return tx.returnRequest.findUnique({
      where: { id: returnId },
      include: returnDetails,
    });
  }, {
    isolationLevel: "Serializable",
  });
};
