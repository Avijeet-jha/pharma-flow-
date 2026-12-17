import { useEffect, useMemo, useState, useCallback, type ChangeEvent } from "react";
import { useNavigate } from "react-router-dom";
import * as XLSX from "xlsx";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
import {
  Search, Plus, X, ChevronLeft, ChevronRight, Package, Clock, CheckCircle2,
  Truck, FileText, Building2, AlertCircle, Loader2, Check, Send, ShieldCheck, Eye,
  AlertTriangle, Receipt,
} from "lucide-react";
import {
  getPurchaseOrders,
  checkPurchaseOrderAvailability,
  getMedicineBatches,
  confirmPurchaseOrder,
  sendPurchaseOrderPaymentReminder,
  getPurchaseOrderSuppliers,
  getSupplierMedicineCatalog,
  createPurchaseOrder,
  type Supplier,
  type Medicine,
  type BatchOption,
  type PurchaseOrder,
  type AvailabilityData,
} from "../../services/purchaseOrder.service";


type ConfirmItemInput = {
  purchaseOrderItemId: string;
  medicineId: string;
  medicineName: string;
  requestedQuantity: number;
  batchId: string;
  approvedQuantity: number;
  unitPrice: number;
  discountPercent: number;
  gstPercent: number;
};

type CreateOrderLine = {
  id: string;
  medicineId: string | null;
  medicineName: string;
  quantity: string;
};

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

function formatDate(date?: string) {
  if (!date) return "-";

  return new Date(date).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatCurrency(amount?: number) {
  if (amount === undefined || amount === null) return "₹0";

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function getStatusClass(status?: string) {
  switch (status) {
    case "PENDING":
      return "bg-amber-50 text-amber-700 border-amber-200";

    case "APPROVED":
      return "bg-blue-50 text-blue-700 border-blue-200";

    case "DISPATCHED":
      return "bg-purple-50 text-purple-700 border-purple-200";

    case "DELIVERED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";

    case "CANCELLED":
      return "bg-red-50 text-red-700 border-red-200";

    case "REJECTED":
      return "bg-red-50 text-red-700 border-red-200";

    default:
      return "bg-slate-50 text-slate-700 border-slate-200";
  }
}


export default function PurchaseOrderManagement() {
  const navigate = useNavigate();
  const userRole = getUserRole();
  const companyId = getCompanyId();
  const isPharma = userRole === "PHARMA";

  /* =========================================================
     PURCHASE ORDERS
  ========================================================= */

  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [directionFilter, setDirectionFilter] = useState(
    isPharma ? "INCOMING" : "OUTGOING"
  );

  const [selectedOrder, setSelectedOrder] = useState<PurchaseOrder | null>(null);

  /* Toast Notification */
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState<"success" | "error">("success");

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToastMessage(message);
    setToastType(type);
    window.setTimeout(() => setToastMessage(""), 3500);
  };

  /* =========================================================
     STOCK AVAILABILITY CHECK (1/3 Rule)
  ========================================================= */

  const [showAvailabilityModal, setShowAvailabilityModal] = useState(false);
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [availabilityData, setAvailabilityData] = useState<AvailabilityData | null>(null);

  /* =========================================================
     ORDER CONFIRMATION (Pharma)
  ========================================================= */

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmingOrder, setConfirmingOrder] = useState(false);
  const [orderToConfirm, setOrderToConfirm] = useState<PurchaseOrder | null>(null);
  const [confirmInputs, setConfirmInputs] = useState<ConfirmItemInput[]>([]);
  const [confirmStep, setConfirmStep] = useState<1 | 2 | 3>(1);
  const [medicineBatchesMap, setMedicineBatchesMap] = useState<Record<string, BatchOption[]>>({});
  const [loadingBatches, setLoadingBatches] = useState(false);

  /* =========================================================
     PAYMENT REMINDER
  ========================================================= */

  const [sendingReminderId, setSendingReminderId] = useState<string | null>(null);

  /* =========================================================
   CREATE PURCHASE ORDER
========================================================= */

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createStep, setCreateStep] = useState(1);

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loadingSuppliers, setLoadingSuppliers] = useState(false);

  const [selectedSupplier, setSelectedSupplier] =
    useState<Supplier | null>(null);

  const [supplierMedicines, setSupplierMedicines] =
    useState<Medicine[]>([]);

  const [loadingMedicines, setLoadingMedicines] = useState(false);

  const [orderLines, setOrderLines] =
    useState<CreateOrderLine[]>([]);

  const [manualMedicineId, setManualMedicineId] = useState("");
  const [manualQuantity, setManualQuantity] = useState("");

  const [requirement, setRequirement] = useState("");
  const [preferredDeliveryDate, setPreferredDeliveryDate] = useState("");

  const [submittingRequest, setSubmittingRequest] = useState(false);

  const [submitError, setSubmitError] = useState("");
  const [submitSuccess, setSubmitSuccess] = useState("");

  const [importMessage, setImportMessage] = useState("");
  const [importError, setImportError] = useState("");


  /* =========================================================
     FETCH PURCHASE ORDERS
  ========================================================= */

  const fetchPurchaseOrders = useCallback(async () => {
    try {
      setLoadingOrders(true);
      setPurchaseOrders(await getPurchaseOrders());
    } catch (error) {
      console.error("Failed to fetch purchase orders:", error);
      setPurchaseOrders([]);
      showToast(error instanceof Error ? error.message : "Failed to fetch purchase orders", "error");
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchPurchaseOrders();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [fetchPurchaseOrders]);

  const closeCreatePurchaseOrder = () => {
    if (submittingRequest) return;
    setShowCreateModal(false);
    setCreateStep(1);
    setSelectedSupplier(null);
    setSupplierMedicines([]);
    setOrderLines([]);
    setManualMedicineId("");
    setManualQuantity("");
    setRequirement("");
    setPreferredDeliveryDate("");
    setSubmitError("");
    setSubmitSuccess("");
    setImportMessage("");
    setImportError("");
  };

  const openCreatePurchaseOrder = async () => {
    setShowCreateModal(true);
    setCreateStep(1);
    setSelectedSupplier(null);
    setSupplierMedicines([]);
    setOrderLines([]);
    setSubmitError("");
    setSubmitSuccess("");
    setImportMessage("");
    setImportError("");

    try {
      setLoadingSuppliers(true);
      setSuppliers(await getPurchaseOrderSuppliers());
    } catch (error) {
      console.error("Failed to load suppliers:", error);
      setSuppliers([]);
      showToast(error instanceof Error ? error.message : "Failed to load suppliers", "error");
    } finally {
      setLoadingSuppliers(false);
    }
  };

  const handleSelectSupplier = async (supplier: Supplier) => {
    setSelectedSupplier(supplier);
    setSupplierMedicines([]);
    setOrderLines([]);
    setCreateStep(2);
    setSubmitError("");
    setSubmitSuccess("");

    try {
      setLoadingMedicines(true);
      setSupplierMedicines(await getSupplierMedicineCatalog(supplier.id));
    } catch (error) {
      console.error("Failed to load supplier medicines:", error);
      setSupplierMedicines([]);
      showToast(error instanceof Error ? error.message : "Failed to load supplier catalogue", "error");
    } finally {
      setLoadingMedicines(false);
    }
  };

  const addManualMedicine = () => {
    const medicine = supplierMedicines.find((item) => item.id === manualMedicineId);
    const quantity = Number(manualQuantity);

    if (!medicine) {
      setSubmitError("Please select a medicine.");
      return;
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setSubmitError("Please enter a valid whole-number quantity.");
      return;
    }

    setOrderLines((previous) => {
      const existing = previous.find((line) => line.medicineId === medicine.id);
      if (existing) {
        return previous.map((line) =>
          line.medicineId === medicine.id
            ? { ...line, quantity: String(Number(line.quantity) + quantity) }
            : line
        );
      }
      return [
        ...previous,
        {
          id: crypto.randomUUID(),
          medicineId: medicine.id,
          medicineName: medicine.medicineName,
          quantity: String(quantity),
        },
      ];
    });
    setManualMedicineId("");
    setManualQuantity("");
    setSubmitError("");
  };

  const updateOrderLine = (
    lineId: string,
    field: "medicineId" | "medicineName" | "quantity",
    value: string
  ) => {
    setOrderLines((previous) =>
      previous.map((line) => {
        if (line.id !== lineId) return line;

        if (field === "medicineName") {
          return { ...line, medicineName: value };
        }

        if (field === "medicineId") {
          const medicine = supplierMedicines.find(
            (item) => item.id === value
          );

          return {
            ...line,
            medicineId: value || null,
            medicineName: medicine?.medicineName || line.medicineName,
          };
        }

        return { ...line, quantity: value };
      })
    );
  };

  const removeOrderLine = (lineId: string) => {
    setOrderLines((previous) => previous.filter((line) => line.id !== lineId));
  };



  const handlePurchaseFileImport = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    setImportMessage("");
    setImportError("");

    const normalize = (value: unknown) =>
      String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[_\s-]+/g, "")
        .replace(/[^a-z0-9]/g, "");

    const medicineHeaders = [
      "medicinename",
      "productname",
      "itemname",
      "medicine",
      "product",
      "item",
      "name",
      "description",
      "drugname",
      "drug",
    ];

    const quantityHeaders = [
      "quantity",
      "requestedquantity",
      "orderquantity",
      "qty",
      "orderqty",
      "units",
      "noofunits",
      "numberofunits",
    ];

    const parsedRows: {
      medicineName: string;
      quantity: number;
      rowNumber: number;
    }[] = [];

    const errors: string[] = [];

    try {
      if (file.name.toLowerCase().endsWith(".pdf")) {
        // PDF TEXT EXTRACTION
        const pdf = await pdfjsLib.getDocument({
          data: new Uint8Array(await file.arrayBuffer()),
        }).promise;

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
          const page = await pdf.getPage(pageNumber);
          const content = await page.getTextContent();

          const lineGroups = new Map<
            number,
            { x: number; text: string }[]
          >();

          for (const item of content.items) {
            if (!("str" in item) || !item.str.trim()) continue;

            const y = Math.round(item.transform[5] / 3) * 3;
            const x = item.transform[4];

            if (!lineGroups.has(y)) {
              lineGroups.set(y, []);
            }

            lineGroups.get(y)!.push({
              x,
              text: item.str.trim(),
            });
          }

          const lines = [...lineGroups.entries()]
            .sort((a, b) => b[0] - a[0]);

          for (const [, parts] of lines) {
            const line = parts
              .sort((a, b) => a.x - b.x)
              .map((part) => part.text)
              .join(" ")
              .replace(/\s+/g, " ")
              .trim();

            if (!line) continue;

            // Ignore headings and page labels.
            const normalizedLine = normalize(line);

            if (
              normalizedLine.includes("medicinename") &&
              normalizedLine.includes("quantity")
            ) {
              continue;
            }

            if (/^page\s+\d+/i.test(line)) continue;

            // The last whole number on a row is treated as quantity.
            const quantityMatch = line.match(
              /(?:^|\s)(\d+)\s*(?:units?|pcs?|pieces?|tablets?|strips?|bottles?)?$/i
            );

            if (!quantityMatch) continue;

            const quantity = Number(quantityMatch[1]);

            const medicineName = line
              .slice(0, quantityMatch.index)
              .replace(/^\s*\d+\s*[.)-]?\s*/, "")
              .trim();

            if (
              !medicineName ||
              !Number.isInteger(quantity) ||
              quantity <= 0
            ) {
              continue;
            }

            parsedRows.push({
              medicineName,
              quantity,
              rowNumber: parsedRows.length + 1,
            });
          }
        }

        if (parsedRows.length === 0) {
          throw new Error(
            "No readable medicine rows were found in this PDF. If it is a scanned PDF, OCR support is required."
          );
        }
      } else {
        // EXCEL AND CSV IMPORT
        const workbook = XLSX.read(await file.arrayBuffer(), {
          type: "array",
        });

        const sheet = workbook.Sheets[workbook.SheetNames[0]];

        if (!sheet) {
          throw new Error("The uploaded file has no worksheets.");
        }

        // Read all rows without assuming the first row is the header.
        const rawRows = XLSX.utils.sheet_to_json<unknown[]>(
          sheet,
          {
            header: 1,
            defval: "",
            raw: false,
            blankrows: false,
          }
        );

        if (rawRows.length === 0) {
          throw new Error("The uploaded file contains no data.");
        }

        // Find the actual heading row, including headings below title rows.
        let headerRowIndex = -1;
        let medicineColumn = -1;
        let quantityColumn = -1;

        for (
          let rowIndex = 0;
          rowIndex < Math.min(rawRows.length, 30);
          rowIndex++
        ) {
          const headers = rawRows[rowIndex].map(normalize);

          const foundMedicineColumn = medicineHeaders
            .map((header) => headers.indexOf(header))
            .find((index) => index !== -1);

          const foundQuantityColumn = quantityHeaders
            .map((header) => headers.indexOf(header))
            .find((index) => index !== -1);

          if (
            foundMedicineColumn !== undefined &&
            foundQuantityColumn !== undefined
          ) {
            headerRowIndex = rowIndex;
            medicineColumn = foundMedicineColumn;
            quantityColumn = foundQuantityColumn;
            break;
          }
        }

        if (headerRowIndex === -1) {
          throw new Error(
            "Could not identify the medicine and quantity columns. Please use headings such as Medicine Name and Quantity."
          );
        }

        // Read records below the detected header row.
        for (
          let index = headerRowIndex + 1;
          index < rawRows.length;
          index++
        ) {
          const row = rawRows[index];

          const medicineName = String(
            row[medicineColumn] ?? ""
          ).trim();

          const quantityText = String(
            row[quantityColumn] ?? ""
          ).replace(/,/g, "").trim();

          if (!medicineName && !quantityText) continue;

          const quantity = Number(quantityText);

          if (!medicineName) {
            errors.push(
              `Row ${index + 1}: medicine name is missing`
            );
            continue;
          }

          if (!Number.isInteger(quantity) || quantity <= 0) {
            errors.push(
              `Row ${index + 1}: quantity must be a positive whole number`
            );
            continue;
          }

          parsedRows.push({
            medicineName,
            quantity,
            rowNumber: index + 1,
          });
        }
      }

      if (parsedRows.length === 0) {
        throw new Error(
          errors.join("\n") || "No valid medicine rows were found."
        );
      }

      // Convert imported rows into editable purchase order lines.
      const imported: CreateOrderLine[] = [];

      for (const row of parsedRows) {
        // Keep imported medicines as custom requests.
        // The seller will map them to their catalogue during approval.
        const medicineId: string | null = null;
        const medicineName = row.medicineName.trim();
        const existing = imported.find(
          (item) =>
            item.medicineName.toLowerCase() ===
            medicineName.toLowerCase()
        );

        if (existing) {
          existing.quantity = String(
            Number(existing.quantity) + row.quantity
          );
        } else {
          imported.push({
            id: crypto.randomUUID(),
            medicineId,
            medicineName,
            quantity: String(row.quantity),
          });
        }
      }

      setOrderLines((previous) => {
        const merged = previous.map((line) => ({ ...line }));

        for (const line of imported) {
          const existing = merged.find(
            (item) =>
              item.medicineName.toLowerCase() ===
              line.medicineName.toLowerCase()
          );

          if (existing) {
            existing.quantity = String(
              Number(existing.quantity) + Number(line.quantity)
            );
          } else {
            merged.push(line);
          }
        }

        return merged;
      });

      const customCount = imported.filter(
        (line) => !line.medicineId
      ).length;

      setImportMessage(
        `Successfully imported ${imported.length} medicine item(s). ${customCount} custom medicine(s) require supplier mapping.`
      );

      if (errors.length > 0) {
        setImportError(errors.join("\n"));
      }

      setSubmitError("");
    } catch (error) {
      console.error("Purchase file import failed:", error);

      setImportError(
        error instanceof Error
          ? error.message
          : "Failed to import file."
      );
    }
  };



  const submitPurchaseRequest = async () => {
    if (!selectedSupplier) {
      setSubmitError("Please select a supplier.");
      return;
    }
    if (orderLines.length === 0) {
      setSubmitError("Please add at least one medicine.");
      return;
    }

    const invalidLine = orderLines.find(
      (line) =>
        !line.medicineName.trim() ||
        !Number.isInteger(Number(line.quantity)) ||
        Number(line.quantity) <= 0
    );
    if (invalidLine) {
      setSubmitError("All medicines must have a valid positive quantity.");
      return;
    }

    try {
      setSubmittingRequest(true);
      setSubmitError("");
      setSubmitSuccess("");

      await createPurchaseOrder({
        sellerCompanyId: selectedSupplier.id,
        expectedDate: preferredDeliveryDate || undefined,
        notes: requirement.trim() || undefined,
        items: orderLines.map((line) => ({
          medicineId: line.medicineId,
          medicineName: line.medicineName,
          quantity: Number(line.quantity),
        })),
      });

      setSubmitSuccess("Purchase order submitted successfully.");
      showToast("Purchase order submitted successfully!");
      await fetchPurchaseOrders();
      window.setTimeout(closeCreatePurchaseOrder, 700);
    } catch (error) {
      console.error("Failed to submit purchase order:", error);
      setSubmitError(
        error instanceof Error
          ? error.message
          : "Failed to submit purchase order"
      );
    } finally {
      setSubmittingRequest(false);
    }
  };




  /* =========================================================
     CHECK STOCK AVAILABILITY (1/3 Rule)
  ========================================================= */

  const handleCheckAvailability = async (orderId: string) => {
    try {
      setCheckingAvailability(true);
      setShowAvailabilityModal(true);
      setAvailabilityData(null);
      setAvailabilityData(await checkPurchaseOrderAvailability(orderId));
    } catch (error) {
      console.error("Availability check failed:", error);
      showToast(error instanceof Error ? error.message : "Availability check failed", "error");
      setShowAvailabilityModal(false);
    } finally {
      setCheckingAvailability(false);
    }
  };

  /* =========================================================
     OPEN ORDER CONFIRMATION MODAL
  ========================================================= */

  const openConfirmModal = async (order: PurchaseOrder) => {
    setOrderToConfirm(order);
    setConfirmStep(1);
    setShowAvailabilityModal(false);
    setShowConfirmModal(true);
    setLoadingBatches(true);

    try {
      const initialInputs: ConfirmItemInput[] = (order.items || []).map((item) => ({
        purchaseOrderItemId: item.id,
        medicineId: item.medicineId || item.medicine?.id || "",
        medicineName: item.medicine?.medicineName || "Medicine",
        requestedQuantity: item.requestedQuantity,
        batchId: item.batchId || "",
        approvedQuantity: item.requestedQuantity,
        unitPrice: Number(item.unitPrice) || 25,
        discountPercent: 0,
        gstPercent: 12,
      }));
      setConfirmInputs(initialInputs);

      const batchesMap: Record<string, BatchOption[]> = {};
      for (const item of order.items || []) {
        const medId = item.medicineId || item.medicine?.id;
        if (!medId) continue;
        try {
          const batches = await getMedicineBatches(medId);
          batchesMap[medId] = batches;
          if (batches.length > 0) {
            setConfirmInputs((prev) =>
              prev.map((inp) =>
                inp.medicineId === medId && !inp.batchId
                  ? { ...inp, batchId: batches[0].id, unitPrice: Number(batches[0].mrp) || inp.unitPrice }
                  : inp
              )
            );
          }
        } catch (error) {
          console.error(`Failed to load batches for medicine ${medId}:`, error);
        }
      }
      setMedicineBatchesMap(batchesMap);
    } catch (error) {
      console.error("Error setting up confirmation modal:", error);
      showToast("Unable to initialize order confirmation", "error");
    } finally {
      setLoadingBatches(false);
    }
  };

  /* =========================================================
     SUBMIT ORDER CONFIRMATION
  ========================================================= */

  const submitOrderConfirmation = async () => {
    if (!orderToConfirm) return;

    try {
      setConfirmingOrder(true);
      // Validate inputs
      for (const item of confirmInputs) {
        if (!item.batchId) {
          throw new Error(`Please select a batch for ${item.medicineName}`);
        }
        if (!item.approvedQuantity || item.approvedQuantity <= 0) {
          throw new Error(`Please enter a valid approved quantity for ${item.medicineName}`);
        }
        if (item.approvedQuantity > item.requestedQuantity) {
          throw new Error(
            `Approved quantity for ${item.medicineName} cannot exceed requested quantity (${item.requestedQuantity})`
          );
        }
        if (item.unitPrice <= 0) {
          throw new Error(`Please enter a valid unit price for ${item.medicineName}`);
        }
      }

      const payload = {
        items: confirmInputs.map((item) => ({
          purchaseOrderItemId: item.purchaseOrderItemId,
          batchId: item.batchId,
          approvedQuantity: Number(item.approvedQuantity),
          unitPrice: Number(item.unitPrice),
          discountPercent: Number(item.discountPercent || 0),
          gstPercent: Number(item.gstPercent || 12),
        })),
      };

      await confirmPurchaseOrder(orderToConfirm.id, payload);

      showToast("Order confirmed successfully! Invoice generated & Wholesaler notified.");
      setShowConfirmModal(false);
      setOrderToConfirm(null);
      await fetchPurchaseOrders();
    } catch (err) {
      console.error("Confirmation error:", err);
      showToast(err instanceof Error ? err.message : "Failed to confirm order", "error");
    } finally {
      setConfirmingOrder(false);
    }
  };

  /* =========================================================
     SEND PAYMENT REMINDER
  ========================================================= */

  const handleSendPaymentReminder = async (orderId: string) => {
    try {
      setSendingReminderId(orderId);
      await sendPurchaseOrderPaymentReminder(orderId);
      showToast("Payment reminder sent successfully to the buyer!");
    } catch (error) {
      console.error("Reminder error:", error);
      showToast(error instanceof Error ? error.message : "Failed to send reminder", "error");
    } finally {
      setSendingReminderId(null);
    }
  };

  /* =========================================================
     FILTER ORDERS
  ========================================================= */

  const filteredOrders = useMemo(() => {
    return purchaseOrders.filter((order) => {
      const search = searchTerm.toLowerCase();

      const matchesSearch =
        !search ||
        order.orderNumber?.toLowerCase().includes(search) ||
        order.sellerCompany?.companyName?.toLowerCase().includes(search) ||
        order.buyerCompany?.companyName?.toLowerCase().includes(search);

      const matchesStatus = statusFilter === "ALL" || (statusFilter === "COMPLETED" ? order.status === "DELIVERED" || order.status === "COMPLETED" : order.status === statusFilter);

      let matchesDirection = true;
      if (directionFilter === "OUTGOING") {
        matchesDirection = order.buyerCompanyId === companyId;
      } else if (directionFilter === "INCOMING") {
        matchesDirection = order.sellerCompanyId === companyId;
      }

      return matchesSearch && matchesStatus && matchesDirection;
    });
  }, [purchaseOrders, searchTerm, statusFilter, directionFilter, companyId]);

  /* =========================================================
     STATISTICS
  ========================================================= */

  const pharmaIncomingOrders = purchaseOrders.filter((order) => order.sellerCompanyId === companyId);
  const totalOrders = filteredOrders.length;
  const pendingOrders = (isPharma ? pharmaIncomingOrders : filteredOrders).filter((o) => o.status === "PENDING").length;
  const approvedOrders = (isPharma ? pharmaIncomingOrders : filteredOrders).filter((o) => o.status === "APPROVED").length;
  const dispatchedOrders = (isPharma ? pharmaIncomingOrders : filteredOrders).filter((o) => o.status === "DISPATCHED").length;
  const deliveredOrders = (isPharma ? pharmaIncomingOrders : filteredOrders).filter((o) => o.status === "DELIVERED").length;
  const completedOrders = (isPharma ? pharmaIncomingOrders : filteredOrders).filter((o) => o.status === "DELIVERED" || o.status === "COMPLETED").length;

  const applyPharmaStatusFilter = (nextStatus: string) => {
    setDirectionFilter("INCOMING");
    setStatusFilter(nextStatus);
    window.setTimeout(() => {
      document.getElementById("purchase-orders-table")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-7xl">
        {/* =====================================================
            TOAST NOTIFICATION
        ===================================================== */}
        {toastMessage && (
          <div
            className={`fixed top-6 right-6 z-[100] flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-xl text-white text-sm font-semibold transition-all ${toastType === "success" ? "bg-slate-900 border border-slate-700" : "bg-red-600"
              }`}
          >
            {toastType === "success" ? (
              <CheckCircle2 size={18} className="text-emerald-400" />
            ) : (
              <AlertCircle size={18} className="text-white" />
            )}
            {toastMessage}
          </div>
        )}

        {/* =====================================================
            HEADER
        ===================================================== */}
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900">{isPharma ? "Incoming Order Requests" : "Purchase Orders"}</h1>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${isPharma ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700"
                  }`}
              >
                {isPharma ? "Pharma Supplier Center" : "Wholesale Buyer Center"}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {isPharma
                ? "Review buyer requests, confirm quantities and pricing, and send the order confirmation with invoice."
                : "Manage wholesale purchase orders and request medicines from pharmaceutical manufacturers."}
            </p>
          </div>

          {!isPharma && userRole !== "SUPER_ADMIN" && (
            <button
              type="button"
              onClick={openCreatePurchaseOrder}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <Plus size={18} />
              Create Purchase
            </button>
          )}
        </div>

        {/* =====================================================
            STAT CARDS
        ===================================================== */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {isPharma ? (
            <>
              {[
                { status: "PENDING", label: "Pending Orders", count: pendingOrders, Icon: Clock, tone: "amber" },
                { status: "APPROVED", label: "Approved Orders", count: approvedOrders, Icon: CheckCircle2, tone: "blue" },
                { status: "DISPATCHED", label: "Dispatched Orders", count: dispatchedOrders, Icon: Truck, tone: "purple" },
                { status: "COMPLETED", label: "Completed Orders", count: completedOrders, Icon: Package, tone: "emerald" },
              ].map(({ status, label, count, Icon, tone }) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => applyPharmaStatusFilter(status)}
                  aria-pressed={statusFilter === status}
                  className={`rounded-2xl border bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${statusFilter === status ? "border-purple-500 ring-2 ring-purple-100" : "border-slate-200"}`}
                >
                  <div className="mb-4 flex items-center justify-between">
                    <div className={`rounded-xl p-3 ${tone === "amber" ? "bg-amber-50 text-amber-600" : tone === "blue" ? "bg-blue-50 text-blue-600" : tone === "purple" ? "bg-purple-50 text-purple-600" : "bg-emerald-50 text-emerald-600"}`}>
                      <Icon size={20} />
                    </div>
                    {statusFilter === status && <span className="text-xs font-semibold text-purple-700">Selected</span>}
                  </div>
                  <p className="text-sm text-slate-500">{label}</p>
                  <h2 className="mt-1 text-2xl font-bold text-slate-900">{count}</h2>
                </button>
              ))}
            </>          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <div className="rounded-xl bg-blue-50 p-3 text-blue-600"><FileText size={20} /></div>
                </div>
                <p className="text-sm text-slate-500">Total Orders</p>
                <h2 className="mt-1 text-2xl font-bold text-slate-900">{totalOrders}</h2>
              </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div className="rounded-xl bg-amber-50 p-3 text-amber-600">
                <Clock size={20} />
              </div>
            </div>
            <p className="text-sm text-slate-500">Pending Review</p>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">{pendingOrders}</h2>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div className="rounded-xl bg-blue-50 p-3 text-blue-600">
                <CheckCircle2 size={20} />
              </div>
            </div>
            <p className="text-sm text-slate-500">Approved Orders</p>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">{approvedOrders}</h2>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div className="rounded-xl bg-emerald-50 p-3 text-emerald-600">
                <Truck size={20} />
              </div>
            </div>
            <p className="text-sm text-slate-500">Delivered</p>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">{deliveredOrders}</h2>
              </div>
            </>
          )}
        </div>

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
                placeholder="Search by order number or company..."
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
              <option value="CANCELLED">Cancelled</option>
              <option value="REJECTED">Rejected</option>
            </select>

            {isPharma && (
              <button type="button" onClick={() => applyPharmaStatusFilter("ALL")} className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${statusFilter === "ALL" ? "border-purple-300 bg-purple-50 text-purple-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                All Orders
              </button>
            )}

            {!isPharma && (
              <select
                value={directionFilter}
                onChange={(e) => setDirectionFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-blue-500"
              >
                <option value="ALL">All Directions</option>
                <option value="INCOMING">Incoming Orders (To Me)</option>
                <option value="OUTGOING">Outgoing Orders (Placed by Me)</option>
              </select>
            )}
          </div>
        </div>

        {/* =====================================================
            ORDER TABLE
        ===================================================== */}
        <div id="purchase-orders-table" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 className="font-semibold text-slate-900">{isPharma ? "Incoming Order Requests" : "Purchase Order Records"}</h2>
            <span className="text-xs font-semibold text-slate-500">
              Showing {filteredOrders.length} orders
            </span>
          </div>

          {loadingOrders ? (
            <div className="flex min-h-[300px] items-center justify-center">
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 size={18} className="animate-spin text-blue-600" />
                {isPharma ? "Loading incoming order requests..." : "Loading purchase orders..."}
              </div>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center px-6 text-center">
              <div className="mb-4 rounded-full bg-slate-100 p-4 text-slate-400">
                <Package size={28} />
              </div>
              <h3 className="font-semibold text-slate-800">{isPharma ? "No incoming order requests" : "No purchase orders found"}</h3>
              <p className="mt-1 text-sm text-slate-500">
                {isPharma
                  ? "Buyer order requests will appear here when submitted."
                  : "Create a purchase request to order from Pharma suppliers."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[950px]">
                <thead className="bg-slate-50">
                  <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-4">{isPharma ? "Order ID" : "Order #"}</th>
                    <th className="px-6 py-4">{isPharma ? "Buyer / Customer" : "Counterparty"}</th>
                    {!isPharma && <th className="px-6 py-4">Items / Qty</th>}
                    {!isPharma && <th className="px-6 py-4">Amount</th>}
                    <th className="px-6 py-4">{isPharma ? "Request Date" : "Status"}</th>
                    {isPharma && <th className="px-6 py-4">Status</th>}
                    <th className="px-6 py-4 text-right">Action</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredOrders.map((order) => {
                    const isSeller = order.sellerCompanyId === companyId;
                    const isPending = order.status === "PENDING";
                    const isApproved = order.status === "APPROVED";

                    return (
                      <tr
                        key={order.id}
                        className="border-b border-slate-100 last:border-0 hover:bg-slate-50/75 transition"
                      >
                        <td className="px-6 py-4">
                          <div className="font-bold text-slate-800">
                            {order.orderNumber || `#${order.id.slice(0, 8)}`}
                          </div>
                          {!isPharma && <div className="mt-0.5 text-xs text-slate-400">{formatDate(order.createdAt)}</div>}
                        </td>

                        <td className="px-6 py-4">
                          {isPharma ? (
                            <span className="text-sm font-semibold text-slate-800">
                              {order.buyerCompany?.companyName || "Wholesaler"}
                            </span>
                          ) : (
                            <div className="flex items-center gap-2">
                              <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
                                <Building2 size={16} />
                              </div>
                              <div>
                                <span className="text-sm font-semibold text-slate-800">
                                  {isSeller
                                    ? order.buyerCompany?.companyName || "Wholesaler"
                                    : order.sellerCompany?.companyName || "Pharma"}
                                </span>
                                <div className="text-xs text-slate-400">
                                  {isSeller ? "Buyer" : "Supplier"}
                                </div>
                              </div>
                            </div>
                          )}
                        </td>

                        {!isPharma && (
                          <>
                            <td className="px-6 py-4">
                              <div className="text-sm font-medium text-slate-800">{order.items?.length || 0} medicine item(s)</div>
                              <div className="text-xs text-slate-500">Req Qty: {order.items?.reduce((acc, it) => acc + (it.requestedQuantity || 0), 0) || 0}</div>
                            </td>
                            <td className="px-6 py-4">
                              <div className="text-sm font-bold text-slate-900">{formatCurrency(order.totalAmount)}</div>
                              {order.invoice && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600"><Receipt size={12} />Inv: {order.invoice.invoiceNumber}</span>}
                            </td>
                          </>
                        )}

                        {isPharma && <td className="px-6 py-4 text-sm text-slate-600">{formatDate(order.createdAt)}</td>}
                        <td className="px-6 py-4">
                          <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${getStatusClass(order.status)}`}>
                            {order.status || "UNKNOWN"}
                          </span>
                        </td>

                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {/* Pharma review actions on PENDING */}
                            {isSeller && isPending && (
                              isPharma ? (
                                <button
                                  type="button"
                                  onClick={() => openConfirmModal(order)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition"
                                >
                                  <Eye size={14} />
                                  View
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleCheckAvailability(order.id)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100 transition"
                                  >
                                    <ShieldCheck size={14} />
                                    Check 1/3 Stock
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openConfirmModal(order)}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                                  >
                                    <Check size={14} />
                                    Confirm Order
                                  </button>
                                </>
                              )
                            )}

                            {/* Pharma payment reminder on APPROVED/DELIVERED */}
                            {isSeller && (isApproved || order.status === "DELIVERED" || order.status === "DISPATCHED") && (
                              <button
                                type="button"
                                disabled={sendingReminderId === order.id}
                                onClick={() => handleSendPaymentReminder(order.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50 transition"
                              >
                                {sendingReminderId === order.id ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <Send size={13} />
                                )}
                                Remind Pay
                              </button>
                            )}

                            {/* Wholesaler quick actions */}
                            {!isSeller && isApproved && (
                              <button
                                type="button"
                                onClick={() => navigate("/wholesaler/supply-chain/invoices")}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition"
                              >
                                <Receipt size={13} />
                                Invoice
                              </button>
                            )}

                            {!isSeller && order.status === "DISPATCHED" && (
                              <button
                                type="button"
                                onClick={() => navigate("/wholesaler/supply-chain/dispatches")}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-700 transition"
                              >
                                <Truck size={13} />
                                Track Delivery
                              </button>
                            )}

                            {/* Existing details view remains available for buyers and non-pending requests. */}
                            {(!isPharma || !isPending) && (
                              <button
                                type="button"
                                onClick={() => setSelectedOrder(order)}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                              >
                                {isPharma ? "View" : "Details"}
                              </button>
                            )}
                          </div>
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
          MODAL 1: CHECK STOCK AVAILABILITY (1/3 RULE)
      ======================================================= */}
      {showAvailabilityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-purple-100 p-2.5 text-purple-700">
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Stock Availability Verification
                  </h2>
                  <p className="text-xs text-slate-500">
                    Applying PharmaFlow 1/3 Stock Availability Rule
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAvailabilityModal(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6">
              {checkingAvailability ? (
                <div className="flex min-h-[220px] items-center justify-center">
                  <div className="flex items-center gap-2 text-sm text-slate-500">
                    <Loader2 size={18} className="animate-spin text-purple-600" />
                    Checking warehouse stock & calculating eligibility...
                  </div>
                </div>
              ) : availabilityData ? (
                <div className="space-y-6">
                  {/* Explanation Banner */}
                  <div className="rounded-xl border border-purple-200 bg-purple-50 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-purple-700">
                      1/3 Business Rule Standard
                    </p>
                    <p className="mt-1 text-sm text-purple-900">
                      Minimum Required Quantity = <code className="font-bold">CEIL(Requested Quantity / 3)</code>.
                      Fulfillment is eligible when Available Stock &ge; Minimum Required Quantity.
                    </p>
                  </div>

                  {/* Metadata */}
                  <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                    <div>
                      <span className="text-slate-500">Order Number:</span>
                      <p className="font-bold text-slate-800">{availabilityData.orderNumber}</p>
                    </div>
                    <div>
                      <span className="text-slate-500">Buyer:</span>
                      <p className="font-bold text-slate-800">{availabilityData.buyerCompany}</p>
                    </div>
                  </div>

                  {/* Items Availability Table */}
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 font-semibold text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Medicine</th>
                          <th className="px-4 py-3 text-center">Requested</th>
                          <th className="px-4 py-3 text-center">Available Stock</th>
                          <th className="px-4 py-3 text-center">Min (1/3)</th>
                          <th className="px-4 py-3 text-center">Eligibility</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {availabilityData.items.map((it) => (
                          <tr key={it.medicineId} className="hover:bg-slate-50">
                            <td className="px-4 py-3 font-semibold text-slate-800">
                              {it.medicineName}
                            </td>
                            <td className="px-4 py-3 text-center font-bold text-slate-700">
                              {it.requestedQuantity}
                            </td>
                            <td className="px-4 py-3 text-center font-bold text-slate-700">
                              {it.availableQuantity}
                            </td>
                            <td className="px-4 py-3 text-center font-semibold text-purple-700">
                              {it.minimumRequiredQuantity}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {it.eligible ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
                                  <Check size={12} />
                                  Eligible
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 font-bold text-rose-800">
                                  <AlertTriangle size={12} />
                                  Insufficient
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <p className="text-center text-sm text-slate-500">No availability details available.</p>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-4">
              <button
                type="button"
                onClick={() => setShowAvailabilityModal(false)}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Close
              </button>

              {availabilityData && (
                <button
                  type="button"
                  onClick={() => {
                    const matched = purchaseOrders.find(
                      (o) => o.id === availabilityData.purchaseOrderId
                    );
                    if (matched) {
                      openConfirmModal(matched);
                    }
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 shadow-sm"
                >
                  <Check size={16} />
                  Proceed to Approve & Confirm
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =======================================================
          MODAL 2: PHARMA ORDER REVIEW & CONFIRMATION (3 STEPS)
      ======================================================= */}
      {showConfirmModal && orderToConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Confirm Purchase Order & Generate Invoice</h2>
                <p className="text-xs text-slate-500">Review buyer details, confirm quantities and pricing, then generate the invoice.</p>
              </div>
              <button type="button" disabled={confirmingOrder} onClick={() => setShowConfirmModal(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50">
                <X size={20} />
              </button>
            </div>

            <div className="border-b border-slate-200 px-6 py-4">
              <div className="grid grid-cols-3 gap-3">
                {[
                  { number: 1, label: "Order Request" },
                  { number: 2, label: "Confirm Quantity & Price" },
                  { number: 3, label: "Review & Confirm" },
                ].map((step) => (
                  <div key={step.number} className={`rounded-xl border p-3 text-center ${confirmStep === step.number ? "border-blue-500 bg-blue-50 text-blue-700" : confirmStep > step.number ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-50 text-slate-500"}`}>
                    <div className="text-xs font-bold">STEP {step.number}</div>
                    <div className="mt-1 text-sm font-semibold">{step.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
              {loadingBatches ? (
                <div className="flex min-h-[220px] items-center justify-center">
                  <div className="flex items-center gap-2 text-sm text-slate-500">
                    <Loader2 size={18} className="animate-spin text-blue-600" />
                    Loading available medicine batches...
                  </div>
                </div>
              ) : (
                <>
                  <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <h3 className="mb-3 text-sm font-bold text-slate-900">Buyer Details & Order Information</h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <p className="text-xs text-slate-500">Buyer / Customer</p>
                        <p className="text-sm font-semibold text-slate-900">{orderToConfirm.buyerCompany?.companyName || "Wholesaler"}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Order Number</p>
                        <p className="text-sm font-semibold text-slate-900">{orderToConfirm.orderNumber || orderToConfirm.id}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Address</p>
                        <p className="text-sm font-medium text-slate-800">
                          {[orderToConfirm.buyerCompany?.address, orderToConfirm.buyerCompany?.city, orderToConfirm.buyerCompany?.state, orderToConfirm.buyerCompany?.pincode].filter(Boolean).join(", ") || "Address not available"}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Request Date</p>
                        <p className="text-sm font-medium text-slate-800">{formatDate(orderToConfirm.createdAt)}</p>
                      </div>
                      {orderToConfirm.buyerCompany?.phone && (
                        <div><p className="text-xs text-slate-500">Phone</p><p className="text-sm font-medium text-slate-800">{orderToConfirm.buyerCompany.phone}</p></div>
                      )}
                      {orderToConfirm.buyerCompany?.email && (
                        <div><p className="text-xs text-slate-500">Email</p><p className="text-sm font-medium text-slate-800">{orderToConfirm.buyerCompany.email}</p></div>
                      )}
                      {orderToConfirm.notes && (
                        <div className="sm:col-span-2"><p className="text-xs text-slate-500">Buyer Order Request / Notes</p><p className="whitespace-pre-wrap text-sm text-slate-800">{orderToConfirm.notes}</p></div>
                      )}
                    </div>
                  </section>

                  {confirmStep === 1 && (
                    <section>
                      <h3 className="mb-3 text-sm font-bold text-slate-900">Part 1 — Requested Medicines</h3>
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full min-w-[520px] text-left text-sm">
                          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                            <tr><th className="px-4 py-3">Sr. No.</th><th className="px-4 py-3">Medicine Name</th><th className="px-4 py-3 text-right">Quantity</th></tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(orderToConfirm.items || []).map((item, idx) => (
                              <tr key={item.id}>
                                <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                                <td className="px-4 py-3 font-semibold text-slate-800">{item.medicine?.medicineName || "Medicine"}</td>
                                <td className="px-4 py-3 text-right font-semibold text-slate-800">{item.requestedQuantity}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}

                  {confirmStep === 2 && (
                    <section>
                      <h3 className="mb-3 text-sm font-bold text-slate-900">Part 2 — Confirm Quantity & Unit Price</h3>
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full min-w-[950px] text-left text-sm">
                          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                            <tr>
                              <th className="px-4 py-3">Sr. No.</th><th className="px-4 py-3">Medicine Name</th>
                              <th className="px-4 py-3 text-right">Requested Qty</th><th className="px-4 py-3 text-right">Confirmed Qty</th>
                              <th className="px-4 py-3">Price per Unit</th><th className="px-4 py-3">Batch</th><th className="px-4 py-3 text-right">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {confirmInputs.map((inp, idx) => {
                              const availableBatches = medicineBatchesMap[inp.medicineId] || [];
                              return (
                                <tr key={inp.purchaseOrderItemId}>
                                  <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                                  <td className="px-4 py-3 font-semibold text-slate-800">{inp.medicineName}</td>
                                  <td className="px-4 py-3 text-right text-slate-600">{inp.requestedQuantity}</td>
                                  <td className="px-4 py-3">
                                    <input type="number" min="1" max={inp.requestedQuantity} value={inp.approvedQuantity}
                                      onChange={(e) => { const value = Number(e.target.value); setConfirmInputs((prev) => prev.map((item, i) => i === idx ? { ...item, approvedQuantity: value } : item)); }}
                                      className="w-28 rounded-lg border border-slate-200 px-3 py-2 text-right text-sm outline-none focus:border-blue-500" />
                                  </td>
                                  <td className="px-4 py-3">
                                    <input type="number" min="0.01" step="0.01" value={inp.unitPrice}
                                      onChange={(e) => { const value = Number(e.target.value); setConfirmInputs((prev) => prev.map((item, i) => i === idx ? { ...item, unitPrice: value } : item)); }}
                                      className="w-32 rounded-lg border border-slate-200 px-3 py-2 text-right text-sm outline-none focus:border-blue-500" />
                                  </td>
                                  <td className="px-4 py-3">
                                    <select value={inp.batchId}
                                      onChange={(e) => { const batchId = e.target.value; const batch = availableBatches.find((entry) => entry.id === batchId); setConfirmInputs((prev) => prev.map((item, i) => i === idx ? { ...item, batchId, unitPrice: batch?.mrp ? Number(batch.mrp) : item.unitPrice } : item)); }}
                                      className="w-56 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-500">
                                      <option value="">Select batch</option>
                                      {availableBatches.map((batch) => <option key={batch.id} value={batch.id}>{batch.batchNumber} (Available: {batch.quantity}, Exp: {formatDate(batch.expiryDate)})</option>)}
                                    </select>
                                  </td>
                                  <td className="px-4 py-3 text-right font-bold text-slate-900">
                                    {formatCurrency(inp.approvedQuantity * inp.unitPrice)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}

                  {confirmStep === 3 && (
                    <section className="space-y-4">
                      <h3 className="text-sm font-bold text-slate-900">Part 3 — Review Order, Discount & GST</h3>
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full min-w-[900px] text-left text-sm">
                          <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                            <tr><th className="px-4 py-3">Sr. No.</th><th className="px-4 py-3">Medicine Name</th><th className="px-4 py-3 text-right">Confirmed Qty</th><th className="px-4 py-3 text-right">Unit Price</th><th className="px-4 py-3">Discount %</th><th className="px-4 py-3">GST %</th><th className="px-4 py-3 text-right">Line Total</th></tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {confirmInputs.map((inp, idx) => {
                              const base = inp.approvedQuantity * inp.unitPrice;
                              const discounted = base * (1 - inp.discountPercent / 100);
                              const lineTotal = discounted * (1 + inp.gstPercent / 100);
                              return (
                                <tr key={inp.purchaseOrderItemId}>
                                  <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                                  <td className="px-4 py-3 font-semibold text-slate-800">{inp.medicineName}</td>
                                  <td className="px-4 py-3 text-right">{inp.approvedQuantity}</td>
                                  <td className="px-4 py-3 text-right">{formatCurrency(inp.unitPrice)}</td>
                                  <td className="px-4 py-3">
                                    <input type="number" min="0" max="100" value={inp.discountPercent}
                                      onChange={(e) => { const value = Number(e.target.value); setConfirmInputs((prev) => prev.map((item, i) => i === idx ? { ...item, discountPercent: value } : item)); }}
                                      className="w-20 rounded-lg border border-slate-200 px-2 py-2 text-right text-sm outline-none focus:border-blue-500" />
                                  </td>
                                  <td className="px-4 py-3">
                                    <select value={inp.gstPercent}
                                      onChange={(e) => { const value = Number(e.target.value); setConfirmInputs((prev) => prev.map((item, i) => i === idx ? { ...item, gstPercent: value } : item)); }}
                                      className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm outline-none focus:border-blue-500">
                                      <option value={0}>0%</option><option value={5}>5%</option><option value={12}>12%</option><option value={18}>18%</option>
                                    </select>
                                  </td>
                                  <td className="px-4 py-3 text-right font-bold text-slate-900">{formatCurrency(lineTotal)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <div className="ml-auto max-w-sm space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                        <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><strong>{formatCurrency(confirmInputs.reduce((sum, item) => sum + item.approvedQuantity * item.unitPrice, 0))}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500">Discount</span><strong>{formatCurrency(confirmInputs.reduce((sum, item) => sum + item.approvedQuantity * item.unitPrice * item.discountPercent / 100, 0))}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500">GST</span><strong>{formatCurrency(confirmInputs.reduce((sum, item) => { const net = item.approvedQuantity * item.unitPrice * (1 - item.discountPercent / 100); return sum + net * item.gstPercent / 100; }, 0))}</strong></div>
                        <div className="flex justify-between border-t border-slate-200 pt-2 text-base"><span className="font-bold text-slate-700">Grand Total</span><strong className="text-emerald-700">{formatCurrency(confirmInputs.reduce((sum, item) => sum + item.approvedQuantity * item.unitPrice * (1 - item.discountPercent / 100) * (1 + item.gstPercent / 100), 0))}</strong></div>
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-4">
              <button type="button" disabled={confirmingOrder || loadingBatches} onClick={() => confirmStep === 1 ? setShowConfirmModal(false) : setConfirmStep((step) => (step - 1) as 1 | 2 | 3)}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50">
                {confirmStep === 1 ? "Cancel" : "Back"}
              </button>
              {confirmStep < 3 ? (
                <button type="button" disabled={confirmingOrder || loadingBatches || (confirmStep === 2 && confirmInputs.some((item) => !item.batchId || item.approvedQuantity <= 0 || item.approvedQuantity > item.requestedQuantity || item.unitPrice <= 0))}
                  onClick={() => setConfirmStep((step) => (step + 1) as 1 | 2 | 3)}
                  className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50">
                  Continue to {confirmStep === 1 ? "Confirm Quantity & Price" : "Final Review"}
                </button>
              ) : (
                <button type="button" disabled={confirmingOrder || loadingBatches} onClick={submitOrderConfirmation}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                  {confirmingOrder ? <><Loader2 size={16} className="animate-spin" /> Generating Invoice...</> : <><Check size={16} /> Confirm & Generate Invoice</>}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =======================================================
          MODAL 3: ORDER DETAILS
      ======================================================= */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Purchase Order Details</h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  {selectedOrder.orderNumber || selectedOrder.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-6 p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs text-slate-500 font-medium">Status</p>
                  <span
                    className={`mt-2 inline-flex rounded-full border px-3 py-1 text-xs font-bold ${getStatusClass(
                      selectedOrder.status
                    )}`}
                  >
                    {selectedOrder.status}
                  </span>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs text-slate-500 font-medium">Pharma Supplier</p>
                  <p className="mt-1 text-sm font-bold text-slate-800">
                    {selectedOrder.sellerCompany?.companyName || "-"}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs text-slate-500 font-medium">Wholesale Buyer</p>
                  <p className="mt-1 text-sm font-bold text-slate-800">
                    {selectedOrder.buyerCompany?.companyName || "-"}
                  </p>
                </div>
              </div>

              {selectedOrder.invoice && (
                <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <div className="flex items-center gap-3">
                    <Receipt className="text-emerald-600" size={24} />
                    <div>
                      <p className="text-xs font-bold text-emerald-800 uppercase tracking-wider">
                        Invoice Generated
                      </p>
                      <p className="text-sm font-semibold text-emerald-900">
                        Invoice #{selectedOrder.invoice.invoiceNumber}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrder(null);
                      navigate(
                        isPharma
                          ? "/pharma/supply-chain/invoices"
                          : "/wholesaler/supply-chain/invoices"
                      );
                    }}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition"
                  >
                    View Invoice
                  </button>
                </div>
              )}

              <div>
                <h3 className="mb-3 text-sm font-bold text-slate-900">Ordered Items</h3>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 uppercase text-slate-500 font-semibold">
                      <tr>
                        <th className="px-4 py-3">Medicine</th>
                        <th className="px-4 py-3">Batch Assigned</th>
                        <th className="px-4 py-3 text-center">Req Qty</th>
                        <th className="px-4 py-3 text-center">Approved Qty</th>
                        <th className="px-4 py-3 text-right">Unit Price</th>
                        <th className="px-4 py-3 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedOrder.items?.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-semibold text-slate-800">
                            {item.medicine?.medicineName || "Medicine"}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {item.batch?.batchNumber ? (
                              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700">
                                {item.batch.batchNumber}
                              </span>
                            ) : (
                              <span className="text-slate-400 italic">Not Assigned</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center text-slate-600">
                            {item.requestedQuantity}
                          </td>
                          <td className="px-4 py-3 text-center font-bold text-slate-800">
                            {item.quantity || item.requestedQuantity}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-slate-600">
                            {formatCurrency(item.unitPrice)}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-slate-900">
                            {formatCurrency(item.totalPrice ?? item.quantity * item.unitPrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}


      {/* =======================================================
      MODAL 4: CREATE PURCHASE ORDER
      ======================================================= */}

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">

            {/* HEADER */}

            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Create Purchase Order
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Choose a supplier and add medicines manually or import a file.
                </p>
              </div>

              <button
                type="button"
                disabled={submittingRequest}
                onClick={closeCreatePurchaseOrder}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 disabled:opacity-40"
              >
                <X size={20} />
              </button>
            </div>

            {/* STEP INDICATOR */}

            <div className="border-b border-slate-200 px-6 py-4">
              <div className="grid grid-cols-3 gap-3">
                {[
                  { number: 1, label: "Choose Supplier" },
                  { number: 2, label: "Add Medicines" },
                  { number: 3, label: "Review & Submit" },
                ].map((step) => (
                  <div
                    key={step.number}
                    className={`rounded-xl border p-3 text-center ${createStep === step.number
                      ? "border-blue-500 bg-blue-50"
                      : createStep > step.number
                        ? "border-emerald-200 bg-emerald-50"
                        : "border-slate-200 bg-slate-50"
                      }`}
                  >
                    <div className="text-xs font-bold">
                      STEP {step.number}
                    </div>

                    <div className="mt-1 text-sm font-semibold">
                      {step.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* MODAL BODY */}

            <div className="min-h-0 flex-1 overflow-y-auto p-6">

              {/* STEP 1: SUPPLIER */}

              {createStep === 1 && (
                <div>
                  <h3 className="mb-1 text-base font-bold text-slate-900">
                    Select your supplier
                  </h3>

                  <p className="mb-5 text-sm text-slate-500">
                    Select the company from which you want to purchase medicines.
                  </p>

                  {loadingSuppliers ? (
                    <div className="flex min-h-[180px] items-center justify-center text-sm text-slate-500">
                      <Loader2 size={20} className="mr-2 animate-spin" />
                      Loading eligible suppliers...
                    </div>
                  ) : suppliers.length === 0 ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
                      No eligible suppliers are currently available for your company.
                      Please check your company verification and supplier setup.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {suppliers.map((supplier) => (
                        <button
                          key={supplier.id}
                          type="button"
                          onClick={() => handleSelectSupplier(supplier)}
                          className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${selectedSupplier?.id === supplier.id
                            ? "border-blue-500 bg-blue-50 ring-2 ring-blue-100"
                            : "border-slate-200 hover:border-blue-300"
                            }`}
                        >
                          <Building2
                            size={22}
                            className="mt-0.5 shrink-0 text-blue-600"
                          />

                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-slate-900">
                              {supplier.companyName}
                            </p>

                            <p className="mt-1 text-xs text-slate-500">
                              {supplier.companyType || "Verified supplier"}
                            </p>

                            <p className="text-xs text-slate-500">
                              {[supplier.city, supplier.state]
                                .filter(Boolean)
                                .join(", ") || "Location not available"}
                            </p>
                          </div>

                          {selectedSupplier?.id === supplier.id && (
                            <CheckCircle2
                              size={19}
                              className="shrink-0 text-blue-600"
                            />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 2: MEDICINES */}

              {createStep === 2 && (
                <div className="space-y-6">

                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Add medicines to your order
                      </h3>

                      <p className="text-sm text-slate-500">
                        Supplier: {selectedSupplier?.companyName}
                      </p>
                    </div>

                    <div className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">
                      {orderLines.length} medicine item(s)
                    </div>
                  </div>

                  {loadingMedicines ? (
                    <div className="flex min-h-[150px] items-center justify-center text-sm text-slate-500">
                      <Loader2 size={20} className="mr-2 animate-spin" />
                      Loading supplier catalogue...
                    </div>
                  ) : (
                    <>
                      {/* FILE UPLOAD */}

                      <div className="rounded-xl border-2 border-dashed border-blue-200 bg-blue-50/50 p-5">
                        <div className="flex flex-col items-center text-center">
                          <FileText size={30} className="mb-2 text-blue-600" />

                          <h4 className="font-bold text-slate-900">
                            Import bulk order
                          </h4>

                          <p className="mt-1 text-xs text-slate-500">
                            Upload a file containing medicine names and quantities.
                          </p>

                          <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700">
                            <Plus size={16} />
                            Choose Order File

                            <input
                              type="file"
                              accept=".xlsx,.xls,.csv,.pdf,application/pdf"
                              className="hidden"
                              onChange={handlePurchaseFileImport}
                              disabled={loadingMedicines || submittingRequest}
                            />
                          </label>

                          <p className="mt-2 text-[11px] text-slate-400">
                            Supported formats: XLSX, XLS, CSV and text-based PDF
                          </p>
                        </div>
                      </div>

                      {importMessage && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
                          {importMessage}
                        </div>
                      )}

                      {importError && (
                        <div className="whitespace-pre-line rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                          {importError}
                        </div>
                      )}

                      {/* MANUAL ENTRY */}

                      <div className="rounded-xl border border-slate-200 p-4">
                        <h4 className="mb-3 font-bold text-slate-900">
                          Add medicine manually
                        </h4>

                        {supplierMedicines.length === 0 ? (
                          <p className="text-sm text-amber-700">
                            This supplier has no active medicines in its catalogue.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_150px_auto]">
                            <select
                              value={manualMedicineId}
                              onChange={(event) =>
                                setManualMedicineId(event.target.value)
                              }
                              className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                            >
                              <option value="">Select medicine</option>

                              {supplierMedicines.map((medicine) => (
                                <option
                                  key={medicine.id}
                                  value={medicine.id}
                                >
                                  {medicine.medicineName}
                                  {medicine.strength
                                    ? ` - ${medicine.strength}`
                                    : ""}
                                </option>
                              ))}
                            </select>

                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={manualQuantity}
                              onChange={(event) =>
                                setManualQuantity(event.target.value)
                              }
                              placeholder="Quantity"
                              className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                            />

                            <button
                              type="button"
                              onClick={addManualMedicine}
                              className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-700"
                            >
                              <Plus size={16} />
                              Add
                            </button>
                          </div>
                        )}
                      </div>

                      {/* EDITABLE ORDER PREVIEW */}

                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <h4 className="font-bold text-slate-900">
                            Order items preview
                          </h4>

                          <span className="text-xs text-slate-500">
                            Edit quantities before submitting
                          </span>
                        </div>

                        {orderLines.length === 0 ? (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center">
                            <Package
                              size={30}
                              className="mx-auto mb-2 text-slate-300"
                            />

                            <p className="text-sm font-semibold text-slate-600">
                              No medicines added yet
                            </p>

                            <p className="mt-1 text-xs text-slate-400">
                              Upload a file or add medicines manually.
                            </p>
                          </div>
                        ) : (
                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="w-full min-w-[600px] text-left text-sm">
                              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                                <tr>
                                  <th className="px-4 py-3">Medicine</th>
                                  <th className="px-4 py-3">Quantity</th>
                                  <th className="px-4 py-3 text-right">Action</th>
                                </tr>
                              </thead>

                              <tbody className="divide-y divide-slate-100">
                                {orderLines.map((line) => (
                                  <tr key={line.id}>

                                    <td className="px-4 py-3">
                                      {line.medicineId ? (
                                        <select
                                          value={line.medicineId}
                                          onChange={(event) =>
                                            updateOrderLine(
                                              line.id,
                                              "medicineId",
                                              event.target.value
                                            )
                                          }
                                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                                        >
                                          <option value="">Select medicine</option>

                                          {supplierMedicines.map((medicine) => (
                                            <option key={medicine.id} value={medicine.id}>
                                              {medicine.medicineName}
                                              {medicine.strength ? ` - ${medicine.strength}` : ""}
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <input
                                          type="text"
                                          value={line.medicineName}
                                          onChange={(event) =>
                                            updateOrderLine(
                                              line.id,
                                              "medicineName",
                                              event.target.value
                                            )
                                          }
                                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                                          placeholder="Enter medicine name"
                                        />
                                      )}
                                    </td>


                                    <td className="px-4 py-3">
                                      <input
                                        type="number"
                                        min="1"
                                        step="1"
                                        value={line.quantity}
                                        onChange={(event) =>
                                          updateOrderLine(
                                            line.id,
                                            "quantity",
                                            event.target.value
                                          )
                                        }
                                        className="w-32 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                                      />
                                    </td>

                                    <td className="px-4 py-3 text-right">
                                      <button
                                        type="button"
                                        onClick={() => removeOrderLine(line.id)}
                                        className="rounded-lg p-2 text-red-500 hover:bg-red-50"
                                        title="Remove medicine"
                                      >
                                        <X size={17} />
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* STEP 3: REVIEW */}

              {createStep === 3 && (
                <div className="space-y-5">

                  {submitError && (
                    <div className="whitespace-pre-line rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                      {submitError}
                    </div>
                  )}

                  {submitSuccess && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
                      {submitSuccess}
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-200 p-4">
                    <h3 className="mb-3 font-bold text-slate-900">
                      Purchase Order Summary
                    </h3>

                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-500">Supplier</span>
                        <span className="text-right font-semibold text-slate-900">
                          {selectedSupplier?.companyName}
                        </span>
                      </div>

                      <div className="flex justify-between">
                        <span className="text-slate-500">Total medicine types</span>
                        <span className="font-semibold text-slate-900">
                          {orderLines.length}
                        </span>
                      </div>

                      <div className="flex justify-between">
                        <span className="text-slate-500">Total requested units</span>
                        <span className="font-semibold text-slate-900">
                          {orderLines.reduce(
                            (total, line) => total + Number(line.quantity || 0),
                            0
                          )}
                        </span>
                      </div>

                      <div className="flex justify-between">
                        <span className="text-slate-500">Preferred delivery date</span>
                        <span className="font-semibold text-slate-900">
                          {preferredDeliveryDate
                            ? formatDate(preferredDeliveryDate)
                            : "Not specified"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Medicine</th>
                          <th className="px-4 py-3 text-right">Requested Qty</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100">
                        {orderLines.map((line) => (
                          <tr key={line.id}>

                            <td className="px-4 py-3">
                              {line.medicineId ? (
                                <select
                                  value={line.medicineId}
                                  onChange={(event) =>
                                    updateOrderLine(
                                      line.id,
                                      "medicineId",
                                      event.target.value
                                    )
                                  }
                                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                                >
                                  <option value="">Select medicine</option>

                                  {supplierMedicines.map((medicine) => (
                                    <option key={medicine.id} value={medicine.id}>
                                      {medicine.medicineName}
                                      {medicine.strength ? ` - ${medicine.strength}` : ""}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <div className="space-y-1">
                                  <input
                                    type="text"
                                    value={line.medicineName}
                                    onChange={(event) =>
                                      updateOrderLine(
                                        line.id,
                                        "medicineName",
                                        event.target.value
                                      )
                                    }
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                                    placeholder="Enter medicine name"
                                  />
                                  <p className="text-xs text-amber-600">
                                    Custom medicine – supplier mapping required
                                  </p>
                                </div>
                              )}
                            </td>


                            <td className="px-4 py-3 text-right font-bold text-slate-900">
                              {line.quantity}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Preferred Delivery Date
                    </label>

                    <input
                      type="date"
                      min={new Date().toISOString().split("T")[0]}
                      value={preferredDeliveryDate}
                      onChange={(event) =>
                        setPreferredDeliveryDate(event.target.value)
                      }
                      className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Additional Requirements / Notes
                    </label>

                    <textarea
                      rows={3}
                      value={requirement}
                      onChange={(event) =>
                        setRequirement(event.target.value)
                      }
                      placeholder="Enter delivery instructions or other requirements..."
                      className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    <strong>Approval process:</strong> Your order will be submitted
                    with PENDING status. The supplier will review the requested
                    quantities, assign batches and enter pricing. The buyer will be
                    notified after supplier approval.
                  </div>
                </div>
              )}
            </div>

            {/* FOOTER */}

            <div className="flex flex-col-reverse justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 sm:flex-row sm:items-center">

              <button
                type="button"
                disabled={createStep === 1 || submittingRequest}
                onClick={() => {
                  setSubmitError("");
                  setCreateStep((previous) => previous - 1);
                }}
                className="inline-flex items-center justify-center gap-1 rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200 disabled:opacity-40"
              >
                <ChevronLeft size={16} />
                Back
              </button>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">

                <button
                  type="button"
                  disabled={submittingRequest}
                  onClick={closeCreatePurchaseOrder}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  Cancel
                </button>


                {createStep === 1 ? (
                  <button
                    type="button"
                    disabled={!selectedSupplier || loadingSuppliers}
                    onClick={() => {
                      setSubmitError("");
                      setCreateStep(2);
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-40"
                  >
                    Continue
                    <ChevronRight size={16} />
                  </button>

                ) : createStep === 2 ? (
                  <button
                    type="button"
                    disabled={
                      orderLines.length === 0 ||
                      loadingMedicines ||
                      orderLines.some(
                        (line) =>
                          !line.medicineName.trim() ||
                          !Number.isInteger(Number(line.quantity)) ||
                          Number(line.quantity) <= 0
                      )
                    }
                    onClick={() => {
                      setSubmitError("");
                      setCreateStep(3);
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-40"
                  >
                    Next
                    <ChevronRight size={16} />
                  </button>
                ) : (

                  <button
                    type="button"
                    disabled={submittingRequest || orderLines.length === 0}
                    onClick={submitPurchaseRequest}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {submittingRequest ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Submitting Order...
                      </>
                    ) : (
                      <>
                        <Send size={16} />
                        Submit Purchase Order
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )
      }

    </div >
  );
}

