
import prisma from "../config/prisma";

/* =========================================================
   GET ELIGIBLE SUPPLY CHAIN PARTNERS
========================================================= */

export const getSupplyChainPartners = async (
  companyId: string
) => {
  const currentCompany = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      id: true,
      companyType: true,
    },
  });

  if (!currentCompany) {
    throw new Error("Company not found");
  }

  let eligibleSupplierTypes: string[] = [];

  switch (currentCompany.companyType) {
    case "RETAILER":
      eligibleSupplierTypes = ["WHOLESALER"];
      break;

    case "WHOLESALER":
      eligibleSupplierTypes = ["PHARMA"];
      break;

    case "PHARMA":
      // Pharma can select another active Pharma supplier.
      // A dedicated upstream supplier relationship can
      // replace this rule when that relationship is defined.
      eligibleSupplierTypes = ["PHARMA"];
      break;

    default:
      eligibleSupplierTypes = [];
  }

  if (eligibleSupplierTypes.length === 0) {
    return [];
  }

  return prisma.company.findMany({
    where: {
      id: {
        not: companyId,
      },
      companyType: {
        in: eligibleSupplierTypes as any,
      },
      status: "ACTIVE",
      isVerified: true,
    },
    select: {
      id: true,
      companyName: true,
      companyType: true,
      city: true,
      state: true,
    },
    orderBy: {
      companyName: "asc",
    },
  });
};

/* =========================================================
   GET SUPPLIER CATALOG
========================================================= */

export const getSupplierCatalog = async (
  companyId: string,
  supplierCompanyId: string
) => {
  const eligibleSuppliers = await getSupplyChainPartners(companyId);

  const supplier = eligibleSuppliers.find(
    (company) => company.id === supplierCompanyId
  );

  if (!supplier) {
    throw new Error("This company is not an eligible supplier");
  }

  const medicines = await prisma.medicine.findMany({
    where: {
      companyId: supplierCompanyId,
      isActive: true,
    },
    select: {
      id: true,
      medicineName: true,
      genericName: true,
      strength: true,
      dosageForm: true,
      description: true,
      category: {
        select: {
          id: true,
          name: true,
        },
      },
      batches: {
        select: {
          id: true,
          batchNumber: true,
          manufacturingDate: true,
          expiryDate: true,
          mrp: true,
        },
        orderBy: {
          expiryDate: "asc",
        },
      },
    },
    orderBy: {
      medicineName: "asc",
    },
  });

  return {
    company: supplier,
    medicines,
  };
};
