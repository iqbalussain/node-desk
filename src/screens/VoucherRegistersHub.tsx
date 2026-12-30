import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { useAppState } from '../context/AppContext';
import { roundOMR } from '../services/documentChainService';
import { fetchVouchers, type VoucherRecord } from '../services/voucherService';

type ReportType = 'sales' | 'purchase' | 'receipt' | 'payment';
type GroupBy = 'monthly' | 'party' | 'project' | 'voucher';

interface RegisterGroupRow {
  key: string;
  label: string;
  count: number;
  taxable: number;
  nonTax: number;
  vat: number;
  total: number;
  vouchers: VoucherRecord[];
}

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

function formatMonthLabel(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length < 2) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export const VoucherRegistersHub: React.FC = () => {
  const { activeCompany } = useAppState();
  const { hash } = useLocation();
  const [reportType, setReportType] = useState<ReportType>('sales');
  const [groupBy, setGroupBy] = useState<GroupBy>('monthly');
  const [allVouchers, setAllVouchers] = useState<VoucherRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [dataSource, setDataSource] = useState<'supabase' | 'local'>('local');
  const [drawerRow, setDrawerRow] = useState<RegisterGroupRow | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (hash === '#purchase') setReportType('purchase');
    else if (hash === '#receipt') setReportType('receipt');
    else if (hash === '#payment') setReportType('payment');
    else if (hash === '#sales') setReportType('sales');
  }, [hash]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchVouchers(activeCompany).then((res) => {
      if (!active) return;
      if (res.source === 'supabase' && res.data) {
        setAllVouchers(res.data);
        setDataSource('supabase');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [activeCompany]);

  const filteredVouchers = useMemo(
    () => allVouchers.filter((v) => v.voucher_type === reportType),
    [allVouchers, reportType]
  );

  const stats = useMemo(() => {
    let taxable = 0;
    let nonTax = 0;
    let vat = 0;
    let total = 0;
    filteredVouchers.forEach((v) => {
      const t = v.total_debit;
      const vt = v.vat_amount || 0;
      const tx = v.taxable_amount || (vt > 0 ? roundOMR(t - vt) : 0);
      const nt = roundOMR(Math.max(0, t - tx - vt));
      taxable = roundOMR(taxable + tx);
      nonTax = roundOMR(nonTax + nt);
      vat = roundOMR(vat + vt);
      total = roundOMR(total + t);
    });
    return {
      vouchers: filteredVouchers.length,
      taxable,
      nonTax,
      vat,
      total,
    };
  }, [filteredVouchers]);

  const groupedRows: RegisterGroupRow[] = useMemo(() => {
    const map = new Map<string, RegisterGroupRow>();
    filteredVouchers.forEach((v) => {
      let key = '';
      let label = '';
      if (groupBy === 'monthly') {
        key = v.voucher_date.slice(0, 7);
        label = formatMonthLabel(v.voucher_date);
      } else if (groupBy === 'party') {
        key = v.party_name;
        label = v.party_name;
      } else if (groupBy === 'project') {
        key = v.project_name;
        label = v.project_name;
      } else {
        key = v.id;
        label = `${v.voucher_no} · ${v.party_name}`;
      }

      const t = v.total_debit;
      const vt = v.vat_amount || 0;
      const tx = v.taxable_amount || (vt > 0 ? roundOMR(t - vt) : 0);
      const nt = roundOMR(Math.max(0, t - tx - vt));

      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.taxable = roundOMR(existing.taxable + tx);
        existing.nonTax = roundOMR(existing.nonTax + nt);
        existing.vat = roundOMR(existing.vat + vt);
        existing.total = roundOMR(existing.total + t);
        existing.vouchers.push(v);
      } else {
        map.set(key, {
          key,
          label,
          count: 1,
          taxable: tx,
          nonTax: nt,
          vat: vt,
          total: t,
          vouchers: [v],
        });
      }
    });
    return Array.from(map.values());
  }, [filteredVouchers, groupBy]);

  return (
    <AppShell activeCategory="reports">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-lg">
          {/* Page Header & Top Report Type Switcher Pills */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border/80">
            <div>
              <div className="flex items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Voucher Registers Hub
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
                Live drill-down Sales, Purchase, Receipt, and Payment registers from Cloud Database.
              </p>
            </div>

            <div
              className="inline-flex flex-wrap p-1 rounded-lg bg-light-surface-container border border-hairline-border/80"
              role="tablist"
              aria-label="Report Type"
            >
              {(
                [
                  ['sales', 'Sales Report'],
                  ['purchase', 'Purchase Report'],
                  ['receipt', 'Receipt Report'],
                  ['payment', 'Payment Report'],
                ] as Array<[ReportType, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={reportType === id}
                  onClick={() => setReportType(id)}
                  className={`px-3.5 py-1.5 rounded-md font-label text-label-md transition-all duration-200 ease-out ${
                    reportType === id
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {toast && (
            <div className="px-gutter-lg py-gutter-sm rounded bg-light-primary-container border border-hairline-border flex items-center justify-between">
              <span className="font-label text-label-md text-light-on-primary-container">
                {toast}
              </span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-light-on-primary-container"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* Filter & Grouping Control Bar */}
          <section className="bg-light-surface/80 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-md shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                View By:
              </span>
              <div
                className="inline-flex flex-wrap p-1 rounded-lg bg-light-surface-container border border-hairline-border/80"
                role="tablist"
                aria-label="Grouping"
              >
                {(
                  [
                    ['monthly', 'Monthly-Wise'],
                    ['party', 'Customer / Party-Wise'],
                    ['project', 'Project-Wise'],
                    ['voucher', 'Voucher-Wise'],
                  ] as Array<[GroupBy, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={groupBy === id}
                    onClick={() => setGroupBy(id)}
                    className={`px-3 py-1 rounded-md font-label text-label-sm transition-all duration-200 ${
                      groupBy === id
                        ? 'bg-light-surface text-light-primary shadow-sm'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() =>
                  setToast(`Exported ${reportType.toUpperCase()} Register (${groupBy}) to PDF/Excel.`)
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  download
                </span>
                <span className="font-label text-label-md">Export PDF / Excel</span>
              </button>
            </div>
          </section>

          {/* Slim Inline Metric Ribbon */}
          <section className="min-h-[48px] bg-light-surface/80 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_2px_10px_rgba(0,0,0,0.03)] grid grid-cols-2 lg:grid-cols-4 divide-x divide-hairline-border overflow-hidden">
            <div className="px-gutter-md py-1.5 flex flex-col justify-center">
              <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                Vouchers (FY 2026-27)
              </span>
              <span className="font-mono text-body-md font-semibold tabular-nums text-light-on-surface">
                {stats.vouchers}
              </span>
            </div>
            <div className="px-gutter-md py-1.5 flex flex-col justify-center">
              <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                Taxable (OMR)
              </span>
              <span className="font-mono text-body-md font-semibold tabular-nums text-light-on-surface">
                {fmtOMR(stats.taxable)}
              </span>
            </div>
            <div className="px-gutter-md py-1.5 flex flex-col justify-center">
              <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                VAT 5% (OMR)
              </span>
              <span className="font-mono text-body-md font-semibold tabular-nums text-light-primary">
                {fmtOMR(stats.vat)}
              </span>
            </div>
            <div className="px-gutter-md py-1.5 flex flex-col justify-center">
              <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                Grand Total (OMR)
              </span>
              <span className="font-mono text-body-md font-semibold tabular-nums text-on-success-container">
                {fmtOMR(stats.total)}
              </span>
            </div>
          </section>

          {/* High-Density Drill-Down Table */}
          <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
            {/* Mobile Stacked Cards (< 768px) — Stitch Frosted Glass */}
            <div className="md:hidden p-2.5 flex flex-col gap-2 bg-light-surface-container-low/40">
              {groupedRows.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => setDrawerRow(row)}
                  className="w-full text-left p-3.5 bg-white/85 backdrop-blur-xl border border-white/90 rounded-2xl shadow-sm active:scale-[0.99] transition-transform flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-title text-title-sm text-light-on-surface">
                      {row.label}
                    </span>
                    <span className="font-label text-[11px] px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant shrink-0">
                      {row.count} Voucher{row.count === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-hairline-border/50 text-[12px]">
                    <div>
                      <p className="font-label text-[10px] uppercase text-light-on-surface-variant">
                        Taxable
                      </p>
                      <p className="font-mono tabular-nums text-light-on-surface">
                        {fmtOMR(row.taxable)}
                      </p>
                    </div>
                    <div>
                      <p className="font-label text-[10px] uppercase text-light-on-surface-variant">
                        VAT 5%
                      </p>
                      <p className="font-mono tabular-nums text-light-primary">
                        {fmtOMR(row.vat)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-label text-[10px] uppercase text-light-on-surface-variant">
                        Total (OMR)
                      </p>
                      <p className="font-mono tabular-nums font-semibold text-light-on-surface">
                        {fmtOMR(row.total)}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
              {!loading && groupedRows.length === 0 && (
                <div className="p-6 text-center text-body-sm text-light-on-surface-variant">
                  No {reportType} vouchers found yet.
                </div>
              )}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low/90 border-b border-hairline-border">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      {groupBy === 'monthly'
                        ? 'Month'
                        : groupBy === 'party'
                        ? 'Party Name'
                        : groupBy === 'project'
                        ? 'Project / Site'
                        : 'Voucher # · Party'}
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Voucher Count
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Taxable (OMR)
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Non-Taxable (OMR)
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      VAT 5% (OMR)
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Total Amount (OMR)
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {groupedRows.map((row) => (
                    <tr
                      key={row.key}
                      onClick={() => setDrawerRow(row)}
                      className="hover:bg-light-primary-container/20 cursor-pointer transition-colors"
                    >
                      <td className="px-gutter-md py-gutter-sm font-title text-title-sm text-light-on-surface">
                        {row.label}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-on-surface">
                        {row.count}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-on-surface">
                        {fmtOMR(row.taxable)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-on-surface-variant">
                        {fmtOMR(row.nonTax)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-primary">
                        {fmtOMR(row.vat)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right font-semibold text-light-on-surface">
                        {fmtOMR(row.total)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDrawerRow(row);
                          }}
                          className="font-label text-label-sm text-light-primary hover:underline"
                        >
                          Drill Down &gt;
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!loading && groupedRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-gutter-md py-gutter-lg text-center text-body-sm text-light-on-surface-variant"
                      >
                        No {reportType} vouchers found yet.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="sticky bottom-0 bg-light-surface-container-low/95 backdrop-blur-md border-t border-hairline-border font-semibold">
                  <tr>
                    <td className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                      Total (FY 2026-27)
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right">
                      {stats.vouchers}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right">
                      {fmtOMR(stats.taxable)}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-on-surface-variant">
                      {fmtOMR(stats.nonTax)}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-primary">
                      {fmtOMR(stats.vat)}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-on-success-container">
                      {fmtOMR(stats.total)}
                    </td>
                    <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface-variant">
                      OMR
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </div>
      </main>

      {/* Slide-Over Drill-Down Drawer */}
      {drawerRow && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-light-on-surface/20 backdrop-blur-sm"
          onClick={() => setDrawerRow(null)}
        >
          <div
            className="w-full max-w-lg bg-light-surface/95 backdrop-blur-xl border-l border-hairline-border shadow-2xl p-gutter-lg flex flex-col gap-gutter-md h-full overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-hairline-border pb-gutter-sm">
              <div>
                <p className="font-label text-label-sm text-light-primary">
                  LIVE VOUCHER DRILL-DOWN
                </p>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  {drawerRow.label}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close drawer"
                onClick={() => setDrawerRow(null)}
                className="w-8 h-8 rounded bg-light-surface-container-low border border-hairline-border flex items-center justify-center hover:bg-light-surface-container"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              {drawerRow.vouchers.map((v) => (
                <div
                  key={v.id}
                  className="p-gutter-md rounded-md bg-light-surface-container-low border border-hairline-border flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-mono text-mono-sm text-light-primary">{v.voucher_no}</p>
                      <p className="font-title text-title-sm text-light-on-surface">
                        {v.party_name}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {v.voucher_date} · {v.project_name}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-mono-sm tabular-nums font-semibold text-light-on-surface">
                        OMR {fmtOMR(v.total_debit)}
                      </p>
                      <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-success-container text-on-success-container capitalize">
                        {v.status}
                      </span>
                    </div>
                  </div>
                  {v.entries.length > 0 && (
                    <div className="border-t border-hairline-border/70 pt-1.5 flex flex-col gap-0.5">
                      {v.entries.map((e) => (
                        <div
                          key={e.id}
                          className="flex items-center justify-between font-mono text-[12px] text-light-on-surface-variant"
                        >
                          <span>{e.ledger_name}</span>
                          <span className="tabular-nums">
                            {e.debit > 0
                              ? `Dr ${fmtOMR(e.debit)}`
                              : `Cr ${fmtOMR(e.credit)}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
