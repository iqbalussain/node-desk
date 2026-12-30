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
  validateDoubleEntry,
  type OpenBillRecord,
  type VoucherEntryInput,
  type VoucherRecord,
} from '../services/voucherService';

type VoucherMode = 'payment' | 'receipt' | 'contra' | 'journal';

interface AllocRow {
  doc: string;
  date: string;
  project: string;
  due: number;
  overdue?: boolean;
  checked: boolean;
  applied: string;
}

interface JournalLine {
  id: number;
  ledgerName: string;
  debit: string;
  credit: string;
}

const MODE_PREFIX: Record<VoucherMode, string> = {
  payment: 'PAY-2026-',
  receipt: 'RCPT-2026-',
  contra: 'CNT-2026-',
  journal: 'JRN-2026-',
};

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

const todayISO = () => new Date().toISOString().slice(0, 10);

export const UniversalVoucherEntry: React.FC = () => {
  const { activeCompany } = useAppState();
  const { canDelete, canWrite } = useAuth();
  const location = useLocation();
  const { hash } = location;
  const navState = location.state as { editVoucherId?: string; editMode?: VoucherMode } | null;

  const [mode, setMode] = useState<VoucherMode>(navState?.editMode ?? 'payment');
  const [voucherNo, setVoucherNo] = useState(
    () => `PAY-2026-${String(Math.floor(200 + Math.random() * 799))}`
  );
  const [voucherDate, setVoucherDate] = useState(todayISO);

  // Dynamic Cloud Ledgers
  const [ledgers, setLedgers] = useState<LedgerRecord[]>([]);

  // Empty-by-default fields
  const [accountName, setAccountName] = useState('');
  const [partyName, setPartyName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [chequeDate, setChequeDate] = useState(todayISO);
  const [referenceNo, setReferenceNo] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [narration, setNarration] = useState('');

  // Pending bills for the selected party
  const [allOpenBills, setAllOpenBills] = useState<OpenBillRecord[]>([]);
  const [allocs, setAllocs] = useState<AllocRow[]>([]);

  // Journal F7 lines
  const [journalLines, setJournalLines] = useState<JournalLine[]>([
    { id: 1, ledgerName: '', debit: '', credit: '' },
    { id: 2, ledgerName: '', debit: '', credit: '' },
  ]);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [cashBankModalOpen, setCashBankModalOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const loadedAllocsRef = useRef<Array<{ ref_no: string; amount: number }>>([]);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  const resetFormBlank = (targetMode: VoucherMode = mode) => {
    setVoucherNo(`${MODE_PREFIX[targetMode]}${String(Math.floor(200 + Math.random() * 799))}`);
    setVoucherDate(todayISO());
    setAccountName('');
    setPartyName('');
    setPaymentMethod('');
    setChequeNo('');
    setChequeDate(todayISO());
    setReferenceNo('');
    setAmountStr('');
    setNarration('');
    setAllocs([]);
    setJournalLines([
      { id: 1, ledgerName: '', debit: '', credit: '' },
      { id: 2, ledgerName: '', debit: '', credit: '' },
    ]);
  };

  useEffect(() => {
    const nextMode: VoucherMode =
      navState?.editMode
        ? navState.editMode
        : hash === '#contra'
        ? 'contra'
        : hash === '#journal'
        ? 'journal'
        : hash === '#receipt'
        ? 'receipt'
        : 'payment';
    setMode(nextMode);
    if (!navState?.editVoucherId) {
      resetFormBlank(nextMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hash, navState?.editMode, navState?.editVoucherId]);

  useEffect(() => {
    let active = true;
    fetchLedgers(activeCompany).then((res) => {
      if (!active || !res.data) return;
      setLedgers(res.data);
    });
    return () => {
      active = false;
    };
  }, [activeCompany]);

  // Load open bills whenever mode is payment or receipt
  useEffect(() => {
    if (mode !== 'payment' && mode !== 'receipt') {
      setAllOpenBills([]);
      setAllocs([]);
      return;
    }
    let active = true;
    fetchOpenBillsForAllocation(activeCompany, mode === 'receipt' ? 'receivable' : 'payable').then(
      (res) => {
        if (!active || !res.data) return;
        setAllOpenBills(res.data);
      }
    );
    return () => {
      active = false;
    };
  }, [activeCompany, mode]);

  // Filter pending bills whenever partyName changes
  useEffect(() => {
    if (!partyName || (mode !== 'payment' && mode !== 'receipt')) {
      setAllocs([]);
      return;
    }
    const matching = allOpenBills.filter(
      (b) => b.party_name.toLowerCase() === partyName.toLowerCase()
    );
    const savedMap = new Map(loadedAllocsRef.current.map((a) => [a.ref_no, a.amount]));
    const rows: AllocRow[] = matching.map((b) => {
      const savedAmt = savedMap.get(b.doc_no);
      return {
        doc: b.doc_no,
        date: b.doc_date,
        project: b.project_name,
        due: b.balance_due,
        overdue: b.overdue,
        checked: savedAmt !== undefined && savedAmt > 0,
        applied: savedAmt !== undefined && savedAmt > 0 ? savedAmt.toFixed(3) : '',
      };
    });
    // Include any fully-settled bill from the loaded voucher that is no longer in open bills
    loadedAllocsRef.current.forEach((sa) => {
      if (!rows.some((r) => r.doc === sa.ref_no)) {
        rows.unshift({
          doc: sa.ref_no,
          date: voucherDate,
          project: 'Settled Ref',
          due: sa.amount,
          checked: true,
          applied: sa.amount.toFixed(3),
        });
      }
    });
    setAllocs(rows);
  }, [partyName, allOpenBills, mode, voucherDate]);

  // Separate Cash & Bank ledgers dynamically from Cloud Database
  const cashLedgers = useMemo(
    () => ledgers.filter((l) => l.group_name === 'Cash-in-Hand'),
    [ledgers]
  );
  const bankLedgers = useMemo(
    () => ledgers.filter((l) => l.group_name === 'Bank Accounts'),
    [ledgers]
  );
  const selectedAccountLedger = useMemo(
    () => ledgers.find((l) => l.name === accountName) ?? null,
    [ledgers, accountName]
  );
  const isCashSelected = selectedAccountLedger?.group_name === 'Cash-in-Hand';
  const isBankSelected = selectedAccountLedger?.group_name === 'Bank Accounts';

  // Auto-set Payment Method when Cash or Bank account is selected
  useEffect(() => {
    if (isCashSelected) {
      setPaymentMethod('Cash');
    } else if (isBankSelected) {
      setPaymentMethod((prev) =>
        prev === 'Online Transfer' || prev === 'Cheque' ? prev : 'Online Transfer'
      );
    } else {
      setPaymentMethod('');
    }
  }, [isCashSelected, isBankSelected]);

  // Party options filtered logically by mode
  const partyOptions = useMemo(() => {
    if (mode === 'contra') {
      return [...cashLedgers, ...bankLedgers];
    }
    if (mode === 'payment') {
      const creditors = ledgers.filter((l) => l.group_name === 'Sundry Creditors');
      const others = ledgers.filter(
        (l) =>
          l.group_name !== 'Sundry Creditors' &&
          l.group_name !== 'Bank Accounts' &&
          l.group_name !== 'Cash-in-Hand'
      );
      return [...creditors, ...others];
    }
    if (mode === 'receipt') {
      const debtors = ledgers.filter((l) => l.group_name === 'Sundry Debtors');
      const others = ledgers.filter(
        (l) =>
          l.group_name !== 'Sundry Debtors' &&
          l.group_name !== 'Bank Accounts' &&
          l.group_name !== 'Cash-in-Hand'
      );
      return [...debtors, ...others];
    }
    return ledgers;
  }, [ledgers, cashLedgers, bankLedgers, mode]);

  // Ctrl + ArrowUp / Ctrl + ArrowDown Voucher Scrolling
  const nav = useVoucherNavigation({
    companyName: activeCompany,
    voucherType: mode,
    initialVoucherId: navState?.editVoucherId ?? null,
    onLoadVoucher: (v: VoucherRecord) => {
      setVoucherNo(v.voucher_no);
      setVoucherDate(v.voucher_date);
      setPartyName(v.party_name);
      setReferenceNo(v.reference_no || '');
      setPaymentMethod(v.payment_mode || '');
      setNarration(v.narration || '');
      setAmountStr(v.total_debit.toFixed(3));
      loadedAllocsRef.current = (v.allocations || []).map((a) => ({
        ref_no: a.ref_no,
        amount: a.amount,
      }));

      if (mode === 'journal') {
        setJournalLines(
          v.entries.map((e, idx) => ({
            id: idx + 1,
            ledgerName: e.ledger_name,
            debit: e.debit > 0 ? e.debit.toFixed(3) : '',
            credit: e.credit > 0 ? e.credit.toFixed(3) : '',
          }))
        );
      } else {
        const cashOrBank = v.entries.find((e) =>
          ledgers.some(
            (l) =>
              l.name === e.ledger_name &&
              (l.group_name === 'Bank Accounts' || l.group_name === 'Cash-in-Hand')
          )
        );
        if (cashOrBank) setAccountName(cashOrBank.ledger_name);
        else if (v.entries[0] && (mode === 'receipt' || mode === 'contra')) {
          setAccountName(v.entries[0].ledger_name);
        } else if (v.entries[1] && mode === 'payment') {
          setAccountName(v.entries[1].ledger_name);
        }
      }
      setToast({
        tone: 'info',
        text: `Editing ${v.voucher_no} (${v.voucher_date}) — modify fields and click "Update ${v.voucher_no}" to save in place.`,
      });
    },
    onResetNew: () => {
      loadedAllocsRef.current = [];
      resetFormBlank(mode);
      setToast(null);
    },
    onBoundary: (edge) => {
      setToast({
        tone: 'info',
        text:
          edge === 'first'
            ? `Reached the earliest saved ${mode.toUpperCase()} voucher.`
            : edge === 'last'
            ? `Reached the latest saved ${mode.toUpperCase()} voucher.`
            : `No saved ${mode.toUpperCase()} vouchers found yet.`,
      });
    },
  });

  const handleModeSwitch = (nextMode: VoucherMode) => {
    setMode(nextMode);
    resetFormBlank(nextMode);
    setToast(null);
  };

  const amountNum = parseFloat(amountStr) || 0;
  const appliedTotal = useMemo(
    () => allocs.reduce((acc, r) => (r.checked ? acc + (parseFloat(r.applied) || 0) : acc), 0),
    [allocs]
  );

  // Build double-entry lines for strict validation and posting
  const entriesToPost: VoucherEntryInput[] = useMemo(() => {
    if (mode === 'journal') {
      return journalLines
        .filter((l) => l.ledgerName.trim())
        .map((l) => ({
          ledger_name: l.ledgerName,
          debit: parseFloat(l.debit) || 0,
          credit: parseFloat(l.credit) || 0,
        }));
    }
    if (!partyName || !accountName || amountNum <= 0) return [];
    if (mode === 'payment') {
      return [
        {
          ledger_name: partyName,
          group_name: 'Sundry Creditors',
          nature: 'liabilities',
          debit: amountNum,
          credit: 0,
        },
        {
          ledger_name: accountName,
          group_name: selectedAccountLedger?.group_name || 'Bank Accounts',
          nature: 'assets',
          debit: 0,
          credit: amountNum,
        },
      ];
    }
    if (mode === 'receipt') {
      return [
        {
          ledger_name: accountName,
          group_name: selectedAccountLedger?.group_name || 'Bank Accounts',
          nature: 'assets',
          debit: amountNum,
          credit: 0,
        },
        {
          ledger_name: partyName,
          group_name: 'Sundry Debtors',
          nature: 'assets',
          debit: 0,
          credit: amountNum,
        },
      ];
    }
    // Contra: Dr Destination Account, Cr Source Account
    return [
      {
        ledger_name: accountName,
        group_name: selectedAccountLedger?.group_name || 'Bank Accounts',
        nature: 'assets',
        debit: amountNum,
        credit: 0,
      },
      {
        ledger_name: partyName,
        group_name: 'Cash-in-Hand',
        nature: 'assets',
        debit: 0,
        credit: amountNum,
      },
    ];
  }, [mode, journalLines, partyName, accountName, amountNum, selectedAccountLedger]);

  const balanceCheck = useMemo(() => validateDoubleEntry(entriesToPost), [entriesToPost]);

  const handleSave = async () => {
    if (mode !== 'journal') {
      if (!accountName) {
        setToast({ tone: 'error', text: 'Please select a Cash or Bank Account.' });
        return;
      }
      if (!partyName) {
        setToast({
          tone: 'error',
          text:
            mode === 'contra'
              ? 'Please select the Source Cash / Bank account.'
              : 'Please select a Party Ledger.',
        });
        return;
      }
      if (amountNum <= 0) {
        setToast({ tone: 'error', text: 'Please enter an Amount greater than OMR 0.000.' });
        return;
      }
    }

    if (!balanceCheck.valid) {
      setToast({
        tone: 'error',
        text: balanceCheck.error || 'Voucher is unbalanced. Total Debit must equal Total Credit.',
      });
      return;
    }

    const fullReference =
      paymentMethod === 'Cheque' && chequeNo.trim()
        ? `CHQ ${chequeNo.trim()} (${chequeDate})`
        : referenceNo.trim();

    setSaving(true);
    const payload = {
      voucher_no: voucherNo,
      voucher_type: mode,
      voucher_date: voucherDate,
      party_name: mode === 'journal' ? journalLines[0]?.ledgerName || 'Journal Entry' : partyName,
      project_name: allocs.find((a) => a.checked)?.project || 'Head Office',
      reference_no: fullReference,
      payment_mode: paymentMethod || 'Cash',
      narration: narration.trim() || `${mode.toUpperCase()} voucher ${voucherNo}`,
      status: (nav.activeVoucher ? 'modified' : 'posted') as 'posted' | 'modified',
      entries: entriesToPost,
      allocations: allocs
        .filter((a) => a.checked && (parseFloat(a.applied) || 0) > 0)
        .map((a) => ({
          ref_type: 'against_ref' as const,
          ref_no: a.doc,
          amount: parseFloat(a.applied) || 0,
          drcr: mode === 'receipt' ? ('Cr' as const) : ('Dr' as const),
        })),
    };

    const isEditing = Boolean(nav.activeVoucher?.id);
    const res =
      isEditing && nav.activeVoucher
        ? await updateBalancedVoucher(nav.activeVoucher.id, payload)
        : await postBalancedVoucher(activeCompany, payload);
    setSaving(false);

    if (res.error || !res.data) {
      setToast({ tone: 'error', text: res.error || 'Could not save voucher.' });
      return;
    }

    setToast({
      tone: 'success',
      text: isEditing
        ? `Updated ${res.data.voucher_no} in place (Dr = Cr = OMR ${fmtOMR(
            res.data.total_debit
          )}) and recorded before/after audit log.`
        : `Voucher ${res.data.voucher_no} posted (Dr = Cr = OMR ${fmtOMR(
            res.data.total_debit
          )}).`,
    });
    loadedAllocsRef.current = [];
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
    loadedAllocsRef.current = [];
    nav.startNew();
    await nav.reloadVouchers();
    setToast({
      tone: 'success',
      text: `Deleted voucher ${deletedNo}, reversed any linked allocations, and logged snapshot to Audit Trail.`,
    });
  };

  const voucherDocTitle =
    mode === 'payment'
      ? 'PAYMENT VOUCHER'
      : mode === 'receipt'
      ? 'RECEIPT VOUCHER'
      : mode === 'contra'
      ? 'CONTRA VOUCHER'
      : 'JOURNAL VOUCHER';

  return (
    <AppShell activeCategory="banking">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-40 lg:pb-28">
        <div className="max-w-5xl mx-auto flex flex-col gap-gutter-lg screen-only">
          {/* Page Header & Mode Switcher Pill */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Double-Entry Voucher
                </h1>
                <span className="font-mono text-mono-sm px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container">
                  {voucherNo}
                </span>
                {nav.isViewingSaved && (
                  <span className="inline-flex items-center gap-1 font-label text-label-sm px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container">
                    <span className="material-symbols-outlined text-[13px]">edit_note</span>
                    Editing {voucherNo} ({(nav.cursor ?? 0) + 1}/{nav.totalCount})
                  </span>
                )}
              </div>
              <div
                role="tablist"
                aria-label="Voucher mode"
                className="inline-flex flex-wrap p-1 bg-light-surface-container rounded border border-hairline-border gap-1 w-fit"
              >
                {(
                  [
                    ['payment', 'Payment F5'],
                    ['receipt', 'Receipt F6'],
                    ['contra', 'Contra F4'],
                    ['journal', 'Journal F7'],
                  ] as Array<[VoucherMode, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={mode === id}
                    onClick={() => handleModeSwitch(id)}
                    className={`px-gutter-md py-1 rounded-sm font-label text-label-md transition-colors ${
                      mode === id
                        ? 'bg-light-surface text-light-on-surface shadow-sm'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                onClick={nav.goPrevious}
                title="Previous Voucher (Ctrl+Up)"
                className="px-2 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]">arrow_upward</span>
              </button>
              <button
                type="button"
                onClick={nav.goNext}
                title="Next Voucher (Ctrl+Down)"
                className="px-2 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]">arrow_downward</span>
              </button>
              {nav.isViewingSaved && (
                <>
                  <button
                    type="button"
                    onClick={nav.startNew}
                    className="px-3 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
                  >
                    + New Voucher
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
                onClick={() => triggerPrintPdf(`${activeCompany}_${voucherDocTitle}_${voucherNo}`)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low font-label text-label-sm text-light-primary"
              >
                <span className="material-symbols-outlined text-[16px]">picture_as_pdf</span>
                <span>Print / Save PDF</span>
              </button>
              <span
                className={`font-label text-label-sm px-3 py-1 rounded-full inline-flex items-center gap-1 ${
                  entriesToPost.length === 0
                    ? 'bg-light-surface-container text-light-on-surface-variant'
                    : balanceCheck.valid
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-error-container text-light-on-error-container'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  {balanceCheck.valid ? 'balance' : 'info'}
                </span>
                <span>
                  {entriesToPost.length === 0
                    ? 'Ready · Ctrl+↑/↓ to scroll'
                    : balanceCheck.valid
                    ? `Balanced: Dr = Cr (OMR ${fmtOMR(balanceCheck.totalDebit)})`
                    : `Unbalanced: Diff OMR ${fmtOMR(Math.abs(balanceCheck.difference))}`}
                </span>
              </span>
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

          {/* Clean, Empty-by-Default Voucher Header Fields */}
          <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Voucher Date
              </span>
              <input
                type="date"
                value={voucherDate}
                onChange={(e) => setVoucherDate(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-mono text-mono-sm text-light-on-surface"
              />
            </label>

            {mode !== 'journal' && (
              <>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {mode === 'contra'
                        ? 'Destination Account (Cash / Bank)'
                        : 'Account (Cash / Bank)'}{' '}
                      <span className="text-light-error">*</span>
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
                        placeholder="e.g. 004821"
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
                    {mode === 'contra'
                      ? 'Source Cash / Bank (Cr)'
                      : mode === 'receipt'
                      ? 'Customer / Party Ledger'
                      : 'Supplier / Party Ledger'}{' '}
                    <span className="text-light-error">*</span>
                  </span>
                  <select
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface"
                  >
                    <option value="">
                      {mode === 'contra'
                        ? '— Select Source Account —'
                        : '— Select Party Ledger —'}
                    </option>
                    {partyOptions.map((l) => (
                      <option key={l.id} value={l.name}>
                        {l.name} ({l.group_name})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Amount (OMR) <span className="text-light-error">*</span>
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
              </>
            )}

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Reference #
              </span>
              <input
                type="text"
                placeholder="Optional ref / transfer ID"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-mono text-mono-sm text-light-on-surface"
              />
            </label>
          </article>

          {/* Journal F7 Multi-Line Double-Entry Grid */}
          {mode === 'journal' && (
            <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
              <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
                <h2 className="font-title text-title-sm text-light-on-surface">
                  Journal Lines (Strict Debit = Credit)
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setJournalLines((prev) => [
                      ...prev,
                      { id: Date.now(), ledgerName: '', debit: '', credit: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-primary"
                >
                  <span className="material-symbols-outlined text-[15px]">add</span>
                  Add Line
                </button>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-hairline-border">
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        Ledger Account
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant w-44 text-right">
                        Debit (OMR)
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant w-44 text-right">
                        Credit (OMR)
                      </th>
                      <th className="w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    {journalLines.map((line) => (
                      <tr key={line.id}>
                        <td className="px-gutter-md py-gutter-sm">
                          <select
                            value={line.ledgerName}
                            onChange={(e) =>
                              setJournalLines((prev) =>
                                prev.map((x) =>
                                  x.id === line.id ? { ...x, ledgerName: e.target.value } : x
                                )
                              )
                            }
                            className="w-full px-2 py-1.5 rounded border border-hairline-border bg-light-surface text-body-sm"
                          >
                            <option value="">— Select Ledger —</option>
                            {ledgers.map((l) => (
                              <option key={l.id} value={l.name}>
                                {l.name} ({l.group_name})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <input
                            type="number" inputMode="decimal"
                            step="0.001"
                            min={0}
                            placeholder="0.000"
                            value={line.debit}
                            onChange={(e) =>
                              setJournalLines((prev) =>
                                prev.map((x) =>
                                  x.id === line.id
                                    ? { ...x, debit: e.target.value, credit: e.target.value ? '' : x.credit }
                                    : x
                                )
                              )
                            }
                            className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm tabular-nums text-right"
                          />
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <input
                            type="number" inputMode="decimal"
                            step="0.001"
                            min={0}
                            placeholder="0.000"
                            value={line.credit}
                            onChange={(e) =>
                              setJournalLines((prev) =>
                                prev.map((x) =>
                                  x.id === line.id
                                    ? { ...x, credit: e.target.value, debit: e.target.value ? '' : x.debit }
                                    : x
                                )
                              )
                            }
                            className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm tabular-nums text-right"
                          />
                        </td>
                        <td className="px-2 py-gutter-sm text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setJournalLines((prev) =>
                                prev.length > 2 ? prev.filter((x) => x.id !== line.id) : prev
                              )
                            }
                            className="text-light-on-surface-variant hover:text-light-error"
                          >
                            <span className="material-symbols-outlined text-[16px]">delete</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-light-surface-container-low border-t border-hairline-border font-semibold">
                    <tr>
                      <td className="px-gutter-md py-gutter-sm font-label text-label-sm">
                        Totals (OMR)
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-on-success-container">
                        {fmtOMR(balanceCheck.totalDebit)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-error">
                        {fmtOMR(balanceCheck.totalCredit)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </article>
          )}

          {/* Pending Bills Grid (Loads automatically when a Party is selected) */}
          {(mode === 'payment' || mode === 'receipt') && (
            <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
              <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
                <h2 className="font-title text-title-sm text-light-on-surface">
                  Pending Bills for Bill-Wise Adjustment
                </h2>
                <span className="font-mono text-mono-sm tabular-nums text-on-success-container">
                  Allocated: OMR {fmtOMR(appliedTotal)} / {fmtOMR(amountNum)}
                </span>
              </header>
              {/* Mobile Stacked Pending Bill Cards (< 768px) — Stitch Layout */}
              <div className="md:hidden divide-y divide-hairline-border/70">
                {allocs.map((row) => (
                  <div key={row.doc} className="p-3.5 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setAllocs((prev) =>
                              prev.map((x) =>
                                x.doc === row.doc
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
                            {row.doc}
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
                              x.doc === row.doc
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
                    Select a party above to load open bills.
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
                        Bill / Invoice #
                      </th>
                      <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm">
                        Date
                      </th>
                      <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm">
                        Project / Site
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
                      <tr key={row.doc}>
                        <td className="px-gutter-md py-gutter-md">
                          <input
                            type="checkbox"
                            checked={row.checked}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setAllocs((prev) =>
                                prev.map((x) =>
                                  x.doc === row.doc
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
                          {row.doc}
                        </td>
                        <td className="px-gutter-md py-gutter-md font-body text-body-sm text-light-on-surface-variant">
                          {row.date}
                        </td>
                        <td className="px-gutter-md py-gutter-md font-body text-body-sm text-light-on-surface">
                          {row.project}
                        </td>
                        <td
                          className={`px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right ${
                            row.overdue ? 'text-light-error' : ''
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
                                  x.doc === row.doc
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
                          className="px-gutter-md py-gutter-md text-center text-body-sm text-light-on-surface-variant"
                        >
                          {partyName
                            ? `No unpaid bills found for ${partyName}. Voucher will post On-Account.`
                            : 'Select a Party Ledger above to load pending bills for bill-wise settlement.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </article>
          )}

          {/* Narration & Action Footer */}
          <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Narration
              </span>
              <input
                type="text"
                placeholder="Optional voucher narration..."
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-body text-body-md text-light-on-surface"
              />
            </label>
            <div className="flex flex-wrap items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-hairline-border">
              <button
                type="button"
                onClick={() => resetFormBlank(mode)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container font-label text-label-md text-light-on-surface"
              >
                Clear
              </button>
              {nav.isViewingSaved && canDelete && (
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(true)}
                  className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-error-container text-light-on-error-container border border-hairline-border font-label text-label-md hover:opacity-90"
                >
                  <span className="material-symbols-outlined text-[16px]">delete</span>
                  <span>Delete Voucher</span>
                </button>
              )}
              <button
                type="button"
                disabled={saving || !canWrite}
                onClick={handleSave}
                className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 font-label text-label-md disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  check_circle
                </span>
                <span>
                  {saving
                    ? 'Saving...'
                    : nav.isViewingSaved
                    ? `Update ${voucherNo} (Ctrl+A)`
                    : 'Save (Ctrl+A)'}
                </span>
              </button>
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
          voucherNo={voucherNo}
          voucherTypeLabel={voucherDocTitle}
          partyName={partyName}
          amountOMR={balanceCheck.totalDebit}
          deleting={deleting}
          onCancel={() => setDeleteConfirmOpen(false)}
          onConfirm={handleConfirmDelete}
        />

        {/* Print-Ready A4 Accounting Voucher Sheet & Preview Modal */}
        <A4PrintDocument
          companyName={activeCompany}
          documentTitle={voucherDocTitle}
          documentNo={voucherNo}
          documentDate={voucherDate}
          partyLabel={
            mode === 'payment'
              ? 'Paid To (Party Ledger)'
              : mode === 'receipt'
              ? 'Received From (Party Ledger)'
              : mode === 'contra'
              ? 'Source Account (Cr)'
              : 'Primary Journal Account'
          }
          partyName={
            mode === 'journal'
              ? journalLines.find((l) => l.ledgerName.trim())?.ledgerName || 'Journal Adjustment'
              : partyName || '—'
          }
          extraMeta={[
            ...(mode !== 'journal'
              ? [
                  { label: 'Cash / Bank A/C', value: accountName || '—' },
                  { label: 'Payment Method', value: paymentMethod || '—' },
                ]
              : []),
            {
              label: 'Reference / Cheque #',
              value:
                paymentMethod === 'Cheque' && chequeNo.trim()
                  ? `CHQ ${chequeNo.trim()} (${chequeDate})`
                  : referenceNo || '—',
            },
          ]}
          ledgerEntries={entriesToPost.map((e) => ({
            ledgerName: e.ledger_name,
            narration: e.line_narration,
            debit: e.debit,
            credit: e.credit,
          }))}
          settledBills={allocs
            .filter((a) => a.checked && (parseFloat(a.applied) || 0) > 0)
            .map((a) => ({
              refNo: a.doc,
              date: a.date,
              amount: parseFloat(a.applied) || 0,
            }))}
          grandTotal={balanceCheck.totalDebit}
          notesOrTerms={narration || `${voucherDocTitle} ${voucherNo}`}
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
            onClick={handleSave}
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
