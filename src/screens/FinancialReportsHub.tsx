import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { useAppState } from '../context/AppContext';
import {
  exportRowsToCsv,
  fetchFinancialReportsBundle,
  fmtOMR,
  PERIOD_PRESETS,
  triggerPrintPdf,
  type FullFinancialBundle,
  type PeriodPresetKey,
  type SourceVoucherRef,
} from '../services/reportService';

type HubTab = 'tb' | 'pl' | 'bs' | 'ag';
type DetailMode = 'detailed' | 'condensed';

interface DrillDrawerState {
  title: string;
  subtitle: string;
  ledgerId?: string;
  vouchers: SourceVoucherRef[];
}

export const FinancialReportsHub: React.FC = () => {
  const { activeCompany } = useAppState();
  const { hash } = useLocation();

  const [tab, setTab] = useState<HubTab>('tb');
  const [detailMode, setDetailMode] = useState<DetailMode>('detailed');
  const [preset, setPreset] = useState<PeriodPresetKey>('fy');
  const [fromDate, setFromDate] = useState('2026-04-01');
  const [toDate, setToDate] = useState('2027-03-31');
  const [projectFilter, setProjectFilter] = useState('ALL');

  const [bundle, setBundle] = useState<FullFinancialBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<DrillDrawerState | null>(null);

  useEffect(() => {
    if (hash === '#pl') setTab('pl');
    else if (hash === '#bs') setTab('bs');
    else if (hash === '#ag') setTab('ag');
    else if (hash === '#tb') setTab('tb');
  }, [hash]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchFinancialReportsBundle(activeCompany, {
      fromDate,
      toDate,
      projectFilter,
    }).then((res) => {
      if (!active) return;
      if (res.data) {
        setBundle(res.data);
        setError(null);
      } else {
        setError(res.error || 'Could not load financial statements from Cloud Database.');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [activeCompany, fromDate, toDate, projectFilter]);

  const handlePresetChange = (key: PeriodPresetKey) => {
    setPreset(key);
    const found = PERIOD_PRESETS.find((p) => p.key === key);
    if (found) {
      setFromDate(found.fromDate);
      setToDate(found.toDate);
    }
  };

  const handleExportCsv = () => {
    if (!bundle) return;
    if (tab === 'tb') {
      const tb = bundle.trialBalance;
      const rows = tb.ledgers.map((r) => [
        r.groupName,
        r.ledgerName,
        r.openingDr.toFixed(3),
        r.openingCr.toFixed(3),
        r.periodDebit.toFixed(3),
        r.periodCredit.toFixed(3),
        r.closingDr.toFixed(3),
        r.closingCr.toFixed(3),
      ]);
      rows.push([
        'TOTAL',
        '',
        tb.totalOpeningDr.toFixed(3),
        tb.totalOpeningCr.toFixed(3),
        tb.totalPeriodDebit.toFixed(3),
        tb.totalPeriodCredit.toFixed(3),
        tb.totalClosingDr.toFixed(3),
        tb.totalClosingCr.toFixed(3),
      ]);
      exportRowsToCsv(
        `Trial_Balance_${fromDate}_to_${toDate}.csv`,
        [
          'Group',
          'Ledger',
          'Opening Dr (OMR)',
          'Opening Cr (OMR)',
          'Period Debit (OMR)',
          'Period Credit (OMR)',
          'Closing Dr (OMR)',
          'Closing Cr (OMR)',
        ],
        rows
      );
      setToast('Trial Balance exported to CSV (OMR 3-decimal).');
    } else if (tab === 'pl') {
      const pl = bundle.profitAndLoss;
      const rows: Array<Array<string | number>> = [];
      pl.incomeLines.forEach((l) => rows.push(['Income', l.groupName, l.ledgerName, l.amount.toFixed(3)]));
      rows.push(['Summary', '', 'Gross Revenue', pl.grossRevenue.toFixed(3)]);
      pl.directExpenseLines.forEach((l) =>
        rows.push(['Direct Expense', l.groupName, l.ledgerName, l.amount.toFixed(3)])
      );
      rows.push(['Summary', '', 'Gross Profit', pl.grossProfit.toFixed(3)]);
      pl.indirectExpenseLines.forEach((l) =>
        rows.push(['Indirect Expense', l.groupName, l.ledgerName, l.amount.toFixed(3)])
      );
      rows.push(['Summary', '', 'Net Profit', pl.netProfit.toFixed(3)]);
      exportRowsToCsv(
        `Profit_And_Loss_${fromDate}_to_${toDate}.csv`,
        ['Section', 'Group', 'Ledger / Line', 'Amount (OMR)'],
        rows
      );
      setToast('Profit & Loss statement exported to CSV.');
    } else if (tab === 'bs') {
      const bs = bundle.balanceSheet;
      const rows: Array<Array<string | number>> = [];
      bs.assets.forEach((a) => rows.push(['Asset', a.groupName, a.label, a.amount.toFixed(3)]));
      rows.push(['Total', '', 'Total Assets', bs.totalAssets.toFixed(3)]);
      bs.liabilitiesAndEquity.forEach((l) =>
        rows.push(['Liabilities & Equity', l.groupName, l.label, l.amount.toFixed(3)])
      );
      rows.push(['Total', '', 'Total Liabilities & Equity', bs.totalLiabilitiesAndEquity.toFixed(3)]);
      exportRowsToCsv(
        `Balance_Sheet_as_of_${toDate}.csv`,
        ['Side', 'Group', 'Ledger / Line', 'Amount (OMR)'],
        rows
      );
      setToast('Balance Sheet exported to CSV.');
    } else {
      const ag = bundle.ageingSummary;
      exportRowsToCsv(
        `Ageing_Summary_as_of_${toDate}.csv`,
        ['Category', '0-30 Days (OMR)', '31-60 Days (OMR)', '61-90 Days (OMR)', '90+ Days (OMR)', 'Total (OMR)'],
        [
          [
            'Receivables (Sundry Debtors)',
            ag.receivables.days0to30.toFixed(3),
            ag.receivables.days31to60.toFixed(3),
            ag.receivables.days61to90.toFixed(3),
            ag.receivables.days90Plus.toFixed(3),
            ag.receivables.totalOutstanding.toFixed(3),
          ],
          [
            'Payables (Sundry Creditors)',
            ag.payables.days0to30.toFixed(3),
            ag.payables.days31to60.toFixed(3),
            ag.payables.days61to90.toFixed(3),
            ag.payables.days90Plus.toFixed(3),
            ag.payables.totalOutstanding.toFixed(3),
          ],
        ]
      );
      setToast('Ageing Summary exported to CSV.');
    }
  };

  const tb = bundle?.trialBalance;
  const pl = bundle?.profitAndLoss;
  const bs = bundle?.balanceSheet;
  const ag = bundle?.ageingSummary;

  return (
    <AppShell activeCategory="reports">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-lg">
          {/* Page Header & Controls */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Financial Reports Hub
                </h1>
                <span
                  className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                    loading
                      ? 'bg-light-surface-container text-light-on-surface-variant'
                      : 'bg-success-container text-on-success-container'
                  }`}
                >
                  {loading ? 'Syncing...' : 'Cloud Live'}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Real-time 3-decimal OMR Trial Balance, Profit &amp; Loss, and Balance Sheet from
                posted vouchers.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm no-print">
              <div className="inline-flex p-1 bg-light-surface-container rounded border border-hairline-border gap-1">
                <button
                  type="button"
                  onClick={() => setDetailMode('detailed')}
                  className={`px-gutter-md py-1 rounded-sm font-label text-label-sm ${
                    detailMode === 'detailed'
                      ? 'bg-light-surface text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  Detailed
                </button>
                <button
                  type="button"
                  onClick={() => setDetailMode('condensed')}
                  className={`px-gutter-md py-1 rounded-sm font-label text-label-sm ${
                    detailMode === 'condensed'
                      ? 'bg-light-surface text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  Condensed
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  triggerPrintPdf(
                    `${activeCompany} — ${
                      tab === 'tb'
                        ? 'Trial Balance'
                        : tab === 'pl'
                        ? 'Profit & Loss'
                        : tab === 'bs'
                        ? 'Balance Sheet'
                        : 'Ageing Summary'
                    }`
                  )
                }
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container font-label text-label-md text-light-on-surface"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  print
                </span>
                <span>Print / PDF</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 font-label text-label-md"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  download
                </span>
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Filter Ribbon (Period + Dates + Project Profitability Filter) */}
          <section className="bg-light-surface/80 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-md shadow-[0_2px_10px_rgba(0,0,0,0.03)] flex flex-wrap items-center justify-between gap-gutter-md no-print">
            <div
              role="tablist"
              aria-label="Financial report views"
              className="inline-flex flex-wrap p-1 bg-light-surface-container rounded border border-hairline-border gap-1"
            >
              {(
                [
                  ['tb', 'Trial Balance'],
                  ['pl', 'Profit & Loss'],
                  ['bs', 'Balance Sheet'],
                  ['ag', 'Aging Summary'],
                ] as Array<[HubTab, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`px-gutter-md py-1 rounded-sm font-label text-label-md transition-colors ${
                    tab === id
                      ? 'bg-light-surface text-light-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {label}
                </button>
              ))}
              <Link
                to="/vat-reports"
                className="px-gutter-md py-1 rounded-sm font-label text-label-md text-light-on-surface-variant hover:text-light-primary inline-flex items-center gap-1"
              >
                <span>Oman 5% VAT Return →</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-xs">
              <select
                aria-label="Reporting period preset"
                value={preset}
                onChange={(e) => handlePresetChange(e.target.value as PeriodPresetKey)}
                className="px-2.5 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-on-surface"
              >
                {PERIOD_PRESETS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
                <option value="custom">Custom Range</option>
              </select>
              <input
                type="date"
                aria-label="From Date"
                value={fromDate}
                onChange={(e) => {
                  setPreset('custom');
                  setFromDate(e.target.value);
                }}
                className="px-2 py-1 rounded bg-light-surface border border-hairline-border font-mono text-mono-sm"
              />
              <span className="text-body-sm text-light-on-surface-variant">to</span>
              <input
                type="date"
                aria-label="To Date"
                value={toDate}
                onChange={(e) => {
                  setPreset('custom');
                  setToDate(e.target.value);
                }}
                className="px-2 py-1 rounded bg-light-surface border border-hairline-border font-mono text-mono-sm"
              />
              <select
                aria-label="Project / Cost Centre filter"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-on-surface"
              >
                <option value="ALL">All Projects / Cost Centres</option>
                {(bundle?.availableProjects || []).map((proj) => (
                  <option key={proj} value={proj}>
                    Project: {proj}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {error && (
            <div className="px-gutter-lg py-gutter-sm rounded bg-light-error-container border border-hairline-border text-light-on-error-container font-label text-label-md">
              {error}
            </div>
          )}

          {toast && (
            <div className="px-gutter-lg py-gutter-sm rounded bg-light-primary-container border border-hairline-border flex items-center justify-between no-print">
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

          {/* ================================================================
              1. TRIAL BALANCE VIEW
             ================================================================ */}
          {tab === 'tb' && tb && (
            <section className="flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-2 px-gutter-md py-gutter-sm rounded bg-light-surface/80 border border-hairline-border">
                <span className="font-title text-title-sm text-light-on-surface">
                  Trial Balance ({fromDate} to {toDate})
                  {projectFilter !== 'ALL' ? ` · Project: ${projectFilter}` : ''}
                </span>
                <span
                  className={`font-mono text-mono-sm px-3 py-0.5 rounded-full inline-flex items-center gap-1 ${
                    tb.isBalanced
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-error-container text-light-on-error-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    {tb.isBalanced ? 'verified' : 'warning'}
                  </span>
                  {tb.isBalanced
                    ? `Verified Balanced: Dr OMR ${fmtOMR(tb.totalClosingDr)} === Cr OMR ${fmtOMR(
                        tb.totalClosingCr
                      )}`
                    : `Difference: OMR ${fmtOMR(tb.difference)}`}
                </span>
              </div>

              <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-hairline-border">
                    <tr>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        Account Group / Ledger
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Opening (OMR)
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Period Debit
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Period Credit
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Closing Dr (OMR)
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Closing Cr (OMR)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    {tb.groups.map((grp) => (
                      <React.Fragment key={grp.groupName}>
                        <tr className="bg-light-surface-container-low/70 font-semibold">
                          <td className="px-gutter-md py-gutter-sm font-title text-title-sm text-light-on-surface">
                            {grp.groupName}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-on-surface-variant">
                            {grp.openingDr > 0
                              ? `${fmtOMR(grp.openingDr)} Dr`
                              : grp.openingCr > 0
                              ? `${fmtOMR(grp.openingCr)} Cr`
                              : '0.000'}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right">
                            {grp.periodDebit > 0 ? fmtOMR(grp.periodDebit) : '—'}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right">
                            {grp.periodCredit > 0 ? fmtOMR(grp.periodCredit) : '—'}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-on-success-container">
                            {grp.closingDr > 0 ? fmtOMR(grp.closingDr) : '—'}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-error">
                            {grp.closingCr > 0 ? fmtOMR(grp.closingCr) : '—'}
                          </td>
                        </tr>
                        {detailMode === 'detailed' &&
                          grp.ledgers.map((l) => (
                            <tr
                              key={l.ledgerId}
                              onClick={() =>
                                setDrawer({
                                  title: l.ledgerName,
                                  subtitle: `${l.groupName} · ${l.vouchers.length} period voucher(s)`,
                                  ledgerId: l.ledgerId.startsWith('sys-') ? undefined : l.ledgerId,
                                  vouchers: l.vouchers,
                                })
                              }
                              className="hover:bg-light-primary-container/25 cursor-pointer transition-colors"
                            >
                              <td className="pl-8 pr-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface flex items-center gap-1.5">
                                <span>· {l.ledgerName}</span>
                                {l.vouchers.length > 0 && (
                                  <span className="font-mono text-[11px] px-1.5 py-0.2 rounded bg-light-primary-container text-light-on-primary-container">
                                    {l.vouchers.length} vch
                                  </span>
                                )}
                              </td>
                              <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-on-surface-variant">
                                {l.openingDr > 0
                                  ? `${fmtOMR(l.openingDr)} Dr`
                                  : l.openingCr > 0
                                  ? `${fmtOMR(l.openingCr)} Cr`
                                  : '0.000'}
                              </td>
                              <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right">
                                {l.periodDebit > 0 ? fmtOMR(l.periodDebit) : '—'}
                              </td>
                              <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right">
                                {l.periodCredit > 0 ? fmtOMR(l.periodCredit) : '—'}
                              </td>
                              <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-on-success-container">
                                {l.closingDr > 0 ? fmtOMR(l.closingDr) : '—'}
                              </td>
                              <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-error">
                                {l.closingCr > 0 ? fmtOMR(l.closingCr) : '—'}
                              </td>
                            </tr>
                          ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                  <tfoot className="bg-light-surface-container-low border-t-2 border-hairline-border font-semibold">
                    <tr>
                      <td className="px-gutter-md py-gutter-md font-title text-title-sm">
                        Grand Totals (OMR)
                      </td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right">
                        {fmtOMR(tb.totalOpeningDr)} Dr / {fmtOMR(tb.totalOpeningCr)} Cr
                      </td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right">
                        {fmtOMR(tb.totalPeriodDebit)}
                      </td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right">
                        {fmtOMR(tb.totalPeriodCredit)}
                      </td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right text-on-success-container">
                        {fmtOMR(tb.totalClosingDr)}
                      </td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right text-light-error">
                        {fmtOMR(tb.totalClosingCr)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </article>
            </section>
          )}

          {/* ================================================================
              2. PROFIT & LOSS (P&L) SPLIT T-FORMAT VIEW
             ================================================================ */}
          {tab === 'pl' && pl && (
            <section className="flex flex-col gap-gutter-md">
              {/* KPI Ribbon: Gross Revenue, Gross Profit, Net Profit */}
              <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-hairline-border bg-light-surface/80 border border-hairline-border rounded-md overflow-hidden">
                <div className="px-gutter-md py-2">
                  <span className="font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                    Gross Revenue (Ex-VAT)
                  </span>
                  <p className="font-mono text-body-md font-semibold tabular-nums text-light-primary">
                    OMR {fmtOMR(pl.grossRevenue)}
                  </p>
                </div>
                <div className="px-gutter-md py-2">
                  <span className="font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                    Direct Costs
                  </span>
                  <p className="font-mono text-body-md font-semibold tabular-nums text-light-on-surface">
                    OMR {fmtOMR(pl.directExpenses)}
                  </p>
                </div>
                <div className="px-gutter-md py-2">
                  <span className="font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                    Gross Profit
                  </span>
                  <p className="font-mono text-body-md font-semibold tabular-nums text-on-success-container">
                    {pl.grossProfit < 0 ? '-' : ''}OMR {fmtOMR(pl.grossProfit)}
                  </p>
                </div>
                <div className="px-gutter-md py-2">
                  <span className="font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                    Net Profit {projectFilter !== 'ALL' ? `(${projectFilter})` : ''}
                  </span>
                  <p
                    className={`font-mono text-body-md font-semibold tabular-nums ${
                      pl.netProfit >= 0 ? 'text-on-success-container' : 'text-light-error'
                    }`}
                  >
                    {pl.netProfit < 0 ? '-' : ''}OMR {fmtOMR(pl.netProfit)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
                {/* Left Column: Direct & Indirect Expenses + Net Profit */}
                <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col justify-between">
                  <div>
                    <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
                      <h2 className="font-title text-title-sm text-light-on-surface">
                        Direct &amp; Indirect Expenses (Dr)
                      </h2>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        OMR
                      </span>
                    </header>
                    <div className="divide-y divide-hairline-border">
                      <div className="px-gutter-lg py-1.5 bg-light-surface-container-low/60 font-label text-label-sm text-light-on-surface-variant">
                        Direct Expenses (OMR {fmtOMR(pl.directExpenses)})
                      </div>
                      {pl.directExpenseLines.map((line) => (
                        <React.Fragment key={line.ledgerId}>
                          <button
                            type="button"
                            onClick={() =>
                              setDrawer({
                                title: line.ledgerName,
                                subtitle: `${line.groupName} · ${line.vouchers.length} voucher(s)`,
                                ledgerId: line.ledgerId,
                                vouchers: line.vouchers,
                              })
                            }
                            className="w-full px-gutter-lg py-gutter-md flex items-center justify-between hover:bg-light-surface-container-low text-left"
                          >
                            <span className="font-body text-body-md text-light-on-surface">
                              {line.ledgerName}
                            </span>
                            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">
                              {fmtOMR(line.amount)}
                            </span>
                          </button>
                          {detailMode === 'detailed' &&
                            line.projectBreakdown.map((pb) => (
                              <div
                                key={`${line.ledgerId}-${pb.project}`}
                                className="px-gutter-xl py-1.5 flex items-center justify-between bg-light-surface-container-low/40 text-light-on-surface-variant"
                              >
                                <span className="font-body text-body-sm">· {pb.project}</span>
                                <span className="font-mono text-mono-sm tabular-nums">
                                  {fmtOMR(pb.amount)}
                                </span>
                              </div>
                            ))}
                        </React.Fragment>
                      ))}

                      <div className="px-gutter-lg py-1.5 bg-light-surface-container-low/60 font-label text-label-sm text-light-on-surface-variant">
                        Indirect &amp; Admin Expenses (OMR {fmtOMR(pl.indirectExpenses)})
                      </div>
                      {pl.indirectExpenseLines.map((line) => (
                        <button
                          key={line.ledgerId}
                          type="button"
                          onClick={() =>
                            setDrawer({
                              title: line.ledgerName,
                              subtitle: `${line.groupName} · ${line.vouchers.length} voucher(s)`,
                              ledgerId: line.ledgerId,
                              vouchers: line.vouchers,
                            })
                          }
                          className="w-full px-gutter-lg py-gutter-md flex items-center justify-between hover:bg-light-surface-container-low text-left"
                        >
                          <span className="font-body text-body-md text-light-on-surface">
                            {line.ledgerName}
                          </span>
                          <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">
                            {fmtOMR(line.amount)}
                          </span>
                        </button>
                      ))}

                      {pl.netProfit >= 0 && (
                        <div className="px-gutter-lg py-gutter-md flex items-center justify-between bg-success-container/50">
                          <span className="font-title text-title-sm text-on-success-container">
                            Net Profit (Transferred to Equity)
                          </span>
                          <span className="font-mono text-mono-sm tabular-nums font-semibold text-on-success-container">
                            {fmtOMR(pl.netProfit)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  <footer className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-t border-hairline-border flex items-center justify-between">
                    <span className="font-title text-title-sm text-light-on-surface">Total</span>
                    <span className="font-mono text-title-sm tabular-nums text-light-on-surface">
                      OMR{' '}
                      {fmtOMR(
                        pl.netProfit >= 0
                          ? pl.grossRevenue
                          : pl.directExpenses + pl.indirectExpenses
                      )}
                    </span>
                  </footer>
                </article>

                {/* Right Column: Sales & Operating Revenue */}
                <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col justify-between">
                  <div>
                    <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
                      <h2 className="font-title text-title-sm text-light-on-surface">
                        Sales &amp; Operating Revenue (Cr)
                      </h2>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        OMR
                      </span>
                    </header>
                    <div className="divide-y divide-hairline-border">
                      {pl.incomeLines.map((line) => (
                        <React.Fragment key={line.ledgerId}>
                          <button
                            type="button"
                            onClick={() =>
                              setDrawer({
                                title: line.ledgerName,
                                subtitle: `${line.groupName} · ${line.vouchers.length} voucher(s)`,
                                ledgerId: line.ledgerId,
                                vouchers: line.vouchers,
                              })
                            }
                            className="w-full px-gutter-lg py-gutter-md flex items-center justify-between hover:bg-light-surface-container-low text-left"
                          >
                            <span className="font-body text-body-md text-light-on-surface">
                              {line.ledgerName}
                            </span>
                            <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">
                              {fmtOMR(line.amount)}
                            </span>
                          </button>
                          {detailMode === 'detailed' &&
                            line.projectBreakdown.map((pb) => (
                              <div
                                key={`${line.ledgerId}-${pb.project}`}
                                className="px-gutter-xl py-1.5 flex items-center justify-between bg-light-surface-container-low/40 text-light-on-surface-variant"
                              >
                                <span className="font-body text-body-sm">· {pb.project}</span>
                                <span className="font-mono text-mono-sm tabular-nums">
                                  {fmtOMR(pb.amount)}
                                </span>
                              </div>
                            ))}
                        </React.Fragment>
                      ))}
                      {pl.netProfit < 0 && (
                        <div className="px-gutter-lg py-gutter-md flex items-center justify-between bg-light-error-container/60">
                          <span className="font-title text-title-sm text-light-on-error-container">
                            Net Loss (Transferred to Equity)
                          </span>
                          <span className="font-mono text-mono-sm tabular-nums font-semibold text-light-on-error-container">
                            {fmtOMR(Math.abs(pl.netProfit))}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  <footer className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-t border-hairline-border flex items-center justify-between">
                    <span className="font-title text-title-sm text-light-on-surface">Total</span>
                    <span className="font-mono text-title-sm tabular-nums text-light-primary">
                      OMR{' '}
                      {fmtOMR(
                        pl.netProfit >= 0
                          ? pl.grossRevenue
                          : pl.directExpenses + pl.indirectExpenses
                      )}
                    </span>
                  </footer>
                </article>
              </div>
            </section>
          )}

          {/* ================================================================
              3. BALANCE SHEET VIEW (Assets === Liabilities + Equity)
             ================================================================ */}
          {tab === 'bs' && bs && (
            <section className="flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-2 px-gutter-md py-gutter-sm rounded bg-light-surface/80 border border-hairline-border">
                <span className="font-title text-title-sm text-light-on-surface">
                  Balance Sheet as of {toDate}
                </span>
                <span
                  className={`font-mono text-mono-sm px-3 py-0.5 rounded-full inline-flex items-center gap-1 ${
                    bs.isBalanced
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-error-container text-light-on-error-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    {bs.isBalanced ? 'verified' : 'warning'}
                  </span>
                  {bs.isBalanced
                    ? `Verified Balanced: Assets (OMR ${fmtOMR(
                        bs.totalAssets
                      )}) === Liabilities & Equity (OMR ${fmtOMR(bs.totalLiabilitiesAndEquity)})`
                    : `Difference: OMR ${fmtOMR(bs.difference)}`}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
                {/* Liabilities & Equity */}
                <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col justify-between">
                  <div>
                    <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
                      <h2 className="font-title text-title-sm text-light-on-surface">
                        Liabilities &amp; Shareholders&apos; Equity
                      </h2>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        OMR
                      </span>
                    </header>
                    <div className="divide-y divide-hairline-border">
                      {bs.liabilitiesAndEquity.map((line) => (
                        <button
                          key={line.id}
                          type="button"
                          onClick={() => {
                            if (line.id === 'sys-net-profit') {
                              setTab('pl');
                              return;
                            }
                            setDrawer({
                              title: line.label,
                              subtitle: `${line.groupName} · ${line.vouchers.length} voucher(s)`,
                              ledgerId: line.isSystemRow ? undefined : line.id,
                              vouchers: line.vouchers,
                            });
                          }}
                          className={`w-full px-gutter-lg py-gutter-md flex items-center justify-between hover:bg-light-surface-container-low text-left ${
                            line.id === 'sys-net-profit' ? 'bg-success-container/35' : ''
                          }`}
                        >
                          <div>
                            <p className="font-body text-body-md text-light-on-surface">
                              {line.label}
                            </p>
                            <p className="font-label text-[11px] text-light-on-surface-variant">
                              {line.groupName}
                            </p>
                          </div>
                          <span className="font-mono text-mono-sm tabular-nums font-medium text-light-on-surface">
                            {fmtOMR(line.amount)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <footer className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-t border-hairline-border flex items-center justify-between">
                    <span className="font-title text-title-sm text-light-on-surface">
                      Total Liabilities &amp; Equity
                    </span>
                    <span className="font-mono text-title-sm tabular-nums text-light-on-surface">
                      OMR {fmtOMR(bs.totalLiabilitiesAndEquity)}
                    </span>
                  </footer>
                </article>

                {/* Assets */}
                <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col justify-between">
                  <div>
                    <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
                      <h2 className="font-title text-title-sm text-light-on-surface">Assets</h2>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        OMR
                      </span>
                    </header>
                    <div className="divide-y divide-hairline-border">
                      {bs.assets.map((line) => (
                        <button
                          key={line.id}
                          type="button"
                          onClick={() =>
                            setDrawer({
                              title: line.label,
                              subtitle: `${line.groupName} · ${line.vouchers.length} voucher(s)`,
                              ledgerId: line.isSystemRow ? undefined : line.id,
                              vouchers: line.vouchers,
                            })
                          }
                          className="w-full px-gutter-lg py-gutter-md flex items-center justify-between hover:bg-light-surface-container-low text-left"
                        >
                          <div>
                            <p className="font-body text-body-md text-light-on-surface">
                              {line.label}
                            </p>
                            <p className="font-label text-[11px] text-light-on-surface-variant">
                              {line.groupName}
                            </p>
                          </div>
                          <span className="font-mono text-mono-sm tabular-nums font-medium text-light-primary">
                            {fmtOMR(line.amount)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <footer className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-t border-hairline-border flex items-center justify-between">
                    <span className="font-title text-title-sm text-light-on-surface">
                      Total Assets
                    </span>
                    <span className="font-mono text-title-sm tabular-nums text-light-primary">
                      OMR {fmtOMR(bs.totalAssets)}
                    </span>
                  </footer>
                </article>
              </div>
            </section>
          )}

          {/* ================================================================
              4. RECEIVABLES & PAYABLES AGING SUMMARY (4 BUCKETS)
             ================================================================ */}
          {tab === 'ag' && ag && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
              {(
                [
                  ['Receivables Ageing (Sundry Debtors)', ag.receivables],
                  ['Payables Ageing (Sundry Creditors)', ag.payables],
                ] as const
              ).map(([title, buckets]) => (
                <article
                  key={title}
                  className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-md"
                >
                  <div className="flex items-center justify-between border-b border-hairline-border pb-gutter-sm">
                    <h2 className="font-title text-title-sm text-light-on-surface">{title}</h2>
                    <span className="font-mono text-mono-sm font-semibold tabular-nums text-light-primary">
                      OMR {fmtOMR(buckets.totalOutstanding)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-gutter-sm">
                    <div className="p-3 rounded bg-success-container/70 text-on-success-container">
                      <p className="font-label text-label-sm">0–30 Days (Current)</p>
                      <p className="font-mono text-mono-sm font-semibold tabular-nums mt-0.5">
                        OMR {fmtOMR(buckets.days0to30)}
                      </p>
                    </div>
                    <div className="p-3 rounded bg-warning-container/80 text-on-warning-container">
                      <p className="font-label text-label-sm">31–60 Days</p>
                      <p className="font-mono text-mono-sm font-semibold tabular-nums mt-0.5">
                        OMR {fmtOMR(buckets.days31to60)}
                      </p>
                    </div>
                    <div className="p-3 rounded bg-light-error-container/70 text-light-on-error-container">
                      <p className="font-label text-label-sm">61–90 Days</p>
                      <p className="font-mono text-mono-sm font-semibold tabular-nums mt-0.5">
                        OMR {fmtOMR(buckets.days61to90)}
                      </p>
                    </div>
                    <div className="p-3 rounded bg-light-error-container text-light-on-error-container">
                      <p className="font-label text-label-sm">90+ Days (Overdue)</p>
                      <p className="font-mono text-mono-sm font-semibold tabular-nums mt-0.5">
                        OMR {fmtOMR(buckets.days90Plus)}
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-hairline-border flex justify-end">
                    <Link
                      to="/ledger-statement"
                      className="font-label text-label-sm text-light-primary hover:underline inline-flex items-center gap-1"
                    >
                      <span>Open Party Statement of Account (SOA) →</span>
                    </Link>
                  </div>
                </article>
              ))}
            </section>
          )}
        </div>
      </main>

      {/* Slide-Over Source Vouchers Drill-Down Drawer */}
      {drawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-light-on-surface/20 backdrop-blur-sm no-print"
          onClick={() => setDrawer(null)}
        >
          <div
            className="w-full max-w-lg bg-light-surface/95 backdrop-blur-xl border-l border-hairline-border shadow-2xl p-gutter-lg flex flex-col gap-gutter-md h-full overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-hairline-border pb-gutter-sm">
              <div>
                <p className="font-label text-label-sm text-light-primary">
                  SOURCE VOUCHERS DRILL-DOWN
                </p>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  {drawer.title}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {drawer.subtitle}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close drawer"
                onClick={() => setDrawer(null)}
                className="w-8 h-8 rounded bg-light-surface-container-low border border-hairline-border flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {drawer.ledgerId && (
              <div className="flex items-center justify-between px-3 py-2 rounded bg-light-primary-container/60 border border-hairline-border">
                <span className="font-body text-body-sm text-light-on-primary-container">
                  View full running balance &amp; ageing for this ledger
                </span>
                <Link
                  to={`/ledger-statement?ledgerId=${drawer.ledgerId}`}
                  className="font-label text-label-sm text-light-primary hover:underline"
                >
                  Open SOA →
                </Link>
              </div>
            )}

            <div className="flex flex-col gap-gutter-sm">
              {drawer.vouchers.map((v, idx) => (
                <div
                  key={`${v.voucherId}-${idx}`}
                  className="p-gutter-md rounded-md bg-light-surface-container-low border border-hairline-border flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-mono-sm text-light-primary">
                        {v.voucherNo}
                      </span>
                      <span className="font-label text-[11px] uppercase px-1.5 py-0.2 rounded bg-light-surface border border-hairline-border">
                        {v.voucherType}
                      </span>
                    </div>
                    <p className="font-title text-title-sm text-light-on-surface">{v.partyName}</p>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {v.voucherDate} · {v.projectName}
                    </p>
                  </div>
                  <div className="text-right font-mono text-mono-sm tabular-nums font-semibold">
                    {v.debit > 0 ? (
                      <span className="text-on-success-container">Dr {fmtOMR(v.debit)}</span>
                    ) : (
                      <span className="text-light-error">Cr {fmtOMR(v.credit)}</span>
                    )}
                  </div>
                </div>
              ))}
              {drawer.vouchers.length === 0 && (
                <p className="text-body-sm text-light-on-surface-variant text-center py-6">
                  Balance comes from Opening Balance brought forward; no period vouchers in{' '}
                  {fromDate} – {toDate}.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
