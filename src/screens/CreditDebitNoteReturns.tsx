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
  fetchTaxInvoices,
  roundOMR,
  type DiscountMode,
  type TaxInvoiceRecord,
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
  fetchVouchers,
  postBalancedVoucher,
  updateBalancedVoucher,
  type VoucherEntryInput,
  type VoucherRecord,
} from '../services/voucherService';

type NoteMode = 'credit' | 'debit';

interface ReturnRow {
  localId: number;
  item_id: string | null;
  description: string;
  qty: number;
  uom: string;
  rate: number;
  discount_mode: DiscountMode;
  discount_value: number;
  vat_rate: number;
}

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

const todayISO = () => new Date().toISOString().slice(0, 10);

const makeNoteNo = (m: NoteMode) =>
  `${m === 'debit' ? 'DN' : 'CN'}-2026-${String(Math.floor(100 + Math.random() * 899))}`;

const makeBlankReturnRow = (localId = Date.now()): ReturnRow => ({
  localId,
  item_id: null,
  description: '',
  qty: 1,
  uom: 'Pcs',
  rate: 0,
  discount_mode: 'pct',
  discount_value: 0,
  vat_rate: 5,
});

export const CreditDebitNoteReturns: React.FC = () => {
  const { activeCompany } = useAppState();
  const { canDelete, canWrite } = useAuth();
  const location = useLocation();
  const { hash } = location;
  const navState = location.state as {
    editVoucherId?: string;
    editMode?: 'credit_note' | 'debit_note';
  } | null;

  const initialMode: NoteMode =
    navState?.editMode === 'debit_note' || hash === '#debit' ? 'debit' : 'credit';

  const [mode, setMode] = useState<NoteMode>(initialMode);
  const [noteNo, setNoteNo] = useState(() => makeNoteNo(initialMode));
  const [noteDate, setNoteDate] = useState(todayISO);
  const [linkedRefNo, setLinkedRefNo] = useState('');
  const [partyName, setPartyName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [reason, setReason] = useState('Damaged Goods / Site Return');
  const [rows, setRows] = useState<ReturnRow[]>([makeBlankReturnRow(1)]);
  const [overallDiscountStr, setOverallDiscountStr] = useState('');

  // Live Cloud masters & source documents
  const [taxInvoices, setTaxInvoices] = useState<TaxInvoiceRecord[]>([]);
  const [purchaseBills, setPurchaseBills] = useState<VoucherRecord[]>([]);
  const [catalog, setCatalog] = useState<ItemMasterRecord[]>([]);
  const [parties, setParties] = useState<LedgerRecord[]>([]);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [toast, setToast] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const isDebit = mode === 'debit';
  const voucherType = isDebit ? 'debit_note' : 'credit_note';

  const resetBlank = (targetMode: NoteMode = mode) => {
    setNoteNo(makeNoteNo(targetMode));
    setNoteDate(todayISO());
    setLinkedRefNo('');
    setPartyName('');
    setProjectName('');
    setReason('Damaged Goods / Site Return');
    setOverallDiscountStr('');
    setRows([makeBlankReturnRow()]);
  };

  useEffect(() => {
    if (navState?.editMode) {
      setMode(navState.editMode === 'debit_note' ? 'debit' : 'credit');
      return;
    }
    const next: NoteMode = hash === '#debit' ? 'debit' : 'credit';
    setMode(next);
    if (!navState?.editVoucherId) {
      resetBlank(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hash, navState?.editMode]);

  const loadSources = async () => {
    const [invRes, vRes, itemRes, ledRes] = await Promise.all([
      fetchTaxInvoices(activeCompany),
      fetchVouchers(activeCompany),
      fetchItemMasters(activeCompany),
      fetchLedgers(activeCompany),
    ]);
    if (invRes.data) setTaxInvoices(invRes.data);
    if (vRes.data) {
      setPurchaseBills(vRes.data.filter((v) => v.voucher_type === 'purchase'));
    }
    if (itemRes.data) setCatalog(itemRes.data);
    if (ledRes.data) setParties(ledRes.data);
  };

  useEffect(() => {
    loadSources();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCompany]);

  // Ctrl+Up / Ctrl+Down Credit Note / Debit Note Scroller
  const nav = useVoucherNavigation({
    companyName: activeCompany,
    voucherType,
    initialVoucherId: navState?.editVoucherId ?? null,
    onLoadVoucher: (v: VoucherRecord) => {
      setNoteNo(v.voucher_no);
      setNoteDate(v.voucher_date);
      setPartyName(v.party_name);
      setProjectName(v.project_name);
      setLinkedRefNo(v.reference_no || '');
      setOverallDiscountStr('');
      const exVat = roundOMR(v.taxable_amount || Math.max(0, v.total_debit - v.vat_amount));
      setRows([
        {
          localId: Date.now(),
          item_id: null,
          description: v.narration || `${v.voucher_no} Return`,
          qty: 1,
          uom: 'Lot',
          rate: exVat,
          discount_mode: 'pct',
          discount_value: 0,
          vat_rate: v.vat_amount > 0 ? 5 : 0,
        },
      ]);
      setToast({
        tone: 'info',
        text: `Editing ${v.voucher_no} (${v.voucher_date}) — modify fields and click "Update ${v.voucher_no}" to save in place.`,
      });
    },
    onResetNew: () => {
      resetBlank(mode);
      setToast(null);
    },
    onBoundary: (edge) => {
      setToast({
        tone: 'info',
        text:
          edge === 'first'
            ? `Reached the earliest saved ${isDebit ? 'Debit Note' : 'Credit Note'}.`
            : edge === 'last'
            ? `Reached the latest saved ${isDebit ? 'Debit Note' : 'Credit Note'}.`
            : `No saved ${isDebit ? 'Debit Notes' : 'Credit Notes'} found yet.`,
      });
    },
  });

  const handleModeSwitch = (nextMode: NoteMode) => {
    setMode(nextMode);
    resetBlank(nextMode);
    setToast(null);
  };

  // Auto-carry items, rates, discounts & 5% VAT when linking an Original Tax Invoice or Purchase Bill
  const handleSelectOriginalDoc = (refNo: string) => {
    setLinkedRefNo(refNo);
    if (!refNo) return;

    if (!isDebit) {
      const inv = taxInvoices.find((i) => i.invoice_no === refNo);
      if (!inv) return;
      setPartyName(inv.customer_name);
      setProjectName(inv.project_name);
      setOverallDiscountStr(inv.overall_discount > 0 ? inv.overall_discount.toFixed(3) : '');
      if (inv.items && inv.items.length > 0) {
        setRows(
          inv.items.map((it, idx) => ({
            localId: Date.now() + idx,
            item_id: it.item_id ?? null,
            description: it.description,
            qty: it.qty,
            uom: it.uom || 'Unit',
            rate: it.rate,
            discount_mode: it.discount_mode || 'pct',
            discount_value: it.discount_value || 0,
            vat_rate: it.vat_rate ?? 5,
          }))
        );
      } else {
        setRows([
          {
            localId: Date.now(),
            item_id: null,
            description: `Return against Tax Invoice ${inv.invoice_no}`,
            qty: 1,
            uom: 'Job',
            rate: inv.subtotal_ex_vat,
            discount_mode: 'pct',
            discount_value: 0,
            vat_rate: inv.vat_amount > 0 ? 5 : 0,
          },
        ]);
      }
      setToast({
        tone: 'info',
        text: `Carried forward Customer, items, discounts & 5% VAT from Tax Invoice ${inv.invoice_no}. Adjust returned quantities as needed.`,
      });
    } else {
      const bill = purchaseBills.find((b) => b.voucher_no === refNo);
      if (!bill) return;
      setPartyName(bill.party_name);
      setProjectName(bill.project_name);
      setOverallDiscountStr('');
      const exVat = roundOMR(bill.taxable_amount || Math.max(0, bill.total_debit - bill.vat_amount));
      setRows([
        {
          localId: Date.now(),
          item_id: null,
          description: bill.narration || `Return against Purchase Bill ${bill.voucher_no}`,
          qty: 1,
          uom: 'Lot',
          rate: exVat,
          discount_mode: 'pct',
          discount_value: 0,
          vat_rate: bill.vat_amount > 0 ? 5 : 0,
        },
      ]);
      setToast({
        tone: 'info',
        text: `Carried forward Supplier, taxable amount & 5% Input VAT from Purchase Bill ${bill.voucher_no}.`,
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
              rate: (isDebit ? item.purchase_cost : item.sales_rate) || r.rate,
              vat_rate: item.is_taxable && item.tax_treatment === 'standard' ? 5 : 0,
            }
          : r
      )
    );
  };

  const calc = useMemo(
    () => calculateDiscountedDocument(rows, parseFloat(overallDiscountStr) || 0),
    [rows, overallDiscountStr]
  );

  const filteredPartyList = useMemo(
    () =>
      parties.filter((p) =>
        isDebit ? p.group_name === 'Sundry Creditors' : p.group_name === 'Sundry Debtors'
      ),
    [parties, isDebit]
  );

  const selectedPartyRecord = useMemo(
    () =>
      parties.find((p) => p.name.toLowerCase() === partyName.trim().toLowerCase()) ?? null,
    [parties, partyName]
  );

  const handlePostNote = async () => {
    if (!partyName.trim()) {
      setToast({
        tone: 'error',
        text: `Please select or enter a ${isDebit ? 'Supplier' : 'Customer'} Party Ledger.`,
      });
      return;
    }
    if (calc.grandTotal <= 0) {
      setToast({
        tone: 'error',
        text: 'Add at least one returned line item with net value > OMR 0.000.',
      });
      return;
    }

    const entries: VoucherEntryInput[] = isDebit
      ? [
          {
            ledger_name: partyName.trim(),
            group_name: 'Sundry Creditors',
            nature: 'liabilities',
            debit: calc.grandTotal,
            credit: 0,
            line_narration: `Debit Note ${noteNo}${linkedRefNo ? ` against ${linkedRefNo}` : ''}`,
          },
          {
            ledger_name: 'Site Materials & Subcontracting',
            group_name: 'Direct Expenses',
            nature: 'expenses',
            debit: 0,
            credit: calc.netTaxableSubtotal,
            line_narration: `Purchase Return (${reason})`,
          },
          ...(calc.vatTotal > 0
            ? [
                {
                  ledger_name: 'Oman VAT Input (5%)',
                  group_name: 'Duties & Taxes',
                  nature: 'assets' as const,
                  debit: 0,
                  credit: calc.vatTotal,
                  line_narration: 'Oman 5% Input VAT Reversal (Box 4)',
                },
              ]
            : []),
        ]
      : [
          {
            ledger_name: 'Construction Contract Sales',
            group_name: 'Sales Accounts',
            nature: 'income',
            debit: calc.netTaxableSubtotal,
            credit: 0,
            line_narration: `Sales Return (${reason})`,
          },
          ...(calc.vatTotal > 0
            ? [
                {
                  ledger_name: 'Oman VAT Output (5%)',
                  group_name: 'Duties & Taxes',
                  nature: 'liabilities' as const,
                  debit: calc.vatTotal,
                  credit: 0,
                  line_narration: 'Oman 5% Output VAT Adjustment (Box 2)',
                },
              ]
            : []),
          {
            ledger_name: partyName.trim(),
            group_name: 'Sundry Debtors',
            nature: 'assets',
            debit: 0,
            credit: calc.grandTotal,
            line_narration: `Credit Note ${noteNo}${linkedRefNo ? ` against ${linkedRefNo}` : ''}`,
          },
        ];

    const payload = {
      voucher_no: noteNo,
      voucher_type: voucherType as 'credit_note' | 'debit_note',
      voucher_date: noteDate,
      party_name: partyName.trim(),
      project_name: projectName.trim() || 'Head Office',
      reference_no: linkedRefNo || undefined,
      payment_mode: 'Bill Adjustment',
      narration: `${isDebit ? 'Debit Note' : 'Credit Note'} ${noteNo} (${reason})${
        linkedRefNo ? ` against ${linkedRefNo}` : ''
      }`,
      taxable_amount: calc.netTaxableSubtotal,
      vat_amount: calc.vatTotal,
      status: (nav.activeVoucher ? 'modified' : 'posted') as 'posted' | 'modified',
      entries,
      allocations: linkedRefNo
        ? [
            {
              ref_type: 'against_ref' as const,
              ref_no: linkedRefNo,
              amount: calc.grandTotal,
              drcr: isDebit ? ('Dr' as const) : ('Cr' as const),
            },
          ]
        : [],
    };

    setSaving(true);
    const isEditing = Boolean(nav.activeVoucher?.id);
    const res =
      isEditing && nav.activeVoucher
        ? await updateBalancedVoucher(nav.activeVoucher.id, payload)
        : await postBalancedVoucher(activeCompany, payload);
    setSaving(false);

    if (res.error || !res.data) {
      setToast({
        tone: 'error',
        text: res.error || `Failed to save ${isDebit ? 'Debit Note' : 'Credit Note'}.`,
      });
      return;
    }

    setToast({
      tone: 'success',
      text: isEditing
        ? `Updated ${res.data.voucher_no} in place (OMR ${fmtOMR(
            res.data.total_debit
          )}, VAT Reversed OMR ${fmtOMR(calc.vatTotal)}).`
        : `${isDebit ? 'Debit Note' : 'Credit Note'} ${res.data.voucher_no} posted (OMR ${fmtOMR(
            res.data.total_debit
          )} · Oman 5% VAT Return ${isDebit ? 'Box 4' : 'Box 2'} updated automatically).`,
    });
    nav.startNew();
    await Promise.all([loadSources(), nav.reloadVouchers()]);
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
    await Promise.all([loadSources(), nav.reloadVouchers()]);
    setToast({
      tone: 'success',
      text: `Deleted ${deletedNo}, reversed bill adjustments, and logged snapshot to Audit Trail.`,
    });
  };

  return (
    <AppShell activeCategory={isDebit ? 'purchases' : 'sales'}>
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-40 lg:pb-28">
        <div className="max-w-5xl mx-auto flex flex-col gap-gutter-lg screen-only">
          {/* Mode Switcher & Header Actions */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  {isDebit
                    ? 'Debit Note (Purchase Return & VAT Reversal)'
                    : 'Credit Note (Sales Return & VAT Reversal)'}
                </h1>
                <span className="font-mono text-mono-sm px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container">
                  {noteNo}
                </span>
                {nav.isViewingSaved && (
                  <span className="inline-flex items-center gap-1 font-label text-label-sm px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container">
                    <span className="material-symbols-outlined text-[13px]">edit_note</span>
                    Editing {noteNo} ({(nav.cursor ?? 0) + 1}/{nav.totalCount})
                  </span>
                )}
              </div>
              <div
                role="tablist"
                aria-label="Note type"
                className="inline-flex p-1 rounded bg-light-surface-container border border-hairline-border gap-1 w-fit"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isDebit}
                  onClick={() => handleModeSwitch('credit')}
                  className={`px-gutter-md py-1 rounded-sm font-label text-label-md transition-colors ${
                    !isDebit
                      ? 'bg-light-surface text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Credit Note (Sales Return · VAT Box 2)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isDebit}
                  onClick={() => handleModeSwitch('debit')}
                  className={`px-gutter-md py-1 rounded-sm font-label text-label-md transition-colors ${
                    isDebit
                      ? 'bg-light-surface text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Debit Note (Purchase Return · VAT Box 4)
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                onClick={nav.goPrevious}
                title="Previous Note (Ctrl+Up)"
                className="px-2 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]">arrow_upward</span>
              </button>
              <button
                type="button"
                onClick={nav.goNext}
                title="Next Note (Ctrl+Down)"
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
                    + New {isDebit ? 'Debit Note' : 'Credit Note'}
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
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low font-label text-label-sm text-light-on-surface"
              >
                <span className="material-symbols-outlined text-[16px]">visibility</span>
                <span>Preview A4</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerPrintPdf(
                    `${activeCompany}_${isDebit ? 'DEBIT_NOTE' : 'CREDIT_NOTE'}_${noteNo}`
                  )
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low font-label text-label-sm text-light-primary"
              >
                <span className="material-symbols-outlined text-[16px]">picture_as_pdf</span>
                <span>Print / Save PDF</span>
              </button>
              <button
                type="button"
                disabled={saving || !canWrite}
                onClick={handlePostNote}
                className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 font-label text-label-md disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  check_circle
                </span>
                <span>
                  {saving
                    ? 'Saving...'
                    : nav.isViewingSaved
                    ? `Update ${noteNo} (Ctrl+A)`
                    : `Post ${isDebit ? 'Debit Note' : 'Credit Note'} (Ctrl+A)`}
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
              <button type="button" onClick={() => setToast(null)}>
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* Header Metadata Card */}
          <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-lg">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {isDebit ? 'Debit Note #' : 'Credit Note #'}
                </span>
                <input
                  type="text"
                  value={noteNo}
                  onChange={(e) => setNoteNo(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Note Date
                </span>
                <input
                  type="date"
                  value={noteDate}
                  onChange={(e) => setNoteDate(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {isDebit
                    ? 'Link Original Purchase Bill # (Auto-Carry)'
                    : 'Link Original Tax Invoice # (Auto-Carry)'}
                </span>
                <select
                  value={linkedRefNo}
                  onChange={(e) => handleSelectOriginalDoc(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
                >
                  <option value="">
                    — Standalone {isDebit ? 'Debit Note' : 'Credit Note'} (No Ref) —
                  </option>
                  {isDebit
                    ? purchaseBills.map((b) => (
                        <option key={b.id} value={b.voucher_no}>
                          {b.voucher_no} · {b.party_name} (OMR {fmtOMR(b.total_debit)})
                        </option>
                      ))
                    : taxInvoices.map((inv) => (
                        <option key={inv.id} value={inv.invoice_no}>
                          {inv.invoice_no} · {inv.customer_name} (OMR {fmtOMR(inv.grand_total)})
                        </option>
                      ))}
                </select>
              </label>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {isDebit ? 'Supplier Party Ledger' : 'Customer Party Ledger'}{' '}
                    <span className="text-light-error">*</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPartyModalOpen(true)}
                    className="font-label text-label-sm text-light-primary hover:underline"
                  >
                    + New {isDebit ? 'Supplier' : 'Customer'}
                  </button>
                </div>
                <input
                  type="text"
                  list="cn-dn-party-list"
                  placeholder={`Select or type ${isDebit ? 'supplier' : 'customer'}...`}
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md text-light-on-surface"
                />
                <datalist id="cn-dn-party-list">
                  {filteredPartyList.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Project / Cost Centre
                </span>
                <input
                  type="text"
                  placeholder="e.g. Al Khoudh Commercial Tower"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md text-light-on-surface"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Reason for Return / Adjustment
                </span>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md"
                >
                  <option value="Damaged Goods / Site Return">Damaged Goods / Site Return</option>
                  <option value="Quantity Return">Quantity Return</option>
                  <option value="Rate / Price Difference">Rate / Price Difference</option>
                  <option value="Post-Supply Discount">Post-Supply Discount</option>
                </select>
              </label>
            </div>

            {/* Bill-Wise & VAT Box Indicator */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-gutter-md py-gutter-sm rounded bg-light-primary-container border border-hairline-border">
              <span className="font-mono text-mono-sm text-light-on-primary-container">
                {linkedRefNo
                  ? `Against Ref: ${linkedRefNo} · Bill-Wise Party Balance Adjustment Active`
                  : 'On-Account Return · Link an original invoice/bill above to auto-carry lines & settle open balance'}
              </span>
              <span className="font-label text-label-sm text-light-on-primary-container">
                Oman 5% VAT Return {isDebit ? 'Box 4 Input Reversal' : 'Box 2 Output Adjustment'}
              </span>
            </div>

            {/* Returned Line-Item Grid with Discount Support */}
            <div className="bg-white/75 md:bg-transparent border border-white/90 md:border-hairline-border rounded-2xl md:rounded overflow-hidden">
              <div className="px-3.5 md:px-gutter-md py-2 bg-white/55 md:bg-light-surface-container-low border-b border-hairline-border/70 flex items-center justify-between">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  <span className="md:hidden">Returned Items ({rows.length})</span>
                  <span className="hidden md:inline">Returned Items / Adjustments (5% VAT reversed on net discounted value)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setRows((prev) => [...prev, makeBlankReturnRow()])}
                  className="font-label text-label-sm text-emerald-700 md:text-light-primary hover:underline"
                >
                  + Add Line
                </button>
              </div>

              {/* Mobile Stacked Return Item Cards (< 768px) */}
              <div className="md:hidden divide-y divide-hairline-border/70">
                {rows.map((r, idx) => {
                  const lineCalc = calc.lines[idx];
                  return (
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
                                  {c.sku} · {c.name} ({c.is_taxable ? '5%' : '0%'})
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="text"
                            placeholder="Returned item or adjustment..."
                            value={r.description}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x) =>
                                  x.localId === r.localId ? { ...x, description: e.target.value } : x
                                )
                              )
                            }
                            className="w-full min-h-9 px-2.5 py-1 rounded-xl border border-hairline-border bg-white/85 text-body-sm"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((x) => x.localId !== r.localId))}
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
                                  x.localId === r.localId
                                    ? { ...x, qty: parseFloat(e.target.value) || 0 }
                                    : x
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
                                  x.localId === r.localId
                                    ? { ...x, rate: parseFloat(e.target.value) || 0 }
                                    : x
                                )
                              )
                            }
                            className="min-h-9 w-full px-2 py-1 rounded-xl border border-hairline-border bg-white/90 font-mono text-mono-sm text-right"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="font-label text-[10px] text-light-on-surface-variant">VAT %</span>
                          <select
                            value={r.vat_rate}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x) =>
                                  x.localId === r.localId
                                    ? { ...x, vat_rate: parseFloat(e.target.value) || 0 }
                                    : x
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
                <thead className="bg-light-surface-container-low border-b border-hairline-border">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      Item / Description
                    </th>
                    <th className="px-gutter-md py-gutter-sm w-20 font-label text-label-sm text-light-on-surface-variant text-right">
                      Qty
                    </th>
                    <th className="px-gutter-md py-gutter-sm w-28 font-label text-label-sm text-light-on-surface-variant text-right">
                      Rate (OMR)
                    </th>
                    <th className="px-gutter-md py-gutter-sm w-36 font-label text-label-sm text-light-on-surface-variant text-right">
                      Discount
                    </th>
                    <th className="px-gutter-md py-gutter-sm w-20 font-label text-label-sm text-light-on-surface-variant text-right">
                      VAT %
                    </th>
                    <th className="px-gutter-md py-gutter-sm w-32 font-label text-label-sm text-light-on-surface-variant text-right">
                      Line Total (OMR)
                    </th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {rows.map((r, idx) => {
                    const lineCalc = calc.lines[idx];
                    return (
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
                                    {c.sku} · {c.name} ({c.is_taxable ? '5%' : '0%'})
                                  </option>
                                ))}
                              </select>
                            )}
                            <input
                              type="text"
                              placeholder="Returned item or adjustment description..."
                              value={r.description}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((x) =>
                                    x.localId === r.localId
                                      ? { ...x, description: e.target.value }
                                      : x
                                  )
                                )
                              }
                              className="w-full px-2 py-1 rounded border border-hairline-border text-body-sm"
                            />
                          </div>
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <input
                            type="number" inputMode="decimal"
                            step="0.001"
                            min={0}
                            value={r.qty}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x) =>
                                  x.localId === r.localId
                                    ? { ...x, qty: Math.max(0, parseFloat(e.target.value) || 0) }
                                    : x
                                )
                              )
                            }
                            className="w-full rounded border border-hairline-border px-2 py-1 text-right font-mono text-mono-sm tabular-nums"
                          />
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <input
                            type="number" inputMode="decimal"
                            step="0.001"
                            min={0}
                            value={r.rate}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x) =>
                                  x.localId === r.localId
                                    ? { ...x, rate: Math.max(0, parseFloat(e.target.value) || 0) }
                                    : x
                                )
                              )
                            }
                            className="w-full rounded border border-hairline-border px-2 py-1 text-right font-mono text-mono-sm tabular-nums"
                          />
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <div className="flex items-center gap-1">
                            <input
                              type="number" inputMode="decimal"
                              step="0.001"
                              min={0}
                              value={r.discount_value}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((x) =>
                                    x.localId === r.localId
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
                              className="w-20 px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm text-right"
                            />
                            <select
                              value={r.discount_mode}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((x) =>
                                    x.localId === r.localId
                                      ? { ...x, discount_mode: e.target.value as DiscountMode }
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
                            value={r.vat_rate}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x) =>
                                  x.localId === r.localId
                                    ? { ...x, vat_rate: parseFloat(e.target.value) || 0 }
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
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right font-medium">
                          {fmtOMR(lineCalc ? lineCalc.lineTotal : 0)}
                        </td>
                        <td className="px-2 py-gutter-sm text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setRows((prev) =>
                                prev.length > 1
                                  ? prev.filter((x) => x.localId !== r.localId)
                                  : prev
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
            </div>

            {/* Bottom Summary */}
            <div className="flex justify-end pt-gutter-sm border-t border-hairline-border">
              <div className="w-80 bg-light-surface-container-low border border-hairline-border rounded p-gutter-md flex flex-col gap-1.5">
                <div className="flex justify-between text-body-sm">
                  <span className="text-light-on-surface-variant">Gross Return Amount</span>
                  <span className="font-mono text-mono-sm tabular-nums">
                    OMR {fmtOMR(calc.grossSubtotal)}
                  </span>
                </div>
                {calc.lineDiscountTotal > 0 && (
                  <div className="flex justify-between text-body-sm text-light-error">
                    <span>Line Discounts</span>
                    <span className="font-mono text-mono-sm tabular-nums">
                      -OMR {fmtOMR(calc.lineDiscountTotal)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 text-body-sm">
                  <span className="text-light-on-surface-variant">Overall Discount (OMR)</span>
                  <input
                    type="number" inputMode="decimal"
                    step="0.001"
                    min={0}
                    placeholder="0.000"
                    value={overallDiscountStr}
                    onChange={(e) => setOverallDiscountStr(e.target.value)}
                    className="w-28 px-2 py-1 rounded border border-hairline-border bg-light-surface font-mono text-mono-sm tabular-nums text-right"
                  />
                </div>
                <div className="flex justify-between text-body-sm border-t border-hairline-border pt-1">
                  <span className="text-light-on-surface-variant">Net Taxable Reversed</span>
                  <span className="font-mono text-mono-sm tabular-nums font-semibold">
                    OMR {fmtOMR(calc.netTaxableSubtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-body-sm">
                  <span className="text-light-on-surface-variant">VAT Reversed (5%)</span>
                  <span className="font-mono text-mono-sm tabular-nums text-light-error">
                    OMR {fmtOMR(calc.vatTotal)}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-hairline-border">
                  <span className="font-title text-title-sm text-light-on-surface">
                    {isDebit ? 'Net Debit Note Total' : 'Net Credit Note Total'}
                  </span>
                  <span className="font-headline text-headline-md tabular-nums text-light-primary">
                    OMR {fmtOMR(calc.grandTotal)}
                  </span>
                </div>
              </div>
            </div>
          </article>
        </div>

        {/* Inline New Party Modal */}
        <QuickPartyModal
          open={partyModalOpen}
          companyName={activeCompany}
          defaultKind={isDebit ? 'supplier' : 'customer'}
          onClose={() => setPartyModalOpen(false)}
          onSaved={(saved) => {
            setParties((prev) => [...prev, saved]);
            setPartyName(saved.name);
          }}
        />

        {/* Admin-Only Delete Confirmation */}
        <ConfirmDeleteModal
          open={deleteConfirmOpen}
          voucherNo={noteNo}
          voucherTypeLabel={isDebit ? 'DEBIT NOTE' : 'CREDIT NOTE'}
          partyName={partyName}
          amountOMR={calc.grandTotal}
          deleting={deleting}
          onCancel={() => setDeleteConfirmOpen(false)}
          onConfirm={handleConfirmDelete}
        />

        {/* Print-Ready A4 Credit / Debit Note Sheet & Preview Modal */}
        <A4PrintDocument
          companyName={activeCompany}
          documentTitle={isDebit ? 'TAX DEBIT NOTE' : 'TAX CREDIT NOTE'}
          documentNo={noteNo}
          documentDate={noteDate}
          partyLabel={isDebit ? 'Issued To (Supplier)' : 'Issued To (Customer)'}
          partyName={partyName || '—'}
          partyTrn={selectedPartyRecord?.trn || undefined}
          partyAddress={selectedPartyRecord?.address || undefined}
          projectName={projectName || undefined}
          extraMeta={[
            { label: 'Original Ref #', value: linkedRefNo || 'Standalone Note' },
            { label: 'Reason', value: reason },
          ]}
          itemLines={calc.lines
            .filter((l) => l.description.trim() || l.rate > 0)
            .map((l) => ({
              description: l.description || 'Return Adjustment',
              qty: l.qty,
              uom: l.uom,
              rate: l.rate,
              discountOMR: roundOMR(l.lineDiscountOMR + l.allocatedOverallDisc),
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
          notesOrTerms={`${isDebit ? 'Debit Note' : 'Credit Note'} issued under Sultanate of Oman 5% VAT rules (${reason}).`}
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
            onClick={handlePostNote}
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
