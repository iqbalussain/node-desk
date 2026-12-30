import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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

type ReportTab = 'vat' | 'vouchers' | 'tb' | 'pl' | 'bs';

export const VatFilingFinancialReports: React.FC = () => {
  const { activeCompany } = useAppState();
  const [tab, setTab] = useState<ReportTab>('vat');
  const [preset, setPreset] = useState<PeriodPresetKey>('q4');
  const [fromDate, setFromDate] = useState('2026-10-01');
  const [toDate, setToDate] = useState('2026-12-31');
  const [filed, setFiled] = useState(false);
  const [bundle, setBundle] = useState<FullFinancialBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchFinancialReportsBundle(activeCompany, { fromDate, toDate }).then((res) => {
      if (!active) return;
      if (res.data) setBundle(res.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [activeCompany, fromDate, toDate]);

  const handlePreset = (key: PeriodPresetKey) => {
    setPreset(key);
    const p = PERIOD_PRESETS.find((x) => x.key === key);
    if (p) {
      setFromDate(p.fromDate);
      setToDate(p.toDate);
    }
  };

  const vat = bundle?.vatReturn;
  const tb = bundle?.trialBalance;
  const pl = bundle?.profitAndLoss;
  const bs = bundle?.balanceSheet;

  const totalVatVolume = vat ? vat.box3TotalOutputVat + vat.box4InputVat5 : 0;
  const outPct =
    vat && totalVatVolume > 0
      ? Math.round((Math.max(0, vat.box3TotalOutputVat) / totalVatVolume) * 1000) / 10
      : 50;
  const inPct = Math.max(0, Math.round((100 - outPct) * 10) / 10);

  const handleExportVatCsv = () => {
    if (!vat) return;
    exportRowsToCsv(
      `Oman_VAT_Return_${fromDate}_to_${toDate}.csv`,
      ['OTA Box', 'Description', 'Taxable Base (OMR)', 'VAT Amount (OMR)'],
      [
        [
          'Box 1(a)',
          'Standard Rated Supplies in Oman (5%)',
          vat.box1aStandardSalesExVat.toFixed(3),
          vat.box1aOutputVat5.toFixed(3),
        ],
        [
          'Box 1(b)',
          'Zero-Rated & Exempt Supplies (0%)',
          vat.box1bZeroExemptSales.toFixed(3),
          '0.000',
        ],
        ['Box 2', 'Output VAT Adjustments / Credit Notes', '0.000', vat.box2AdjustmentsVat.toFixed(3)],
        ['Box 3', 'Total Output VAT Due', '', vat.box3TotalOutputVat.toFixed(3)],
        [
          'Box 4',
          'Recoverable Input VAT (5% Purchases & Expenses)',
          vat.box4StandardPurchasesExVat.toFixed(3),
          vat.box4InputVat5.toFixed(3),
        ],
        [
          'Box 5',
          vat.isRefundable ? 'Net VAT Refundable from OTA' : 'Net VAT Payable to OTA',
          '',
          vat.box5NetVatPayable.toFixed(3),
        ],
      ]
    );
    setToast(`Exported Oman 5% VAT Return (${fromDate} to ${toDate}) to CSV.`);
  };

  const renderVoucherRow = (v: SourceVoucherRef, kind: 'output' | 'input') => (
    <tr key={`${kind}-${v.voucherId}`} className="hover:bg-light-surface-container-low">
      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
        {v.voucherDate}
      </td>
      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-primary">
        <Link to="/day-book" className="hover:underline">
          {v.voucherNo}
        </Link>
      </td>
      <td className="px-gutter-md py-gutter-sm">
        <span
          className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
            kind === 'output'
              ? 'bg-light-primary-container text-light-on-primary-container'
              : 'bg-success-container text-on-success-container'
          }`}
        >
          {kind === 'output' ? 'Output VAT (Sales)' : 'Input VAT (Purchase)'}
        </span>
      </td>
      <td className="px-gutter-md py-gutter-sm font-title text-title-sm text-light-on-surface">
        {v.partyName}
      </td>
      <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface-variant">
        {v.projectName}
      </td>
      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right font-medium">
        OMR {fmtOMR(v.debit)}
      </td>
    </tr>
  );

  return (
    <AppShell activeCategory="reports">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
        <div className="max-w-5xl mx-auto flex flex-col gap-gutter-lg">
          {/* Tabbed macOS Navigation + Period Controls */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md no-print">
            <div
              role="tablist"
              aria-label="VAT and Financial Reports"
              className="inline-flex flex-wrap items-center p-1 rounded bg-light-surface-container border border-hairline-border gap-1"
            >
              {(
                [
                  ['vat', 'VAT Return (OTA)'],
                  [
                    'vouchers',
                    `VAT Vouchers (${
                      (vat?.outputVouchers.length || 0) + (vat?.inputVouchers.length || 0)
                    })`,
                  ],
                  ['tb', 'Trial Balance'],
                  ['pl', 'Profit & Loss'],
                  ['bs', 'Balance Sheet'],
                ] as Array<[ReportTab, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`px-gutter-md py-1 rounded-sm transition-colors ${
                    tab === id
                      ? 'bg-light-surface text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <span className="font-label text-label-md">{label}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-gutter-xs">
              <select
                aria-label="VAT Period"
                value={preset}
                onChange={(e) => handlePreset(e.target.value as PeriodPresetKey)}
                className="rounded border border-hairline-border bg-light-surface px-2.5 py-1.5 font-label text-label-sm"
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
                value={fromDate}
                onChange={(e) => {
                  setPreset('custom');
                  setFromDate(e.target.value);
                }}
                className="px-2 py-1 rounded bg-light-surface border border-hairline-border font-mono text-mono-sm"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setPreset('custom');
                  setToDate(e.target.value);
                }}
                className="px-2 py-1 rounded bg-light-surface border border-hairline-border font-mono text-mono-sm"
              />
            </div>
          </div>

          {toast && (
            <div className="px-gutter-lg py-gutter-sm rounded bg-success-container border border-hairline-border flex items-center justify-between no-print">
              <span className="font-label text-label-md text-on-success-container">{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-on-success-container"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* ================================================================
              VAT RETURN SUMMARY PANEL (OTA BOXES 1 - 5)
             ================================================================ */}
          {tab === 'vat' && (
            <section className="flex flex-col gap-gutter-lg">
              <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-lg">
                <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
                  <div>
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <h1 className="font-headline text-headline-lg text-light-on-surface">
                        Oman 5% VAT Return Summary
                      </h1>
                      <span
                        className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                          loading
                            ? 'bg-light-surface-container text-light-on-surface-variant'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {loading ? 'Calculating...' : 'Cloud Live'}
                      </span>
                      <span
                        className={`font-label text-label-sm px-3 py-0.5 rounded-full ${
                          filed
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {filed ? 'Filed · Locked' : 'Ready for OTA Filing'}
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Taxable Period: {fromDate} to {toDate} · VATIN {bundle?.trn || 'OM1100482910'}
                    </p>
                  </div>

                  <div className="flex items-center gap-gutter-xs no-print">
                    <button
                      type="button"
                      onClick={() => triggerPrintPdf(`${activeCompany} — Oman 5% VAT Return`)}
                      className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low font-label text-label-md"
                    >
                      <span className="material-symbols-outlined text-[16px]">print</span>
                      <span>Print / PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportVatCsv}
                      className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 font-label text-label-md"
                    >
                      <span className="material-symbols-outlined text-[16px]">download</span>
                      <span>Export CSV</span>
                    </button>
                  </div>
                </div>

                {/* Proportional Ratio Bar */}
                {vat && (
                  <div className="bg-light-surface-container-low/70 border border-hairline-border rounded-md p-gutter-md flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant">
                        Output VAT vs. Input VAT Ratio (5% Standard Rated)
                      </span>
                      <div
                        className={`inline-flex items-center gap-2 px-3 py-1 rounded-full ${
                          vat.isRefundable
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-light-primary-container text-light-on-primary-container'
                        }`}
                      >
                        <span className="font-label text-label-sm">
                          {vat.isRefundable
                            ? 'Net VAT Refundable (From OTA):'
                            : 'Net VAT Payable (Due to OTA):'}
                        </span>
                        <span className="font-mono text-mono-sm font-semibold tabular-nums">
                          OMR {fmtOMR(vat.box5NetVatPayable)}
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-3 rounded-full bg-light-surface-container overflow-hidden flex">
                      <div
                        className="bg-apple-blue h-full transition-all duration-300"
                        style={{ width: `${outPct}%` }}
                        title={`Output VAT: OMR ${fmtOMR(vat.box3TotalOutputVat)}`}
                      />
                      <div
                        className="bg-emerald-green h-full transition-all duration-300"
                        style={{ width: `${inPct}%` }}
                        title={`Input VAT: OMR ${fmtOMR(vat.box4InputVat5)}`}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-apple-blue" />
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          Output VAT (5% Sales · Base OMR {fmtOMR(vat.box1aStandardSalesExVat)}):
                        </span>
                        <span className="font-mono text-mono-sm font-semibold tabular-nums text-light-on-surface">
                          OMR {fmtOMR(vat.box3TotalOutputVat)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-mono-sm font-semibold tabular-nums text-on-success-container">
                          OMR {fmtOMR(vat.box4InputVat5)}
                        </span>
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          Input VAT (Recoverable · Base OMR {fmtOMR(vat.box4StandardPurchasesExVat)})
                        </span>
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-green" />
                      </div>
                    </div>
                  </div>
                )}

                {/* OTA Official VAT Return Box Breakdown */}
                {vat && (
                  <>
                    {/* Mobile Stacked Cards (< 768px) — Stitch Frosted Glass */}
                    <div className="md:hidden flex flex-col gap-2">
                      {[
                        {
                          box: 'Box 1(a)',
                          desc: 'Standard Rated Supplies in Oman (5% Output VAT)',
                          base: fmtOMR(vat.box1aStandardSalesExVat),
                          amt: fmtOMR(vat.box1aOutputVat5),
                          tone: 'text-light-on-surface',
                        },
                        {
                          box: 'Box 1(b)',
                          desc: 'Zero-Rated & Exempt Supplies (0% VAT)',
                          base: fmtOMR(vat.box1bZeroExemptSales),
                          amt: '0.000',
                          tone: 'text-light-on-surface-variant',
                        },
                        {
                          box: 'Box 2',
                          desc: 'Adjustments / Sales Returns (Credit Notes)',
                          base: '—',
                          amt: `${vat.box2AdjustmentsVat < 0 ? '-' : ''}${fmtOMR(vat.box2AdjustmentsVat)}`,
                          tone: 'text-light-on-surface',
                        },
                        {
                          box: 'Box 3',
                          desc: 'Total Output VAT Due (Box 1a + Box 2)',
                          base: '—',
                          amt: `OMR ${fmtOMR(vat.box3TotalOutputVat)}`,
                          tone: 'text-light-primary font-semibold',
                          bg: 'bg-light-surface-container-low/70',
                        },
                        {
                          box: 'Box 4',
                          desc: 'Recoverable Input VAT on Purchases & Expenses (5%)',
                          base: fmtOMR(vat.box4StandardPurchasesExVat),
                          amt: fmtOMR(vat.box4InputVat5),
                          tone: 'text-on-success-container font-semibold',
                        },
                        {
                          box: 'Box 5',
                          desc: vat.isRefundable
                            ? 'Net VAT Refundable from OTA (Box 3 − Box 4)'
                            : 'Net VAT Payable to OTA (Box 3 − Box 4)',
                          base: '—',
                          amt: `${vat.isRefundable ? '(' : ''}OMR ${fmtOMR(vat.box5NetVatPayable)}${vat.isRefundable ? ')' : ''}`,
                          tone: 'text-light-primary font-semibold',
                          bg: 'bg-light-primary-container/40',
                        },
                      ].map((row) => (
                        <div
                          key={row.box}
                          className={`rounded-2xl border p-3.5 shadow-sm flex flex-col gap-1.5 backdrop-blur-xl ${row.bg ?? 'bg-white/85 border-white/90'}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-mono-sm font-semibold text-light-primary">
                              {row.box}
                            </span>
                            <span className={`font-mono text-mono-sm tabular-nums ${row.tone}`}>
                              {row.amt}
                            </span>
                          </div>
                          <p className="font-body text-[12px] text-light-on-surface">{row.desc}</p>
                          {row.base !== '—' && (
                            <p className="font-label text-[11px] text-light-on-surface-variant">
                              Taxable Base: <span className="font-mono tabular-nums">OMR {row.base}</span>
                            </p>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table (>= 768px) */}
                    <div className="hidden md:block border border-hairline-border rounded overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-light-surface-container-low border-b border-hairline-border">
                        <tr>
                          <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant w-24">
                            OTA Box
                          </th>
                          <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                            VAT Return Line Description
                          </th>
                          <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                            Taxable Base (OMR)
                          </th>
                          <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                            VAT Amount (OMR)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline-border">
                        <tr>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm text-light-primary">
                            Box 1(a)
                          </td>
                          <td className="px-gutter-md py-gutter-md font-body text-body-md text-light-on-surface">
                            Standard Rated Supplies in Sultanate of Oman (5% Output VAT)
                          </td>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right">
                            {fmtOMR(vat.box1aStandardSalesExVat)}
                          </td>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right font-medium">
                            {fmtOMR(vat.box1aOutputVat5)}
                          </td>
                        </tr>
                        <tr>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm text-light-primary">
                            Box 1(b)
                          </td>
                          <td className="px-gutter-md py-gutter-md font-body text-body-md text-light-on-surface">
                            Zero-Rated &amp; Exempt Supplies (0% VAT)
                          </td>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right">
                            {fmtOMR(vat.box1bZeroExemptSales)}
                          </td>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right text-light-on-surface-variant">
                            0.000
                          </td>
                        </tr>
                        <tr>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm text-light-primary">
                            Box 2
                          </td>
                          <td className="px-gutter-md py-gutter-md font-body text-body-md text-light-on-surface">
                            Adjustments / Sales Returns (Credit Notes)
                          </td>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right text-light-on-surface-variant">
                            —
                          </td>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right">
                            {vat.box2AdjustmentsVat < 0 ? '-' : ''}
                            {fmtOMR(vat.box2AdjustmentsVat)}
                          </td>
                        </tr>
                        <tr className="bg-light-surface-container-low/60 font-semibold">
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm">
                            Box 3
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-title text-title-sm">
                            Total Output VAT Due (Box 1a + Box 2)
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-right">—</td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-primary">
                            OMR {fmtOMR(vat.box3TotalOutputVat)}
                          </td>
                        </tr>
                        <tr>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm text-on-success-container">
                            Box 4
                          </td>
                          <td className="px-gutter-md py-gutter-md font-body text-body-md text-light-on-surface">
                            Recoverable Input VAT on Standard Rated Purchases &amp; Expenses (5%)
                          </td>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right">
                            {fmtOMR(vat.box4StandardPurchasesExVat)}
                          </td>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right text-on-success-container font-medium">
                            {fmtOMR(vat.box4InputVat5)}
                          </td>
                        </tr>
                        <tr className="bg-light-primary-container/40 font-semibold">
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm text-light-primary">
                            Box 5
                          </td>
                          <td className="px-gutter-md py-gutter-md font-title text-title-sm text-light-on-surface">
                            {vat.isRefundable
                              ? 'Net VAT Refundable from Oman Tax Authority (Box 3 − Box 4)'
                              : 'Net VAT Payable to Oman Tax Authority (Box 3 − Box 4)'}
                          </td>
                          <td className="px-gutter-md py-gutter-md text-right">—</td>
                          <td className="px-gutter-md py-gutter-md font-mono text-title-sm tabular-nums text-right text-light-primary">
                            {vat.isRefundable ? '(' : ''}OMR {fmtOMR(vat.box5NetVatPayable)}
                            {vat.isRefundable ? ')' : ''}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  </>
                )}

                {/* Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm border-t border-hairline-border no-print">
                  <button
                    type="button"
                    onClick={() => setTab('vouchers')}
                    className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-surface text-light-on-surface border border-hairline-border hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      manage_search
                    </span>
                    <span className="font-label text-label-lg">
                      Drill-Down Source VAT Vouchers (
                      {(vat?.outputVouchers.length || 0) + (vat?.inputVouchers.length || 0)})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFiled(true);
                      setToast(
                        `Oman VAT Return (${fromDate} to ${toDate}) marked as Filed and period locked.`
                      );
                    }}
                    className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      verified
                    </span>
                    <span className="font-label text-label-lg">Mark Period as Filed</span>
                  </button>
                </div>
              </article>
            </section>
          )}

          {/* ================================================================
              VAT SOURCE VOUCHERS DRILL-DOWN TAB
             ================================================================ */}
          {tab === 'vouchers' && vat && (
            <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Source Output &amp; Input VAT Vouchers ({fromDate} to {toDate})
                </h2>
                <Link
                  to="/voucher-registers"
                  className="font-label text-label-sm text-light-primary hover:underline"
                >
                  Open Full Voucher Registers →
                </Link>
              </div>
              <div className="border border-hairline-border rounded overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-hairline-border">
                    <tr>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        Date
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        Voucher #
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        VAT Side
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        Party
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        Project
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Gross Total (OMR)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    {vat.outputVouchers.map((v) => renderVoucherRow(v, 'output'))}
                    {vat.inputVouchers.map((v) => renderVoucherRow(v, 'input'))}
                    {vat.outputVouchers.length === 0 && vat.inputVouchers.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-gutter-md py-gutter-lg text-center text-body-sm text-light-on-surface-variant"
                        >
                          No Sales or Purchase VAT vouchers found in {fromDate} – {toDate}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </article>
          )}

          {/* LIVE SNAPSHOT TABS LINKING TO FULL FINANCIAL REPORTS HUB */}
          {tab === 'tb' && tb && (
            <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-md">
                  Trial Balance · As of {toDate}
                </h2>
                <Link
                  to="/financial-reports#tb"
                  className="font-label text-label-sm text-light-primary hover:underline"
                >
                  Open Detailed Trial Balance →
                </Link>
              </div>
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-hairline-border">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm text-label-md font-label text-light-on-surface-variant">
                      Account Group
                    </th>
                    <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                      Closing Debit (OMR)
                    </th>
                    <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                      Closing Credit (OMR)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {tb.groups.map((g) => (
                    <tr key={g.groupName}>
                      <td className="px-gutter-md py-gutter-sm">{g.groupName}</td>
                      <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                        {g.closingDr > 0 ? fmtOMR(g.closingDr) : '—'}
                      </td>
                      <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                        {g.closingCr > 0 ? fmtOMR(g.closingCr) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-light-surface-container-low/95 border-t border-hairline-border font-semibold">
                  <tr>
                    <td className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase">
                      Balanced Totals (OMR)
                    </td>
                    <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums text-on-success-container">
                      {fmtOMR(tb.totalClosingDr)}
                    </td>
                    <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums text-light-error">
                      {fmtOMR(tb.totalClosingCr)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </article>
          )}

          {tab === 'pl' && pl && (
            <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex items-center justify-between">
              <div>
                <h2 className="font-headline text-headline-md mb-1">
                  Profit &amp; Loss Summary ({fromDate} to {toDate})
                </h2>
                <p className="text-body-md text-light-on-surface-variant font-mono tabular-nums">
                  Gross Revenue: OMR {fmtOMR(pl.grossRevenue)} · Gross Profit: OMR{' '}
                  {fmtOMR(pl.grossProfit)} · Net Profit:{' '}
                  <strong className="text-on-success-container">
                    {pl.netProfit < 0 ? '-' : ''}OMR {fmtOMR(pl.netProfit)}
                  </strong>
                </p>
              </div>
              <Link
                to="/financial-reports#pl"
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Open Split P&amp;L →
              </Link>
            </article>
          )}

          {tab === 'bs' && bs && (
            <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex items-center justify-between">
              <div>
                <h2 className="font-headline text-headline-md mb-1">
                  Balance Sheet · As of {toDate}
                </h2>
                <p className="text-body-md text-light-on-surface-variant font-mono tabular-nums">
                  Total Assets: OMR {fmtOMR(bs.totalAssets)} === Liabilities &amp; Equity: OMR{' '}
                  {fmtOMR(bs.totalLiabilitiesAndEquity)}
                </p>
              </div>
              <Link
                to="/financial-reports#bs"
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Open Balance Sheet →
              </Link>
            </article>
          )}
        </div>
      </main>
    </AppShell>
  );
};
