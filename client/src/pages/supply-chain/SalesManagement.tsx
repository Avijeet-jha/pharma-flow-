
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  FileText,
  Clock,
  CheckCircle2,
  Truck,
  Package,
  Building2,
  X,
  Loader2,
  AlertCircle,
  Receipt,
  ShoppingCart,
  Eye,
} from "lucide-react";

import {
  getPurchaseOrders,
  type PurchaseOrder,
} from "../../services/purchaseOrder.service";

/* =========================================================
   TYPES
========================================================= */

type SaleItem = {
  id: string;
  quantity: number;
  unitPrice: number;
  totalPrice?: number;
  batch?: {
    batchNumber?: string;
    medicine?: {
      medicineName?: string;
      strength?: string;
      dosageForm?: string;
    };
  };
};

type DirectSale = {
  id: string;
  invoiceNumber: string;
  totalAmount: number;
  status: string;
  createdAt: string;
  notes?: string;
  warehouse?: {
    name?: string;
    warehouseName?: string;
  };
  items?: SaleItem[];
};

type ApiResponse<T> = {
  success?: boolean;
  message?: string;
  data?: T;
};

type SelectedRecord =
  | { type: "DIRECT"; record: DirectSale }
  | { type: "ORDER"; record: PurchaseOrder };

/* =========================================================
   HELPERS
========================================================= */

const API_BASE_URL = "http://localhost:5000/api";

function getCompanyId() {
  try {
    const user =
      JSON.parse(localStorage.getItem("user") || "null") ||
      JSON.parse(sessionStorage.getItem("user") || "null");

    return user?.companyId || "";
  } catch {
    return "";
  }
}

function getUserRole() {
  try {
    const user =
      JSON.parse(localStorage.getItem("user") || "null") ||
      JSON.parse(sessionStorage.getItem("user") || "null");

    return user?.role || "";
  } catch {
    return "";
  }
}

async function getDirectSales(): Promise<DirectSale[]> {
  const token =
    localStorage.getItem("token") ||
    sessionStorage.getItem("token") ||
    "";

  if (!token) {
    throw new Error("Authentication required. Please log in again.");
  }

  const response = await fetch(`${API_BASE_URL}/sales`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  let result: ApiResponse<DirectSale[]>;

  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid sales response.");
  }

  if (!response.ok || result.success === false) {
    throw new Error(result.message || "Failed to fetch sales.");
  }

  return Array.isArray(result.data) ? result.data : [];
}

function formatDate(date?: string) {
  if (!date) return "-";

  return new Date(date).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(date?: string) {
  if (!date) return "-";

  return new Date(date).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatCurrency(amount?: number) {
  if (amount === undefined || amount === null) return "₹0";

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

function getStatusClass(status?: string) {
  switch (status?.toUpperCase()) {
    case "PENDING":
      return "bg-amber-50 text-amber-700 border-amber-200";

    case "APPROVED":
      return "bg-blue-50 text-blue-700 border-blue-200";

    case "DISPATCHED":
      return "bg-purple-50 text-purple-700 border-purple-200";

    case "DELIVERED":
    case "COMPLETED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";

    case "CANCELLED":
    case "REJECTED":
      return "bg-red-50 text-red-700 border-red-200";

    default:
      return "bg-slate-50 text-slate-700 border-slate-200";
  }
}

/* =========================================================
   MAIN COMPONENT
========================================================= */

export default function SalesManagement() {
  const userRole = getUserRole();
  const companyId = getCompanyId();

  const isPharma = userRole === "PHARMA";
  const isWholesaler = userRole === "WHOLESALER";

  const roleLabel = isPharma
    ? "Pharma Sales Center"
    : isWholesaler
    ? "Wholesale Sales Center"
    : "Retail Sales Center";

  /* =========================================================
     SALES DATA
  ========================================================= */

  const [directSales, setDirectSales] = useState<DirectSale[]>([]);
  const [salesOrders, setSalesOrders] = useState<PurchaseOrder[]>([]);

  const [loadingSales, setLoadingSales] = useState(false);
  const [loadError, setLoadError] = useState("");

  /* =========================================================
     FILTERS
  ========================================================= */

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");

  /* =========================================================
     DETAILS MODAL
  ========================================================= */

  const [selectedRecord, setSelectedRecord] =
    useState<SelectedRecord | null>(null);

  /* =========================================================
     FETCH SALES
  ========================================================= */

  const fetchSales = useCallback(async () => {
    try {
      setLoadingSales(true);
      setLoadError("");

      const [salesResult, purchaseOrdersResult] =
        await Promise.allSettled([
          getDirectSales(),
          getPurchaseOrders(),
        ]);

      if (salesResult.status === "fulfilled") {
        setDirectSales(salesResult.value);
      } else {
        setDirectSales([]);
        throw salesResult.reason;
      }

      if (purchaseOrdersResult.status === "fulfilled") {
        const sellerOrders = purchaseOrdersResult.value.filter(
          (order) => order.sellerCompanyId === companyId
        );

        setSalesOrders(sellerOrders);
      } else {
        setSalesOrders([]);
        throw purchaseOrdersResult.reason;
      }
    } catch (error) {
      console.error("Failed to fetch sales:", error);

      setLoadError(
        error instanceof Error
          ? error.message
          : "Failed to load sales history."
      );
    } finally {
      setLoadingSales(false);
    }
  }, [companyId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchSales();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [fetchSales]);

  /* =========================================================
     COMBINED SALES HISTORY
  ========================================================= */

  const combined: SelectedRecord[] = useMemo(
    () => [
      ...directSales.map(
        (record): SelectedRecord => ({ type: "DIRECT", record })
      ),
      ...salesOrders.map(
        (record): SelectedRecord => ({ type: "ORDER", record })
      ),
    ],
    [directSales, salesOrders]
  );

  const filteredRecords = useMemo(
    () =>
      combined.filter((item) => {
        const search = searchTerm.toLowerCase().trim();

        const recordNumber =
          item.type === "DIRECT"
            ? item.record.invoiceNumber
            : item.record.orderNumber || "";

        const counterparty =
          item.type === "ORDER"
            ? item.record.buyerCompany?.companyName || ""
            : "Direct Sale";

        const matchesSearch =
          !search ||
          recordNumber.toLowerCase().includes(search) ||
          counterparty.toLowerCase().includes(search);

        const matchesStatus =
          statusFilter === "ALL" ||
          item.record.status?.toUpperCase() === statusFilter;

        const matchesSource =
          sourceFilter === "ALL" ||
          item.type === sourceFilter;

        return matchesSearch && matchesStatus && matchesSource;
      }),
    [combined, searchTerm, statusFilter, sourceFilter]
  );
  /* =========================================================
     KPI STATISTICS
  ========================================================= */

  // Direct sales are completed sales from the /sales endpoint.
  const directSalesRevenue = directSales.reduce(
    (total, sale) => total + Number(sale.totalAmount || 0),
    0
  );

  const pendingOrders = salesOrders.filter(
    (order) => order.status === "PENDING"
  ).length;

  const approvedOrders = salesOrders.filter(
    (order) => order.status === "APPROVED"
  ).length;

  const dispatchedOrders = salesOrders.filter(
    (order) => order.status === "DISPATCHED"
  ).length;

  const totalSalesRecords =
    directSales.length + salesOrders.length;

  /* =========================================================
     DETAILS HELPERS
  ========================================================= */

  const getItemCount = (item: SelectedRecord) => {
    if (item.type === "DIRECT") {
      return item.record.items?.length || 0;
    }

    return item.record.items?.length || 0;
  };

  const getTotalQuantity = (item: SelectedRecord) => {
    if (item.type === "DIRECT") {
      return (
        item.record.items?.reduce(
          (total, saleItem) => total + Number(saleItem.quantity || 0),
          0
        ) || 0
      );
    }

    return (
      item.record.items?.reduce(
        (total, orderItem) =>
          total + Number(orderItem.quantity || orderItem.requestedQuantity || 0),
        0
      ) || 0
    );
  };

  const activeRecord = selectedRecord;

  /* =========================================================
     RENDER
  ========================================================= */

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-7xl">

        {/* =====================================================
            HEADER
        ===================================================== */}

        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900">
                Sales
              </h1>

              <span
                className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${
                  isPharma
                    ? "bg-purple-100 text-purple-700"
                    : isWholesaler
                    ? "bg-blue-100 text-blue-700"
                    : "bg-emerald-100 text-emerald-700"
                }`}
              >
                {roleLabel}
              </span>
            </div>

            <p className="mt-1 text-sm text-slate-500">
              Monitor your sales performance, outgoing orders and completed transactions.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void fetchSales()}
            disabled={loadingSales}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
          >
            {loadingSales ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <Receipt size={17} />
            )}
            Refresh Sales
          </button>
        </div>

        {/* =====================================================
            KPI CARDS
        ===================================================== */}

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">

          {/* Total Direct Sales Revenue */}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div className="rounded-xl bg-blue-50 p-3 text-blue-600">
                <ShoppingCart size={20} />
              </div>
            </div>

            <p className="text-sm text-slate-500">
              Direct Sales Revenue
            </p>

            <h2 className="mt-1 text-2xl font-bold text-slate-900">
              {formatCurrency(directSalesRevenue)}
            </h2>

            <p className="mt-1 text-xs text-slate-400">
              Completed direct sales
            </p>
          </div>

          {/* Pending Orders */}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div className="rounded-xl bg-amber-50 p-3 text-amber-600">
                <Clock size={20} />
              </div>
            </div>

            <p className="text-sm text-slate-500">
              Pending Orders
            </p>

            <h2 className="mt-1 text-2xl font-bold text-slate-900">
              {pendingOrders}
            </h2>

            <p className="mt-1 text-xs text-slate-400">
              Awaiting your review
            </p>
          </div>

          {/* Approved Orders */}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div className="rounded-xl bg-blue-50 p-3 text-blue-600">
                <CheckCircle2 size={20} />
              </div>
            </div>

            <p className="text-sm text-slate-500">
              Approved Orders
            </p>

            <h2 className="mt-1 text-2xl font-bold text-slate-900">
              {approvedOrders}
            </h2>

            <p className="mt-1 text-xs text-slate-400">
              Confirmed sales orders
            </p>
          </div>

          {/* Dispatched Orders */}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div className="rounded-xl bg-emerald-50 p-3 text-emerald-600">
                <Truck size={20} />
              </div>
            </div>

            <p className="text-sm text-slate-500">
              Dispatched Orders
            </p>

            <h2 className="mt-1 text-2xl font-bold text-slate-900">
              {dispatchedOrders}
            </h2>

            <p className="mt-1 text-xs text-slate-400">
              Orders sent to buyers
            </p>
          </div>
        </div>

        {/* =====================================================
            LOAD ERROR
        ===================================================== */}

        {loadError && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">Unable to load complete sales data</p>
              <p className="mt-1">{loadError}</p>
            </div>
          </div>
        )}

        {/* =====================================================
            FILTERS
        ===================================================== */}

        <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row">

            <div className="relative flex-1">
              <Search
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by invoice, order number or buyer..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm outline-none transition focus:border-blue-500 focus:bg-white"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-blue-500"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="DISPATCHED">Dispatched</option>
              <option value="DELIVERED">Delivered</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="REJECTED">Rejected</option>
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-blue-500"
            >
              <option value="ALL">All Sales Types</option>
              <option value="ORDER">Supply Chain Orders</option>
              <option value="DIRECT">Direct Sales</option>
            </select>
          </div>
        </div>

        {/* =====================================================
            SALES HISTORY
        ===================================================== */}

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

          <div className="flex flex-col gap-2 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold text-slate-900">
                Sales History
              </h2>

              <p className="mt-0.5 text-xs text-slate-500">
                Direct sales and supply-chain orders received by your company
              </p>
            </div>

            <span className="text-xs font-semibold text-slate-500">
              Showing {filteredRecords.length} of {totalSalesRecords} records
            </span>
          </div>

          {loadingSales ? (
            <div className="flex min-h-[300px] items-center justify-center">
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 size={18} className="animate-spin text-blue-600" />
                Loading sales history...
              </div>
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center px-6 text-center">
              <div className="mb-4 rounded-full bg-slate-100 p-4 text-slate-400">
                <Package size={28} />
              </div>

              <h3 className="font-semibold text-slate-800">
                No sales records found
              </h3>

              <p className="mt-1 max-w-md text-sm text-slate-500">
                Your completed direct sales and incoming customer purchase orders will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px]">

                <thead className="bg-slate-50">
                  <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-4">Invoice / Order #</th>
                    <th className="px-6 py-4">Buyer / Customer</th>
                    <th className="px-6 py-4">Sales Type</th>
                    <th className="px-6 py-4">Items / Qty</th>
                    <th className="px-6 py-4">Amount</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4 text-right">Action</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredRecords.map((item) => {
                    const isDirect = item.type === "DIRECT";

                    const recordNumber = isDirect
                      ? item.record.invoiceNumber
                      : item.record.orderNumber || `#${item.record.id.slice(0, 8)}`;

                    const counterparty = isDirect
                      ? "Direct Customer"
                      : item.record.buyerCompany?.companyName || "Buyer";

                    const itemCount = getItemCount(item);
                    const totalQuantity = getTotalQuantity(item);

                    const amount = Number(item.record.totalAmount || 0);

                    return (
                      <tr
                        key={`${item.type}-${item.record.id}`}
                        className="border-b border-slate-100 transition last:border-0 hover:bg-slate-50/75"
                      >

                        {/* Invoice / Order */}

                        <td className="px-6 py-4">
                          <div className="font-bold text-slate-800">
                            {recordNumber || "-"}
                          </div>

                          <div className="mt-0.5 text-xs text-slate-400">
                            {formatDate(item.record.createdAt)}
                          </div>
                        </td>

                        {/* Buyer */}

                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
                              <Building2 size={16} />
                            </div>

                            <div>
                              <span className="text-sm font-semibold text-slate-800">
                                {counterparty}
                              </span>

                              <div className="text-xs text-slate-400">
                                {isDirect ? "Direct Sale" : "Supply Chain Buyer"}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Sales Type */}

                        <td className="px-6 py-4">
                          {isDirect ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                              <ShoppingCart size={13} />
                              Direct Sale
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                              <Receipt size={13} />
                              Supply Chain
                            </span>
                          )}
                        </td>

                        {/* Items / Quantity */}

                        <td className="px-6 py-4">
                          <div className="text-sm font-medium text-slate-800">
                            {itemCount} medicine item(s)
                          </div>

                          <div className="text-xs text-slate-500">
                            Total Qty: {totalQuantity}
                          </div>
                        </td>

                        {/* Amount */}

                        <td className="px-6 py-4">
                          <div className="text-sm font-bold text-slate-900">
                            {formatCurrency(amount)}
                          </div>
                        </td>

                        {/* Status */}

                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${getStatusClass(
                              item.record.status
                            )}`}
                          >
                            {item.record.status || "UNKNOWN"}
                          </span>
                        </td>

                        {/* Action */}

                        <td className="px-6 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedRecord(item)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            <Eye size={14} />
                            Details
                          </button>
                        </td>

                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* =======================================================
          SALES DETAILS MODAL
      ======================================================= */}

      {activeRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">

          <div className="w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">

            {/* Modal Header */}

            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-blue-100 p-2.5 text-blue-700">
                  <FileText size={22} />
                </div>

                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Sales Details
                  </h2>

                  <p className="text-xs text-slate-500">
                    {activeRecord.type === "DIRECT"
                      ? "Direct sales transaction"
                      : "Supply-chain sales order"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Content */}

            <div className="max-h-[70vh] space-y-6 overflow-y-auto p-6">

              {/* Basic Information */}

              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">

                <div>
                  <span className="text-xs text-slate-500">
                    {activeRecord.type === "DIRECT"
                      ? "Invoice Number"
                      : "Order Number"}
                  </span>

                  <p className="mt-1 font-bold text-slate-800">
                    {activeRecord.type === "DIRECT"
                      ? activeRecord.record.invoiceNumber
                      : activeRecord.record.orderNumber || "-"}
                  </p>
                </div>

                <div>
                  <span className="text-xs text-slate-500">
                    Transaction Date
                  </span>

                  <p className="mt-1 font-semibold text-slate-800">
                    {formatDateTime(activeRecord.record.createdAt)}
                  </p>
                </div>

                <div>
                  <span className="text-xs text-slate-500">
                    Transaction Type
                  </span>

                  <p className="mt-1 font-semibold text-slate-800">
                    {activeRecord.type === "DIRECT"
                      ? "Direct Sale"
                      : "Supply Chain Sale"}
                  </p>
                </div>

                <div>
                  <span className="text-xs text-slate-500">
                    Status
                  </span>

                  <div className="mt-1">
                    <span
                      className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${getStatusClass(
                        activeRecord.record.status
                      )}`}
                    >
                      {activeRecord.record.status || "UNKNOWN"}
                    </span>
                  </div>
                </div>

                {activeRecord.type === "ORDER" && (
                  <div className="sm:col-span-2">
                    <span className="text-xs text-slate-500">
                      Buyer
                    </span>

                    <p className="mt-1 font-semibold text-slate-800">
                      {activeRecord.record.buyerCompany?.companyName || "-"}
                    </p>
                  </div>
                )}

                {activeRecord.type === "DIRECT" && (
                  <div className="sm:col-span-2">
                    <span className="text-xs text-slate-500">
                      Warehouse
                    </span>

                    <p className="mt-1 font-semibold text-slate-800">
                      {activeRecord.record.warehouse?.warehouseName ||
                        activeRecord.record.warehouse?.name ||
                        "-"}
                    </p>
                  </div>
                )}
              </div>

              {/* Medicine Items */}

              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900">
                    Medicine Items
                  </h3>

                  <span className="text-xs font-semibold text-slate-500">
                    {getItemCount(activeRecord)} item(s)
                  </span>
                </div>

                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">

                    <thead className="bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Medicine</th>
                        <th className="px-4 py-3">Quantity</th>
                        <th className="px-4 py-3">Unit Price</th>
                        <th className="px-4 py-3 text-right">Total</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">

                      {activeRecord.type === "DIRECT" &&
                        activeRecord.record.items?.map((item) => (
                          <tr key={item.id}>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-800">
                                {item.batch?.medicine?.medicineName || "Medicine"}
                              </p>

                              <p className="mt-0.5 text-slate-400">
                                Batch: {item.batch?.batchNumber || "-"}
                              </p>
                            </td>

                            <td className="px-4 py-3 font-semibold text-slate-700">
                              {item.quantity}
                            </td>

                            <td className="px-4 py-3 text-slate-700">
                              {formatCurrency(item.unitPrice)}
                            </td>

                            <td className="px-4 py-3 text-right font-bold text-slate-800">
                              {formatCurrency(
                                item.totalPrice ??
                                  Number(item.quantity) * Number(item.unitPrice)
                              )}
                            </td>
                          </tr>
                        ))}

                      {activeRecord.type === "ORDER" &&
                        activeRecord.record.items?.map((item) => (
                          <tr key={item.id}>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-800">
                                {item.medicine?.medicineName || "Custom Medicine"}
                              </p>

                              <p className="mt-0.5 text-slate-400">
                                {item.medicine?.strength || ""}
                              </p>
                            </td>

                            <td className="px-4 py-3 font-semibold text-slate-700">
                              {item.quantity || item.requestedQuantity || 0}
                            </td>

                            <td className="px-4 py-3 text-slate-700">
                              {formatCurrency(item.unitPrice)}
                            </td>

                            <td className="px-4 py-3 text-right font-bold text-slate-800">
                              {formatCurrency(
                                item.totalPrice ??
                                  Number(item.quantity || item.requestedQuantity || 0) *
                                    Number(item.unitPrice || 0)
                              )}
                            </td>
                          </tr>
                        ))}

                      {getItemCount(activeRecord) === 0 && (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-8 text-center text-slate-500"
                          >
                            No medicine items found.
                          </td>
                        </tr>
                      )}

                    </tbody>
                  </table>
                </div>
              </div>

              {/* Total Amount */}

              <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50 p-4">
                <span className="text-sm font-semibold text-blue-800">
                  Total Transaction Amount
                </span>

                <span className="text-xl font-bold text-blue-900">
                  {formatCurrency(activeRecord.record.totalAmount)}
                </span>
              </div>

              {/* Notes */}

              {activeRecord.type === "DIRECT" &&
                activeRecord.record.notes && (
                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-slate-800">
                      Notes
                    </h3>

                    <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                      {activeRecord.record.notes}
                    </p>
                  </div>
                )}

              {activeRecord.type === "ORDER" &&
                activeRecord.record.notes && (
                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-slate-800">
                      Notes
                    </h3>

                    <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                      {activeRecord.record.notes}
                    </p>
                  </div>
                )}
            </div>

            {/* Modal Footer */}

            <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-6 py-4">
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
