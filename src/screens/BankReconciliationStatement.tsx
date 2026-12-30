import React, { useMemo, useState } from 'react';
import { AppShell } from '../components/AppShell';

interface BrsEntry {
  id: string;
  date: string;
  party: string;
  type: 'Receipt (F6)' | 'Payment (F5)' | 'Contra (F4)';
  voucherNo: string;
  debit: number | null;
  credit: number | null;
  clearingDate: string;
  autoMatchDate?: string;
}

const INITIAL_ENTRIES: BrsEntry[] = [
  {
    id: '1',
    date: '2026-12-05',
    party: 'Oman Infrastructure Co. LLC',
    type: 'Receipt (F6)',
    voucherNo: 'RCT-2026-0412',
    debit: 12500,
    credit: null,
    clearingDate: '2026-12-06',
  },
  {
    id: '2',
    date: '2026-12-10',
    party: 'Gulf Steel & Cement LLC',
    type: 'Payment (F5)',
    voucherNo: 'PMT-2026-0198',
    debit: null,
    credit: 3200,
    clearingDate: '2026-12-11',
  },
  {
    id: '3',
    date: '2026-12-15',
    party: 'Muscat Ready-Mix Concrete',
    type: 'Payment (F5)',
    voucherNo: 'PMT-2026-0204',
    debit: null,
    credit: 950,
    clearingDate: '',
    autoMatchDate: '2026-12-17',
  },
  {
    id: '4',
    date: '2026-12-17',
    party: 'Al Bawadi Plant Hire',
    type: 'Payment (F5)',
    voucherNo: 'PMT-2026-0209',
    debit: null,
    credit: 500,
    clearingDate: '',
    autoMatchDate: '2026-12-18',
  },
  {
    id: '5',
    date: '2026-12-18',
    party: 'Cash Deposit (Petty Cash Contra)',
    type: 'Contra (F4)',
    voucherNo: 'CNT-2026-0041',
    debit: 4800,
    credit: null,
    clearingDate: '2026-12-18',
  },
];

const BOOKS_BALANCE = 84620.5;

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const BankReconciliationStatement: React.FC = () => {
  const [entries, setEntries] = useState<BrsEntry[]>(INITIAL_ENTRIES);
  const [toast, setToast] = useState<string | null>(null);

  const stats = useMemo(() => {
    let unreflected = 0;
    let pendingCount = 0;
    entries.forEach((e) => {
      if (!e.clearingDate) {
        unreflected += e.debit ?? e.credit ?? 0;
        pendingCount += 1;
      }
    });
    const bankClosing = BOOKS_BALANCE + unreflected;
    const bookPct = bankClosing > 0 ? (BOOKS_BALANCE / bankClosing) * 100 : 100;
    return { unreflected, pendingCount, bankClosing, bookPct, unreflectedPct: 100 - bookPct };
  }, [entries]);

  const handleAutoMatch = () => {
    setEntries((prev) =>
      prev.map((e) =>
        !e.clearingDate && e.autoMatchDate ? { ...e, clearingDate: e.autoMatchDate } : e
      )
    );
    setToast('Auto-Matched 2 pending entries from Bank Muscat statement.');
  };

  const badgeClass = (type: BrsEntry['type']) => {
    if (type === 'Receipt (F6)') return 'bg-success-container text-on-success-container';
    if (type === 'Payment (F5)')
      return 'bg-light-primary-container text-light-on-primary-container';
    return 'bg-light-surface-container text-light-on-surface-variant';
  };

  return (
    <AppShell activeCategory="banking">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-lg">
          {/* Page Header & Controls */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div>
              <h1
                data-design-text-token="headline-lg"
                className="font-headline text-headline-lg text-light-on-surface"
              >
                Bank Reconciliation Statement (BRS)
              </h1>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Match company bank ledger entries against bank statement clearing dates in OMR.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() =>
                  setToast('Bank Muscat CSV statement (Dec 01–19) loaded for matching.')
                }
                className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border text-light-on-surface hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  upload_file
                </span>
                <span className="font-label text-label-md">
                  Import Bank Statement (CSV / Excel)
                </span>
              </button>
              <button
                type="button"
                onClick={handleAutoMatch}
                className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  auto_fix_high
                </span>
                <span className="font-label text-label-md">Auto-Match</span>
              </button>
            </div>
          </div>

          {toast && (
            <div className="px-gutter-lg py-gutter-sm rounded bg-success-container border border-hairline-border flex items-center justify-between">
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

          {/* Selectors Bar */}
          <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-end">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Bank Account Ledger
              </span>
              <select className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md text-light-on-surface">
                <option>Bank Muscat — Current A/C (0314-992104-001)</option>
                <option>Oman Arab Bank — Project Escrow (1104-882019-002)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Reconciliation Period
              </span>
              <select className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md text-light-on-surface">
                <option>01 Dec 2026 – 19 Dec 2026 (Current Month)</option>
                <option>01 Nov 2026 – 30 Nov 2026 (Closed)</option>
              </select>
            </label>
            <div className="flex items-center justify-between px-gutter-md py-1.5 rounded bg-light-surface-container-low border border-hairline-border">
              <span className="font-label text-label-sm text-light-on-surface-variant">Status</span>
              <span
                className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                  stats.pendingCount === 0
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-warning-container text-on-warning-container'
                }`}
              >
                {stats.pendingCount === 0
                  ? 'Reconciled · 0.000 Difference'
                  : `Difference: OMR ${fmtOMR(stats.unreflected)}`}
              </span>
            </div>
          </section>

          {/* Proportional Ratio Bar */}
          <section
            aria-label="Bank reconciliation ratio"
            className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md px-gutter-lg py-gutter-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant">
                  Reconciled vs. Unreflected Ratio
                </span>
                <span
                  className={`font-label text-label-sm px-2 py-0.5 rounded-full ${
                    stats.pendingCount === 0
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-warning-container text-on-warning-container'
                  }`}
                >
                  {stats.pendingCount === 0 ? 'Reconciled' : 'Pending'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Bank Statement Closing:
                </span>
                <span className="font-mono text-body-md font-semibold tabular-nums text-light-primary">
                  OMR {fmtOMR(stats.bankClosing)}
                </span>
              </div>
            </div>
            <div className="w-full h-2.5 rounded-full bg-light-surface-container-low overflow-hidden flex">
              <div
                className="bg-emerald-green h-full transition-all duration-300"
                style={{ width: `${stats.bookPct.toFixed(1)}%` }}
              />
              <div
                className="bg-warm-amber h-full transition-all duration-300"
                style={{ width: `${stats.unreflectedPct.toFixed(1)}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-green" />
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Company Books (Dr):
                </span>
                <span className="font-mono text-mono-sm font-semibold tabular-nums text-light-on-surface">
                  OMR {fmtOMR(BOOKS_BALANCE)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {stats.pendingCount === 0
                    ? 'All entries cleared in bank'
                    : `${stats.pendingCount} uncleared cheque(s) / transfer(s):`}
                </span>
                <span className="font-mono text-mono-sm font-semibold tabular-nums text-on-warning-container">
                  OMR {fmtOMR(stats.unreflected)}
                </span>
                <span className="w-2 h-2 rounded-full bg-warm-amber" />
              </div>
            </div>
          </section>

          {/* Reconciliation Table */}
          <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
            <div className="px-gutter-lg py-gutter-md border-b border-hairline-border flex items-center justify-between">
              <h2 className="font-title text-title-sm text-light-on-surface">
                Bank Ledger Entries &amp; Clearing Dates
              </h2>
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Edit Bank Clearing Date inline to reconcile
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-hairline-border">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      Voucher Date
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      Particulars / Party
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      Type
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      Voucher #
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Debit (OMR)
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Credit (OMR)
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      Bank Clearing Date
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {entries.map((row) => (
                    <tr key={row.id}>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
                        {row.date}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-title text-title-sm text-light-on-surface">
                        {row.party}
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        <span
                          className={`font-label text-label-sm px-2 py-0.5 rounded-full ${badgeClass(
                            row.type
                          )}`}
                        >
                          {row.type}
                        </span>
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm">
                        {row.voucherNo}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-on-success-container">
                        {row.debit ? fmtOMR(row.debit) : '—'}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-error">
                        {row.credit ? fmtOMR(row.credit) : '—'}
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        <input
                          type="date"
                          value={row.clearingDate}
                          onChange={(e) =>
                            setEntries((prev) =>
                              prev.map((x) =>
                                x.id === row.id ? { ...x, clearingDate: e.target.value } : x
                              )
                            )
                          }
                          className={`rounded border px-2 py-1 font-mono text-mono-sm text-light-on-surface ${
                            row.clearingDate
                              ? 'border-hairline-border bg-light-surface'
                              : 'border-warm-amber bg-warning-container/30'
                          }`}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="sticky bottom-0 bg-light-surface-container-low/95 backdrop-blur-md border-t border-hairline-border font-semibold">
                  <tr>
                    <td
                      colSpan={4}
                      className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant"
                    >
                      Period Totals (5 Entries)
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-on-success-container">
                      17,300.000
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-error">
                      4,650.000
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
                      OMR
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </div>
      </main>
    </AppShell>
  );
};
