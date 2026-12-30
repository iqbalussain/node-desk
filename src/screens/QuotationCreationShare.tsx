import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { A4PrintDocument } from '../components/A4PrintDocument';
import { AppShell } from '../components/AppShell';
import { QuickPartyModal } from '../components/QuickPartyModal';
import { useAppState } from '../context/AppContext';
import {
  calculateDiscountedDocument,
  saveQuotation,
  type DiscountMode,
  type QuotationItemLine,
} from '../services/documentChainService';
import {
  fetchItemMasters,
  fetchLedgers,
  type ItemMasterRecord,
  type LedgerRecord,
} from '../services/mastersService';
import { triggerPrintPdf } from '../services/reportService';

interface QuoteRow extends QuotationItemLine {
  localId: number;
  discount_mode: DiscountMode;
  discount_value: number;
}

const todayISO = () => new Date().toISOString().slice(0, 10);

const INITIAL_ROWS: QuoteRow[] = [
  {
    localId: 1,
    description: 'OPC Cement (50kg Bag)',
    qty: 1200,
    uom: 'Bag',
    rate: 1.85,
    discount_pct: 0,
    discount_mode: 'pct',
    discount_value: 0,
    vat_rate: 5,
  },
  {
    localId: 2,
    description: 'Deformed Steel Rebar 16mm',
    qty: 24,
    uom: 'Ton',
    rate: 285.0,
    discount_pct: 2,
    discount_mode: 'pct',
    discount_value: 2,
    vat_rate: 5,
  },
];

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const QuotationCreationShare: React.FC = () => {
  const { activeCompany } = useAppState();
  const navigate = useNavigate();

  const [quoteNo, setQuoteNo] = useState(
    () => `QT-2026-${String(Math.floor(100 + Math.random() * 899))}`
  );
  const [quoteDate, setQuoteDate] = useState(todayISO);
  const [validUntil, setValidUntil] = useState('2027-01-31');
  const [customers, setCustomers] = useState<LedgerRecord[]>([]);
  const [customer, setCustomer] = useState('Oman Infrastructure Co. LLC');
  const [project, setProject] = useState('Al Khoudh Commercial Tower');
  const [rows, setRows] = useState<QuoteRow[]>(INITIAL_ROWS);
  const [overallDiscountStr, setOverallDiscountStr] = useState('');
  const [catalog, setCatalog] = useState<ItemMasterRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  useEffect(() => {
    let active = true;
    Promise.all([fetchItemMasters(activeCompany), fetchLedgers(activeCompany)]).then(
      ([itemRes, ledRes]) => {
        if (!active) return;
        if (ledRes.data) {
          setCustomers(ledRes.data.filter((l) => l.group_name === 'Sundry Debtors'));
        }
        if (itemRes.data && itemRes.data.length > 0) {
          setCatalog(itemRes.data);
          setRows((prev) =>
            prev.map((r) => {
              const match = itemRes.data?.find(
                (it) =>
                  it.name.toLowerCase() === r.description.toLowerCase() ||
                  r.description.toLowerCase().includes(it.name.toLowerCase())
              );
              if (!match) return r;
              return {
                ...r,
                item_id: match.id ?? null,
                uom: match.uom,
                rate: match.sales_rate || r.rate,
                vat_rate: match.is_taxable && match.tax_treatment === 'standard' ? 5 : 0,
              };
            })
          );
        }
      }
    );
    return () => {
      active = false;
    };
  }, [activeCompany]);

  const updateRow = <K extends keyof QuoteRow>(localId: number, field: K, value: QuoteRow[K]) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.localId !== localId) return r;
        const next = { ...r, [field]: value };
        next.discount_pct = next.discount_mode === 'pct' ? next.discount_value : 0;
        return next;
      })
    );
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

  const addLine = () => {
    const firstItem = catalog[0];
    setRows((prev) => [
      ...prev,
      {
        localId: Date.now(),
        item_id: firstItem?.id ?? null,
        description: firstItem?.name ?? '',
        qty: 1,
        uom: firstItem?.uom ?? 'Job',
        rate: firstItem?.sales_rate ?? 0,
        discount_pct: 0,
        discount_mode: 'pct',
        discount_value: 0,
        vat_rate: firstItem
          ? firstItem.is_taxable && firstItem.tax_treatment === 'standard'
            ? 5
            : 0
          : 5,
      },
    ]);
  };

  const removeLine = (localId: number) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.localId !== localId) : prev));
  };

  const overallDiscount = parseFloat(overallDiscountStr) || 0;
  const calc = useMemo(
    () => calculateDiscountedDocument(rows, overallDiscount),
    [rows, overallDiscount]
  );

  const selectedCustomerLedger = useMemo(
    () => customers.find((c) => c.name.toLowerCase() === customer.toLowerCase()),
    [customers, customer]
  );

  const handleSave = async (convertToDO: boolean) => {
    if (!customer.trim()) {
      setToast({ tone: 'error', text: 'Please select or enter a Customer.' });
      return;
    }
    const validRows = rows.filter((r) => r.description.trim() && r.qty > 0);
    if (validRows.length === 0) {
      setToast({ tone: 'error', text: 'Add at least one line item before saving.' });
      return;
    }
    setSaving(true);
    const res = await saveQuotation(activeCompany, {
      quote_no: quoteNo,
      quote_date: quoteDate,
      valid_until: validUntil,
      customer_name: customer.trim(),
      project_name: project.trim() || 'Head Office',
      overall_discount: overallDiscount,
      status: convertToDO ? 'approved' : 'sent',
      terms:
        'Valid for 30 days. Delivery within 48 hours of LPO confirmation. Oman 5% VAT calculated on net taxable value after discount.',
      items: validRows,
    });
    setSaving(false);

    if (res.error || !res.data) {
      setToast({ tone: 'error', text: res.error || 'Could not save quotation.' });
      return;
    }

    if (convertToDO) {
      navigate('/delivery-notes', { state: { fromQuotation: res.data } });
    } else {
      setToast({
        tone: 'success',
        text: `Quotation ${res.data.quote_no} saved (OMR ${fmtOMR(
          res.data.grand_total
        )}).`,
      });
    }
  };

  return (
    <AppShell activeCategory="sales">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-40 lg:pb-28">
        <div className="max-w-5xl mx-auto flex flex-col gap-3 md:gap-gutter-lg screen-only">
          {/* Mobile Stitch Header + Quick Share/PDF Bar (< 768px) */}
          <div className="md:hidden flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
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
                    Quotation · {quoteNo}
                  </h1>
                  <p className="font-label text-label-sm text-light-on-surface-variant truncate">
                    Draft · Oman 5% VAT
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="px-3 py-1.5 rounded-full bg-gradient-to-r from-emerald-700 to-teal-700 text-white font-label text-label-sm shadow-sm shrink-0 disabled:opacity-60"
              >
                Convert DO
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPrintPreviewOpen(true)}
                className="min-h-10 rounded-xl bg-white/80 backdrop-blur-xl border border-white/90 shadow-sm font-label text-label-sm text-light-on-surface flex items-center justify-center gap-1"
              >
                <span className="material-symbols-outlined text-[16px]">visibility</span>
                Preview
              </button>
              <button
                type="button"
                onClick={() => triggerPrintPdf(`${activeCompany}_Quotation_${quoteNo}`)}
                className="min-h-10 rounded-xl bg-white/80 backdrop-blur-xl border border-white/90 shadow-sm font-label text-label-sm text-light-on-surface flex items-center justify-center gap-1"
              >
                <span className="material-symbols-outlined text-[16px]">print</span>
                PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  const text = `Quotation ${quoteNo} — ${customer || 'Customer'} — Total: OMR ${fmtOMR(calc.grandTotal)} (incl. 5% VAT)`;
                  if (navigator.share) {
                    navigator.share({ title: `Quotation ${quoteNo}`, text }).catch(() => {});
                  } else {
                    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
                  }
                }}
                className="min-h-10 rounded-xl bg-white/80 backdrop-blur-xl border border-white/90 shadow-sm font-label text-label-sm text-emerald-700 flex items-center justify-center gap-1"
              >
                <span className="material-symbols-outlined text-[16px]">share</span>
                Share
              </button>
            </div>
          </div>

          {/* Desktop Page Header (>= 768px) */}
          <div className="hidden md:flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div>
              <div className="flex items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">Quotation</h1>
                <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container">
                  Draft · {quoteNo}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Supports `%` or flat `OMR` line discounts + overall discount · Oman 5% VAT on net
                taxable value.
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
                onClick={() => triggerPrintPdf(`${activeCompany}_Quotation_${quoteNo}`)}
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
                onClick={() => handleSave(false)}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container text-light-on-surface disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  save
                </span>
                <span className="font-label text-label-md">
                  {saving ? 'Saving...' : 'Save Quotation'}
                </span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 transition-opacity disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  local_shipping
                </span>
                <span className="font-label text-label-md">
                  Save &amp; Convert to DO
                </span>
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

          {/* Header Metadata Form Card */}
          <article className="bg-white/75 md:bg-light-surface/85 backdrop-blur-xl border border-white/90 md:border-hairline-border/80 rounded-2xl md:rounded-md p-4 md:p-gutter-lg shadow-sm md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] grid grid-cols-2 md:grid-cols-3 gap-2.5 md:gap-gutter-md">
            <label className="col-span-2 md:col-span-1 flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Quote #</span>
              <input
                type="text"
                value={quoteNo}
                onChange={(e) => setQuoteNo(e.target.value)}
                className="min-h-10 md:min-h-0 px-2.5 md:px-gutter-md py-1.5 md:py-gutter-sm rounded-xl md:rounded bg-white/85 md:bg-light-surface-container-low border border-hairline-border font-mono text-mono-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Date</span>
              <input
                type="date"
                value={quoteDate}
                onChange={(e) => setQuoteDate(e.target.value)}
                className="min-h-10 md:min-h-0 px-2.5 md:px-gutter-md py-1.5 md:py-gutter-sm rounded-xl md:rounded bg-white/85 md:bg-light-surface border border-hairline-border font-mono text-[12px] md:text-mono-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Valid Until
              </span>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="min-h-10 md:min-h-0 px-2.5 md:px-gutter-md py-1.5 md:py-gutter-sm rounded-xl md:rounded bg-white/85 md:bg-light-surface border border-hairline-border font-mono text-[12px] md:text-mono-sm text-light-on-surface"
              />
            </label>
            <div className="flex flex-col gap-1 col-span-2">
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
                list="qtn-customer-list"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="Select or type customer name..."
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface"
              />
              <datalist id="qtn-customer-list">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <label className="flex flex-col gap-1 col-span-2 md:col-span-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Project / Cost Centre
              </span>
              <input
                type="text"
                value={project}
                onChange={(e) => setProject(e.target.value)}
                placeholder="e.g. Al Khoudh Commercial Tower"
                className="min-h-10 md:min-h-0 px-2.5 md:px-gutter-md py-1.5 md:py-gutter-sm rounded-xl md:rounded bg-white/85 md:bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface"
              />
            </label>
          </article>

          {/* Line Items Grid with % / OMR Discount Column */}
          <article className="bg-white/75 md:bg-light-surface/85 backdrop-blur-xl border border-white/90 md:border-hairline-border/80 rounded-2xl md:rounded-md shadow-sm md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
            <header className="px-4 md:px-gutter-lg py-2.5 md:py-gutter-md bg-white/55 md:bg-light-surface-container-low border-b border-hairline-border/70 flex items-center justify-between">
              <h2 className="font-title text-title-sm text-light-on-surface">
                <span className="md:hidden">Line Items ({calc.lines.length})</span>
                <span className="hidden md:inline">Quotation Line Items (Discount in % or OMR)</span>
              </h2>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 px-2.5 md:px-gutter-md py-1 rounded-full md:rounded bg-white md:bg-light-surface border border-hairline-border hover:bg-light-surface-container text-emerald-700 md:text-light-primary"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  add
                </span>
                <span className="font-label text-label-sm">Add Line</span>
              </button>
            </header>

            {/* Mobile Stacked Line Item Cards (< 768px) — Stitch Layout */}
            <div className="md:hidden divide-y divide-hairline-border/70">
              {calc.lines.map((r) => (
                <div key={r.localId} className="p-3.5 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                      {catalog.length > 0 && (
                        <select
                          value={r.item_id ?? ''}
                          onChange={(e) => applyCatalogItem(r.localId, e.target.value)}
                          aria-label="Pick catalog item"
                          className="w-full min-h-9 px-2.5 py-1 rounded-xl border border-hairline-border bg-white/90 font-label text-label-sm text-emerald-800"
                        >
                          <option value="">— Pick from Item Master —</option>
                          {catalog.map((c) => (
                            <option key={c.id ?? c.sku} value={c.id ?? ''}>
                              {c.sku} · {c.name} ({c.is_taxable ? '5%' : '0%'})
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        value={r.description}
                        onChange={(e) => updateRow(r.localId, 'description', e.target.value)}
                        placeholder="Item or service description..."
                        className="w-full min-h-9 px-2.5 py-1 rounded-xl border border-hairline-border bg-white/85 font-body text-body-sm"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeLine(r.localId)}
                      aria-label="Remove line"
                      className="p-1.5 rounded-full bg-light-error-container/50 text-light-error shrink-0"
                    >
                      <span className="material-symbols-outlined text-[16px]">delete</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="flex flex-col gap-0.5">
                      <span className="font-label text-[10px] text-light-on-surface-variant">Qty ({r.uom})</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.001"
                        value={r.qty}
                        onChange={(e) => updateRow(r.localId, 'qty', parseFloat(e.target.value) || 0)}
                        className="min-h-9 w-full px-2 py-1 rounded-xl border border-hairline-border bg-white/90 font-mono text-mono-sm text-right"
                      />
                    </label>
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
                      <span className="font-label text-[10px] text-light-on-surface-variant">VAT</span>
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

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        inputMode="decimal"
                        step={r.discount_mode === 'pct' ? '0.5' : '0.001'}
                        min={0}
                        value={r.discount_value}
                        onChange={(e) =>
                          updateRow(r.localId, 'discount_value', Math.max(0, parseFloat(e.target.value) || 0))
                        }
                        aria-label="Line discount"
                        className="w-16 min-h-8 px-2 py-1 rounded-lg border border-hairline-border bg-white/90 font-mono text-[12px] text-right"
                      />
                      <select
                        value={r.discount_mode}
                        onChange={(e) =>
                          updateRow(r.localId, 'discount_mode', e.target.value as DiscountMode)
                        }
                        aria-label="Discount mode"
                        className="min-h-8 px-1.5 py-1 rounded-lg border border-hairline-border bg-white/90 font-mono text-[11px]"
                      >
                        <option value="pct">%</option>
                        <option value="omr">OMR</option>
                      </select>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-title-sm font-semibold tabular-nums text-emerald-700">
                        OMR {fmtOMR(r.lineTotal)}
                      </span>
                      <div className="font-mono text-[10px] text-light-on-surface-variant">
                        VAT: {fmtOMR(r.vatAmount)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-hairline-border">
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm">
                      Item / Description
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-20 text-right">
                      Qty
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-16">
                      Unit
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-28 text-right">
                      Rate (OMR)
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-36 text-right">
                      Discount (% / OMR)
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-24 text-right">
                      VAT
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-32 text-right">
                      Line Total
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
                              aria-label="Pick catalog item"
                              className="w-full px-2 py-1 rounded border border-hairline-border bg-light-surface-container-low font-label text-label-sm text-light-primary"
                            >
                              <option value="">— Pick from Item Master —</option>
                              {catalog.map((c) => (
                                <option key={c.id ?? c.sku} value={c.id ?? ''}>
                                  {c.sku} · {c.name} ({c.is_taxable ? '5% VAT' : '0% Exempt'})
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="text"
                            value={r.description}
                            onChange={(e) => updateRow(r.localId, 'description', e.target.value)}
                            className="w-full px-2 py-1 rounded border border-hairline-border font-body text-body-sm"
                          />
                        </div>
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        <input
                          type="number"
                          step="0.001"
                          value={r.qty}
                          onChange={(e) =>
                            updateRow(r.localId, 'qty', parseFloat(e.target.value) || 0)
                          }
                          className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm tabular-nums text-right"
                        />
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface-variant">
                        {r.uom}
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
                            aria-label="Line discount"
                            className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm tabular-nums text-right"
                          />
                          <select
                            value={r.discount_mode}
                            onChange={(e) =>
                              updateRow(r.localId, 'discount_mode', e.target.value as DiscountMode)
                            }
                            aria-label="Discount mode"
                            className="px-1.5 py-1 rounded border border-hairline-border font-mono text-[11px] bg-light-surface"
                          >
                            <option value="pct">%</option>
                            <option value="omr">OMR</option>
                          </select>
                        </div>
                        {r.lineDiscountOMR > 0 && (
                          <div className="font-mono text-[10px] text-light-error text-right mt-0.5">
                            -{fmtOMR(r.lineDiscountOMR)}
                          </div>
                        )}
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
                        <div className="font-mono text-[11px] tabular-nums text-light-on-surface-variant mt-0.5">
                          {fmtOMR(r.vatAmount)}
                        </div>
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right font-medium text-light-on-surface">
                        {fmtOMR(r.lineTotal)}
                      </td>
                      <td className="px-2 py-gutter-sm text-right">
                        <button
                          type="button"
                          onClick={() => removeLine(r.localId)}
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

            {/* Totals Footer with Overall Discount */}
            <div className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-t border-hairline-border flex flex-wrap justify-between items-end gap-gutter-md">
              <div className="max-w-md">
                <p className="font-label text-label-sm text-light-on-surface-variant mb-1">
                  Terms &amp; Conditions
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Valid for 30 days. Oman 5% VAT is computed strictly on the net taxable amount
                  after line and overall discounts.
                </p>
              </div>
              <div className="w-full sm:w-80 flex flex-col gap-1.5">
                <div className="flex justify-between">
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Gross Amount
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">
                    OMR {fmtOMR(calc.grossSubtotal)}
                  </span>
                </div>
                {calc.lineDiscountTotal > 0 && (
                  <div className="flex justify-between text-light-error">
                    <span className="font-body text-body-sm">Line Discounts</span>
                    <span className="font-mono text-mono-sm tabular-nums">
                      -OMR {fmtOMR(calc.lineDiscountTotal)}
                    </span>
                  </div>
                )}
                <label className="flex items-center justify-between gap-2">
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Overall Discount (OMR)
                  </span>
                  <input
                    type="number"
                    step="0.001"
                    min={0}
                    placeholder="0.000"
                    value={overallDiscountStr}
                    onChange={(e) => setOverallDiscountStr(e.target.value)}
                    aria-label="Overall Discount (OMR)"
                    className="w-28 px-2 py-0.5 rounded border border-hairline-border bg-light-surface font-mono text-mono-sm tabular-nums text-right"
                  />
                </label>
                <div className="flex justify-between pt-1 border-t border-hairline-border/70">
                  <span className="font-body text-body-sm font-medium text-light-on-surface">
                    Net Taxable (Ex-VAT)
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums font-semibold text-light-on-surface">
                    OMR {fmtOMR(calc.netTaxableSubtotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Oman VAT (5% on Net)
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">
                    OMR {fmtOMR(calc.vatTotal)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-hairline-border">
                  <span className="font-title text-title-sm text-light-on-surface">
                    Grand Total
                  </span>
                  <span className="font-headline text-headline-md font-bold tabular-nums text-emerald-700 md:text-light-primary">
                    OMR {fmtOMR(calc.grandTotal)}
                  </span>
                </div>
              </div>
            </div>
          </article>
        </div>

        {/* Mobile Sticky Action Bar */}
        <div className="lg:hidden fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 right-3 z-30 no-print bg-white/90 backdrop-blur-2xl border border-white/90 rounded-2xl shadow-lg px-3 py-2 flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-white border border-hairline-border font-label text-label-sm text-light-on-surface disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[16px]">save</span>
            <span>{saving ? 'Saving...' : 'Save Quote'}</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-gradient-to-r from-emerald-700 to-teal-700 text-white font-label text-label-sm shadow-sm disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[16px]">local_shipping</span>
            <span>Convert DO</span>
          </button>
        </div>

        {/* A4 Print & PDF Output */}
        <A4PrintDocument
          previewOpen={printPreviewOpen}
          onClosePreview={() => setPrintPreviewOpen(false)}
          companyName={activeCompany}
          documentTitle="QUOTATION"
          documentNo={quoteNo}
          documentDate={quoteDate}
          partyLabel="Quotation Prepared For"
          partyName={customer}
          partyTrn={selectedCustomerLedger?.trn || undefined}
          partyAddress={selectedCustomerLedger?.address || undefined}
          projectName={project}
          extraMeta={[{ label: 'Valid Until', value: validUntil }]}
          itemLines={calc.lines.map((l) => ({
            description: l.description,
            qty: l.qty,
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
          notesOrTerms="Valid for 30 days. Delivery within 48 hours of LPO confirmation. 5% Oman VAT calculated on net taxable value after discounts."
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
