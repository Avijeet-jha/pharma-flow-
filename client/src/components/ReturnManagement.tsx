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
type DraftLine = { purchaseOrderId: string; dispatchId: string; batchId: string; quantity: string; reason: ReturnReason };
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
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [selectedSourceWarehouseId, setSelectedSourceWarehouseId] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [createNotes, setCreateNotes] = useState("");
  const [createStep, setCreateStep] = useState<1 | 2>(1);
  const [creating, setCreating] = useState(false);

  const [activeReturn, setActiveReturn] = useState<ReturnRequest | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [pickupDeadline, setPickupDeadline] = useState("");
  const [reviewDecisions, setReviewDecisions] = useState<Record<string, "ACCEPT" | "REJECT">>({});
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
  const supplierOptions = useMemo(() => {
    const suppliers = new Map<string, { id: string; name: string }>();
    eligibleDispatches.forEach(dispatch => {
      const po = dispatch.purchaseOrder;
      if (po?.sellerCompanyId && po.sellerCompany) suppliers.set(po.sellerCompanyId, { id: po.sellerCompanyId, name: po.sellerCompany.companyName });
    });
    return Array.from(suppliers.values());
  }, [eligibleDispatches]);
  const eligibleForSelection = useMemo(() => eligibleDispatches.filter(dispatch =>
    dispatch.purchaseOrder?.sellerCompanyId === selectedSupplierId &&
    dispatch.destinationWarehouseId === selectedSourceWarehouseId
  ), [eligibleDispatches, selectedSupplierId, selectedSourceWarehouseId]);
  const purchaseOrderOptions = useMemo(() => {
    const grouped = new Map<string, ReturnDispatch>();
    eligibleForSelection.forEach(dispatch => { if (dispatch.purchaseOrder?.id && !grouped.has(dispatch.purchaseOrder.id)) grouped.set(dispatch.purchaseOrder.id, dispatch); });
    return Array.from(grouped.values());
  }, [eligibleForSelection]);
  const loggedInUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "null") ||
        JSON.parse(sessionStorage.getItem("user") || "null") || {};
    } catch { return {}; }
  }, []);
  const displayedUser = loggedInUser.fullName || loggedInUser.name ||
    loggedInUser.username || loggedInUser.email || "Logged-in user";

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
    if (!selectedSupplierId || !selectedSourceWarehouseId || !draftLines.length) return;
    setCreating(true); setError(""); setSuccess("");
    try {
      const result = await createReturn({
        sourceWarehouseId: selectedSourceWarehouseId,
        notes: createNotes.trim() || undefined,
        items: draftLines.map(line => ({ dispatchId: line.dispatchId, batchId: line.batchId, quantity: Number(line.quantity), reason: line.reason })),
      });
      setShowCreate(false); setDraftLines([]); setCreateNotes(""); setSelectedSupplierId(""); setSelectedSourceWarehouseId(""); setCreateStep(1);
      setSuccess(`Return request ${result.returnNumber} created successfully.`);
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
    if (activeReturn.items.some(item => !reviewDecisions[item.id])) {
      setError("Choose Accept or Reject for every return item.");
      return;
    }
    const decisions = activeReturn.items.map(item => ({
      returnItemId: item.id,
      approvedQuantity: reviewDecisions[item.id] === "ACCEPT" ? item.quantity : 0,
      pickupDeadline: reviewDecisions[item.id] === "ACCEPT" ? pickupDeadline
        ? new Date(pickupDeadline).toISOString() : undefined : undefined,
      notes: remarks.trim() || undefined,
    }));
    if (decisions.some(item => item.approvedQuantity > 0 && !item.pickupDeadline)) {
      setError("Set a pickup deadline before accepting return items.");
      return;
    }
    void runAction(() => reviewReturn(activeReturn.id, {
      items: decisions,
      remarks: remarks.trim() || undefined,
    }), "Return decisions submitted.");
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
    if (selectedSupplierId && selectedSourceWarehouseId) setDraftLines(previous => [...previous, { purchaseOrderId: "", dispatchId: "", batchId: "", quantity: "", reason: "OTHER" }]);
  };
  const updateDraft = (index: number, patch: Partial<DraftLine>) => setDraftLines(previous => previous.map((line, i) => i === index ? { ...line, ...patch } : line));
  const getDispatchesForPO = (poId: string) => eligibleForSelection.filter(dispatch => dispatch.purchaseOrder?.id === poId);
  const getRemainingReturnable = (dispatchId: string, batchId: string) => {
    const selected = dispatches.find(dispatch => dispatch.id === dispatchId);
    if (!selected?.purchaseOrder || !selected.destinationWarehouseId) return 0;
    const delivered = dispatches.filter(dispatch => dispatch.status === "DELIVERED" && dispatch.purchaseOrder?.id === selected.purchaseOrder?.id && dispatch.destinationWarehouseId === selected.destinationWarehouseId)
      .reduce((sum, dispatch) => sum + dispatch.items.filter(item => item.batchId === batchId).reduce((v, item) => v + item.quantity, 0), 0);
    const reserved = returns.reduce((sum, record) => {
      if (record.sellerCompanyId !== selected.purchaseOrder?.sellerCompanyId || record.sourceWarehouseId !== selected.destinationWarehouseId || record.status === "REJECTED") return sum;
      return sum + record.items.filter(item => item.batchId === batchId && item.dispatch?.purchaseOrder?.id === selected.purchaseOrder?.id).reduce((v, item) => {
        if (record.status === "CANCELLED") return v + item.pickedUpQuantity;
        if (record.status === "REQUESTED") return v + item.quantity;
        if (record.status === "APPROVED") return v + Math.max(0, item.approvedQuantity - item.cancelledQuantity);
        return v + item.pickedUpQuantity;
      }, 0);
    }, 0);
    return Math.max(0, delivered - reserved);
  };
  const getSelectableBatchItems = (poId: string) => {
    const rows = getDispatchesForPO(poId);
    const batches = new Map<string, ReturnDispatch["items"][number]>();
    rows.forEach(dispatch => dispatch.items.forEach(item => { if (!batches.has(item.batchId)) batches.set(item.batchId, item); }));
    return Array.from(batches.values()).filter(item => {
      const dispatch = rows.find(row => row.items.some(line => line.batchId === item.batchId));
      return Boolean(dispatch && getRemainingReturnable(dispatch.id, item.batchId) > 0);
    });
  };
  const getDeliveredForPO = (poId: string, batchId: string) => getDispatchesForPO(poId).reduce((sum, dispatch) => sum + dispatch.items.filter(item => item.batchId === batchId).reduce((v, item) => v + item.quantity, 0), 0);
  const canContinueCreate = Boolean(selectedSupplierId && selectedSourceWarehouseId && draftLines.length > 0 && draftLines.every(line => {
    const available = line.dispatchId && line.batchId ? getRemainingReturnable(line.dispatchId, line.batchId) : 0;
    return line.purchaseOrderId && line.dispatchId && line.batchId && Number.isInteger(Number(line.quantity)) && Number(line.quantity) > 0 && Number(line.quantity) <= available;
  }));

  if (showCreate) {
    return (
      <div className="min-h-full space-y-6 rounded-2xl bg-slate-50 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-sm font-semibold text-blue-600">Return Management</p><h1 className="mt-1 text-2xl font-bold text-slate-900">Create Return Request</h1><p className="mt-1 text-sm text-slate-500">Complete both steps to submit one return request.</p></div>
          <button onClick={() => { setShowCreate(false); setCreateStep(1); }} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Back to Returns</button>
        </div>
        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        <div className="flex items-center gap-3 text-sm font-semibold">
          <span className={createStep===1 ? "rounded-full bg-blue-600 px-4 py-2 text-white" : "rounded-full bg-blue-100 px-4 py-2 text-blue-700"}>1. Add medicines</span>
          <div className="h-px flex-1 bg-slate-300"/>
          <span className={createStep===2 ? "rounded-full bg-blue-600 px-4 py-2 text-white" : "rounded-full bg-slate-200 px-4 py-2 text-slate-600"}>2. Verify & submit</span>
        </div>
        {createStep === 1 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <label className="mb-2 block text-sm font-semibold text-slate-700">Supplier</label>
            <select value={selectedSupplierId} onChange={e=>{setSelectedSupplierId(e.target.value);setSelectedSourceWarehouseId("");setDraftLines([]);}} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm"><option value="">Select supplier</option>{supplierOptions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
            {selectedSupplierId && <>
              <label className="mb-2 mt-4 block text-sm font-semibold text-slate-700">Source warehouse</label>
              <select value={selectedSourceWarehouseId} onChange={e=>{setSelectedSourceWarehouseId(e.target.value);setDraftLines([]);}} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm"><option value="">Select source warehouse</option>{Array.from(new Map(eligibleDispatches.filter(d=>d.purchaseOrder?.sellerCompanyId===selectedSupplierId).map(d=>[d.destinationWarehouseId,d.destinationWarehouse])).entries()).map(([id,w])=><option key={id} value={id}>{w?.warehouseName||"Warehouse"}</option>)}</select>
            </>}
            {selectedSupplierId && selectedSourceWarehouseId && <>
              <div className="mt-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-800">All return items must belong to this supplier and source warehouse. You can add items from multiple delivered purchase orders.</div>
              <div className="mt-6"><h2 className="font-bold text-slate-900">Medicines to return</h2><p className="text-sm text-slate-500">Each row has its own PO and batch. Medicine options are filtered by the selected PO.</p></div>
              <div className="mt-3 max-h-[480px] overflow-auto rounded-xl border border-slate-200"><table className="w-full min-w-[900px] text-left text-xs sm:text-sm"><thead className="sticky top-0 bg-slate-50 text-slate-500"><tr><th className="px-3 py-3">Purchase Order</th><th className="px-3 py-3">Medicine / Batch</th><th className="px-3 py-3">Delivered</th><th className="px-3 py-3">Available</th><th className="px-3 py-3">Return Qty</th><th className="px-3 py-3">Reason</th></tr></thead><tbody className="divide-y divide-slate-100">
                {draftLines.map((line,index)=>{const options=line.purchaseOrderId?getSelectableBatchItems(line.purchaseOrderId):[];const available=line.dispatchId&&line.batchId?getRemainingReturnable(line.dispatchId,line.batchId):0;const used=new Set(draftLines.filter((_,i)=>i!==index).map(row=>row.purchaseOrderId+"|"+row.batchId));return <tr key={index}>
                  <td className="px-3 py-3"><select value={line.purchaseOrderId} onChange={e=>{const po=e.target.value;const first=getDispatchesForPO(po)[0];updateDraft(index,{purchaseOrderId:po,dispatchId:first?.id||"",batchId:"",quantity:""});}} className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2"><option value="">Select PO</option>{purchaseOrderOptions.map(d=><option key={d.purchaseOrder!.id} value={d.purchaseOrder!.id}>{d.purchaseOrder?.orderNumber||d.purchaseOrder!.id}</option>)}</select></td>
                  <td className="px-3 py-3"><select value={line.batchId} disabled={!line.purchaseOrderId} onChange={e=>{const batch=e.target.value;const dispatch=getDispatchesForPO(line.purchaseOrderId).find(d=>d.items.some(item=>item.batchId===batch));updateDraft(index,{batchId:batch,dispatchId:dispatch?.id||"",quantity:""});}} className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2 disabled:bg-slate-50"><option value="">Select medicine / batch</option>{options.map(item=><option key={item.batchId} value={item.batchId} disabled={used.has(line.purchaseOrderId+"|"+item.batchId)}>{item.batch?.medicine?.medicineName||"Medicine"} {item.batch?.medicine?.strength||""} — {item.batch?.batchNumber||item.batchId.slice(0,8)}</option>)}</select></td>
                  <td className="px-3 py-3">{line.batchId?getDeliveredForPO(line.purchaseOrderId,line.batchId):"—"}</td><td className="px-3 py-3 font-semibold text-emerald-700">{line.batchId?available:"—"}</td>
                  <td className="px-3 py-3"><input type="number" min="1" max={available} value={line.quantity} disabled={!line.batchId} onChange={e=>updateDraft(index,{quantity:e.target.value})} className="w-24 rounded-lg border border-slate-200 px-2 py-2 disabled:bg-slate-50" placeholder="Qty"/></td>
                  <td className="px-3 py-3"><div className="flex items-center gap-1"><select value={line.reason} onChange={e=>updateDraft(index,{reason:e.target.value as ReturnReason})} className="rounded-lg border border-slate-200 px-2 py-2">{Object.entries(reasonLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><button type="button" onClick={()=>setDraftLines(rows=>rows.filter((_,i)=>i!==index))} className="px-1 font-bold text-rose-600">×</button></div></td>
                </tr>;})}
                {draftLines.length===0&&<tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No medicine rows. Add a medicine below.</td></tr>}
              </tbody></table></div>
              <div className="mt-3 flex justify-end"><button type="button" onClick={addDraftLine} className="inline-flex items-center gap-2 rounded-lg border border-blue-200 px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-50"><Plus size={16}/>Add Medicine</button></div>
            </>}
            <div className="mt-6 flex justify-end"><button disabled={!canContinueCreate} onClick={()=>{setError("");setCreateStep(2);}} className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-bold text-white disabled:opacity-40">Next: Verify Request</button></div>
          </section>
        ) : (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
              <h2 className="mb-4 text-lg font-bold text-slate-900">Return Request Details</h2>
              <div className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-3">
                <Info label="Return ID" value="Generated automatically on submission"/>
                <Info label="Request Date" value={new Date().toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"})}/>
                <Info label="Requested By" value={String(displayedUser)}/>
                <Info label="Supplier" value={supplierOptions.find(s=>s.id===selectedSupplierId)?.name||"—"}/><Info label="Purchase Orders" value={String(new Set(draftLines.map(line=>line.purchaseOrderId)).size)}/><Info label="Source Warehouse" value={warehouses.find(w=>w.id===selectedSourceWarehouseId)?.warehouseName||"—"}/>
                <Info label="Company" value={String(loggedInUser.companyName || loggedInUser.company?.companyName || "Current company")}/>
                <Info label="Role" value={pretty(String(loggedInUser.role || ""))}/>
              </div>
              <h3 className="mb-3 mt-6 font-bold text-slate-900">Verify medicines</h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-slate-500"><tr><th className="px-3 py-3">Purchase Order</th><th className="px-3 py-3">Medicine / Batch</th><th className="px-3 py-3">Quantity</th><th className="px-3 py-3">Reason</th></tr></thead><tbody className="divide-y divide-slate-100">{draftLines.map((line,index)=>{const item=getSelectableBatchItems(line.purchaseOrderId).find(entry=>entry.batchId===line.batchId);const po=getDispatchesForPO(line.purchaseOrderId)[0]?.purchaseOrder;return <tr key={index}><td className="px-3 py-3">{po?.orderNumber||"—"}</td><td className="px-3 py-3">{item?.batch?.medicine?.medicineName||"Medicine"} {item?.batch?.medicine?.strength||""} — {item?.batch?.batchNumber||line.batchId}</td><td className="px-3 py-3">{line.quantity}</td><td className="px-3 py-3">{reasonLabels[line.reason]}</td></tr>;})}</tbody></table></div>
              <label className="mb-2 mt-6 block text-sm font-semibold text-slate-700">Description / Notes for this return request</label>
              <textarea rows={4} value={createNotes} onChange={e=>setCreateNotes(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-3 text-sm focus:border-blue-500 focus:outline-none" placeholder="Add a common description for the entire return request..."/>
            </section>
            <div className="flex flex-wrap justify-between gap-3 border-t border-slate-200 pt-4">
              <button onClick={()=>setCreateStep(1)} className="rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-600">Back to Step 1</button>
              <button disabled={creating || !canContinueCreate} onClick={()=>void submitCreate()} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50">{creating&&<Loader2 size={16} className="animate-spin"/>}Create Return Request</button>
            </div>
          </>
        )}
      </div>
    );
  }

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
                      <p className="mt-1 text-xs text-slate-500">{record.items.length} item(s) · {new Set(record.items.map(item=>item.dispatch?.purchaseOrder?.id).filter(Boolean)).size} PO(s)</p>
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
              <Info label="Return ID" value={activeReturn.returnNumber} />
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
                <p className="text-xs text-slate-500">Accept or reject each item as a whole. Accepted items proceed to pickup; rejected items are excluded.</p>
                {activeReturn.items.map(item => {
                  const decision = reviewDecisions[item.id];
                  const deliveredLine = item.dispatch?.items?.find(line => line.batchId === item.batchId);
                  return <div key={item.id} className="space-y-3 rounded-lg border border-slate-200 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div><p className="text-sm font-semibold text-slate-800">{medicineName(item)}</p><p className="text-xs text-slate-500">Batch: {item.batch?.batchNumber || item.batchId} · Requested: {item.quantity} · {reasonLabels[item.reason]}</p>
                        <p className="mt-1 text-xs text-slate-500">PO: {item.dispatch?.purchaseOrder?.orderNumber || "—"} · Dispatch: {item.dispatch?.id || item.dispatchId} · Delivered: {dateText(item.dispatch?.deliveredAt)} · Original delivered qty for this batch: {deliveredLine?.quantity ?? "—"}</p>
                      </div>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setReviewDecisions(prev => ({ ...prev, [item.id]: "ACCEPT" }))} className={`rounded-lg px-3 py-2 text-xs font-bold ${decision === "ACCEPT" ? "bg-emerald-600 text-white" : "border border-slate-200 text-slate-600"}`}>Accept</button>
                        <button type="button" onClick={() => setReviewDecisions(prev => ({ ...prev, [item.id]: "REJECT" }))} className={`rounded-lg px-3 py-2 text-xs font-bold ${decision === "REJECT" ? "bg-rose-600 text-white" : "border border-slate-200 text-slate-600"}`}>Reject</button>
                      </div>
                    </div>
                    <p className={`text-xs font-semibold ${decision === "ACCEPT" ? "text-emerald-700" : decision === "REJECT" ? "text-rose-700" : "text-amber-700"}`}>{decision === "ACCEPT" ? `Accepting all ${item.quantity} requested units` : decision === "REJECT" ? "Rejecting the complete item" : "Decision required"}</p>
                  </div>;
                })}
                <div><label className="text-xs font-semibold text-slate-600">Pickup deadline for accepted items</label><input type="datetime-local" value={pickupDeadline} onChange={e => setPickupDeadline(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                <textarea rows={2} value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Comments for the buyer (optional)" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                <ActionButton busy={actionBusy} onClick={submitReview}>Submit Decisions</ActionButton>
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
