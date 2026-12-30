import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { useAppState } from '../context/AppContext';
import {
  fetchFinancialReportsBundle,
  fmtOMR,
  roundOMR,
  type FullFinancialBundle,
} from '../services/reportService';
import { fetchVouchers, type VoucherRecord } from '../services/voucherService';

export const ExecutiveGatewayDashboard: React.FC = () => {
  const { activeCompany } = useAppState();
  const [bundle, setBundle] = useState<FullFinancialBundle | null>(null);
  const [vouchers, setVouchers] = useState<VoucherRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      fetchFinancialReportsBundle(activeCompany, {
        fromDate: '2026-04-01',
        toDate: '2027-03-31',
      }),
      fetchVouchers(activeCompany),
    ]).then(([repRes, vRes]) => {
      if (!active) return;
      if (repRes.data) setBundle(repRes.data);
      if (vRes.data) setVouchers(vRes.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [activeCompany]);

  // Compute Cash & Bank liquidity from live Trial Balance groups
  const cashBankBalance = useMemo(() => {
    if (!bundle) return 0;
    return roundOMR(
      bundle.trialBalance.ledgers
        .filter((l) => l.groupName === 'Bank Accounts' || l.groupName === 'Cash-in-Hand')
        .reduce((acc, l) => acc + l.closingSigned, 0)
    );
  }, [bundle]);

  const receivables = bundle?.ageingSummary.receivables.totalOutstanding ?? 0;
  const payables = bundle?.ageingSummary.payables.totalOutstanding ?? 0;
  const arApTotal = receivables + payables;
  const arPct = arApTotal > 0 ? Math.round((receivables / arApTotal) * 1000) / 10 : 50;
  const apPct = Math.max(0, Math.round((100 - arPct) * 10) / 10);

  const revenue = bundle?.profitAndLoss.grossRevenue ?? 0;
  const netProfit = bundle?.profitAndLoss.netProfit ?? 0;
  const profitMargin = revenue > 0 ? ((netProfit / revenue) * 100).toFixed(1) : '0.0';
  const vatPayable = bundle?.vatReturn.box5NetVatPayable ?? 0;

  // Build dynamic monthly cash inflow/outflow bars from live vouchers
  const cashFlowBars = useMemo(() => {
    const months = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const buckets: Record<string, { inflow: number; outflow: number }> = {};
    months.forEach((m) => (buckets[m] = { inflow: 0, outflow: 0 }));

    vouchers.forEach((v) => {
      const mIdx = Number(v.voucher_date.split('-')[1]) - 1;
      const monthName = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][mIdx];
      if (!buckets[monthName]) return;
      if (v.voucher_type === 'receipt' || v.voucher_type === 'sales') {
        buckets[monthName].inflow = roundOMR(buckets[monthName].inflow + v.total_debit);
      } else if (v.voucher_type === 'payment' || v.voucher_type === 'purchase') {
        buckets[monthName].outflow = roundOMR(buckets[monthName].outflow + v.total_debit);
      }
    });

    const maxVal = Math.max(
      1,
      ...months.map((m) => Math.max(buckets[m].inflow, buckets[m].outflow))
    );

    return months.map((m) => ({
      month: m,
      inflowOMR: buckets[m].inflow,
      outflowOMR: buckets[m].outflow,
      inflowPct: buckets[m].inflow > 0 ? Math.max(10, (buckets[m].inflow / maxVal) * 100) : 4,
      outflowPct: buckets[m].outflow > 0 ? Math.max(10, (buckets[m].outflow / maxVal) * 100) : 4,
      active: m === 'Dec',
    }));
  }, [vouchers]);

  // Build live Project-Wise Profitability table from vouchers
  const projectRows = useMemo(() => {
    const map = new Map<string, { invoiced: number; expenses: number }>();
    vouchers.forEach((v) => {
      const site = v.project_name || 'Head Office';
      const cur = map.get(site) || { invoiced: 0, expenses: 0 };
      if (v.voucher_type === 'sales') {
        cur.invoiced = roundOMR(cur.invoiced + (v.taxable_amount || v.total_debit - v.vat_amount));
      } else if (v.voucher_type === 'purchase') {
        cur.expenses = roundOMR(cur.expenses + (v.taxable_amount || v.total_debit - v.vat_amount));
      }
      map.set(site, cur);
    });
    return Array.from(map.entries()).map(([site, vals]) => {
      const net = roundOMR(vals.invoiced - vals.expenses);
      const margin = vals.invoiced > 0 ? ((net / vals.invoiced) * 100).toFixed(1) : '—';
      return { site, invoiced: vals.invoiced, expenses: vals.expenses, net, margin };
    });
  }, [vouchers]);

  const recentVouchers = vouchers.slice(0, 5);

  const voucherLink = (type: VoucherRecord['voucher_type']) => {
    switch (type) {
      case 'sales':
        return '/document-chain';
      case 'purchase':
        return '/purchase-bill';
      case 'receipt':
        return '/receipt-voucher';
      default:
        return '/voucher-entry';
    }
  };

  return (
    <AppShell activeCategory="overview">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-lg">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Executive Gateway Dashboard
                </h1>
                <span
                  className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                    loading
                      ? 'bg-light-surface-container text-light-on-surface-variant'
                      : 'bg-success-container text-on-success-container'
                  }`}
                >
                  {loading ? 'Syncing KPIs...' : 'Cloud Live'}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Real-time liquidity, project profitability, and Oman 5% VAT position for{' '}
                {activeCompany}.
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Link
                to="/document-chain"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-2.5 sm:py-gutter-sm rounded-2xl sm:rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 font-label text-label-md"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  add
                </span>
                <span>New Tax Invoice (F8)</span>
              </Link>
              <Link
                to="/voucher-entry"
                className="sm:hidden inline-flex items-center justify-center gap-1 px-3.5 py-2.5 rounded-2xl bg-white/85 backdrop-blur-xl border border-hairline-border text-light-on-surface font-label text-label-md shadow-sm"
              >
                <span className="material-symbols-outlined text-[17px] text-emerald-700" aria-hidden="true">
                  swap_horiz
                </span>
                <span>Voucher</span>
              </Link>
            </div>
          </div>

          {/* Slim Inline Metric Ribbon + Proportional Ratio Bar */}
          <section className="flex flex-col gap-gutter-md">
            <div
              aria-label="Executive key metrics"
              className="min-h-[48px] bg-light-surface/80 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_2px_10px_rgba(0,0,0,0.03)] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-hairline-border overflow-hidden"
            >
              <Link
                to="/financial-reports#bs"
                className="px-gutter-md py-2 flex items-center justify-between gap-2 hover:bg-light-surface-container-low/60 transition-colors"
              >
                <div className="flex flex-col">
                  <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                    Cash &amp; Bank Liquidity
                  </span>
                  <span className="font-mono text-body-md font-semibold tabular-nums text-light-on-surface">
                    OMR {fmtOMR(cashBankBalance)}
                  </span>
                </div>
                <span className="font-label text-label-sm text-on-success-container bg-success-container px-2 py-0.5 rounded-full">
                  Live
                </span>
              </Link>

              <Link
                to="/financial-reports#pl"
                className="px-gutter-md py-2 flex items-center justify-between gap-2 hover:bg-light-surface-container-low/60 transition-colors"
              >
                <div className="flex flex-col">
                  <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                    Net Profit Margin (YTD)
                  </span>
                  <span className="font-mono text-body-md font-semibold tabular-nums text-on-success-container">
                    {profitMargin}% · {netProfit < 0 ? '-' : ''}OMR {fmtOMR(netProfit)}
                  </span>
                </div>
                <span
                  className="material-symbols-outlined text-[18px] text-success"
                  aria-hidden="true"
                >
                  trending_up
                </span>
              </Link>

              <Link
                to="/vat-reports"
                className="px-gutter-md py-2 flex items-center justify-between gap-2 hover:bg-light-surface-container-low/60 transition-colors"
              >
                <div className="flex flex-col">
                  <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                    Period Net VAT Payable
                  </span>
                  <span className="font-mono text-body-md font-semibold tabular-nums text-light-on-surface">
                    {vatPayable < 0 ? '(' : ''}OMR {fmtOMR(vatPayable)}
                    {vatPayable < 0 ? ')' : ''}
                  </span>
                </div>
                <span className="font-label text-label-sm text-on-warning-container bg-warning-container px-2 py-0.5 rounded-full">
                  OTA 5%
                </span>
              </Link>
            </div>

            {/* Proportional Ratio Bar: Receivables vs Payables */}
            <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md px-gutter-lg py-gutter-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant">
                  Receivables vs. Payables Ageing Ratio (Live)
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Net AR Position:{' '}
                  <span className="font-mono font-semibold text-on-success-container tabular-nums">
                    {receivables - payables >= 0 ? '+' : '-'}OMR{' '}
                    {fmtOMR(receivables - payables)}
                  </span>
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-light-surface-container-low overflow-hidden flex">
                <div
                  className="bg-emerald-green h-full transition-all duration-300"
                  style={{ width: `${arPct}%` }}
                  title={`Receivables: OMR ${fmtOMR(receivables)}`}
                />
                <div
                  className="bg-soft-red h-full transition-all duration-300"
                  style={{ width: `${apPct}%` }}
                  title={`Payables: OMR ${fmtOMR(payables)}`}
                />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-4">
                <div className="flex items-center justify-between sm:justify-start gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-green" />
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Receivables ({arPct}%)
                    </span>
                  </span>
                  <span className="font-mono text-mono-sm font-semibold tabular-nums text-light-on-surface">
                    OMR {fmtOMR(receivables)}
                  </span>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-2">
                  <span className="inline-flex items-center gap-1.5 sm:order-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Payables ({apPct}%)
                    </span>
                    <span className="w-2 h-2 rounded-full bg-soft-red" />
                  </span>
                  <span className="font-mono text-mono-sm font-semibold tabular-nums text-light-on-surface sm:order-1">
                    OMR {fmtOMR(payables)}
                  </span>
                </div>
              </div>
            </article>
          </section>

          {/* Bento Middle Row: Cash Flow Chart + Recent Vouchers */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
            {/* Monthly Cash Inflow vs Outflow Chart */}
            <article className="lg:col-span-7 bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col justify-between gap-gutter-md">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-title text-title-sm text-light-on-surface">
                    Monthly Revenue &amp; Cash Activity (OMR)
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Computed from posted vouchers · Jul – Dec 2026
                  </p>
                </div>
                <div className="flex items-center gap-gutter-md">
                  <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-green inline-block" />
                    Inflow
                  </span>
                  <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant">
                    <span className="w-2.5 h-2.5 rounded-sm bg-soft-red inline-block" />
                    Outflow
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-6 gap-gutter-md items-end h-44 pt-gutter-md border-b border-hairline-border pb-2">
                {cashFlowBars.map((bar) => (
                  <div
                    key={bar.month}
                    className="flex flex-col items-center gap-1 h-full justify-end"
                  >
                    <div className="flex items-end gap-1 h-32">
                      <div
                        className="w-4 bg-emerald-green rounded-t transition-all hover:opacity-85"
                        style={{ height: `${bar.inflowPct}%` }}
                        title={`${bar.month} Inflow: OMR ${fmtOMR(bar.inflowOMR)}`}
                      />
                      <div
                        className="w-4 bg-soft-red rounded-t transition-all hover:opacity-85"
                        style={{ height: `${bar.outflowPct}%` }}
                        title={`${bar.month} Outflow: OMR ${fmtOMR(bar.outflowOMR)}`}
                      />
                    </div>
                    <span
                      className={`font-label text-label-sm ${
                        bar.active ? 'text-light-on-surface font-semibold' : 'text-light-on-surface-variant'
                      }`}
                    >
                      {bar.month}
                    </span>
                  </div>
                ))}
              </div>
            </article>

            {/* Recent Vouchers Feed */}
            <article className="lg:col-span-5 bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
              <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
                <h2 className="font-title text-title-sm text-light-on-surface">
                  Recent Vouchers (Live)
                </h2>
                <Link
                  to="/day-book"
                  className="font-label text-label-sm text-light-primary hover:underline"
                >
                  View All
                </Link>
              </header>
              <div className="divide-y divide-hairline-border">
                {recentVouchers.map((v) => {
                  const isInflow = v.voucher_type === 'sales' || v.voucher_type === 'receipt';
                  const isOutflow = v.voucher_type === 'purchase' || v.voucher_type === 'payment';
                  const tone = isInflow
                    ? 'text-success'
                    : isOutflow
                    ? 'text-light-error'
                    : 'text-light-primary';
                  return (
                    <Link
                      key={v.id}
                      to={voucherLink(v.voucher_type)}
                      className="px-gutter-lg py-gutter-sm flex items-center justify-between hover:bg-light-surface-container-low/70 transition-colors"
                    >
                      <div>
                        <p className="font-label text-label-md text-light-on-surface capitalize">
                          {v.voucher_type} · {v.voucher_no}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          {v.party_name} · {v.voucher_date}
                        </p>
                      </div>
                      <span className={`font-mono text-mono-sm tabular-nums ${tone}`}>
                        {isInflow ? '+' : isOutflow ? '-' : ''}
                        {fmtOMR(v.total_debit)}
                      </span>
                    </Link>
                  );
                })}
                {!loading && recentVouchers.length === 0 && (
                  <p className="px-gutter-lg py-gutter-lg text-center text-body-sm text-light-on-surface-variant">
                    No vouchers posted yet.
                  </p>
                )}
              </div>
            </article>
          </section>

          {/* Project-Wise Profitability Summary Table */}
          <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
            <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
              <h2 className="font-title text-title-sm text-light-on-surface">
                Project-Wise Voucher Activity (Ex-VAT)
              </h2>
              <Link
                to="/financial-reports#pl"
                className="font-label text-label-sm text-light-primary hover:underline"
              >
                Open Full P&amp;L →
              </Link>
            </header>
            {/* Mobile Stacked Project Cards (< 768px) */}
            <div className="md:hidden divide-y divide-hairline-border/70">
              {projectRows.map((row) => (
                <div key={row.site} className="p-3.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-title text-title-sm text-light-on-surface truncate">
                      {row.site}
                    </span>
                    <span
                      className={`font-label text-[11px] px-2 py-0.5 rounded-full shrink-0 ${
                        row.net >= 0
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-light-error-container text-light-on-error-container'
                      }`}
                    >
                      {row.margin === '—' ? '—' : `${row.margin}%`}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[12px] pt-1">
                    <div>
                      <p className="font-label text-[10px] uppercase text-light-on-surface-variant">Invoiced</p>
                      <p className="font-mono tabular-nums text-light-on-surface">{fmtOMR(row.invoiced)}</p>
                    </div>
                    <div>
                      <p className="font-label text-[10px] uppercase text-light-on-surface-variant">Expenses</p>
                      <p className="font-mono tabular-nums text-light-on-surface-variant">{fmtOMR(row.expenses)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-label text-[10px] uppercase text-light-on-surface-variant">Net Margin</p>
                      <p
                        className={`font-mono tabular-nums font-semibold ${
                          row.net >= 0 ? 'text-on-success-container' : 'text-light-error'
                        }`}
                      >
                        {row.net < 0 ? '-' : ''}
                        {fmtOMR(row.net)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
              {!loading && projectRows.length === 0 && (
                <p className="p-4 text-center text-body-sm text-light-on-surface-variant">
                  Post Sales or Purchase vouchers tagged with a Project to track live site margins.
                </p>
              )}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-hairline-border">
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-lg py-gutter-sm">
                      Site / Project Name
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm text-right">
                      Invoiced (OMR)
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm text-right">
                      Expenses (OMR)
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm text-right">
                      Net Margin (OMR)
                    </th>
                    <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-lg py-gutter-sm text-right">
                      Margin %
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {projectRows.map((row) => (
                    <tr key={row.site} className="hover:bg-light-surface-container-low">
                      <td className="px-gutter-lg py-gutter-sm font-label text-label-md text-light-on-surface">
                        {row.site}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right">
                        {fmtOMR(row.invoiced)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-on-surface-variant">
                        {fmtOMR(row.expenses)}
                      </td>
                      <td
                        className={`px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right font-medium ${
                          row.net >= 0 ? 'text-success' : 'text-light-error'
                        }`}
                      >
                        {row.net < 0 ? '-' : ''}
                        {fmtOMR(row.net)}
                      </td>
                      <td className="px-gutter-lg py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-on-surface-variant">
                        {row.margin === '—' ? '—' : `${row.margin}%`}
                      </td>
                    </tr>
                  ))}
                  {!loading && projectRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-gutter-lg py-gutter-md text-center text-body-sm text-light-on-surface-variant"
                      >
                        Post Sales or Purchase vouchers tagged with a Project to track live site
                        margins.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      </main>
    </AppShell>
  );
};
