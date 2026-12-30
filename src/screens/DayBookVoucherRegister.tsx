import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { useAppState } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { triggerPrintPdf } from '../services/reportService';
import {
  deleteVoucherAtomic,
  fetchVouchers,
  type VoucherRecord,
  type VoucherType,
} from '../services/voucherService';

type ViewMode = 'daybook' | 'soa';
type VoucherTypeFilter =
  | 'all'
  | 'sales'
  | 'purchase'
  | 'receipt'
  | 'payment'
  | 'contra'
  | 'journal'
  | 'credit_note'
  | 'debit_note';

const TYPE_META: Record<VoucherType, { label: string; tone: string }> = {
  sales: { label: 'Sales', tone: 'bg-success-container text-on-success-container' },
  purchase: { label: 'Purchase', tone: 'bg-warning-container text-on-warning-container' },
  receipt: { label: 'Receipt', tone: 'bg-light-primary-container text-light-on-primary-container' },
  payment: { label: 'Payment', tone: 'bg-light-error-container text-light-on-error-container' },
  contra: { label: 'Contra', tone: 'bg-light-surface-container text-light-on-surface-variant' },
  journal: { label: 'Journal', tone: 'bg-light-primary-container text-light-on-primary-container' },
  credit_note: { label: 'Credit Note', tone: 'bg-warning-container text-on-warning-container' },
  debit_note: { label: 'Debit Note', tone: 'bg-light-error-container text-light-on-error-container' },
};

const FILTERS: Array<{ id: VoucherTypeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'sales', label: 'Sales' },
  { id: 'purchase', label: 'Purchase' },
  { id: 'receipt', label: 'Receipt' },
  { id: 'payment', label: 'Payment' },
  { id: 'contra', label: 'Contra' },
  { id: 'journal', label: 'Journal' },
  { id: 'credit_note', label: 'Credit Note' },
  { id: 'debit_note', label: 'Debit Note' },
];

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const DayBookVoucherRegister: React.FC = () => {
  const { activeCompany } = useAppState();
  const { canDelete, canWrite } = useAuth();
  const navigate = useNavigate();

  const [viewMode, setViewMode] = useState<ViewMode>('daybook');
  const [typeFilter, setTypeFilter] = useState<VoucherTypeFilter>('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [vouchers, setVouchers] = useState<VoucherRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [dataSource, setDataSource] = useState<'supabase' | 'local'>('local');
  const [inspectVoucher, setInspectVoucher] = useState<VoucherRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VoucherRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const loadVouchers = useCallback(async () => {
    setLoading(true);
    const res = await fetchVouchers(activeCompany);
    if (res.source === 'supabase' && res.data) {
      setVouchers(res.data);
      setDataSource('supabase');
    }
    setLoading(false);
  }, [activeCompany]);

  useEffect(() => {
    loadVouchers();
  }, [loadVouchers]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vouchers.filter((r) => {
      const matchType = typeFilter === 'all' || r.voucher_type === typeFilter;
      const matchFrom = !fromDate || r.voucher_date >= fromDate;
      const matchTo = !toDate || r.voucher_date <= toDate;
      const matchQuery =
        !q ||
        r.party_name.toLowerCase().includes(q) ||
        r.voucher_no.toLowerCase().includes(q) ||
        r.project_name.toLowerCase().includes(q) ||
        (r.narration && r.narration.toLowerCase().includes(q));
      return matchType && matchFrom && matchTo && matchQuery;
    });
  }, [vouchers, typeFilter, fromDate, toDate, search]);

  const totals = useMemo(
    () => ({
      debit: filteredRows.reduce((acc, r) => acc + r.total_debit, 0),
      credit: filteredRows.reduce((acc, r) => acc + r.total_credit, 0),
    }),
    [filteredRows]
  );

  const handleOpenInEditor = (v: VoucherRecord) => {
    if (v.voucher_type === 'sales') {
      navigate('/document-chain', { state: { stage: 'invoice', editVoucherId: v.id } });
    } else if (v.voucher_type === 'purchase') {
      navigate('/purchase-bill', { state: { editVoucherId: v.id } });
    } else if (v.voucher_type === 'receipt') {
      navigate('/receipt-voucher', { state: { editVoucherId: v.id } });
    } else if (v.voucher_type === 'credit_note' || v.voucher_type === 'debit_note') {
      navigate('/credit-debit-note', {
        state: { editVoucherId: v.id, editMode: v.voucher_type },
      });
    } else {
      navigate('/voucher-entry', {
        state: { editVoucherId: v.id, editMode: v.voucher_type },
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canDelete) return;
    const deletedNo = deleteTarget.voucher_no;
    setDeleting(true);
    const res = await deleteVoucherAtomic(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
    if (inspectVoucher?.id === deleteTarget.id) {
      setInspectVoucher(null);
    }
    if (res.error) {
      setToast({ tone: 'error', text: res.error });
      return;
    }
    await loadVouchers();
    setToast({
      tone: 'success',
      text: `Deleted voucher ${deletedNo}, reversed any linked bill allocations, and logged snapshot to Audit Trail.`,
    });
  };

  return (
    <AppShell activeCategory="reports">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-lg">
          {/* Page Header & Top Segmented Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border/80">
            <div>
              <div className="flex items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Day Book &amp; Party Statement (SOA)
                </h1>
                <span
                  className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                    dataSource === 'supabase'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-surface-container text-light-on-surface-variant'
                  }`}
                >
                  {loading ? 'Loading...' : dataSource === 'supabase' ? 'Cloud Live' : 'Offline'}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Filter by custom From / To dates, inspect double-entry lines, edit vouchers in place, or (Admin) delete with reversal.
              </p>
            </div>

            <div
              className="inline-flex p-1 rounded-lg bg-light-surface-container border border-hairline-border/80"
              role="tablist"
              aria-label="View Mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'daybook'}
                onClick={() => setViewMode('daybook')}
                className={`px-4 py-1.5 rounded-md font-label text-label-md transition-all duration-200 ease-out ${
                  viewMode === 'daybook'
                    ? 'bg-light-surface text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Day Book (All Vouchers)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'soa'}
                onClick={() => setViewMode('soa')}
                className={`px-4 py-1.5 rounded-md font-label text-label-md transition-all duration-200 ease-out ${
                  viewMode === 'soa'
                    ? 'bg-light-surface text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Customer / Supplier Statement (SOA)
              </button>
            </div>
          </div>

          {/* Filter Bar: Voucher Type Pills + From/To Date Pickers + Search */}
          <section className="bg-light-surface/80 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-md shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex flex-wrap items-center gap-1.5" role="tablist">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTypeFilter(f.id)}
                    className={`px-3 py-1 rounded-full font-label text-label-sm transition-all duration-200 ${
                      typeFilter === f.id
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => triggerPrintPdf(`${activeCompany}_DayBook_Register`)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-success-container text-on-success-container hover:opacity-90"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  print
                </span>
                <span className="font-label text-label-sm">Print / Save PDF</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-gutter-sm pt-1 border-t border-hairline-border/60">
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
                <label className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 font-label text-label-sm text-light-on-surface-variant min-w-0">
                  <span>From:</span>
                  <input
                    type="date"
                    aria-label="From Date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-full sm:w-auto rounded border border-hairline-border bg-light-surface px-2 py-1 font-mono text-[12px] sm:text-mono-sm text-light-on-surface min-w-0"
                  />
                </label>
                <label className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 font-label text-label-sm text-light-on-surface-variant min-w-0">
                  <span>To:</span>
                  <input
                    type="date"
                    aria-label="To Date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full sm:w-auto rounded border border-hairline-border bg-light-surface px-2 py-1 font-mono text-[12px] sm:text-mono-sm text-light-on-surface min-w-0"
                  />
                </label>
              </div>
              {(fromDate || toDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                  }}
                  className="self-start sm:self-auto px-2.5 py-1 rounded bg-light-surface-container font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
                >
                  Clear Dates
                </button>
              )}
              <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[220px]">
                <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                  search
                </span>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search party, voucher #, project, or narration..."
                  className="w-full rounded border border-hairline-border bg-light-surface pl-9 pr-3 py-1.5 text-body-sm"
                />
              </div>
            </div>
          </section>

          {toast && (
            <div
              className={`px-gutter-lg py-gutter-sm rounded border border-hairline-border flex items-center justify-between ${
                toast.tone === 'success'
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-light-error-container text-light-on-error-container'
              }`}
            >
              <span className="font-label text-label-md">{toast.text}</span>
              <button type="button" onClick={() => setToast(null)}>
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* PANEL 1: DAY BOOK VIEW */}
          {viewMode === 'daybook' && (
            <div className="flex flex-col gap-gutter-lg">
              <section className="min-h-[48px] bg-light-surface/80 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_2px_10px_rgba(0,0,0,0.03)] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-hairline-border overflow-hidden">
                <div className="px-gutter-md py-1.5 flex flex-col justify-center">
                  <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                    Filtered Vouchers
                  </span>
                  <span className="font-mono text-body-md font-semibold tabular-nums text-light-on-surface">
                    {filteredRows.length} Vouchers
                  </span>
                </div>
                <div className="px-gutter-md py-1.5 flex flex-col justify-center">
                  <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                    Total Debit (OMR)
                  </span>
                  <span className="font-mono text-body-md font-semibold tabular-nums text-on-success-container">
                    OMR {fmtOMR(totals.debit)}
                  </span>
                </div>
                <div className="px-gutter-md py-1.5 flex flex-col justify-center">
                  <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                    Total Credit (OMR)
                  </span>
                  <span className="font-mono text-body-md font-semibold tabular-nums text-light-error">
                    OMR {fmtOMR(totals.credit)}
                  </span>
                </div>
              </section>

              <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
                {/* Mobile Stacked Cards (< 768px) — Stitch Left Color Accent Strip */}
                <div className="md:hidden p-2.5 flex flex-col gap-2 bg-light-surface-container-low/40">
                  {filteredRows.map((row) => {
                    const meta = TYPE_META[row.voucher_type] || TYPE_META.journal;
                    const isInflow =
                      row.voucher_type === 'sales' ||
                      row.voucher_type === 'receipt' ||
                      row.voucher_type === 'debit_note';
                    return (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => setInspectVoucher(row)}
                        className="w-full text-left bg-white/85 backdrop-blur-xl border border-white/90 rounded-2xl shadow-sm overflow-hidden flex items-stretch active:scale-[0.99] transition-transform"
                      >
                        <div
                          className={`w-1.5 shrink-0 ${
                            isInflow ? 'bg-emerald-600' : 'bg-soft-red'
                          }`}
                        />
                        <div className="flex-1 p-3 flex flex-col gap-1.5 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono text-mono-sm font-semibold text-light-on-surface">
                                  {row.voucher_no}
                                </span>
                                <span className={`font-label text-[10px] px-2 py-0.5 rounded-full ${meta.tone}`}>
                                  {meta.label}
                                </span>
                              </div>
                              <p className="font-title text-title-sm text-light-on-surface truncate mt-0.5">
                                {row.party_name}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p
                                className={`font-mono text-mono-sm font-semibold tabular-nums ${
                                  isInflow ? 'text-on-success-container' : 'text-light-error'
                                }`}
                              >
                                {isInflow ? '+' : '-'}
                                {fmtOMR(isInflow ? row.total_debit : row.total_credit)}
                              </p>
                              <p className="font-label text-[10px] text-light-on-surface-variant">
                                OMR · {row.voucher_date}
                              </p>
                            </div>
                          </div>
                          {row.narration && (
                            <p className="font-body text-[12px] text-light-on-surface-variant line-clamp-1">
                              {row.narration}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                  {!loading && filteredRows.length === 0 && (
                    <div className="p-6 text-center text-body-sm text-light-on-surface-variant">
                      No vouchers match the current date / search filter.
                    </div>
                  )}
                </div>

                {/* Desktop Table (>= 768px) */}
                <div className="hidden md:block w-full">
                  <table className="w-full text-left border-collapse table-auto">
                    <thead className="bg-light-surface-container-low/90 border-b border-hairline-border">
                      <tr>
                        <th className="px-3 py-gutter-sm font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                          Date
                        </th>
                        <th className="px-3 py-gutter-sm font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                          Voucher #
                        </th>
                        <th className="px-3 py-gutter-sm font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                          Type
                        </th>
                        <th className="px-3 py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          Party / Particulars
                        </th>
                        <th className="px-3 py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          Project
                        </th>
                        <th className="px-3 py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right whitespace-nowrap">
                          Debit (OMR)
                        </th>
                        <th className="px-3 py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right whitespace-nowrap">
                          Credit (OMR)
                        </th>
                        <th className="px-3 py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right whitespace-nowrap">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-border">
                      {filteredRows.map((row) => {
                        const meta = TYPE_META[row.voucher_type] || TYPE_META.journal;
                        return (
                          <tr
                            key={row.id}
                            onClick={() => setInspectVoucher(row)}
                            className="hover:bg-light-surface-container-low cursor-pointer"
                          >
                            <td className="px-3 py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                              {row.voucher_date}
                            </td>
                            <td className="px-3 py-gutter-sm font-mono text-mono-sm text-light-primary whitespace-nowrap">
                              {row.voucher_no}
                            </td>
                            <td className="px-3 py-gutter-sm whitespace-nowrap">
                              <span
                                className={`font-label text-label-sm px-2 py-0.5 rounded-full ${meta.tone}`}
                              >
                                {meta.label}
                              </span>
                            </td>
                            <td className="px-3 py-gutter-sm max-w-[220px]">
                              <div className="font-title text-title-sm text-light-on-surface truncate">
                                {row.party_name}
                              </div>
                              {row.narration && (
                                <div className="font-body text-[12px] text-light-on-surface-variant truncate">
                                  {row.narration}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-gutter-sm font-body text-body-sm text-light-on-surface-variant max-w-[160px] truncate">
                              {row.project_name}
                            </td>
                            <td className="px-3 py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-on-success-container whitespace-nowrap">
                              {fmtOMR(row.total_debit)}
                            </td>
                            <td className="px-3 py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-error whitespace-nowrap">
                              {fmtOMR(row.total_credit)}
                            </td>
                            <td className="px-3 py-gutter-sm text-right whitespace-nowrap">
                              <span
                                className={`font-label text-label-sm px-2 py-0.5 rounded-full capitalize ${
                                  row.status === 'posted'
                                    ? 'bg-success-container text-on-success-container'
                                    : 'bg-warning-container text-on-warning-container'
                                }`}
                              >
                                {row.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      {!loading && filteredRows.length === 0 && (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-gutter-md py-gutter-lg text-center text-body-sm text-light-on-surface-variant"
                          >
                            No vouchers match the current date / search filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot className="sticky bottom-0 bg-light-surface-container-low/95 backdrop-blur-md border-t border-hairline-border font-semibold">
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-gutter-sm font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant"
                        >
                          Total ({filteredRows.length} Vouchers · Balanced Double-Entry)
                        </td>
                        <td className="px-3 py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-on-success-container whitespace-nowrap">
                          {fmtOMR(totals.debit)}
                        </td>
                        <td className="px-3 py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-error whitespace-nowrap">
                          {fmtOMR(totals.credit)}
                        </td>
                        <td className="px-3 py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                          OMR
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* PANEL 2: CUSTOMER / SUPPLIER STATEMENT (SOA) */}
          {viewMode === 'soa' && (
            <div className="flex flex-col gap-gutter-lg">
              <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
                <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
                  <div>
                    <h2 className="font-title text-title-sm text-light-on-surface">
                      Live Party Ledger Movements (Cloud Database)
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      All posted Sales, Purchase, Receipt, Payment, Credit Note, and Debit Note vouchers within the selected date range.
                    </p>
                  </div>
                </header>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low/90 border-b border-hairline-border">
                      <tr>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          Date
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          Voucher #
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          Party &amp; Narration
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                          Debit (OMR)
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                          Credit (OMR)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-border">
                      {filteredRows.map((v) => (
                        <tr
                          key={v.id}
                          onClick={() => setInspectVoucher(v)}
                          className="hover:bg-light-surface-container-low cursor-pointer"
                        >
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
                            {v.voucher_date}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-primary">
                            {v.voucher_no}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-title text-title-sm text-light-on-surface">
                            {v.party_name}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right">
                            {fmtOMR(v.total_debit)}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-on-success-container">
                            {fmtOMR(v.total_credit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </div>

        {/* Voucher Drill-Down Drawer / Modal */}
        {inspectVoucher && (
          <div
            className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 no-print"
            role="dialog"
            aria-modal="true"
            aria-label={`Inspect ${inspectVoucher.voucher_no}`}
            onClick={() => setInspectVoucher(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-light-surface border border-hairline-border rounded-lg shadow-2xl p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between border-b border-hairline-border pb-gutter-sm">
                <div>
                  <span className="font-mono text-mono-sm text-light-primary font-semibold">
                    {inspectVoucher.voucher_no} · {inspectVoucher.voucher_date}
                  </span>
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    {inspectVoucher.party_name}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {inspectVoucher.narration || 'Double-entry accounting voucher'} · Project:{' '}
                    {inspectVoucher.project_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectVoucher(null)}
                  className="text-light-on-surface-variant hover:text-light-on-surface"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>

              <div className="border border-hairline-border rounded overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-hairline-border">
                    <tr>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                        Ledger Account
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        Debit (OMR)
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                        Credit (OMR)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    {inspectVoucher.entries.map((e) => (
                      <tr key={e.id}>
                        <td className="px-3 py-2 font-title text-title-sm">
                          {e.debit > 0 ? `Dr  ${e.ledger_name}` : `Cr  ${e.ledger_name}`}
                          {e.line_narration && (
                            <div className="font-body text-body-sm text-light-on-surface-variant">
                              {e.line_narration}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right">
                          {e.debit > 0 ? fmtOMR(e.debit) : '—'}
                        </td>
                        <td className="px-3 py-2 font-mono text-mono-sm tabular-nums text-right">
                          {e.credit > 0 ? fmtOMR(e.credit) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-gutter-sm pt-2 border-t border-hairline-border">
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(inspectVoucher)}
                    className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-error-container text-light-on-error-container border border-hairline-border font-label text-label-md"
                  >
                    <span className="material-symbols-outlined text-[16px]">delete</span>
                    <span>Delete Voucher</span>
                  </button>
                )}
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => handleOpenInEditor(inspectVoucher)}
                    className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md shadow-sm"
                  >
                    <span className="material-symbols-outlined text-[16px]">edit_note</span>
                    <span>Edit {inspectVoucher.voucher_no}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Admin-Only Delete Voucher Confirmation */}
        <ConfirmDeleteModal
          open={Boolean(deleteTarget)}
          voucherNo={deleteTarget?.voucher_no || ''}
          voucherTypeLabel={
            deleteTarget ? TYPE_META[deleteTarget.voucher_type]?.label || 'Voucher' : 'Voucher'
          }
          partyName={deleteTarget?.party_name}
          amountOMR={deleteTarget?.total_debit}
          deleting={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      </main>
    </AppShell>
  );
};
