import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { A4PrintDocument } from '../components/A4PrintDocument';
import { AppShell } from '../components/AppShell';
import { QuickPartyModal } from '../components/QuickPartyModal';
import { useAppState } from '../context/AppContext';
import {
  calculateDiscountedDocument,
  fetchQuotations,
  saveDeliveryOrder,
  type DeliveryOrderItemLine,
  type DiscountMode,
  type QuotationRecord,
} from '../services/documentChainService';
import {
  fetchItemMasters,
  fetchLedgers,
  type ItemMasterRecord,
  type LedgerRecord,
} from '../services/mastersService';
import { triggerPrintPdf } from '../services/reportService';

interface DispatchRow extends DeliveryOrderItemLine {
  localId: number;
  discount_mode: DiscountMode;
  discount_value: number;
}

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

const todayISO = () => new Date().toISOString().slice(0, 10);

function mapQuotationToRows(q: QuotationRecord): DispatchRow[] {
  return q.items.map((it, idx) => ({
    localId: idx + 1,
    quotation_item_id: it.id ?? null,
    item_id: it.item_id ?? null,
    description: it.description,
    ordered_qty: it.qty,
    prev_delivered_qty: 0,
    delivered_qty: it.qty,
    uom: it.uom,
    rate: it.rate,
    discount_mode: it.discount_mode || 'pct',
    discount_value: it.discount_value ?? it.discount_pct ?? 0,
    vat_rate: it.vat_rate,
  }));
}

export const DeliveryNoteDispatch: React.FC = () => {
  const { activeCompany } = useAppState();
  const navigate = useNavigate();
  const location = useLocation();
  const passedQuotation = (location.state as { fromQuotation?: QuotationRecord } | null)
    ?.fromQuotation;

  const [allQuotations, setAllQuotations] = useState<QuotationRecord[]>(
    passedQuotation ? [passedQuotation] : []
  );
  const [catalog, setCatalog] = useState<ItemMasterRecord[]>([]);
  const [customers, setCustomers] = useState<LedgerRecord[]>([]);

  const [selectedQuoteId, setSelectedQuoteId] = useState<string>(passedQuotation?.id ?? '');
  const [doNo, setDoNo] = useState(
    () => `DO-2026-${String(Math.floor(100 + Math.random() * 899))}`
  );
  const [dispatchDate, setDispatchDate] = useState(todayISO);
  const [customer, setCustomer] = useState(passedQuotation?.customer_name ?? '');
  const [project, setProject] = useState(passedQuotation?.project_name ?? '');
  const [vehicleReceiver, setVehicleReceiver] = useState('');
  const [overallDiscountStr, setOverallDiscountStr] = useState(
    passedQuotation && passedQuotation.overall_discount > 0
      ? passedQuotation.overall_discount.toFixed(3)
      : ''
  );
  const [rows, setRows] = useState<DispatchRow[]>(
    passedQuotation
      ? mapQuotationToRows(passedQuotation)
      : [
          {
            localId: 1,
            description: '',
            ordered_qty: 1,
            prev_delivered_qty: 0,
            delivered_qty: 1,
            uom: 'Pcs',
            rate: 0,
            discount_mode: 'pct',
            discount_value: 0,
            vat_rate: 5,
          },
        ]
  );
  const [saving, setSaving] = useState(false);
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(
    passedQuotation
      ? {
          tone: 'info',
          text: `Carried forward ${passedQuotation.items.length} item(s), prices, and discounts from Quotation ${passedQuotation.quote_no}.`,
        }
      : null
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchQuotations(activeCompany),
      fetchItemMasters(activeCompany),
      fetchLedgers(activeCompany),
    ]).then(([qRes, itemRes, ledRes]) => {
      if (!active) return;
      if (qRes.data) setAllQuotations(qRes.data);
      if (itemRes.data) setCatalog(itemRes.data);
      if (ledRes.data) {
        setCustomers(ledRes.data.filter((l) => l.group_name === 'Sundry Debtors'));
      }
    });
    return () => {
      active = false;
    };
  }, [activeCompany]);

  const activeQuotations = useMemo(() => {
    const today = todayISO();
    return allQuotations.filter((q) => {
      if (q.id === selectedQuoteId || q.status === 'converted') return true;
      if (!q.valid_until) return true;
      return q.valid_until >= today;
    });
  }, [allQuotations, selectedQuoteId]);

  const hiddenExpiredCount = allQuotations.length - activeQuotations.length;

  const handleSelectQuotation = (qId: string) => {
    setSelectedQuoteId(qId);
    if (!qId) {
      setOverallDiscountStr('');
      setToast({ tone: 'info', text: 'Direct Delivery Order mode — add items directly below.' });
      return;
    }
    const q = activeQuotations.find((x) => x.id === qId);
    if (!q) return;
    setCustomer(q.customer_name);
    setProject(q.project_name);
    setOverallDiscountStr(q.overall_discount > 0 ? q.overall_discount.toFixed(3) : '');
    if (q.items.length > 0) {
      setRows(mapQuotationToRows(q));
      setToast({
        tone: 'info',
        text: `Auto-carried forward ${q.items.length} item(s), OMR rates, and discounts from ${q.quote_no}.`,
      });
    }
  };

  const applyCatalogItem = (localId: number, itemId: string) => {
    const item = catalog.find((c) => c.id === itemId);
    if (!item) return;
    setRows((prev) =>
      prev.map((r) =>
        r.localId === localId
          ? {
              ...r,
              item_id: item.id ?? null,
              description: item.name,
              uom: item.uom,
              rate: item.sales_rate || r.rate,
              vat_rate: item.is_taxable && item.tax_treatment === 'standard' ? 5 : 0,
            }
          : r
      )
    );
  };

  const addDirectLine = () => {
    setRows((prev) => [
      ...prev,
      {
        localId: Date.now(),
        description: '',
        ordered_qty: 1,
        prev_delivered_qty: 0,
        delivered_qty: 1,
        uom: 'Pcs',
        rate: 0,
        discount_mode: 'pct',
        discount_value: 0,
        vat_rate: 5,
      },
    ]);
  };

  const updateRow = <K extends keyof DispatchRow>(
    localId: number,
    field: K,
    value: DispatchRow[K]
  ) => {
    setRows((prev) => prev.map((r) => (r.localId === localId ? { ...r, [field]: value } : r)));
  };

  const removeRow = (localId: number) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.localId !== localId) : prev));
  };

  const overallDiscount = parseFloat(overallDiscountStr) || 0;
  const calc = useMemo(
    () =>
      calculateDiscountedDocument(
        rows.map((r) => ({ ...r, qty: r.delivered_qty })),
        overallDiscount
      ),
    [rows, overallDiscount]
  );

  const selectedCustomerLedger = useMemo(
    () => customers.find((c) => c.name.toLowerCase() === customer.toLowerCase()),
    [customers, customer]
  );

  const handleSaveDO = async (convertToInvoice: boolean) => {
    if (!customer.trim()) {
      setToast({ tone: 'error', text: 'Please select or enter a Customer before saving.' });
      return;
    }
    const validRows = rows.filter((r) => r.description.trim() && r.delivered_qty > 0);
    if (validRows.length === 0) {
      setToast({
        tone: 'error',
        text: 'Add at least one item with a description and quantity greater than 0.',
      });
      return;
    }

    setSaving(true);
    const res = await saveDeliveryOrder(activeCompany, {
      do_no: doNo,
      dispatch_date: dispatchDate,
      quotation_id: selectedQuoteId || null,
      customer_name: customer.trim(),
      project_name: project.trim() || 'Head Office',
      vehicle_receiver: vehicleReceiver.trim(),
      overall_discount: overallDiscount,
      items: validRows.map((r) => ({
        ...r,
        ordered_qty: selectedQuoteId ? r.ordered_qty : r.delivered_qty,
      })),
    });
    setSaving(false);

    if (res.error || !res.data) {
      setToast({ tone: 'error', text: res.error || 'Could not save Delivery Order.' });
      return;
    }

    if (convertToInvoice) {
      navigate('/document-chain', {
        state: { stage: 'invoice', preselectDoNo: res.data.do_no },
      });
    } else {
      setToast({
        tone: 'success',
        text: `Delivery Order ${res.data.do_no} saved (OMR ${fmtOMR(
          res.data.subtotal_ex_vat
        )} net ex-VAT).`,
      });
      setDoNo(`DO-2026-${String(Math.floor(100 + Math.random() * 899))}`);
    }
  };

  return (
    <AppShell activeCategory="sales">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-40 lg:pb-28">
        <div className="max-w-5xl mx-auto flex flex-col gap-3 md:gap-gutter-lg screen-only">
          {/* Mobile Stitch Header (< 768px) */}
          <div className="md:hidden flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => navigate('/apps')}
                aria-label="Back to Apps"
                className="w-8 h-8 rounded-full bg-white/80 border border-white/90 shadow-sm flex items-center justify-center text-light-on-surface-variant shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]">arrow_back</span>
              </button>
              <div className="min-w-0">
                <h1 className="font-title text-title-sm text-light-on-surface truncate">
                  Delivery Note · {doNo}
                </h1>
                <p className="font-label text-label-sm text-light-on-surface-variant truncate">
                  {selectedQuoteId ? 'Linked to Quotation' : 'Direct DO'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveDO(true)}
              className="px-3 py-1.5 rounded-full bg-gradient-to-r from-emerald-700 to-teal-700 text-white font-label text-label-sm shadow-sm shrink-0 disabled:opacity-60"
            >
              Invoice DO
            </button>
          </div>

          {/* Desktop Page Header (>= 768px) */}
          <div className="hidden md:flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Delivery Note (DO) Dispatch
                </h1>
                <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container">
                  {doNo}
                </span>
                <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-success-container text-on-success-container">
                  {selectedQuoteId ? 'Linked to Quotation' : 'Direct DO'}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Create a Direct DO or carry forward items &amp; discounts from any non-expired
                Quotation.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                onClick={() => setPrintPreviewOpen(true)}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container text-light-on-surface"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  visibility
                </span>
                <span className="font-label text-label-md">Preview A4</span>
              </button>
              <button
                type="button"
                onClick={() => triggerPrintPdf(`${activeCompany}_DeliveryOrder_${doNo}`)}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container text-light-on-surface"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  print
                </span>
                <span className="font-label text-label-md">Print / Save PDF</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveDO(false)}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container text-light-on-surface disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  save
                </span>
                <span className="font-label text-label-md">{saving ? 'Saving...' : 'Save DO'}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveDO(true)}
                className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 transition-opacity disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  receipt_long
                </span>
                <span className="font-label text-label-md">Save &amp; Convert to Invoice</span>
              </button>
            </div>
          </div>

          {toast && (
            <div
              className={`px-gutter-lg py-gutter-sm rounded border border-hairline-border flex items-center justify-between gap-3 ${
                toast.tone === 'success'
                  ? 'bg-success-container text-on-success-container'
                  : toast.tone === 'error'
                  ? 'bg-light-error-container text-light-on-error-container'
                  : 'bg-light-primary-container text-light-on-primary-container'
              }`}
            >
              <span className="font-label text-label-md">{toast.text}</span>
              <button type="button" onClick={() => setToast(null)} aria-label="Dismiss message">
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* Dispatch Header Card */}
          <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">DO #</span>
              <input
                type="text"
                value={doNo}
                onChange={(e) => setDoNo(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface-container-low border border-hairline-border font-mono text-mono-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Dispatch Date
              </span>
              <input
                type="date"
                value={dispatchDate}
                onChange={(e) => setDispatchDate(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-mono text-mono-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Optional: Convert from Quotation
                {hiddenExpiredCount > 0 ? ` (${hiddenExpiredCount} expired hidden)` : ''}
              </span>
              <select
                value={selectedQuoteId}
                onChange={(e) => handleSelectQuotation(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-mono text-mono-sm text-light-primary"
              >
                <option value="">— Direct DO (No Quotation) —</option>
                {activeQuotations.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.quote_no} · {q.customer_name}
                    {q.valid_until ? ` (Valid ${q.valid_until})` : ''}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Customer <span className="text-light-error">*</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPartyModalOpen(true)}
                  className="font-label text-label-sm text-light-primary hover:underline inline-flex items-center gap-0.5"
                >
                  <span className="material-symbols-outlined text-[14px]">add</span>
                  New Customer
                </button>
              </div>
              <input
                type="text"
                list="do-customer-list"
                placeholder="Select or type customer name..."
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface"
              />
              <datalist id="do-customer-list">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Project / Site
              </span>
              <input
                type="text"
                placeholder="e.g. Al Khoudh Commercial Tower"
                value={project}
                onChange={(e) => setProject(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Vehicle / Receiver Name
              </span>
              <input
                type="text"
                placeholder="e.g. Truck OM-4419 · Site Receiver"
                value={vehicleReceiver}
                onChange={(e) => setVehicleReceiver(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface"
              />
            </label>
          </article>

          {/* Dispatch Quantity & Discount Table */}
          <article className="bg-white/75 md:bg-light-surface/85 backdrop-blur-xl border border-white/90 md:border-hairline-border/80 rounded-2xl md:rounded-md shadow-sm md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
            <header className="px-4 md:px-gutter-lg py-2.5 md:py-gutter-md bg-white/55 md:bg-light-surface-container-low border-b border-hairline-border/70 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-title text-title-sm text-light-on-surface">
                <span className="md:hidden">Dispatch Quantities</span>
                <span className="hidden md:inline">Dispatch Line Items (Carries Forward Discounts)</span>
              </h2>
              <div className="flex items-center gap-gutter-md">
                <span className="hidden md:inline font-mono text-mono-sm tabular-nums text-light-primary">
                  Net Dispatch (Ex-VAT): OMR {fmtOMR(calc.netTaxableSubtotal)}
                </span>
                <button
                  type="button"
                  onClick={addDirectLine}
                  className="inline-flex items-center gap-1 px-2.5 md:px-3 py-1 rounded-full md:rounded bg-white md:bg-light-surface border border-hairline-border font-label text-label-sm text-emerald-700 md:text-light-primary hover:bg-light-surface-container"
                >
                  <span className="material-symbols-outlined text-[15px]">add</span>
                  Add Item
                </button>
              </div>
            </header>

            {/* Mobile Stacked Dispatch Cards (< 768px) — Stitch Layout */}
            <div className="md:hidden divide-y divide-hairline-border/70">
              {calc.lines.map((r) => (
                <div key={r.localId} className="p-3.5 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                      {catalog.length > 0 && (
                        <select
                          value={r.item_id ?? ''}
                          onChange={(e) => applyCatalogItem(r.localId, e.target.value)}
                          className="w-full min-h-9 px-2.5 py-1 rounded-xl border border-hairline-border bg-white/90 font-label text-label-sm text-emerald-800"
                        >
                          <option value="">— Pick from Item Master —</option>
                          {catalog.map((c) => (
                            <option key={c.id ?? c.sku} value={c.id ?? ''}>
                              {c.sku} · {c.name} ({c.uom})
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        placeholder="Item description..."
                        value={r.description}
                        onChange={(e) => updateRow(r.localId, 'description', e.target.value)}
                        className="w-full min-h-9 px-2.5 py-1 rounded-xl border border-hairline-border bg-white/85 font-body text-body-sm"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeRow(r.localId)}
                      aria-label="Remove line"
                      className="p-1.5 rounded-full bg-light-error-container/50 text-light-error shrink-0"
                    >
                      <span className="material-symbols-outlined text-[16px]">delete</span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Delivering Now ({r.uom}):
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.001"
                      value={r.delivered_qty}
                      onChange={(e) =>
                        updateRow(r.localId, 'delivered_qty', Math.max(0, parseFloat(e.target.value) || 0))
                      }
                      className="w-24 min-h-10 rounded-xl border border-hairline-border bg-white/90 px-2.5 py-1 font-mono text-mono-sm tabular-nums text-right text-emerald-700 font-semibold"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-0.5">
                      <span className="font-label text-[10px] text-light-on-surface-variant">Rate (OMR)</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.001"
                        value={r.rate}
                        onChange={(e) => updateRow(r.localId, 'rate', parseFloat(e.target.value) || 0)}
                        className="min-h-9 w-full px-2 py-1 rounded-xl border border-hairline-border bg-white/90 font-mono text-mono-sm text-right"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="font-label text-[10px] text-light-on-surface-variant">VAT %</span>
                      <select
                        value={r.vat_rate}
                        onChange={(e) => updateRow(r.localId, 'vat_rate', parseFloat(e.target.value) || 0)}
                        className="min-h-9 w-full px-2 py-1 rounded-xl border border-hairline-border bg-white/90 font-mono text-mono-sm"
                      >
                        <option value={5}>5%</option>
                        <option value={0}>0%</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-hairline-border/50">
                    <span className="font-label text-[11px] text-light-on-surface-variant">
                      Net Ex-VAT
                    </span>
                    <span className="font-mono text-title-sm font-semibold tabular-nums text-emerald-700">
                      OMR {fmtOMR(r.netTaxable)}
                    </span>
                  </div>
                </div>
              ))}
              <div className="px-4 py-3 bg-white/60 flex items-center justify-between">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Dispatch Value (Ex-VAT)
                </span>
                <span className="font-mono text-title-sm font-semibold tabular-nums text-emerald-700">
                  OMR {fmtOMR(calc.netTaxableSubtotal)}
                </span>
              </div>
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-hairline-border">
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm">
                      Item &amp; Description
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-24 text-right">
                      Deliver Qty
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-16">
                      UOM
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-28 text-right">
                      Rate (OMR)
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-36 text-right">
                      Discount (% / OMR)
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-20 text-right">
                      VAT %
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-28 text-right">
                      Net Ex-VAT
                    </th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {calc.lines.map((r) => (
                    <tr key={r.localId}>
                      <td className="px-gutter-md py-gutter-sm">
                        <div className="flex flex-col gap-1">
                          {catalog.length > 0 && (
                            <select
                              value={r.item_id ?? ''}
                              onChange={(e) => applyCatalogItem(r.localId, e.target.value)}
                              className="w-full px-2 py-1 rounded border border-hairline-border bg-light-surface-container-low font-label text-label-sm text-light-primary"
                            >
                              <option value="">— Pick from Item Master —</option>
                              {catalog.map((c) => (
                                <option key={c.id ?? c.sku} value={c.id ?? ''}>
                                  {c.sku} · {c.name} ({c.uom})
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="text"
                            placeholder="Item description..."
                            value={r.description}
                            onChange={(e) => updateRow(r.localId, 'description', e.target.value)}
                            className="w-full px-2 py-1 rounded border border-hairline-border font-body text-body-sm"
                          />
                        </div>
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        <input
                          type="number"
                          min={0}
                          step="0.001"
                          value={r.delivered_qty}
                          onChange={(e) =>
                            updateRow(
                              r.localId,
                              'delivered_qty',
                              Math.max(0, parseFloat(e.target.value) || 0)
                            )
                          }
                          className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm tabular-nums text-right text-light-primary"
                        />
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        <input
                          type="text"
                          value={r.uom}
                          onChange={(e) => updateRow(r.localId, 'uom', e.target.value)}
                          className="w-full px-2 py-1 rounded border border-hairline-border text-body-sm"
                        />
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        <input
                          type="number"
                          step="0.001"
                          value={r.rate}
                          onChange={(e) =>
                            updateRow(r.localId, 'rate', parseFloat(e.target.value) || 0)
                          }
                          className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm tabular-nums text-right"
                        />
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step={r.discount_mode === 'pct' ? '0.5' : '0.001'}
                            min={0}
                            value={r.discount_value}
                            onChange={(e) =>
                              updateRow(
                                r.localId,
                                'discount_value',
                                Math.max(0, parseFloat(e.target.value) || 0)
                              )
                            }
                            className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm tabular-nums text-right"
                          />
                          <select
                            value={r.discount_mode}
                            onChange={(e) =>
                              updateRow(r.localId, 'discount_mode', e.target.value as DiscountMode)
                            }
                            className="px-1.5 py-1 rounded border border-hairline-border font-mono text-[11px] bg-light-surface"
                          >
                            <option value="pct">%</option>
                            <option value="omr">OMR</option>
                          </select>
                        </div>
                      </td>
                      <td className="px-gutter-md py-gutter-sm text-right">
                        <select
                          value={r.vat_rate}
                          onChange={(e) =>
                            updateRow(r.localId, 'vat_rate', parseFloat(e.target.value) || 0)
                          }
                          className="px-1.5 py-1 rounded border border-hairline-border font-mono text-mono-sm bg-light-surface"
                        >
                          <option value={5}>5%</option>
                          <option value={0}>0%</option>
                        </select>
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right font-medium">
                        {fmtOMR(r.netTaxable)}
                      </td>
                      <td className="px-2 py-gutter-sm text-right">
                        <button
                          type="button"
                          onClick={() => removeRow(r.localId)}
                          aria-label="Remove line"
                          className="text-light-on-surface-variant hover:text-light-error"
                        >
                          <span className="material-symbols-outlined text-[16px]">delete</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-gutter-lg py-gutter-sm bg-light-surface-container-low border-t border-hairline-border flex items-center justify-end gap-4">
              <label className="flex items-center gap-2">
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Overall Discount (OMR):
                </span>
                <input
                  type="number"
                  step="0.001"
                  min={0}
                  placeholder="0.000"
                  value={overallDiscountStr}
                  onChange={(e) => setOverallDiscountStr(e.target.value)}
                  className="w-28 px-2 py-0.5 rounded border border-hairline-border bg-light-surface font-mono text-mono-sm text-right"
                />
              </label>
              <span className="font-mono text-mono-sm font-semibold text-light-primary">
                Net Ex-VAT: OMR {fmtOMR(calc.netTaxableSubtotal)}
              </span>
            </div>
          </article>
        </div>

        {/* A4 Print & PDF Output */}
        <A4PrintDocument
          previewOpen={printPreviewOpen}
          onClosePreview={() => setPrintPreviewOpen(false)}
          companyName={activeCompany}
          documentTitle="DELIVERY ORDER"
          documentNo={doNo}
          documentDate={dispatchDate}
          partyLabel="Delivered To"
          partyName={customer}
          partyTrn={selectedCustomerLedger?.trn || undefined}
          partyAddress={selectedCustomerLedger?.address || undefined}
          projectName={project}
          extraMeta={[
            { label: 'Vehicle / Receiver', value: vehicleReceiver || 'Site Delivery' },
          ]}
          itemLines={calc.lines.map((l) => ({
            description: l.description,
            qty: l.delivered_qty,
            uom: l.uom,
            rate: l.rate,
            discountOMR: l.lineDiscountOMR + l.allocatedOverallDisc,
            taxableOMR: l.netTaxable,
            vatRate: l.vat_rate,
            vatOMR: l.vatAmount,
            totalOMR: l.lineTotal,
          }))}
          grossSubtotal={calc.grossSubtotal}
          lineDiscountTotal={calc.lineDiscountTotal}
          overallDiscount={calc.overallDiscount}
          netTaxableSubtotal={calc.netTaxableSubtotal}
          vatTotal={calc.vatTotal}
          grandTotal={calc.grandTotal}
          notesOrTerms="Goods received in good order and condition at site."
        />

        <QuickPartyModal
          open={partyModalOpen}
          companyName={activeCompany}
          defaultKind="customer"
          onClose={() => setPartyModalOpen(false)}
          onSaved={(saved) => {
            setCustomers((prev) => [...prev, saved]);
            setCustomer(saved.name);
            setToast({ tone: 'success', text: `Created and selected Customer "${saved.name}".` });
          }}
        />
      </main>
    </AppShell>
  );
};
