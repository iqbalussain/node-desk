import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { A4PrintDocument } from '../components/A4PrintDocument';
import { AppShell } from '../components/AppShell';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { QuickPartyModal } from '../components/QuickPartyModal';
import { useAppState } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useVoucherNavigation } from '../hooks/useVoucherNavigation';
import {
  calculateDiscountedDocument,
  roundOMR,
  type DiscountMode,
} from '../services/documentChainService';
import {
  fetchItemMasters,
  fetchLedgers,
  type ItemMasterRecord,
  type LedgerRecord,
} from '../services/mastersService';
import { triggerPrintPdf } from '../services/reportService';
import {
  deleteVoucherAtomic,
  postBalancedVoucher,
  updateBalancedVoucher,
  type VoucherEntryInput,
  type VoucherRecord,
} from '../services/voucherService';

type PurchaseMode = 'bill' | 'expense';

interface PurchaseRow {
  id: number;
  item_id?: string | null;
  account: string;
  qty: number;
  rate: number;
  discount_mode: DiscountMode;
  discount_value: number;
  vatRate: number;
}

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

const todayISO = () => new Date().toISOString().slice(0, 10);

const makeBlankRow = (id = Date.now()): PurchaseRow => ({
  id,
  account: '',
  qty: 1,
  rate: 0,
  discount_mode: 'pct',
  discount_value: 0,
  vatRate: 5,
});

export const PurchaseBillExpenses: React.FC = () => {
  const { activeCompany } = useAppState();
  const { canDelete, canWrite } = useAuth();
  const location = useLocation();
  const { hash } = location;
  const navState = location.state as { editVoucherId?: string } | null;
  const [mode, setMode] = useState<PurchaseMode>(hash === '#expense' ? 'expense' : 'bill');
  const [suppliers, setSuppliers] = useState<LedgerRecord[]>([]);
  const [catalog, setCatalog] = useState<ItemMasterRecord[]>([]);

  const [supplier, setSupplier] = useState('');
  const [supplierInvNo, setSupplierInvNo] = useState(
    () => `BILL-2026-${String(Math.floor(100 + Math.random() * 899))}`
  );
  const [billDate, setBillDate] = useState(todayISO);
  const [project, setProject] = useState('');
  const [rows, setRows] = useState<PurchaseRow[]>([makeBlankRow(1)]);
  const [overallDiscountStr, setOverallDiscountStr] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  const resetBlank = () => {
    setSupplier('');
    setSupplierInvNo(`BILL-2026-${String(Math.floor(100 + Math.random() * 899))}`);
    setBillDate(todayISO());
    setProject('');
    setOverallDiscountStr('');
    setRows([makeBlankRow()]);
  };

  useEffect(() => {
    if (hash === '#expense') setMode('expense');
    else setMode('bill');
  }, [hash]);

  useEffect(() => {
    let active = true;
    Promise.all([fetchLedgers(activeCompany), fetchItemMasters(activeCompany)]).then(
      ([ledRes, itemRes]) => {
        if (!active) return;
        if (ledRes.data) {
          setSuppliers(ledRes.data.filter((l) => l.group_name === 'Sundry Creditors'));
        }
        if (itemRes.data) setCatalog(itemRes.data);
      }
    );
    return () => {
      active = false;
    };
  }, [activeCompany]);

  // Ctrl+Up / Ctrl+Down Purchase Voucher (F9) Scroller
  const nav = useVoucherNavigation({
    companyName: activeCompany,
    voucherType: 'purchase',
    initialVoucherId: navState?.editVoucherId ?? null,
    onLoadVoucher: (v: VoucherRecord) => {
      setSupplierInvNo(v.voucher_no);
      setBillDate(v.voucher_date);
      setSupplier(v.party_name);
      setProject(v.project_name);
      setOverallDiscountStr('');
      const exVat = roundOMR(v.taxable_amount || Math.max(0, v.total_debit - v.vat_amount));
      setRows([
        {
          id: Date.now(),
          account: v.narration || `Purchase Bill ${v.voucher_no}`,
          qty: 1,
          rate: exVat,
          discount_mode: 'pct',
          discount_value: 0,
          vatRate: v.vat_amount > 0 ? 5 : 0,
        },
      ]);
      setToast({
        tone: 'info',
        text: `Editing ${v.voucher_no} (${v.voucher_date}) — modify fields and click "Update ${v.voucher_no}" to save in place.`,
      });
    },
    onResetNew: () => {
      resetBlank();
      setToast(null);
    },
    onBoundary: (edge) => {
      setToast({
        tone: 'info',
        text:
          edge === 'first'
            ? 'Reached the earliest saved Purchase Voucher (F9).'
            : edge === 'last'
            ? 'Reached the latest saved Purchase Voucher (F9).'
            : 'No saved Purchase Vouchers yet.',
      });
    },
  });

  const applyCatalogItem = (rowId: number, itemId: string) => {
    const item = catalog.find((c) => c.id === itemId);
    if (!item) return;
    setRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? {
              ...r,
              item_id: item.id ?? null,
              account: item.name,
              rate: item.purchase_cost || r.rate,
              vatRate: item.is_taxable && item.tax_treatment === 'standard' ? 5 : 0,
            }
          : r
      )
    );
  };

  const calc = useMemo(
    () =>
      calculateDiscountedDocument(
        rows.map((r) => ({
          ...r,
          vat_rate: r.vatRate,
        })),
        parseFloat(overallDiscountStr) || 0
      ),
    [rows, overallDiscountStr]
  );

  const selectedSupplierRecord = useMemo(
    () => suppliers.find((s) => s.name.toLowerCase() === supplier.trim().toLowerCase()) ?? null,
    [suppliers, supplier]
  );

  const handlePost = async (status: 'draft' | 'posted') => {
    if (!supplier.trim()) {
      setToast({ tone: 'error', text: 'Please select or enter a Supplier / Payee.' });
      return;
    }
    if (calc.grandTotal <= 0) {
      setToast({ tone: 'error', text: 'Enter at least one line with Net Total > OMR 0.000.' });
      return;
    }

    setSaving(true);
    const entries: VoucherEntryInput[] = [
      {
        ledger_name:
          mode === 'expense' ? 'Indirect Site Expenses' : 'Site Materials & Subcontracting',
        group_name: mode === 'expense' ? 'Indirect Expenses' : 'Direct Expenses',
        nature: 'expenses' as const,
        debit: calc.netTaxableSubtotal,
        credit: 0,
        line_narration: `${mode === 'expense' ? 'Direct Expense' : 'Purchase Bill'} ${supplierInvNo}`,
      },
    ];
    if (calc.vatTotal > 0) {
      entries.push({
        ledger_name: 'Oman VAT Input (5%)',
        group_name: 'Duties & Taxes',
        nature: 'assets' as const,
        debit: calc.vatTotal,
        credit: 0,
        line_narration: 'Recoverable Oman 5% Input VAT (on net discounted taxable)',
      });
    }
    entries.push({
      ledger_name: supplier.trim(),
      group_name: 'Sundry Creditors',
      nature: 'liabilities' as const,
      debit: 0,
      credit: calc.grandTotal,
      line_narration: `Payable to ${supplier.trim()}`,
    });

    const payload = {
      voucher_no: supplierInvNo,
      voucher_type: 'purchase' as const,
      voucher_date: billDate,
      party_name: supplier.trim(),
      project_name: project.trim() || 'Head Office',
      reference_no: supplierInvNo,
      payment_mode: 'Credit',
      narration: `${mode === 'expense' ? 'Direct Expense' : 'Purchase Bill'} from ${supplier.trim()}`,
      taxable_amount: calc.netTaxableSubtotal,
      vat_amount: calc.vatTotal,
      status: (nav.activeVoucher && status === 'posted' ? 'modified' : status) as
        | 'draft'
        | 'posted'
        | 'modified',
      entries,
    };

    const isEditing = Boolean(nav.activeVoucher?.id);
    const res =
      isEditing && nav.activeVoucher
        ? await updateBalancedVoucher(nav.activeVoucher.id, payload)
        : await postBalancedVoucher(activeCompany, payload);
    setSaving(false);

    if (res.error || !res.data) {
      setToast({ tone: 'error', text: res.error || 'Could not save Purchase Voucher.' });
      return;
    }

    setToast({
      tone: 'success',
      text: isEditing
        ? `Updated Purchase Voucher ${res.data.voucher_no} in place (OMR ${fmtOMR(
            res.data.total_debit
          )}) and recorded audit log.`
        : `Purchase Voucher ${res.data.voucher_no} ${
            status === 'draft' ? 'saved as Draft' : 'posted'
          } (OMR ${fmtOMR(res.data.total_debit)}, Input VAT OMR ${fmtOMR(calc.vatTotal)}).`,
    });
    nav.startNew();
    await nav.reloadVouchers();
  };

  const handleConfirmDelete = async () => {
    if (!nav.activeVoucher?.id || !canDelete) return;
    const deletedNo = nav.activeVoucher.voucher_no;
    setDeleting(true);
    const res = await deleteVoucherAtomic(nav.activeVoucher.id);
    setDeleting(false);
    setDeleteConfirmOpen(false);
    if (res.error) {
      setToast({ tone: 'error', text: res.error });
      return;
    }
    nav.startNew();
    await nav.reloadVouchers();
    setToast({
      tone: 'success',
      text: `Deleted Purchase Voucher ${deletedNo} and logged snapshot to Audit Trail.`,
    });
  };

  return (
    <AppShell activeCategory="purchases">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-40 lg:pb-28">
        <div className="max-w-5xl mx-auto flex flex-col gap-gutter-lg screen-only">
          {/* Page Header & Mode Segmented Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Direct Purchase Bill &amp; Expenses (F9)
                </h1>
                {nav.isViewingSaved && (
                  <span className="inline-flex items-center gap-1 font-label text-label-sm px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container">
                    <span className="material-symbols-outlined text-[13px]">edit_note</span>
                    Editing {supplierInvNo} ({(nav.cursor ?? 0) + 1}/{nav.totalCount})
                  </span>
                )}
              </div>
              <div
                role="tablist"
                aria-label="Purchase entry mode"
                className="inline-flex p-1 bg-light-surface-container rounded border border-hairline-border gap-1 w-fit"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'bill'}
                  onClick={() => setMode('bill')}
                  className={`px-gutter-md py-1 rounded-sm font-label text-label-md transition-colors ${
                    mode === 'bill'
                      ? 'bg-light-surface text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Direct Purchase Bill (Supplier)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'expense'}
                  onClick={() => setMode('expense')}
                  className={`px-gutter-md py-1 rounded-sm font-label text-label-md transition-colors ${
                    mode === 'expense'
                      ? 'bg-light-surface text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Direct Expense
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                onClick={nav.goPrevious}
                title="Previous Purchase Bill (Ctrl+Up)"
                className="px-2 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]">arrow_upward</span>
              </button>
              <button
                type="button"
                onClick={nav.goNext}
                title="Next Purchase Bill (Ctrl+Down)"
                className="px-2 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]">arrow_downward</span>
              </button>
              {nav.isViewingSaved && (
                <>
                  <button
                    type="button"
                    onClick={nav.startNew}
                    className="px-3 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-primary"
                  >
                    + New Purchase Bill
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmOpen(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-error-container text-light-on-error-container border border-hairline-border font-label text-label-sm hover:opacity-90"
                    >
                      <span className="material-symbols-outlined text-[15px]">delete</span>
                      <span>Delete</span>
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container font-label text-label-sm text-light-on-surface"
              >
                <span className="material-symbols-outlined text-[16px]">visibility</span>
                <span>Preview A4</span>
              </button>
              <button
                type="button"
                onClick={() => triggerPrintPdf(`${activeCompany}_PURCHASE_${supplierInvNo}`)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container font-label text-label-sm text-light-primary"
              >
                <span className="material-symbols-outlined text-[16px]">picture_as_pdf</span>
                <span>Print / Save PDF</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handlePost('draft')}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container font-label text-label-md text-light-on-surface disabled:opacity-60"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving || !canWrite}
                onClick={() => handlePost('posted')}
                className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 font-label text-label-md disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  check_circle
                </span>
                <span>
                  {saving
                    ? 'Saving...'
                    : nav.isViewingSaved
                    ? `Update ${supplierInvNo} (Ctrl+A)`
                    : 'Post Purchase Bill (Ctrl+A)'}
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

          {/* Supplier & Cost Centre Card */}
          <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] grid grid-cols-1 md:grid-cols-4 gap-gutter-md">
            <div className="flex flex-col gap-1 md:col-span-2">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {mode === 'expense' ? 'Paid To / Expense Payee' : 'Supplier / Vendor'}{' '}
                  <span className="text-light-error">*</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPartyModalOpen(true)}
                  className="font-label text-label-sm text-light-primary hover:underline"
                >
                  + New Supplier
                </button>
              </div>
              <input
                type="text"
                list="purchase-supplier-list"
                placeholder="Select or type supplier..."
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface"
              />
              <datalist id="purchase-supplier-list">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Supplier Invoice #
              </span>
              <input
                type="text"
                value={supplierInvNo}
                onChange={(e) => setSupplierInvNo(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-mono text-mono-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Bill Date
              </span>
              <input
                type="date"
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-mono text-mono-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Project / Cost Centre Tag
              </span>
              <input
                type="text"
                placeholder="e.g. Al Khoudh Commercial Tower"
                value={project}
                onChange={(e) => setProject(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface"
              />
            </label>
            <div className="md:col-span-2 flex items-center justify-between px-gutter-md py-gutter-sm rounded bg-light-primary-container/50 border border-hairline-border">
              <span className="font-label text-label-sm text-light-on-surface">
                5% Input VAT calculated after line &amp; overall discounts
              </span>
              <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-success-container text-on-success-container">
                5% VAT Ready
              </span>
            </div>
          </article>

          {/* Line Item Grid */}
          <article className="bg-white/75 md:bg-light-surface/85 backdrop-blur-xl border border-white/90 md:border-hairline-border/80 rounded-2xl md:rounded-md shadow-sm md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
            <header className="px-4 md:px-gutter-lg py-2.5 md:py-gutter-md bg-white/55 md:bg-light-surface-container-low border-b border-hairline-border/70 flex items-center justify-between">
              <h2 className="font-title text-title-sm text-light-on-surface">
                <span className="md:hidden">Purchase Lines ({rows.length})</span>
                <span className="hidden md:inline">Materials / Subcontracting / Site Expenses (Supports % or flat OMR Discount)</span>
              </h2>
              <button
                type="button"
                onClick={() => setRows((prev) => [...prev, makeBlankRow()])}
                className="font-label text-label-sm text-emerald-700 md:text-light-primary hover:underline"
              >
                + Add Line
              </button>
            </header>

            {/* Mobile Stacked Purchase Line Cards (< 768px) — Stitch Layout */}
            <div className="md:hidden divide-y divide-hairline-border/70">
              {rows.map((r, idx) => {
                const lineCalc = calc.lines[idx];
                return (
                  <div key={r.id} className="p-3.5 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                        {catalog.length > 0 && (
                          <select
                            value={r.item_id ?? ''}
                            onChange={(e) => applyCatalogItem(r.id, e.target.value)}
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
                          placeholder="Item or expense description..."
                          value={r.account}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((x) =>
                                x.id === r.id ? { ...x, account: e.target.value } : x
                              )
                            )
                          }
                          className="w-full min-h-9 px-2.5 py-1 rounded-xl border border-hairline-border bg-white/85 text-body-sm"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}
                        aria-label="Remove line"
                        className="p-1.5 rounded-full bg-light-error-container/50 text-light-error shrink-0"
                      >
                        <span className="material-symbols-outlined text-[16px]">delete</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="flex flex-col gap-0.5">
                        <span className="font-label text-[10px] text-light-on-surface-variant">Qty</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.001"
                          value={r.qty}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((x) =>
                                x.id === r.id ? { ...x, qty: parseFloat(e.target.value) || 0 } : x
                              )
                            )
                          }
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
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((x) =>
                                x.id === r.id ? { ...x, rate: parseFloat(e.target.value) || 0 } : x
                              )
                            )
                          }
                          className="min-h-9 w-full px-2 py-1 rounded-xl border border-hairline-border bg-white/90 font-mono text-mono-sm text-right"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="font-label text-[10px] text-light-on-surface-variant">VAT %</span>
                        <select
                          value={r.vatRate}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((x) =>
                                x.id === r.id ? { ...x, vatRate: parseFloat(e.target.value) || 0 } : x
                              )
                            )
                          }
                          className="min-h-9 w-full px-2 py-1 rounded-xl border border-hairline-border bg-white/90 font-mono text-mono-sm"
                        >
                          <option value={5}>5%</option>
                          <option value={0}>0%</option>
                        </select>
                      </label>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="font-label text-[11px] text-light-on-surface-variant">
                        Line Total (incl. VAT)
                      </span>
                      <span className="font-mono text-title-sm font-semibold tabular-nums text-emerald-700">
                        OMR {fmtOMR(lineCalc?.lineTotal ?? 0)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-hairline-border">
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm">
                      Item / Expense Account
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-20 text-right">
                      Qty
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-28 text-right">
                      Rate (OMR)
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-36 text-right">
                      Discount
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-20 text-right">
                      VAT %
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm w-32 text-right">
                      Total (OMR)
                    </th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {rows.map((r, idx) => {
                    const lineCalc = calc.lines[idx];
                    return (
                      <tr key={r.id}>
                        <td className="px-gutter-md py-gutter-sm">
                          <div className="flex flex-col gap-1">
                            {catalog.length > 0 && (
                              <select
                                value={r.item_id ?? ''}
                                onChange={(e) => applyCatalogItem(r.id, e.target.value)}
                                className="w-full px-2 py-1 rounded border border-hairline-border bg-light-surface-container-low font-label text-label-sm text-light-primary"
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
                              placeholder="Item or expense description..."
                              value={r.account}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((x) =>
                                    x.id === r.id ? { ...x, account: e.target.value } : x
                                  )
                                )
                              }
                              className="w-full px-2 py-1 rounded border border-hairline-border font-body text-body-sm"
                            />
                          </div>
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.001"
                            value={r.qty}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x) =>
                                  x.id === r.id
                                    ? { ...x, qty: parseFloat(e.target.value) || 0 }
                                    : x
                                )
                              )
                            }
                            className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm tabular-nums text-right"
                          />
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.001"
                            value={r.rate}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x) =>
                                  x.id === r.id
                                    ? { ...x, rate: parseFloat(e.target.value) || 0 }
                                    : x
                                )
                              )
                            }
                            className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm tabular-nums text-right"
                          />
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              inputMode="decimal"
                              step="0.001"
                              min={0}
                              aria-label="Purchase line discount"
                              value={r.discount_value}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((x) =>
                                    x.id === r.id
                                      ? {
                                          ...x,
                                          discount_value: Math.max(
                                            0,
                                            parseFloat(e.target.value) || 0
                                          ),
                                        }
                                      : x
                                  )
                                )
                              }
                              className="w-20 px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm tabular-nums text-right"
                            />
                            <select
                              aria-label="Purchase line discount mode"
                              value={r.discount_mode}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((x) =>
                                    x.id === r.id
                                      ? {
                                          ...x,
                                          discount_mode: e.target.value as DiscountMode,
                                        }
                                      : x
                                  )
                                )
                              }
                              className="px-1.5 py-1 rounded border border-hairline-border font-mono text-mono-sm bg-light-surface"
                            >
                              <option value="pct">%</option>
                              <option value="omr">OMR</option>
                            </select>
                          </div>
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-right">
                          <select
                            value={r.vatRate}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x) =>
                                  x.id === r.id
                                    ? { ...x, vatRate: parseFloat(e.target.value) || 0 }
                                    : x
                                )
                              )
                            }
                            className="px-1.5 py-1 rounded border border-hairline-border font-mono text-mono-sm bg-light-surface"
                          >
                            <option value={5}>5%</option>
                            <option value={0}>0%</option>
                          </select>
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right font-medium text-light-on-surface">
                          {fmtOMR(lineCalc ? lineCalc.lineTotal : 0)}
                        </td>
                        <td className="px-2 py-gutter-sm text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setRows((prev) =>
                                prev.length > 1 ? prev.filter((x) => x.id !== r.id) : prev
                              )
                            }
                            className="text-light-on-surface-variant hover:text-light-error"
                          >
                            <span className="material-symbols-outlined text-[16px]">delete</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-t border-hairline-border flex flex-col items-end gap-1.5">
              <div className="w-full sm:w-80 flex justify-between">
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Gross Amount
                </span>
                <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">
                  OMR {fmtOMR(calc.grossSubtotal)}
                </span>
              </div>
              {calc.lineDiscountTotal > 0 && (
                <div className="w-80 flex justify-between text-light-error">
                  <span className="font-body text-body-sm">Line Discounts</span>
                  <span className="font-mono text-mono-sm tabular-nums">
                    -OMR {fmtOMR(calc.lineDiscountTotal)}
                  </span>
                </div>
              )}
              <div className="w-full sm:w-80 flex items-center justify-between gap-2">
                <label
                  htmlFor="purchase-overall-discount"
                  className="font-body text-body-sm text-light-on-surface-variant"
                >
                  Overall Discount (OMR)
                </label>
                <input
                  id="purchase-overall-discount"
                  type="number"
                  inputMode="decimal"
                  step="0.001"
                  min={0}
                  placeholder="0.000"
                  value={overallDiscountStr}
                  onChange={(e) => setOverallDiscountStr(e.target.value)}
                  className="w-28 px-2 py-1 rounded border border-hairline-border bg-light-surface font-mono text-mono-sm tabular-nums text-right"
                />
              </div>
              <div className="w-full sm:w-80 flex justify-between pt-1 border-t border-hairline-border">
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Net Taxable (Ex-VAT)
                </span>
                <span className="font-mono text-mono-sm tabular-nums font-semibold text-light-on-surface">
                  OMR {fmtOMR(calc.netTaxableSubtotal)}
                </span>
              </div>
              <div className="w-full sm:w-80 flex justify-between">
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Input VAT (5%)
                </span>
                <span className="font-mono text-mono-sm tabular-nums text-on-success-container">
                  OMR {fmtOMR(calc.vatTotal)}
                </span>
              </div>
              <div className="w-full sm:w-80 flex justify-between pt-1.5 border-t border-hairline-border">
                <span className="font-title text-title-sm text-light-on-surface">Grand Total</span>
                <span className="font-headline text-headline-md tabular-nums text-light-primary">
                  OMR {fmtOMR(calc.grandTotal)}
                </span>
              </div>
            </div>
          </article>
        </div>

        {/* Inline New Supplier Modal */}
        <QuickPartyModal
          open={partyModalOpen}
          companyName={activeCompany}
          defaultKind="supplier"
          onClose={() => setPartyModalOpen(false)}
          onSaved={(saved) => {
            setSuppliers((prev) => [...prev, saved]);
            setSupplier(saved.name);
          }}
        />

        {/* Admin-Only Delete Voucher Confirmation */}
        <ConfirmDeleteModal
          open={deleteConfirmOpen}
          voucherNo={supplierInvNo}
          voucherTypeLabel="PURCHASE VOUCHER"
          partyName={supplier}
          amountOMR={calc.grandTotal}
          deleting={deleting}
          onCancel={() => setDeleteConfirmOpen(false)}
          onConfirm={handleConfirmDelete}
        />

        {/* Print-Ready A4 Purchase Bill Sheet & Preview Modal */}
        <A4PrintDocument
          companyName={activeCompany}
          documentTitle={mode === 'expense' ? 'EXPENSE VOUCHER' : 'PURCHASE BILL'}
          documentNo={supplierInvNo}
          documentDate={billDate}
          partyLabel={mode === 'expense' ? 'Paid To / Payee' : 'Supplier / Vendor'}
          partyName={supplier || '—'}
          partyTrn={selectedSupplierRecord?.trn || undefined}
          partyAddress={selectedSupplierRecord?.address || undefined}
          projectName={project || undefined}
          itemLines={calc.lines
            .filter((l) => l.account.trim() || l.rate > 0)
            .map((l) => ({
              description: l.account || 'Purchase Item / Expense',
              qty: l.qty,
              rate: l.rate,
              discountOMR: roundOMR(l.lineDiscountOMR + l.allocatedOverallDisc),
              taxableOMR: l.netTaxable,
              vatRate: l.vatRate,
              vatOMR: l.vatAmount,
              totalOMR: l.lineTotal,
            }))}
          grossSubtotal={calc.grossSubtotal}
          lineDiscountTotal={calc.lineDiscountTotal}
          overallDiscount={calc.overallDiscount}
          netTaxableSubtotal={calc.netTaxableSubtotal}
          vatTotal={calc.vatTotal}
          grandTotal={calc.grandTotal}
          notesOrTerms="Recorded under Oman 5% Recoverable Input VAT double-entry accounting."
          previewOpen={previewOpen}
          onClosePreview={() => setPreviewOpen(false)}
        />
        {/* Mobile Sticky Action Bar */}
        <div className="lg:hidden fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 right-3 z-30 no-print bg-light-surface/95 backdrop-blur-xl border border-hairline-border rounded-xl shadow-lg px-3 py-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-light-surface-container border border-hairline-border font-label text-label-sm text-light-on-surface"
          >
            <span className="material-symbols-outlined text-[16px]">print</span>
            <span>Preview PDF</span>
          </button>
          <button
            type="button"
            disabled={saving || !canWrite}
            onClick={() => handlePost('posted')}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-light-primary text-light-on-primary font-label text-label-sm shadow-sm disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[16px]">save</span>
            <span>{saving ? 'Saving...' : 'Save / Post'}</span>
          </button>
        </div>
      </main>
    </AppShell>
  );
};
