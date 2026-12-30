import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { useAppState } from '../context/AppContext';
import {
  exportRowsToCsv,
  fetchFinancialReportsBundle,
  fetchPartyStatement,
  fmtOMR,
  triggerPrintPdf,
  type PartyStatementReport,
  type PartySummaryOption,
} from '../services/reportService';

export const LedgerStatementOutstanding: React.FC = () => {
  const { activeCompany } = useAppState();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryLedgerId = searchParams.get('ledgerId') || '';

  const [parties, setParties] = useState<PartySummaryOption[]>([]);
  const [selectedLedgerId, setSelectedLedgerId] = useState<string>(queryLedgerId);
  const [fromDate, setFromDate] = useState('2026-10-01');
  const [toDate, setToDate] = useState('2026-12-31');
  const [statement, setStatement] = useState<PartyStatementReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Load party options on company change
  useEffect(() => {
    let active = true;
    fetchFinancialReportsBundle(activeCompany, { fromDate, toDate }).then((res) => {
      if (!active || !res.data) return;
      setParties(res.data.availableParties);
      if (!selectedLedgerId && res.data.availableParties.length > 0) {
        setSelectedLedgerId(res.data.availableParties[0].ledgerId);
      }
    });
    return () => {
      active = false;
    };
  }, [activeCompany]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load live running statement whenever selectedLedgerId or date range changes
  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPartyStatement(activeCompany, {
      ledgerId: selectedLedgerId || undefined,
      fromDate,
      toDate,
    }).then((res) => {
      if (!active) return;
      if (res.data) {
        setStatement(res.data);
        if (!selectedLedgerId) {
          setSelectedLedgerId(res.data.ledgerId);
        }
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [activeCompany, selectedLedgerId, fromDate, toDate]);

  const handleSelectLedger = (id: string) => {
    setSelectedLedgerId(id);
    setSearchParams({ ledgerId: id });
  };

  const handleExportCsv = () => {
    if (!statement) return;
    exportRowsToCsv(
      `SOA_${statement.partyName.replace(/\s+/g, '_')}_${fromDate}_to_${toDate}.csv`,
      [
        'Date',
        'Voucher #',
        'Particulars',
        'Reference / Settlement',
        'Debit (OMR)',
        'Credit (OMR)',
        'Running Balance (OMR)',
      ],
      statement.lines.map((l) => [
        l.date,
        l.voucherNo,
        l.particulars,
        l.referenceInfo,
        l.debit.toFixed(3),
        l.credit.toFixed(3),
        `${l.runningBalance.toFixed(3)} ${l.runningDrCr}`,
      ])
    );
    setToast(`Exported Statement of Account for ${statement.partyName} to CSV.`);
  };

  return (
    <AppShell activeCategory="reports">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-lg">
          {/* Header & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Party &amp; Ledger Statement (SOA &amp; Ageing)
                </h1>
                <span
                  className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                    loading
                      ? 'bg-light-surface-container text-light-on-surface-variant'
                      : 'bg-success-container text-on-success-container'
                  }`}
                >
                  {loading ? 'Loading...' : 'Cloud Live'}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Live running balance, invoice/receipt references, and 0–90+ day overdue ageing in
                OMR.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-sm no-print">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border text-light-on-surface hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  download
                </span>
                <span className="font-label text-label-md">Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerPrintPdf(
                    `SOA — ${statement?.partyName || activeCompany} (${fromDate} to ${toDate})`
                  )
                }
                className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border text-light-on-surface hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  print
                </span>
                <span className="font-label text-label-md">Print / PDF</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setToast(
                    `Statement of Account for ${
                      statement?.partyName || 'party'
                    } prepared for WhatsApp share.`
                  )
                }
                className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-success-container text-on-success-container border border-hairline-border hover:opacity-90"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  share
                </span>
                <span className="font-label text-label-md">Share SOA</span>
              </button>
              <Link
                to="/receipt-voucher"
                className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  payments
                </span>
                <span className="font-label text-label-md">Record Receipt (F6)</span>
              </Link>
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

          {/* Party & Date Selector */}
          <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] grid grid-cols-1 md:grid-cols-3 gap-gutter-md no-print">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Selected Ledger / Party
              </span>
              <select
                value={selectedLedgerId}
                onChange={(e) => handleSelectLedger(e.target.value)}
                className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md text-light-on-surface"
              >
                {parties.map((p) => (
                  <option key={p.ledgerId} value={p.ledgerId}>
                    {p.name} ({p.groupName}) — OMR {fmtOMR(p.closingAmount)} {p.closingDrCr}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                From Date
              </span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                To Date
              </span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
              />
            </label>
          </section>

          {/* 5-Column Metric Ribbon: Closing Balance + 4 Ageing Buckets (0-30, 31-60, 61-90, 90+) */}
          {statement && (
            <section
              aria-label="Aging and balance summary"
              className="min-h-[54px] bg-light-surface/80 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_2px_10px_rgba(0,0,0,0.03)] grid grid-cols-2 lg:grid-cols-5 divide-x divide-hairline-border overflow-hidden"
            >
              <div className="px-gutter-md py-2 flex flex-col justify-center">
                <span className="font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                  Net Closing Balance
                </span>
                <span className="font-mono text-body-md font-semibold tabular-nums text-light-primary">
                  OMR {fmtOMR(statement.closingAmount)} {statement.closingDrCr}
                </span>
              </div>
              <div className="px-gutter-md py-2 flex flex-col justify-center">
                <span className="font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                  0–30 Days (Current)
                </span>
                <span className="font-mono text-body-md font-semibold tabular-nums text-on-success-container">
                  OMR {fmtOMR(statement.ageing.days0to30)}
                </span>
              </div>
              <div className="px-gutter-md py-2 flex flex-col justify-center">
                <span className="font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                  31–60 Days
                </span>
                <span className="font-mono text-body-md font-semibold tabular-nums text-on-warning-container">
                  OMR {fmtOMR(statement.ageing.days31to60)}
                </span>
              </div>
              <div className="px-gutter-md py-2 flex flex-col justify-center">
                <span className="font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                  61–90 Days
                </span>
                <span className="font-mono text-body-md font-semibold tabular-nums text-light-error">
                  OMR {fmtOMR(statement.ageing.days61to90)}
                </span>
              </div>
              <div className="px-gutter-md py-2 flex flex-col justify-center">
                <span className="font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                  90+ Days (Overdue)
                </span>
                <span className="font-mono text-body-md font-semibold tabular-nums text-light-error">
                  OMR {fmtOMR(statement.ageing.days90Plus)}
                </span>
              </div>
            </section>
          )}

          {/* Running Ledger Statement Table */}
          {statement && (
            <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
              <header className="px-gutter-lg py-gutter-sm bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
                <span className="font-title text-title-sm text-light-on-surface">
                  {statement.partyName} ({statement.groupName})
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  Period: {fromDate} to {toDate}
                </span>
              </header>
              <div className="overflow-x-auto">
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
                        Particulars &amp; Linked References
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Debit (OMR)
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Credit (OMR)
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Running Balance
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    {statement.lines.map((line) => (
                      <tr
                        key={line.id}
                        className={
                          line.id === 'opening-bf'
                            ? 'bg-light-surface-container-low/60'
                            : 'hover:bg-light-surface-container-low'
                        }
                      >
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
                          {line.date}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-primary">
                          {line.voucherId ? (
                            <Link
                              to="/day-book"
                              title="Drill down to Day Book voucher"
                              className="hover:underline"
                            >
                              {line.voucherNo}
                            </Link>
                          ) : (
                            line.voucherNo
                          )}
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <p className="font-body text-body-md text-light-on-surface">
                            {line.particulars}
                          </p>
                          {line.referenceInfo && (
                            <p className="font-mono text-[11px] text-light-primary">
                              Ref: {line.referenceInfo}
                            </p>
                          )}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-on-success-container">
                          {line.debit > 0 ? fmtOMR(line.debit) : '—'}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-error">
                          {line.credit > 0 ? fmtOMR(line.credit) : '—'}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right font-semibold text-light-on-surface">
                          {fmtOMR(line.runningBalance)} {line.runningDrCr}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="sticky bottom-0 bg-light-surface-container-low/95 backdrop-blur-md border-t border-hairline-border font-semibold">
                    <tr>
                      <td
                        colSpan={3}
                        className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant"
                      >
                        Statement Totals (OMR)
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-on-success-container">
                        {fmtOMR(statement.totalPeriodDebit)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-error">
                        {fmtOMR(statement.totalPeriodCredit)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-primary">
                        {fmtOMR(statement.closingAmount)} {statement.closingDrCr}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}
        </div>
      </main>
    </AppShell>
  );
};
