import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle, CheckCircle2, Clock3, Eye, Loader2, Package,
  Plus, RefreshCw, RotateCcw, Search, Truck, X
} from "lucide-react";
import {
  cancelReturn, completeReturn, confirmReturnPickup, createReturn,
  getReturnDispatches, getReturns, getReturnWarehouses, inspectReturn,
  receiveReturn, resolveReturn, reviewReturn,
  type ReturnDispatch, type ReturnItem, type ReturnReason,
  type ReturnRequest, type ReturnWarehouse
} from "../services/return.service";

type TabKey = "ALL" | "MINE" | "INCOMING";
type DraftLine = { batchId: string; quantity: string; reason: ReturnReason; description: string };
type NumberMap = Record<string, string>;

const reasonLabels: Record<ReturnReason, string> = {
  WRONG_QUANTITY_OR_MEDICINE: "Wrong quantity / medicine",
  DAMAGED_OR_DEFECTIVE: "Damaged / defective",
  EXPIRED_MEDICINE: "Expired medicine",
  OTHER: "Other",
};

const statusStyles: Record<string, string> = {
  REQUESTED: "bg-amber-100 text-amber-800",
  APPROVED: "bg-blue-100 text-blue-800",
  REJECTED: "bg-rose-100 text-rose-800",
  IN_TRANSIT: "bg-violet-100 text-violet-800",
  RECEIVED: "bg-cyan-100 text-cyan-800",
  INSPECTED: "bg-indigo-100 text-indigo-800",
  RESOLVED: "bg-emerald-100 text-emerald-800",
  COMPLETED: "bg-green-100 text-green-800",
  CANCELLED: "bg-slate-100 text-slate-600",
};

const pretty = (value?: string | null) =>
  value ? value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) : "—";
const dateText = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const medicineName = (item: ReturnItem) =>
  [item.batch?.medicine?.medicineName || "Medicine", item.batch?.medicine?.strength].filter(Boolean).join(" ");

function ReturnManagement() {
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [dispatches, setDispatches] = useState<ReturnDispatch[]>([]);
  const [warehouses, setWarehouses] = useState<ReturnWarehouse[]>([]);
  const [companyId, setCompanyId] = useState(() => {
    try {
      const user = JSON.parse(localStorage.getItem("user") || "null") ||
        JSON.parse(sessionStorage.getItem("user") || "null");
      return user?.companyId || "";
    } catch { return ""; }
  });
  const [tab, setTab] = useState<TabKey>("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [showCreate, setShowCreate] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [selectedDispatchId, setSelectedDispatchId] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [createNotes, setCreateNotes] = useState("");
  const [creating, setCreating] = useState(false);

  const [activeReturn, setActiveReturn] = useState<ReturnRequest | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [pickupDeadline, setPickupDeadline] = useState("");
  const [remarks, setRemarks] = useState("");
  const [numbers, setNumbers] = useState<NumberMap>({});
  const [resolutionType, setResolutionType] = useState<"REFUND" | "CREDIT_NOTE">("CREDIT_NOTE");
  const [resolutionAmount, setResolutionAmount] = useState("");
  const [resolutionReference, setResolutionReference] = useState("");
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [destinationWarehouseId, setDestinationWarehouseId] = useState("");

  const isBuyer = (record: ReturnRequest) => record.buyerCompanyId === companyId;
  const isSeller = (record: ReturnRequest) => record.sellerCompanyId === companyId;

  const loadData = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    try {
      const [returnRows, dispatchRows, warehouseRows] = await Promise.all([
        getReturns(), getReturnDispatches(), getReturnWarehouses()
      ]);
      setError("");
      setReturns(returnRows);
      setDispatches(dispatchRows);
      setWarehouses(warehouseRows);
      try {
        const user = JSON.parse(localStorage.getItem("user") || "null") ||
          JSON.parse(sessionStorage.getItem("user") || "null");
        if (user?.companyId) setCompanyId(user.companyId);
      } catch { /* API response remains authoritative for access control */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load return data");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // Start the async loader after the effect has completed its synchronous phase.
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  const eligibleDispatches = useMemo(
    () => dispatches.filter(d =>
      d.status === "DELIVERED" &&
      d.purchaseOrder?.buyerCompanyId === companyId &&
      d.destinationWarehouseId
    ),
    [dispatches, companyId]
  );
  const selectedDispatch = eligibleDispatches.find(d => d.id === selectedDispatchId);

  const visibleReturns = useMemo(() => {
    const term = search.trim().toLowerCase();
    return returns.filter(record => {
      const tabMatch =
        tab === "ALL" ||
        (tab === "MINE" && record.buyerCompanyId === companyId) ||
        (tab === "INCOMING" && record.sellerCompanyId === companyId);
      const searchMatch = !term || [
        record.returnNumber, record.buyerCompany?.companyName,
        record.sellerCompany?.companyName, record.status
      ].some(value => String(value || "").toLowerCase().includes(term));
      return tabMatch && searchMatch;
    });
  }, [returns, tab, search, companyId]);

  const stats = useMemo(() => ({
    total: returns.length,
    pending: returns.filter(r => r.status === "REQUESTED" && r.sellerCompanyId === companyId).length,
    transit: returns.filter(r => r.status === "IN_TRANSIT" && r.sellerCompanyId === companyId).length,
    completed: returns.filter(r => r.status === "COMPLETED").length,
  }), [returns, companyId]);

  const openDetails = (record: ReturnRequest) => {
    setActiveReturn(record);
    setRemarks("");
    setPickupDeadline("");
    setNumbers({});
    setResolutionType("CREDIT_NOTE");
    setResolutionAmount("");
    setResolutionReference("");
    setResolutionNotes("");
    setDestinationWarehouseId(record.destinationWarehouseId || warehouses[0]?.id || "");
    setError("");
  };

  const updateNumber = (id: string, value: string) =>
    setNumbers(previous => ({ ...previous, [id]: value }));

  const refreshActive = async (id: string) => {
    await loadData(true);
    const fresh = await (async () => {
      const rows = await getReturns();
      return rows.find(row => row.id === id) || null;
    })();
    setActiveReturn(fresh);
  };

  const submitCreate = async () => {
    if (!selectedDispatch || !draftLines.length) return;
    setCreating(true); setError(""); setSuccess("");
    try {
      await createReturn({
        dispatchId: selectedDispatch.id,
        sourceWarehouseId: selectedDispatch.destinationWarehouseId,
        notes: createNotes.trim() || undefined,
        items: draftLines.map(line => ({
          batchId: line.batchId,
          quantity: Number(line.quantity),
          reason: line.reason,
          description: line.description.trim() || undefined,
        })),
      });
      setShowCreate(false); setDraftLines([]); setCreateNotes(""); setSelectedDispatchId("");
      setSuccess("Return request submitted successfully.");
      await loadData(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to create return"); }
    finally { setCreating(false); }
  };

  const runAction = async (action: () => Promise<unknown>, message: string) => {
    if (!activeReturn) return;
    setActionBusy(true); setError(""); setSuccess("");
    try {
      await action();
      setNumbers({});
      setSuccess(message);
      await refreshActive(activeReturn.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Action failed"); }
    finally { setActionBusy(false); }
  };

  const submitReview = () => {
    if (!activeReturn) return;
    void runAction(() => reviewReturn(activeReturn.id, {
      items: activeReturn.items.map(item => ({
        returnItemId: item.id,
        approvedQuantity: Math.max(0, Math.min(item.quantity, Number(numbers[item.id] ?? item.quantity))),
        pickupDeadline: Number(numbers[item.id] ?? item.quantity) > 0 && pickupDeadline
          ? new Date(pickupDeadline).toISOString() : undefined,
        notes: remarks.trim() || undefined,
      })),
      remarks: remarks.trim() || undefined,
    }), "Return request reviewed.");
  };

  const submitPickup = () => {
    if (!activeReturn) return;
    const items = activeReturn.items
      .map(item => ({ returnItemId: item.id, pickedUpQuantity: Number(numbers[item.id] ?? Math.max(0, item.approvedQuantity - item.pickedUpQuantity - item.cancelledQuantity)) }))
      .filter(item => item.pickedUpQuantity > 0);
    void runAction(() => confirmReturnPickup(activeReturn.id, items), "Pickup confirmation submitted.");
  };

  const submitReceive = () => {
    if (!activeReturn || !destinationWarehouseId) return;
    const items = activeReturn.items
      .map(item => ({ returnItemId: item.id, receivedQuantity: Number(numbers[item.id] ?? (item.pickedUpQuantity - item.receivedQuantity)) }))
      .filter(item => item.receivedQuantity > 0);
    void runAction(() => receiveReturn(activeReturn.id, {
      destinationWarehouseId, items, remarks: remarks.trim() || undefined
    }), "Returned medicines marked as received.");
  };

  const submitInspection = () => {
    if (!activeReturn) return;
    const items = activeReturn.items.map(item => {
      const remaining = Math.max(0, item.receivedQuantity - item.inspectedQuantity);
      const accepted = Number(numbers[`${item.id}:accepted`] ?? remaining);
      const defective = Number(numbers[`${item.id}:defective`] ?? 0);
      const expired = Number(numbers[`${item.id}:expired`] ?? 0);
      const quarantined = Number(numbers[`${item.id}:quarantined`] ?? 0);
      return { returnItemId: item.id, acceptedQuantity: accepted, defectiveQuantity: defective,
        expiredQuantity: expired, quarantinedQuantity: quarantined, notes: remarks.trim() || undefined };
    }).filter(item => item.acceptedQuantity + item.defectiveQuantity + item.expiredQuantity + item.quarantinedQuantity > 0);
    void runAction(() => inspectReturn(activeReturn.id, { items, remarks: remarks.trim() || undefined }),
      "Inspection progress saved.");
  };

  const submitResolve = () => {
    if (!activeReturn) return;
    void runAction(() => resolveReturn(activeReturn.id, {
      type: resolutionType,
      amount: resolutionAmount.trim() ? Number(resolutionAmount) : undefined,
      referenceNumber: resolutionReference.trim() || undefined,
      notes: resolutionNotes.trim() || undefined,
    }), "Return resolution saved.");
  };

  const addDraftLine = () => {
    if (!selectedDispatch) return;
    const used = new Set(draftLines.map(line => line.batchId));
    const next = selectedDispatch.items.find(item =>
      !used.has(item.batchId) &&
      getRemainingReturnable(selectedDispatch.id, item.batchId) > 0
    );
    if (next) setDraftLines(previous => [...previous, {
      batchId: next.batchId, quantity: "", reason: "OTHER", description: ""
    }]);
  };

  const updateDraft = (index: number, patch: Partial<DraftLine>) =>
    setDraftLines(previous => previous.map((line, i) => i === index ? { ...line, ...patch } : line));

  const getMedicineForBatch = (batchId: string) =>
    selectedDispatch?.items.find(item => item.batchId === batchId);

  const getRemainingReturnable = (dispatchId: string, batchId: string) => {
    const selected = dispatches.find(dispatch => dispatch.id === dispatchId);
    if (!selected?.purchaseOrder || !selected.destinationWarehouseId) return 0;
    const deliveredQuantity = dispatches
      .filter(dispatch =>
        dispatch.status === "DELIVERED" &&
        dispatch.purchaseOrder?.id === selected.purchaseOrder?.id &&
        dispatch.destinationWarehouseId === selected.destinationWarehouseId
      )
      .reduce((sum, dispatch) => sum + dispatch.items
        .filter(item => item.batchId === batchId)
        .reduce((lineTotal, item) => lineTotal + item.quantity, 0), 0);
    const reserved = returns
      .filter(record =>
        record.dispatch?.purchaseOrder?.id === selected.purchaseOrder?.id &&
        record.sourceWarehouseId === selected.destinationWarehouseId &&
        record.status !== "REJECTED"
      )
      .reduce((sum, record) => sum + record.items
        .filter(item => item.batchId === batchId)
        .reduce((lineTotal, item) => {
          if (record.status === "CANCELLED") return lineTotal + item.pickedUpQuantity;
          if (record.status === "REQUESTED") return lineTotal + item.quantity;
          if (record.status === "APPROVED") return lineTotal + Math.max(0, item.approvedQuantity - item.cancelledQuantity);
          return lineTotal + item.pickedUpQuantity;
        }, 0), 0);
    return Math.max(0, deliveredQuantity - reserved);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <RotateCcw className="text-blue-600" size={24} />
            <h1 className="text-2xl font-bold text-slate-900">Return Management</h1>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void loadData(true)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} /> Refresh
          </button>
          <button onClick={() => { setError(""); setShowCreate(true); }} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700">
            <Plus size={17} /> Create Return
          </button>
        </div>
      </div>

      {error && <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={18} className="mt-0.5 shrink-0" />{error}</div>}
      {success && <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700"><CheckCircle2 size={18} className="mt-0.5 shrink-0" />{success}</div>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi title="Total Returns" value={stats.total} icon={<Package size={20} />} tone="blue" />
        <Kpi title="Pending Approval" value={stats.pending} icon={<Clock3 size={20} />} tone="amber" />
        <Kpi title="In Transit" value={stats.transit} icon={<Truck size={20} />} tone="violet" />
        <Kpi title="Completed" value={stats.completed} icon={<CheckCircle2 size={20} />} tone="green" />
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {([
              ["ALL", "All Returns"],
              ["MINE", "My Requests"],
              ["INCOMING", "Incoming Requests"],
            ] as [TabKey, string][]).map(([key, label]) => (
              <button key={key} onClick={() => setTab(key)} className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${tab === key ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="relative w-full lg:max-w-xs">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search return number or company..." className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500" />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500"><Loader2 className="animate-spin" size={18} />Loading returns...</div>
        ) : visibleReturns.length === 0 ? (
          <div className="p-12 text-center">
            <Package className="mx-auto mb-3 text-slate-300" size={34} />
            <p className="font-semibold text-slate-700">No return records found</p>
            <p className="mt-1 text-sm text-slate-500">Create a return from a delivered purchase order dispatch.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Return</th>
                  <th className="px-5 py-3">Counterparty</th>
                  <th className="px-5 py-3">Items</th>
                  <th className="px-5 py-3">Created</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleReturns.map(record => (
                  <tr key={record.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-bold text-slate-800">{record.returnNumber}</p>
                      <p className="mt-1 text-xs text-slate-500">PO: {record.dispatch?.purchaseOrder?.orderNumber || "—"}</p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium text-slate-800">{isBuyer(record) ? record.sellerCompany?.companyName : record.buyerCompany?.companyName}</p>
                      <p className="mt-1 text-xs text-slate-500">{isBuyer(record) ? "Supplier" : "Buyer"}</p>
                    </td>
                    <td className="px-5 py-4 text-slate-600">{record.items?.length || 0} medicine(s)</td>
                    <td className="px-5 py-4 text-slate-600">{dateText(record.createdAt)}</td>
                    <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusStyles[record.status] || statusStyles.CANCELLED}`}>{pretty(record.status)}</span></td>
                    <td className="px-5 py-4 text-right">
                      <button onClick={() => openDetails(record)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-blue-300 hover:text-blue-700"><Eye size={15} /> View Details</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && (
        <Modal title="Create Return Request" onClose={() => setShowCreate(false)} wide>
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">Delivered Dispatch / Purchase Order</label>
              <select value={selectedDispatchId} onChange={e => {
                setSelectedDispatchId(e.target.value);
                const found = eligibleDispatches.find(d => d.id === e.target.value);
                setDraftLines(found?.items.slice(0, 1).map(item => ({ batchId: item.batchId, quantity: "", reason: "OTHER", description: "" })) || []);
              }} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm">
                <option value="">Select a delivered dispatch</option>
                {eligibleDispatches.map(d => <option key={d.id} value={d.id}>{d.purchaseOrder?.orderNumber || d.id.slice(0, 8)} — {d.purchaseOrder?.sellerCompany?.companyName || "Supplier"} — {dateText(d.deliveredAt)}</option>)}
              </select>
              {eligibleDispatches.length === 0 && <p className="mt-1 text-xs text-amber-700">No eligible delivered dispatches are available for return.</p>}
            </div>
            {selectedDispatch && (
              <>
                <div className="rounded-lg bg-blue-50 p-3 text-xs text-blue-800">Return source warehouse: <strong>{selectedDispatch.destinationWarehouse?.warehouseName || "Original receiving warehouse"}</strong>. The backend requires the return to originate from this warehouse.</div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">Medicines to return</h3>
                      <p className="text-xs text-slate-500">Add multiple medicines from this delivered dispatch.</p>
                    </div>
                    <button
                      type="button"
                      onClick={addDraftLine}
                      disabled={draftLines.length >= selectedDispatch.items.filter(item => getRemainingReturnable(selectedDispatch.id, item.batchId) > 0).length}
                      className="shrink-0 rounded-lg border border-blue-200 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      + Add medicine
                    </button>
                  </div>
                  <div className="max-h-[280px] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 overscroll-contain">
                    <table className="w-full table-fixed text-left text-xs">
                      <colgroup><col className="w-[38%]" /><col className="w-[12%]" /><col className="w-[12%]" /><col className="w-[15%]" /><col className="w-[17%]" /><col className="w-[6%]" /></colgroup>
                      <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500 shadow-[0_1px_0_0_rgba(226,232,240,1)]">
                        <tr>
                          <th className="px-3 py-3">Medicine / Batch</th>
                          <th className="px-3 py-3">Delivered</th>
                          <th className="px-3 py-3">Available</th>
                          <th className="px-3 py-3">Return quantity</th>
                          <th className="px-3 py-3">Reason</th>
                          <th className="px-3 py-3">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {draftLines.map((line, index) => {
                          const dispatchItem = getMedicineForBatch(line.batchId);
                          const remaining = getRemainingReturnable(selectedDispatch.id, line.batchId);
                          const usedByOtherLines = new Set(draftLines.filter((_, i) => i !== index).map(item => item.batchId));
                          return (
                            <tr key={index} className="align-top">
                              <td className="px-3 py-3">
                                <select
                                  value={line.batchId}
                                  onChange={e => {
                                    const batchId = e.target.value;
                                    const available = getRemainingReturnable(selectedDispatch.id, batchId);
                                    updateDraft(index, {
                                      batchId,
                                      quantity: String(Math.min(Number(line.quantity) || 1, available) || 1)
                                    });
                                  }}
                                  className="min-w-[190px] rounded-lg border border-slate-200 bg-white px-2 py-2"
                                >
                                  {selectedDispatch.items.map(item => {
                                    const available = getRemainingReturnable(selectedDispatch.id, item.batchId);
                                    return (
                                      <option key={item.id} value={item.batchId} disabled={usedByOtherLines.has(item.batchId) || available <= 0}>
                                        {item.batch?.medicine?.medicineName || "Medicine"} {item.batch?.medicine?.strength || ""} — {item.batch?.batchNumber || item.batchId.slice(0, 8)}
                                      </option>
                                    );
                                  })}
                                </select>
                              </td>
                              <td className="px-3 py-3 font-semibold text-slate-700">{dispatchItem?.quantity ?? "—"}</td>
                              <td className="px-3 py-3 font-semibold text-emerald-700">{remaining}</td>
                              <td className="px-3 py-3">
                                <input type="number" min="1" max={remaining} value={line.quantity}
                                  onChange={e => updateDraft(index, { quantity: e.target.value })}
                                  className="w-24 rounded-lg border border-slate-200 px-2 py-2" />
                              </td>
                              <td className="px-3 py-3">
                                <select value={line.reason}
                                  onChange={e => updateDraft(index, { reason: e.target.value as ReturnReason })}
                                  className="min-w-[150px] rounded-lg border border-slate-200 px-2 py-2">
                                  {Object.entries(reasonLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                </select>
                              </td>
                              <td className="px-3 py-3">
                                <button type="button"
                                  onClick={() => setDraftLines(previous => previous.filter((_, i) => i !== index))}
                                  className="text-xs font-semibold text-rose-600">Remove</button>
                              </td>
                            </tr>
                          );
                        })}
                        {draftLines.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">Add a medicine to start this return request.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[11px] text-slate-500">Medicine and batch details are loaded from the selected delivered dispatch. Previously requested quantities are deducted from the available return quantity.</p>
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-700">Item descriptions (optional)</h4>
                    {draftLines.map((line, index) => { const item = getMedicineForBatch(line.batchId); return <div key={`${line.batchId}-${index}`} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3"><label className="mb-1.5 block text-xs font-semibold text-slate-700">{item?.batch?.medicine?.medicineName || "Medicine"} — Description</label><textarea rows={2} value={line.description} onChange={e => updateDraft(index, { description: e.target.value })} placeholder="Optional details about this medicine..." className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" /></div>; })}
                  </div>
                </div>
              </>
            )}
            <div><label className="mb-1 block text-xs font-semibold text-slate-600">Additional notes</label><textarea rows={2} value={createNotes} onChange={e => setCreateNotes(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder="Optional notes for the supplier..." /></div>
          </div>
          <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button onClick={() => setShowCreate(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600">Cancel</button>
            <button disabled={creating || !selectedDispatch || !draftLines.length || draftLines.some(line => !Number.isInteger(Number(line.quantity)) || Number(line.quantity) <= 0 || Number(line.quantity) > getRemainingReturnable(selectedDispatch.id, line.batchId))} onClick={() => void submitCreate()} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{creating && <Loader2 size={15} className="animate-spin" />}Submit Return</button>
          </div>
        </Modal>
      )}

      {showCancelConfirm && activeReturn && (
        <Modal title="Confirm return cancellation" onClose={() => setShowCancelConfirm(false)}>
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-100 bg-rose-50 p-4"><p className="font-semibold text-rose-900">Cancel unpicked return quantities?</p><p className="mt-1 text-sm text-rose-800">Already picked-up quantities and their records will be preserved. Only the remaining unpicked balance will be cancelled.</p></div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3"><button onClick={() => setShowCancelConfirm(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600">Keep request</button><button disabled={actionBusy} onClick={() => { setShowCancelConfirm(false); void runAction(() => cancelReturn(activeReturn.id, "Cancelled by buyer"), "Unpicked return balance cancelled."); }} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50">Confirm cancellation</button></div>
          </div>
        </Modal>
      )}

      {activeReturn && (
        <Modal title={`Return Details — ${activeReturn.returnNumber}`} onClose={() => setActiveReturn(null)} wide>
          <div className="space-y-5">
            <div className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-3">
              <Info label="Buyer" value={activeReturn.buyerCompany?.companyName || "—"} />
              <Info label="Seller" value={activeReturn.sellerCompany?.companyName || "—"} />
              <Info label="Current status" value={pretty(activeReturn.status)} />
              <Info label="Original PO" value={activeReturn.dispatch?.purchaseOrder?.orderNumber || "—"} />
              <Info label="Requested on" value={dateText(activeReturn.createdAt)} />
              <Info label="Return items" value={String(activeReturn.items.length)} />
            </div>

            <div>
              <h3 className="mb-2 text-sm font-bold text-slate-800">Medicine items</h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[650px] text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500"><tr><th className="px-3 py-2.5">Medicine / Batch</th><th className="px-3 py-2.5">Requested</th><th className="px-3 py-2.5">Approved</th><th className="px-3 py-2.5">Picked up</th><th className="px-3 py-2.5">Received</th><th className="px-3 py-2.5">Cancelled</th><th className="px-3 py-2.5">Inspected</th><th className="px-3 py-2.5">Reason</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">{activeReturn.items.map(item => <tr key={item.id}><td className="px-3 py-3"><p className="font-semibold text-slate-800">{medicineName(item)}</p><p className="text-slate-500">{item.batch?.batchNumber || item.batchId}</p></td><td className="px-3 py-3">{item.quantity}</td><td className="px-3 py-3">{item.approvedQuantity}</td><td className="px-3 py-3">{item.pickedUpQuantity}</td><td className="px-3 py-3">{item.receivedQuantity}</td><td className="px-3 py-3">{item.cancelledQuantity}</td><td className="px-3 py-3">{item.inspectedQuantity}</td><td className="px-3 py-3">{reasonLabels[item.reason]}{item.pickupDeadline && <p className="mt-1 text-[10px] text-amber-700">Pickup by: {dateText(item.pickupDeadline)}</p>}</td></tr>)}</tbody>
                </table>
              </div>
            </div>

            {activeReturn.statusHistory?.length ? <div><h3 className="mb-2 text-sm font-bold text-slate-800">Status timeline</h3><div className="space-y-3 border-l-2 border-slate-200 pl-4">{activeReturn.statusHistory.map(history => <div key={history.id} className="relative"><span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-blue-500 ring-4 ring-white" /><p className="text-sm font-semibold text-slate-800">{pretty(history.newStatus)}</p><p className="text-xs text-slate-500">{dateText(history.createdAt)} {history.remarks ? `· ${history.remarks}` : ""}</p></div>)}</div></div> : null}

            {activeReturn.resolution && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm"><p className="font-bold text-emerald-900">Resolution: {pretty(activeReturn.resolution.type)}</p><p className="mt-1 text-emerald-800">Amount: {activeReturn.resolution.amount ?? "—"} · Reference: {activeReturn.resolution.referenceNumber || "—"}</p><p className="mt-1 text-xs text-emerald-700">{activeReturn.resolution.notes || ""}</p></div>}

            {isSeller(activeReturn) && activeReturn.status === "REQUESTED" && (
              <ActionPanel title="Review request — Seller">
                <p className="text-xs text-slate-500">Approve all or part of each requested item. Set the pickup deadline for accepted quantities. Set quantity to zero to reject that item.</p>
                {activeReturn.items.map(item => <div key={item.id} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-3"><div className="sm:col-span-2"><p className="text-sm font-semibold">{medicineName(item)}</p><p className="text-xs text-slate-500">Requested: {item.quantity} · {reasonLabels[item.reason]}</p>{item.pickupDeadline && <p className="mt-1 text-xs font-medium text-amber-700">Pickup deadline: {dateText(item.pickupDeadline)}</p>}</div><div><label className="text-xs font-semibold text-slate-600">Approved quantity</label><input type="number" min="0" max={item.quantity} value={numbers[item.id] ?? String(item.quantity)} onChange={e => updateNumber(item.id, e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" /></div></div>)}
                <div><label className="text-xs font-semibold text-slate-600">Pickup deadline</label><input type="datetime-local" value={pickupDeadline} onChange={e => setPickupDeadline(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                <textarea rows={2} value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Review remarks / rejection notes" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                <ActionButton busy={actionBusy} onClick={submitReview}>Submit Review</ActionButton>
              </ActionPanel>
            )}

            {isBuyer(activeReturn) && activeReturn.status === "APPROVED" && (
              <ActionPanel title="Confirm pickup — Buyer">
                <p className="text-xs text-slate-500">Enter quantities handed over to the transporter. Buyer inventory is deducted when pickup is confirmed.</p>
                {activeReturn.items.filter(item => item.approvedQuantity > item.pickedUpQuantity + item.cancelledQuantity).map(item => <NumberField key={item.id} label={`${medicineName(item)} · remaining approved: ${item.approvedQuantity - item.pickedUpQuantity - item.cancelledQuantity}`} value={numbers[item.id] ?? String(item.approvedQuantity - item.pickedUpQuantity - item.cancelledQuantity)} onChange={v => updateNumber(item.id, v)} max={item.approvedQuantity - item.pickedUpQuantity - item.cancelledQuantity} />)}
                <ActionButton busy={actionBusy} onClick={submitPickup}>Confirm Pickup</ActionButton>
              </ActionPanel>
            )}

            {isSeller(activeReturn) && activeReturn.status === "IN_TRANSIT" && (
              <ActionPanel title="Receive returned medicines — Seller">
                <label className="block text-xs font-semibold text-slate-600">Receiving warehouse</label>
                <select value={destinationWarehouseId} onChange={e => setDestinationWarehouseId(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">{warehouses.map(w => <option key={w.id} value={w.id}>{w.warehouseName}</option>)}</select>
                {activeReturn.items.filter(item => item.pickedUpQuantity > item.receivedQuantity).map(item => <NumberField key={item.id} label={`${medicineName(item)} · pending receipt: ${item.pickedUpQuantity - item.receivedQuantity}`} value={numbers[item.id] ?? String(item.pickedUpQuantity - item.receivedQuantity)} onChange={v => updateNumber(item.id, v)} max={item.pickedUpQuantity - item.receivedQuantity} />)}
                <textarea rows={2} value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Receiving remarks" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                <ActionButton busy={actionBusy} onClick={submitReceive}>Confirm Receipt</ActionButton>
              </ActionPanel>
            )}

            {isSeller(activeReturn) && ["RECEIVED", "IN_TRANSIT"].includes(activeReturn.status) && activeReturn.items.some(item => item.receivedQuantity > item.inspectedQuantity) && (
              <ActionPanel title="Inspect returned medicines — Seller">
                <p className="text-xs text-slate-500">Inspect received quantities in stages. Each submission must account for the uninspected quantity shown for that item.</p>
                {activeReturn.items.filter(item => item.receivedQuantity > item.inspectedQuantity).map(item => <div key={item.id} className="space-y-2 rounded-lg border border-slate-200 p-3"><p className="text-sm font-semibold">{medicineName(item)} · Received: {item.receivedQuantity} · Already inspected: {item.inspectedQuantity} · Remaining: {item.receivedQuantity - item.inspectedQuantity}</p><div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{(["accepted", "defective", "expired", "quarantined"] as const).map((kind, i) => { const key = `${item.id}:${kind}`; const remaining = item.receivedQuantity - item.inspectedQuantity; const defaults = [remaining, 0, 0, 0]; return <div key={kind}><label className="text-[11px] font-semibold capitalize text-slate-500">{kind}</label><input type="number" min="0" value={numbers[key] ?? String(defaults[i])} onChange={e => updateNumber(key, e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" /></div>; })}</div></div>)}
                <textarea rows={2} value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Inspection remarks" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                <ActionButton busy={actionBusy} onClick={submitInspection}>Save Inspection</ActionButton>
              </ActionPanel>
            )}

            {isSeller(activeReturn) && activeReturn.status === "INSPECTED" && (
              <ActionPanel title="Resolve return — Seller">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><label className="text-xs font-semibold text-slate-600">Resolution type</label><select value={resolutionType} onChange={e => setResolutionType(e.target.value as typeof resolutionType)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"><option value="REFUND">Refund</option><option value="CREDIT_NOTE">Credit Note</option></select></div>
                  <div><label className="text-xs font-semibold text-slate-600">Amount (optional)</label><input type="number" min="0" value={resolutionAmount} onChange={e => setResolutionAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                  <div><label className="text-xs font-semibold text-slate-600">Reference number</label><input value={resolutionReference} onChange={e => setResolutionReference(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                  <div><label className="text-xs font-semibold text-slate-600">Resolution notes</label><input value={resolutionNotes} onChange={e => setResolutionNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                </div>
                <ActionButton busy={actionBusy} onClick={submitResolve}>Save Resolution</ActionButton>
              </ActionPanel>
            )}

            {isSeller(activeReturn) && activeReturn.status === "RESOLVED" && (
              <ActionPanel title="Complete return">
                <p className="text-sm text-slate-600">Confirm that the refund or credit note has been processed. A new medicine request must be created through a fresh Purchase Order.</p>
                <ActionButton busy={actionBusy} onClick={() => void runAction(() => completeReturn(activeReturn.id), "Return marked as completed.")}>Complete Return</ActionButton>
              </ActionPanel>
            )}

            {isBuyer(activeReturn) && ["REQUESTED", "APPROVED"].includes(activeReturn.status) && (
              <div className="flex justify-end border-t border-slate-100 pt-3"><button disabled={actionBusy} onClick={() => setShowCancelConfirm(true)} className="rounded-lg border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50">Cancel Unpicked Balance</button></div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

function Kpi({ title, value, icon, tone }: { title: string; value: number; icon: React.ReactNode; tone: string }) {
  const tones: Record<string, string> = { blue: "bg-blue-50 text-blue-600", amber: "bg-amber-50 text-amber-600", violet: "bg-violet-50 text-violet-600", green: "bg-emerald-50 text-emerald-600" };
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><p className="text-sm font-medium text-slate-500">{title}</p><span className={`rounded-xl p-2.5 ${tones[tone]}`}>{icon}</span></div><p className="mt-3 text-2xl font-bold text-slate-900">{value}</p></div>;
}
function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6"><div className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ${wide ? "max-w-5xl" : "max-w-2xl"}`}><div className="flex items-center justify-between border-b border-slate-200 px-5 py-4"><h2 className="font-bold text-slate-900">{title}</h2><button onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div><div className="overflow-y-auto p-5">{children}</div></div></div>;
}
function Info({ label, value }: { label: string; value: string }) { return <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-sm font-semibold text-slate-800">{value}</p></div>; }
function ActionPanel({ title, children }: { title: string; children: React.ReactNode }) { return <section className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/40 p-4"><h3 className="text-sm font-bold text-slate-900">{title}</h3>{children}</section>; }
function ActionButton({ busy, onClick, children }: { busy: boolean; onClick: () => void; children: React.ReactNode }) { return <div className="flex justify-end"><button disabled={busy} onClick={onClick} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50">{busy && <Loader2 size={15} className="animate-spin" />}{children}</button></div>; }
function NumberField({ label, value, onChange, max }: { label: string; value: string; onChange: (value: string) => void; max: number }) { return <div><label className="text-xs font-semibold text-slate-600">{label}</label><input type="number" min="0" max={max} value={value} onChange={e => onChange(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>; }

export default ReturnManagement;
