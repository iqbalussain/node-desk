import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { A4PrintDocument } from '../components/A4PrintDocument';
import { AppShell } from '../components/AppShell';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { QuickCashBankModal } from '../components/QuickCashBankModal';
import { useAppState } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useVoucherNavigation } from '../hooks/useVoucherNavigation';
import { fetchLedgers, type LedgerRecord } from '../services/mastersService';
import { triggerPrintPdf } from '../services/reportService';
import {
  deleteVoucherAtomic,
  fetchOpenBillsForAllocation,
  postBalancedVoucher,
  updateBalancedVoucher,
  type OpenBillRecord,
  type VoucherRecord,
} from '../services/voucherService';

interface ReceiptAlloc {
  invoice: string;
  date: string;
  project: string;
  due: number;
  overdue?: boolean;
  checked: boolean;
  applied: string;
}

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

const todayISO = () => new Date().toISOString().slice(0, 10);

export const ReceiptVoucherCollection: React.FC = () => {
  const { activeCompany } = useAppState();
  const { canDelete, canWrite } = useAuth();
  const location = useLocation();
  const navState = location.state as { editVoucherId?: string } | null;

  const [receiptNo, setReceiptNo] = useState(
    () => `RCPT-2026-${String(Math.floor(310 + Math.random() * 680))}`
  );
  const [receiptDate, setReceiptDate] = useState(todayISO);
  const [ledgers, setLedgers] = useState<LedgerRecord[]>([]);
  const [allOpenInvoices, setAllOpenInvoices] = useState<OpenBillRecord[]>([]);

  // Clean empty-by-default inputs
  const [accountName, setAccountName] = useState('');
  const [customer, setCustomer] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [chequeDate, setChequeDate] = useState(todayISO);
  const [referenceNo, setReferenceNo] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [allocs, setAllocs] = useState<ReceiptAlloc[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [cashBankModalOpen, setCashBankModalOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const loadedAllocsRef = useRef<Array<{ ref_no: string; amount: number }>>([]);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  const resetBlank = () => {
    setReceiptNo(`RCPT-2026-${String(Math.floor(310 + Math.random() * 680))}`);
    setReceiptDate(todayISO());
    setAccountName('');
    setCustomer('');
    setPaymentMethod('');
    setChequeNo('');
    setChequeDate(todayISO());
    setReferenceNo('');
    setAmountStr('');
    setAllocs([]);
  };

  const loadData = async () => {
    const [ledRes, invRes] = await Promise.all([
      fetchLedgers(activeCompany),
      fetchOpenBillsForAllocation(activeCompany, 'receivable'),
    ]);
    if (ledRes.data) setLedgers(ledRes.data);
    if (invRes.data) setAllOpenInvoices(invRes.data);
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCompany]);

  // Filter pending invoices for the selected customer
  useEffect(() => {
    if (!customer) {
      setAllocs([]);
      return;
    }
    const matching = allOpenInvoices.filter(
      (inv) => inv.party_name.toLowerCase() === customer.toLowerCase()
    );
    const savedMap = new Map(loadedAllocsRef.current.map((a) => [a.ref_no, a.amount]));
    const rows: ReceiptAlloc[] = matching.map((inv) => {
      const savedAmt = savedMap.get(inv.doc_no);
      return {
        invoice: inv.doc_no,
        date: inv.doc_date,
        project: inv.project_name,
        due: inv.balance_due,
        overdue: inv.overdue,
        checked: savedAmt !== undefined && savedAmt > 0,
        applied: savedAmt !== undefined && savedAmt > 0 ? savedAmt.toFixed(3) : '',
      };
    });
    loadedAllocsRef.current.forEach((sa) => {
      if (!rows.some((r) => r.invoice === sa.ref_no)) {
        rows.unshift({
          invoice: sa.ref_no,
          date: receiptDate,
          project: 'Settled Invoice',
          due: sa.amount,
          checked: true,
          applied: sa.amount.toFixed(3),
        });
      }
    });
    setAllocs(rows);
  }, [customer, allOpenInvoices, receiptDate]);

  const cashLedgers = useMemo(
    () => ledgers.filter((l) => l.group_name === 'Cash-in-Hand'),
    [ledgers]
  );
  const bankLedgers = useMemo(
    () => ledgers.filter((l) => l.group_name === 'Bank Accounts'),
    [ledgers]
  );
  const customerLedgers = useMemo(() => {
    const debtors = ledgers.filter((l) => l.group_name === 'Sundry Debtors');
    const others = ledgers.filter(
      (l) =>
        l.group_name !== 'Sundry Debtors' &&
        l.group_name !== 'Bank Accounts' &&
        l.group_name !== 'Cash-in-Hand'
    );
    return [...debtors, ...others];
  }, [ledgers]);

  const selectedAccountLedger = useMemo(
    () => ledgers.find((l) => l.name === accountName) ?? null,
    [ledgers, accountName]
  );
  const isCashSelected = selectedAccountLedger?.group_name === 'Cash-in-Hand';
  const isBankSelected = selectedAccountLedger?.group_name === 'Bank Accounts';

  useEffect(() => {
    if (isCashSelected) setPaymentMethod('Cash');
    else if (isBankSelected) {
      setPaymentMethod((prev) =>
        prev === 'Online Transfer' || prev === 'Cheque' ? prev : 'Online Transfer'
      );
    } else setPaymentMethod('');
  }, [isCashSelected, isBankSelected]);

  // Ctrl+Up / Ctrl+Down Receipt Voucher (F6) Scroller
  const nav = useVoucherNavigation({
    companyName: activeCompany,
    voucherType: 'receipt',
    initialVoucherId: navState?.editVoucherId ?? null,
    onLoadVoucher: (v: VoucherRecord) => {
      setReceiptNo(v.voucher_no);
      setReceiptDate(v.voucher_date);
      setCustomer(v.party_name);
      setReferenceNo(v.reference_no || '');
      setPaymentMethod(v.payment_mode || '');
      setAmountStr(v.total_debit.toFixed(3));
      loadedAllocsRef.current = (v.allocations || []).map((a) => ({
        ref_no: a.ref_no,
        amount: a.amount,
      }));
      const cashOrBank = v.entries.find((e) =>
        ledgers.some(
          (l) =>
            l.name === e.ledger_name &&
            (l.group_name === 'Bank Accounts' || l.group_name === 'Cash-in-Hand')
        )
      );
      if (cashOrBank) setAccountName(cashOrBank.ledger_name);
      else if (v.entries[0]) setAccountName(v.entries[0].ledger_name);
      setToast({
        tone: 'info',
        text: `Editing ${v.voucher_no} (${v.voucher_date}) — modify fields and click "Update ${v.voucher_no}" to save in place.`,
      });
    },
    onResetNew: () => {
      loadedAllocsRef.current = [];
      resetBlank();
      setToast(null);
    },
    onBoundary: (edge) => {
      setToast({
        tone: 'info',
        text:
          edge === 'first'
            ? 'Reached the earliest saved Receipt Voucher (F6).'
            : edge === 'last'
            ? 'Reached the latest saved Receipt Voucher (F6).'
            : 'No saved Receipt Vouchers found yet.',
      });
    },
  });

  const amountReceived = parseFloat(amountStr) || 0;
  const allocated = useMemo(
    () => allocs.reduce((acc, r) => (r.checked ? acc + (parseFloat(r.applied) || 0) : acc), 0),
    [allocs]
  );

  const handleSaveReceipt = async () => {
    if (!accountName) {
      setToast({ tone: 'error', text: 'Please select a Cash or Bank account to receive into.' });
      return;
    }
    if (!customer) {
      setToast({ tone: 'error', text: 'Please select a Customer Ledger.' });
      return;
    }
    if (amountReceived <= 0) {
      setToast({ tone: 'error', text: 'Amount Received must be greater than OMR 0.000.' });
      return;
    }

    const fullRef =
      paymentMethod === 'Cheque' && chequeNo.trim()
        ? `CHQ ${chequeNo.trim()} (${chequeDate})`
        : referenceNo.trim();

    setSaving(true);
    const payload = {
      voucher_no: receiptNo,
      voucher_type: 'receipt' as const,
      voucher_date: receiptDate,
      party_name: customer,
      project_name: allocs.find((a) => a.checked)?.project || 'Head Office',
      reference_no: fullRef,
      payment_mode: paymentMethod || 'Cash',
      narration: `Customer receipt from ${customer} via ${paymentMethod || 'Cash'}${
        fullRef ? ` (${fullRef})` : ''
      }`,
      status: (nav.activeVoucher ? 'modified' : 'posted') as 'posted' | 'modified',
      entries: [
        {
          ledger_name: accountName,
          group_name: selectedAccountLedger?.group_name || 'Bank Accounts',
          nature: 'assets' as const,
          debit: amountReceived,
          credit: 0,
          line_narration: `Receipt ${receiptNo}`,
        },
        {
          ledger_name: customer,
          group_name: 'Sundry Debtors',
          nature: 'assets' as const,
          debit: 0,
          credit: amountReceived,
          line_narration: 'Settlement against open invoices',
        },
      ],
      allocations: allocs
        .filter((a) => a.checked && (parseFloat(a.applied) || 0) > 0)
        .map((a) => ({
          ref_type: 'against_ref' as const,
          ref_no: a.invoice,
          amount: parseFloat(a.applied) || 0,
          drcr: 'Cr' as const,
        })),
    };

    const isEditing = Boolean(nav.activeVoucher?.id);
    const res =
      isEditing && nav.activeVoucher
        ? await updateBalancedVoucher(nav.activeVoucher.id, payload)
        : await postBalancedVoucher(activeCompany, payload);
    setSaving(false);

    if (res.error || !res.data) {
      setToast({ tone: 'error', text: res.error || 'Failed to save Receipt Voucher.' });
      return;
    }

    setToast({
      tone: 'success',
      text: isEditing
        ? `Updated Receipt ${res.data.voucher_no} in place (OMR ${fmtOMR(
            res.data.total_debit
          )}) and updated audit log.`
        : `Receipt Voucher ${res.data.voucher_no} posted (OMR ${fmtOMR(
            res.data.total_debit
          )}).`,
    });
    loadedAllocsRef.current = [];
    nav.startNew();
    await Promise.all([loadData(), nav.reloadVouchers()]);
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
    loadedAllocsRef.current = [];
    nav.startNew();
    await Promise.all([loadData(), nav.reloadVouchers()]);
    setToast({
      tone: 'success',
      text: `Deleted Receipt ${deletedNo}, reversed invoice settlements, and logged to Audit Trail.`,
    });
  };

  const selectedCustomerLedger = useMemo(
    () => ledgers.find((l) => l.name === customer) ?? null,
    [ledgers, customer]
  );

  return (
    <AppShell activeCategory="banking">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-40 lg:pb-28">
        <div className="max-w-5xl mx-auto flex flex-col gap-gutter-lg screen-only">
          {/* Page Header */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Receipt Voucher (F6)
                </h1>
                <span className="font-mono text-mono-sm px-2 py-0.5 rounded-full bg-success-container text-on-success-container">
                  {receiptNo}
                </span>
                {nav.isViewingSaved && (
                  <span className="inline-flex items-center gap-1 font-label text-label-sm px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container">
                    <span className="material-symbols-outlined text-[13px]">edit_note</span>
                    Editing {receiptNo} ({(nav.cursor ?? 0) + 1}/{nav.totalCount})
                  </span>
                )}
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Select a Cash/Bank account and Customer to record a receipt and settle open Tax
                Invoices · Press Ctrl+↑ / Ctrl+↓ to scroll saved receipts.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                onClick={nav.goPrevious}
                title="Previous Receipt (Ctrl+Up)"
                className="px-2 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]">arrow_upward</span>
              </button>
              <button
                type="button"
                onClick={nav.goNext}
                title="Next Receipt (Ctrl+Down)"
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
                    + New Receipt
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
                onClick={() => triggerPrintPdf(`${activeCompany}_RECEIPT_VOUCHER_${receiptNo}`)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low font-label text-label-sm text-light-primary"
              >
                <span className="material-symbols-outlined text-[16px]">picture_as_pdf</span>
                <span>Print / Save PDF</span>
              </button>
              <button
                type="button"
                disabled={saving || !canWrite}
                onClick={handleSaveReceipt}
                className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 font-label text-label-md disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  check_circle
                </span>
                <span>
                  {saving
                    ? 'Saving...'
                    : nav.isViewingSaved
                    ? `Update ${receiptNo} (Ctrl+A)`
                    : 'Save Receipt (Ctrl+A)'}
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

          {/* Clean Empty-by-Default Receipt Details Card */}
          <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Receipt Date
              </span>
              <input
                type="date"
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-mono text-mono-sm text-light-on-surface"
              />
            </label>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Receive Into (Cash / Bank Account) <span className="text-light-error">*</span>
                </span>
                <button
                  type="button"
                  onClick={() => setCashBankModalOpen(true)}
                  className="font-label text-label-sm text-light-primary hover:underline"
                >
                  + New Cash / Bank
                </button>
              </div>
              <select
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface"
              >
                <option value="">— Select Cash or Bank Account —</option>
                {cashLedgers.length > 0 && (
                  <optgroup label="Cash-in-Hand">
                    {cashLedgers.map((l) => (
                      <option key={l.id} value={l.name}>
                        {l.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {bankLedgers.length > 0 && (
                  <optgroup label="Bank Accounts">
                    {bankLedgers.map((l) => (
                      <option key={l.id} value={l.name}>
                        {l.name}
                        {l.bank_account_no ? ` (${l.bank_account_no})` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Payment Method
              </span>
              <select
                value={paymentMethod}
                disabled={!accountName}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface disabled:opacity-50"
              >
                {!accountName && <option value="">Select Account first...</option>}
                {isCashSelected && <option value="Cash">Cash</option>}
                {isBankSelected && (
                  <>
                    <option value="Online Transfer">Online Transfer</option>
                    <option value="Cheque">Cheque</option>
                  </>
                )}
              </select>
            </label>

            {isBankSelected && paymentMethod === 'Cheque' && (
              <>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Cheque Number
                  </span>
                  <input
                    type="text"
                    placeholder="e.g. 009124"
                    value={chequeNo}
                    onChange={(e) => setChequeNo(e.target.value)}
                    className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-mono text-mono-sm"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Cheque Date
                  </span>
                  <input
                    type="date"
                    value={chequeDate}
                    onChange={(e) => setChequeDate(e.target.value)}
                    className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-mono text-mono-sm"
                  />
                </label>
              </>
            )}

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Customer Ledger <span className="text-light-error">*</span>
              </span>
              <select
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface"
              >
                <option value="">— Select Customer Ledger —</option>
                {customerLedgers.map((l) => (
                  <option key={l.id} value={l.name}>
                    {l.name} ({l.group_name})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Amount Received (OMR) <span className="text-light-error">*</span>
              </span>
              <input
                type="number" inputMode="decimal"
                step="0.001"
                placeholder="0.000"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-mono text-headline-md tabular-nums text-right text-light-primary focus:outline-none focus:ring-2 focus:ring-apple-blue"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Reference #
              </span>
              <input
                type="text"
                placeholder="Optional bank transfer ref"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-mono text-mono-sm text-light-on-surface"
              />
            </label>
          </article>

          {/* Pending Invoices Grid for Selected Customer */}
          <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
            <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
              <h2 className="font-title text-title-sm text-light-on-surface">
                Pending Tax Invoices (Bill-Wise Settlement)
              </h2>
              <span className="font-mono text-mono-sm tabular-nums text-on-success-container">
                Allocated: OMR {fmtOMR(allocated)} / {fmtOMR(amountReceived)}
              </span>
            </header>
            {/* Mobile Stacked Pending Bill Cards (< 768px) — Stitch Layout */}
            <div className="md:hidden divide-y divide-hairline-border/70">
              {allocs.map((row) => (
                <div key={row.invoice} className="p-3.5 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.checked}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setAllocs((prev) =>
                            prev.map((x) =>
                              x.invoice === row.invoice
                                ? {
                                    ...x,
                                    checked,
                                    applied: checked ? x.applied || x.due.toFixed(3) : '',
                                  }
                                : x
                            )
                          );
                        }}
                        className="mt-1 rounded border-hairline-border text-emerald-700 focus:ring-emerald-600"
                      />
                      <div className="min-w-0">
                        <p className="font-mono text-mono-sm font-semibold text-light-primary">
                          {row.invoice}
                        </p>
                        <p className="font-body text-[12px] text-light-on-surface-variant truncate">
                          {row.project} · {row.date}
                        </p>
                      </div>
                    </label>
                    <div className="text-right shrink-0">
                      <p className="font-label text-[10px] uppercase text-light-on-surface-variant">Balance Due</p>
                      <p className={`font-mono text-mono-sm font-semibold tabular-nums ${row.overdue ? 'text-light-error' : 'text-light-on-surface'}`}>
                        OMR {fmtOMR(row.due)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pl-6">
                    <span className="font-label text-[11px] text-light-on-surface-variant">Settle Amount (OMR)</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.001"
                      placeholder="0.000"
                      value={row.applied}
                      onChange={(e) =>
                        setAllocs((prev) =>
                          prev.map((x) =>
                            x.invoice === row.invoice
                              ? { ...x, checked: Boolean(e.target.value), applied: e.target.value }
                              : x
                          )
                        )
                      }
                      className="w-32 min-h-9 px-2.5 py-1 rounded-xl border border-hairline-border bg-white/90 font-mono text-mono-sm tabular-nums text-right"
                    />
                  </div>
                </div>
              ))}
              {allocs.length === 0 && (
                <p className="p-4 text-center text-body-sm text-light-on-surface-variant">
                  Select a customer above to load open Tax Invoices.
                </p>
              )}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-hairline-border">
                    <th className="px-gutter-md py-gutter-sm w-10" />
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm">
                      Invoice #
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm">
                      Date
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm">
                      Project
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm text-right">
                      Balance Due (OMR)
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-lg py-gutter-sm w-44 text-right">
                      Settle Amount (OMR)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {allocs.map((row) => (
                    <tr key={row.invoice}>
                      <td className="px-gutter-md py-gutter-md">
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setAllocs((prev) =>
                              prev.map((x) =>
                                x.invoice === row.invoice
                                  ? {
                                      ...x,
                                      checked,
                                      applied: checked ? x.applied || x.due.toFixed(3) : '',
                                    }
                                  : x
                              )
                            );
                          }}
                          className="rounded border-hairline-border text-apple-blue focus:ring-apple-blue"
                        />
                      </td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-sm text-light-primary">
                        {row.invoice}
                      </td>
                      <td className="px-gutter-md py-gutter-md font-body text-body-sm text-light-on-surface-variant">
                        {row.date}
                      </td>
                      <td className="px-gutter-md py-gutter-md font-body text-body-sm text-light-on-surface">
                        {row.project}
                      </td>
                      <td
                        className={`px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right ${
                          row.overdue ? 'text-light-error' : 'text-light-on-surface'
                        }`}
                      >
                        {fmtOMR(row.due)}
                      </td>
                      <td className="px-gutter-lg py-gutter-md">
                        <input
                          type="number" inputMode="decimal"
                          step="0.001"
                          placeholder="0.000"
                          value={row.applied}
                          onChange={(e) =>
                            setAllocs((prev) =>
                              prev.map((x) =>
                                x.invoice === row.invoice
                                  ? { ...x, checked: Boolean(e.target.value), applied: e.target.value }
                                  : x
                              )
                            )
                          }
                          className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm tabular-nums text-right"
                        />
                      </td>
                    </tr>
                  ))}
                  {allocs.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-gutter-md py-gutter-lg text-center text-body-sm text-light-on-surface-variant"
                      >
                        {customer
                          ? `No unpaid Tax Invoices found for ${customer}. Receipt will post On-Account.`
                          : 'Select a Customer Ledger above to load their unpaid Tax Invoices.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </div>

        {/* Inline + New Cash / Bank Account Modal */}
        <QuickCashBankModal
          open={cashBankModalOpen}
          companyName={activeCompany}
          onClose={() => setCashBankModalOpen(false)}
          onSaved={(saved) => {
            setLedgers((prev) => [...prev, saved]);
            setAccountName(saved.name);
            setToast({
              tone: 'success',
              text: `Created ${saved.group_name} ledger "${saved.name}" and selected it.`,
            });
          }}
        />

        {/* Admin-Only Delete Voucher Confirmation */}
        <ConfirmDeleteModal
          open={deleteConfirmOpen}
          voucherNo={receiptNo}
          voucherTypeLabel="RECEIPT VOUCHER"
          partyName={customer}
          amountOMR={amountReceived}
          deleting={deleting}
          onCancel={() => setDeleteConfirmOpen(false)}
          onConfirm={handleConfirmDelete}
        />

        {/* Print-Ready A4 Receipt Voucher Sheet & Preview Modal */}
        <A4PrintDocument
          companyName={activeCompany}
          documentTitle="RECEIPT VOUCHER"
          documentNo={receiptNo}
          documentDate={receiptDate}
          partyLabel="Received From (Customer)"
          partyName={customer || '—'}
          partyTrn={selectedCustomerLedger?.trn || undefined}
          partyAddress={selectedCustomerLedger?.address || undefined}
          extraMeta={[
            { label: 'Received Into A/C', value: accountName || '—' },
            { label: 'Payment Method', value: paymentMethod || '—' },
            {
              label: 'Reference / Cheque #',
              value:
                paymentMethod === 'Cheque' && chequeNo.trim()
                  ? `CHQ ${chequeNo.trim()} (${chequeDate})`
                  : referenceNo || '—',
            },
          ]}
          ledgerEntries={
            accountName && customer && amountReceived > 0
              ? [
                  {
                    ledgerName: accountName,
                    narration: `Receipt ${receiptNo} (${paymentMethod || 'Cash'})`,
                    debit: amountReceived,
                    credit: 0,
                  },
                  {
                    ledgerName: customer,
                    narration: 'Settlement against customer account',
                    debit: 0,
                    credit: amountReceived,
                  },
                ]
              : []
          }
          settledBills={allocs
            .filter((a) => a.checked && (parseFloat(a.applied) || 0) > 0)
            .map((a) => ({
              refNo: a.invoice,
              date: a.date,
              amount: parseFloat(a.applied) || 0,
            }))}
          grandTotal={amountReceived}
          notesOrTerms={`Official Receipt Voucher ${receiptNo} issued by ${activeCompany}.`}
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
            onClick={handleSaveReceipt}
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
