/* =========================================================
   RETURN MANAGEMENT API SERVICE
========================================================= */

export type ReturnReason =
  | "WRONG_QUANTITY_OR_MEDICINE"
  | "DAMAGED_OR_DEFECTIVE"
  | "EXPIRED_MEDICINE"
  | "OTHER";

export type ReturnStatus =
  | "REQUESTED"
  | "APPROVED"
  | "REJECTED"
  | "IN_TRANSIT"
  | "RECEIVED"
  | "INSPECTED"
  | "RESOLVED"
  | "COMPLETED"
  | "CANCELLED";

export type ReturnItem = {
  id: string;
  dispatchId: string;
  batchId: string;
  quantity: number;
  reason: ReturnReason;
  description?: string | null;
  approvedQuantity: number;
  pickupDeadline?: string | null;
  pickedUpQuantity: number;
  cancelledQuantity: number;
  receivedQuantity: number;
  inspectedQuantity: number;
  acceptedQuantity: number;
  defectiveQuantity: number;
  expiredQuantity: number;
  quarantinedQuantity: number;
  inspectionStatus?: string;
  notes?: string | null;
  dispatch?: {
    id: string;
    deliveredAt?: string | null;
    purchaseOrder?: { id: string; orderNumber?: string };
    items?: { id: string; batchId: string; quantity: number }[];
  };
  batch?: {
    id: string;
    batchNumber?: string;
    medicine?: {
      id?: string;
      medicineName?: string;
      strength?: string;
      dosageForm?: string;
    };
  };
};

export type ReturnRequest = {
  id: string;
  returnNumber: string;
  dispatchId: string;
  buyerCompanyId: string;
  sellerCompanyId: string;
  status: ReturnStatus;
  notes?: string | null;
  sourceWarehouseId?: string | null;
  destinationWarehouseId?: string | null;
  createdAt: string;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  pickupConfirmedAt?: string | null;
  receivedAt?: string | null;
  inspectedAt?: string | null;
  completedAt?: string | null;
  resolutionType?: "REFUND" | "CREDIT_NOTE" | null;
  resolutionNotes?: string | null;
  buyerCompany?: { id: string; companyName: string };
  sellerCompany?: { id: string; companyName: string };
  sourceWarehouse?: { id: string; warehouseName: string };
  destinationWarehouse?: { id: string; warehouseName: string };
  dispatch?: {
    id: string;
    status: string;
    deliveredAt?: string | null;
    purchaseOrder?: { id: string; orderNumber?: string };
    items?: { id: string; batchId: string; quantity: number }[];
  };
  items: ReturnItem[];
  statusHistory?: {
    id: string;
    previousStatus?: string | null;
    newStatus: string;
    remarks?: string | null;
    createdAt: string;
  }[];
  resolution?: {
    type: "REFUND" | "CREDIT_NOTE";
    amount?: number | null;
    referenceNumber?: string | null;
    notes?: string | null;
    processedAt?: string | null;
  } | null;
};

export type ReturnDispatch = {
  id: string;
  status: string;
  deliveredAt?: string | null;
  destinationWarehouseId: string;
  destinationWarehouse?: { id: string; warehouseName: string };
  purchaseOrder?: {
    id: string;
    orderNumber?: string;
    buyerCompanyId: string;
    sellerCompanyId: string;
    buyerCompany?: { companyName: string };
    sellerCompany?: { companyName: string };
  };
  items: {
    id: string;
    batchId: string;
    quantity: number;
    batch?: {
      id: string;
      batchNumber?: string;
      medicine?: {
        medicineName?: string;
        strength?: string;
        dosageForm?: string;
      };
    };
  }[];
};

export type ReturnWarehouse = {
  id: string;
  warehouseName: string;
  city?: string;
};

type ApiEnvelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
};

const API_BASE_URL = "http://localhost:5000/api";

function getToken(): string {
  return localStorage.getItem("token") || sessionStorage.getItem("token") || "";
}

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  if (!token) throw new Error("Authentication required");

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  let result: ApiEnvelope<T>;
  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid response");
  }

  if (!response.ok || result.success === false) {
    throw new Error(result.message || `Request failed (${response.status})`);
  }
  return result.data as T;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export async function getReturns(): Promise<ReturnRequest[]> {
  const data = await apiRequest<ReturnRequest[]>("/returns");
  return Array.isArray(data) ? data : [];
}

export async function getReturnById(id: string): Promise<ReturnRequest> {
  return apiRequest<ReturnRequest>(`/returns/${encodeURIComponent(id)}`);
}

export async function getReturnDispatches(): Promise<ReturnDispatch[]> {
  const data = await apiRequest<ReturnDispatch[]>("/dispatches");
  return Array.isArray(data) ? data : [];
}

export async function getReturnWarehouses(): Promise<ReturnWarehouse[]> {
  const data = await apiRequest<ReturnWarehouse[]>("/warehouses");
  return Array.isArray(data) ? data : [];
}

export async function createReturn(payload: {
  dispatchId: string;
  sourceWarehouseId: string;
  notes?: string;
  items: { dispatchId: string; batchId: string; quantity: number; reason: ReturnReason; description?: string }[];
}): Promise<ReturnRequest> {
  return apiRequest<ReturnRequest>("/returns", json("POST", payload));
}

export async function reviewReturn(
  id: string,
  payload: {
    items: { returnItemId: string; approvedQuantity: number; pickupDeadline?: string; notes?: string }[];
    remarks?: string;
  }
): Promise<ReturnRequest> {
  return apiRequest<ReturnRequest>(`/returns/${encodeURIComponent(id)}/review`, json("PATCH", payload));
}

export async function confirmReturnPickup(
  id: string,
  items: { returnItemId: string; pickedUpQuantity: number }[]
): Promise<ReturnRequest> {
  return apiRequest<ReturnRequest>(`/returns/${encodeURIComponent(id)}/pickup`, json("PATCH", { items }));
}

export async function receiveReturn(
  id: string,
  payload: {
    destinationWarehouseId: string;
    items: { returnItemId: string; receivedQuantity: number }[];
    remarks?: string;
  }
): Promise<ReturnRequest> {
  return apiRequest<ReturnRequest>(`/returns/${encodeURIComponent(id)}/receive`, json("PATCH", payload));
}

export async function inspectReturn(
  id: string,
  payload: {
    items: {
      returnItemId: string;
      acceptedQuantity: number;
      defectiveQuantity: number;
      expiredQuantity: number;
      quarantinedQuantity: number;
      notes?: string;
    }[];
    remarks?: string;
  }
): Promise<ReturnRequest> {
  return apiRequest<ReturnRequest>(`/returns/${encodeURIComponent(id)}/inspect`, json("PATCH", payload));
}

export async function resolveReturn(
  id: string,
  payload: {
    type: "REFUND" | "CREDIT_NOTE";
    amount?: number;
    referenceNumber?: string;
    notes?: string;
  }
): Promise<ReturnRequest> {
  return apiRequest<ReturnRequest>(`/returns/${encodeURIComponent(id)}/resolve`, json("PATCH", payload));
}

export async function completeReturn(id: string): Promise<ReturnRequest> {
  return apiRequest<ReturnRequest>(`/returns/${encodeURIComponent(id)}/complete`, json("PATCH"));
}

export async function cancelReturn(id: string, remarks?: string): Promise<ReturnRequest> {
  return apiRequest<ReturnRequest>(`/returns/${encodeURIComponent(id)}/cancel`, json("PATCH", { remarks }));
}
