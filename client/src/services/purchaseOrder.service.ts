
/* =========================================================
   PURCHASE ORDER API SERVICE
========================================================= */

export type Supplier = {
  id: string;
  companyName: string;
  companyType?: string;
  city?: string;
  state?: string;
};

export type Medicine = {
  id: string;
  medicineName: string;
  genericName?: string;
  strength?: string;
  dosageForm?: string;
  manufacturer?: string;
  availableQuantity?: number;
};

export type BatchOption = {
  id: string;
  batchNumber: string;
  manufacturingDate: string;
  expiryDate: string;
  mrp: number;
  quantity: number;
};

export type PurchaseOrderItem = {
  id: string;
  medicineId: string | null;
  requestedMedicineName?: string;
  batchId?: string;
  requestedQuantity: number;
  quantity: number;
  unitPrice: number;
  totalPrice?: number;
  medicine?: {
    id?: string;
    medicineName: string;
    strength?: string;
    dosageForm?: string;
  };
  batch?: {
    id: string;
    batchNumber: string;
    expiryDate: string;
    mrp: number;
  };
};

export type PurchaseOrder = {
  id: string;
  orderNumber?: string;
  status?: string;
  totalAmount?: number;
  expectedDate?: string;
  createdAt?: string;
  notes?: string;
  buyerCompanyId?: string;
  sellerCompanyId?: string;

  sellerCompany?: {
    id?: string;
    companyName: string;
    state?: string;
    address?: string;
    city?: string;
    pincode?: string;
    phone?: string;
    email?: string;
    gstNumber?: string;
  };

  buyerCompany?: {
    id?: string;
    companyName: string;
    state?: string;
    address?: string;
    city?: string;
    pincode?: string;
    phone?: string;
    email?: string;
    gstNumber?: string;
  };

  items?: PurchaseOrderItem[];

  invoice?: {
    id: string;
    invoiceNumber: string;
    status: string;
    totalAmount: number;
  };

  dispatches?: {
    id: string;
    status: string;
  }[];
};

export type AvailabilityItem = {
  medicineId: string;
  medicineName: string;
  requestedQuantity: number;
  availableQuantity: number;
  minimumRequiredQuantity: number;
  eligible: boolean;
};

export type AvailabilityData = {
  purchaseOrderId: string;
  orderNumber: string;
  status: string;
  buyerCompany: string;
  sellerCompany: string;
  items: AvailabilityItem[];
};

export type ConfirmItemPayload = {
  purchaseOrderItemId: string;
  batchId: string;
  approvedQuantity: number;
  unitPrice: number;
  discountPercent: number;
  gstPercent: number;
};

export type ConfirmOrderPayload = {
  items: ConfirmItemPayload[];
};

export type CreatePurchaseOrderPayload = {
  sellerCompanyId: string;
  expectedDate?: string;
  notes?: string;
  items: {
    medicineId: string | null;
    medicineName: string;
    quantity: number;
  }[];
};

type ApiEnvelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
  medicines?: T;
};

const API_BASE_URL = "http://localhost:5000/api";

function getToken(): string {
  return (
    localStorage.getItem("token") ||
    sessionStorage.getItem("token") ||
    ""
  );
}

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiEnvelope<T>> {
  const token = getToken();

  if (!token) {
    throw new Error("Authentication required");
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body
        ? { "Content-Type": "application/json" }
        : {}),
    },
  });

  let result: ApiEnvelope<T>;

  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid response");
  }

  if (!response.ok || result?.success === false) {
    throw new Error(
      result?.message || `Request failed (${response.status})`
    );
  }

  return result;
}

/* GET PURCHASE ORDERS */

export async function getPurchaseOrders(): Promise<PurchaseOrder[]> {
  const result = await apiRequest<PurchaseOrder[]>(
    "/purchase-orders"
  );

  return Array.isArray(result.data) ? result.data : [];
}

/* CREATE PURCHASE ORDER DIRECTLY */

export async function createPurchaseOrder(
  payload: CreatePurchaseOrderPayload
): Promise<PurchaseOrder> {
  const result = await apiRequest<PurchaseOrder>(
    "/purchase-orders",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );

  if (!result.data) {
    throw new Error("Purchase order was not returned by the server");
  }

  return result.data;
}

/* CHECK STOCK AVAILABILITY */

export async function checkPurchaseOrderAvailability(
  orderId: string
): Promise<AvailabilityData> {
  const result = await apiRequest<AvailabilityData>(
    `/purchase-orders/${encodeURIComponent(orderId)}/availability`
  );

  if (!result.data) {
    throw new Error("Availability details were not returned");
  }

  return result.data;
}

/* GET MEDICINE BATCHES */

export async function getMedicineBatches(
  medicineId: string
): Promise<BatchOption[]> {
  const result = await apiRequest<BatchOption[]>(
    `/medicine-batches/medicine/${encodeURIComponent(medicineId)}`
  );

  return Array.isArray(result.data) ? result.data : [];
}

/* CONFIRM PURCHASE ORDER */

export async function confirmPurchaseOrder(
  orderId: string,
  payload: ConfirmOrderPayload
): Promise<void> {
  await apiRequest<unknown>(
    `/purchase-orders/${encodeURIComponent(orderId)}/confirm`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

/* PAYMENT REMINDER */

export async function sendPurchaseOrderPaymentReminder(
  orderId: string
): Promise<void> {
  await apiRequest<unknown>(
    `/purchase-orders/${encodeURIComponent(orderId)}/payment-reminder`,
    {
      method: "POST",
    }
  );
}

/* GET SUPPLIERS */

export async function getPurchaseOrderSuppliers(): Promise<Supplier[]> {
  const result = await apiRequest<Supplier[]>(
    "/supply-chain/partners"
  );

  return Array.isArray(result.data) ? result.data : [];
}

/* GET SUPPLIER MEDICINE CATALOG */

export async function getSupplierMedicineCatalog(
  supplierId: string
): Promise<Medicine[]> {
  const result = await apiRequest<{
    company?: Supplier;
    medicines?: Medicine[];
  }>(
    `/supply-chain/partners/${encodeURIComponent(supplierId)}/catalog`
  );

  return Array.isArray(result.data?.medicines)
    ? result.data.medicines
    : [];
}


/* =========================================================
   LEGACY PURCHASE REQUEST COMPATIBILITY
   Maps the existing frontend form to direct PO creation.
========================================================= */

export async function createPurchaseRequest(payload: {
  sellerCompanyId: string;
  preferredDeliveryDate?: string;
  requirement?: string;
  items: {
    medicineId: string;
    requestedQuantity: number;
  }[];
}) {
  const result = await apiRequest<PurchaseOrder>(
    "/purchase-orders",
    {
      method: "POST",
      body: JSON.stringify({
        sellerCompanyId: payload.sellerCompanyId,

        expectedDate: payload.preferredDeliveryDate || undefined,

        notes: payload.requirement || undefined,

        items: payload.items.map((item) => ({
          medicineId: item.medicineId,
          quantity: Number(item.requestedQuantity),
        })),
      }),
    }
  );

  return result;
}
