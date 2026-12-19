import prisma from "../config/prisma";

export const getAvailableStockForMedicine = async (
  companyId: string,
  medicineId: string,
): Promise<number> => {
  const result = await prisma.inventory.aggregate({
    where: {
      batch: { medicineId },
      warehouse: { companyId },
    },
    _sum: { quantity: true },
  });

  return result._sum.quantity ?? 0;
};

// =========================================================
// GET INVENTORY BY COMPANY
// =========================================================

export const getInventoryByCompany = async (companyId: string) => {
  return prisma.inventory.findMany({
    where: { warehouse: { companyId } },
    include: {
      warehouse: true,
      batch: {
        include: {
          medicine: {
            include: { category: true },
          },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });
};

// =========================================================
// GET INVENTORY BY ID
// =========================================================

export const getInventoryById = async (
  inventoryId: string,
  companyId: string
) => {
  return prisma.inventory.findFirst({
    where: {
      id: inventoryId,
      warehouse: { companyId },
    },
    include: {
      warehouse: true,
      batch: {
        include: {
          medicine: {
            include: { category: true },
          },
        },
      },
      transactions: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  });
};

// =========================================================
// MANUAL STOCK ADDITION
// Validates company ownership and records the movement atomically.
// =========================================================

export const createInventory = async (data: {
  companyId: string;
  warehouseId: string;
  batchId: string;
  quantity: number;
}) => {
  return prisma.$transaction(async (tx) => {
    const warehouse = await tx.warehouse.findFirst({
      where: {
        id: data.warehouseId,
        companyId: data.companyId,
      },
      select: { id: true },
    });

    if (!warehouse) {
      throw new Error("Selected warehouse does not belong to your company");
    }

    const batch = await tx.medicineBatch.findFirst({
      where: {
        id: data.batchId,
        medicine: { companyId: data.companyId },
      },
      select: { id: true },
    });

    if (!batch) {
      throw new Error("Selected medicine batch does not belong to your company");
    }

    const inventory = await tx.inventory.upsert({
      where: {
        warehouseId_batchId: {
          warehouseId: data.warehouseId,
          batchId: data.batchId,
        },
      },
      update: {
        quantity: { increment: data.quantity },
      },
      create: {
        warehouseId: data.warehouseId,
        batchId: data.batchId,
        quantity: data.quantity,
      },
      include: {
        warehouse: true,
        batch: {
          include: { medicine: true },
        },
      },
    });

    await tx.inventoryTransaction.create({
      data: {
        inventoryId: inventory.id,
        type: "ADJUSTMENT",
        quantity: data.quantity,
        notes: "Manual stock addition",
      },
    });

    return inventory;
  });
};

// =========================================================
// ADJUST INVENTORY (ADJUSTMENT OR DAMAGE)
// =========================================================

export const adjustInventory = async (data: {
  inventoryId: string;
  companyId: string;
  quantity: number;
  type: "ADJUSTMENT" | "DAMAGE";
  notes?: string;
}) => {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.inventory.findFirst({
      where: {
        id: data.inventoryId,
        warehouse: { companyId: data.companyId },
      },
    });

    if (!existing) {
      throw new Error("Inventory item not found for this company");
    }

    let newQuantity: number;
    let transactionQuantity: number;

    if (data.type === "DAMAGE") {
      if (data.quantity <= 0) {
        throw new Error("Damage quantity must be greater than zero");
      }
      if (data.quantity > existing.quantity) {
        throw new Error("Damage quantity cannot exceed current inventory");
      }
      newQuantity = existing.quantity - data.quantity;
      transactionQuantity = data.quantity;
    } else {
      // ADJUSTMENT quantity represents the corrected target stock.
      newQuantity = data.quantity;
      transactionQuantity = Math.abs(data.quantity - existing.quantity);
    }

    if (transactionQuantity === 0) {
      return tx.inventory.findUnique({
        where: { id: existing.id },
        include: {
          warehouse: true,
          batch: { include: { medicine: true } },
        },
      });
    }

    const updated = await tx.inventory.update({
      where: { id: existing.id },
      data: { quantity: newQuantity },
      include: {
        warehouse: true,
        batch: { include: { medicine: true } },
      },
    });

    await tx.inventoryTransaction.create({
      data: {
        inventoryId: existing.id,
        type: data.type,
        quantity: transactionQuantity,
        notes: data.notes?.trim() || `${data.type} adjustment applied`,
      },
    });

    return updated;
  });
};

// =========================================================
// GET LOW STOCK INVENTORY
// =========================================================

export const getLowStockInventory = async (companyId: string) => {
  return prisma.inventory.findMany({
    where: {
      warehouse: { companyId },
      quantity: { lte: 50 },
    },
    include: {
      warehouse: true,
      batch: {
        include: {
          medicine: {
            include: { category: true },
          },
        },
      },
    },
    orderBy: { quantity: "asc" },
  });
};
