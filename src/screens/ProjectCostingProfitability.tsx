import React, { useMemo, useState } from 'react';
import { AppShell } from '../components/AppShell';

interface ProjectRow {
  name: string;
  quoted: string;
  invoiced: string;
  expenses: string;
  netProfit: string;
  margin: string;
  mat: string;
  lab: string;
  ovh: string;
  invoices: Array<{ id: string; amount: string }>;
}

const PROJECTS: ProjectRow[] = [
  {
    name: 'Al Mouj Marina Villa #14',
    quoted: '95,000.000',
    invoiced: '74,500.000',
    expenses: '56,050.000',
    netProfit: '18,450.000',
    margin: '24.8%',
    mat: '34,200.000',
    lab: '15,450.000',
    ovh: '6,400.000',
    invoices: [
      { id: 'INV-2026-0142', amount: 'OMR 38,500.000' },
      { id: 'INV-2026-0118', amount: 'OMR 36,000.000' },
    ],
  },
  {
    name: 'Sohar Port Warehouse Phase II',
    quoted: '120,000.000',
    invoiced: '92,100.000',
    expenses: '73,680.000',
    netProfit: '18,420.000',
    margin: '20.0%',
    mat: '46,800.000',
    lab: '19,200.000',
    ovh: '7,680.000',
    invoices: [
      { id: 'INV-2026-0136', amount: 'OMR 52,100.000' },
      { id: 'INV-2026-0109', amount: 'OMR 40,000.000' },
    ],
  },
  {
    name: 'Qurum Commercial Annex',
    quoted: '53,400.000',
    invoiced: '28,900.000',
    expenses: '23,154.200',
    netProfit: '5,745.800',
    margin: '19.9%',
    mat: '13,900.000',
    lab: '6,400.000',
    ovh: '2,854.200',
    invoices: [{ id: 'INV-2026-0128', amount: 'OMR 28,900.000' }],
  },
];

export const ProjectCostingProfitability: React.FC = () => {
  const [filterSite, setFilterSite] = useState('all');
  const [selected, setSelected] = useState<ProjectRow>(PROJECTS[0]);
  const [drawerOpen, setDrawerOpen] = useState(true);

  const visibleProjects = useMemo(
    () => (filterSite === 'all' ? PROJECTS : PROJECTS.filter((p) => p.name === filterSite)),
    [filterSite]
  );

  return (
    <AppShell activeCategory="reports">
      <div className="flex flex-1 min-w-0 relative">
        <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
          <div className="flex flex-col gap-gutter-lg">
            {/* Header & Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div>
                <h1
                  data-design-text-token="headline-lg"
                  className="font-headline text-headline-lg text-light-on-surface"
                >
                  Project-Wise Costing &amp; Profitability
                </h1>
                <p
                  data-design-text-token="body-md"
                  className="font-body text-body-md text-light-on-surface-variant"
                >
                  Ex-VAT revenue, material, labour, and overhead tracking across active construction
                  sites. Click any row to inspect breakdown.
                </p>
              </div>

              <div className="flex items-center gap-gutter-sm">
                <select
                  aria-label="Filter by project"
                  value={filterSite}
                  onChange={(e) => setFilterSite(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-1 text-body-md"
                >
                  <option value="all">All Active Sites (3)</option>
                  {PROJECTS.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Date range"
                  className="rounded border border-hairline-border bg-light-surface px-3 py-1 text-body-md"
                >
                  <option>FY 2026-27 (YTD)</option>
                  <option>Q4 2026 (Oct – Dec)</option>
                </select>
              </div>
            </div>

            {/* Slim Inline Metric Ribbon */}
            <section
              aria-label="Project costing summary metrics"
              className="min-h-[48px] bg-light-surface/80 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_2px_10px_rgba(0,0,0,0.03)] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-hairline-border overflow-hidden"
            >
              <div className="px-gutter-md py-1.5 flex flex-col justify-center">
                <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                  Total Quoted Value
                </span>
                <span className="font-mono text-body-md font-semibold tabular-nums text-light-on-surface">
                  OMR 268,400.000
                </span>
              </div>
              <div className="px-gutter-md py-1.5 flex flex-col justify-center">
                <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                  Invoiced (ex-VAT)
                </span>
                <span className="font-mono text-body-md font-semibold tabular-nums text-light-on-surface">
                  OMR 195,500.000
                </span>
              </div>
              <div className="px-gutter-md py-1.5 flex flex-col justify-center">
                <span className="font-label text-[12px] uppercase tracking-wider text-light-on-surface-variant leading-tight">
                  Net Project Profit
                </span>
                <span className="font-mono text-body-md font-semibold tabular-nums text-on-success-container">
                  OMR 42,615.800 (21.8%)
                </span>
              </div>
            </section>

            {/* Detailed Project Table */}
            <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
              {/* Mobile Stacked Cards (< 768px) — Stitch Frosted Glass */}
              <div className="md:hidden p-2.5 flex flex-col gap-2 bg-light-surface-container-low/40">
                {visibleProjects.map((proj) => (
                  <button
                    key={proj.name}
                    type="button"
                    onClick={() => {
                      setSelected(proj);
                      setDrawerOpen(true);
                    }}
                    className="w-full text-left p-3.5 bg-white/85 backdrop-blur-xl border border-white/90 rounded-2xl shadow-sm active:scale-[0.99] transition-transform flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-title text-title-sm text-light-on-surface">
                        {proj.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-[11px] shrink-0">
                        {proj.margin}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-hairline-border/50 text-[12px]">
                      <div>
                        <p className="font-label text-[10px] uppercase text-light-on-surface-variant">
                          Invoiced (ex-VAT)
                        </p>
                        <p className="font-mono tabular-nums text-light-on-surface">
                          OMR {proj.invoiced}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-label text-[10px] uppercase text-light-on-surface-variant">
                          Expenses (ex-VAT)
                        </p>
                        <p className="font-mono tabular-nums text-light-on-surface-variant">
                          OMR {proj.expenses}
                        </p>
                      </div>
                      <div>
                        <p className="font-label text-[10px] uppercase text-light-on-surface-variant">
                          Quoted Value
                        </p>
                        <p className="font-mono tabular-nums text-light-on-surface-variant">
                          OMR {proj.quoted}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-label text-[10px] uppercase text-light-on-surface-variant">
                          Net Profit
                        </p>
                        <p className="font-mono tabular-nums font-semibold text-on-success-container">
                          OMR {proj.netProfit}
                        </p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Desktop Table (>= 768px) */}
              <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-hairline-border">
                  <tr>
                    <th className="px-gutter-lg py-gutter-sm text-label-md font-label text-light-on-surface-variant">
                      Project Name
                    </th>
                    <th className="px-gutter-lg py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                      Quoted Value
                    </th>
                    <th className="px-gutter-lg py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                      Invoiced (ex-VAT)
                    </th>
                    <th className="px-gutter-lg py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                      Expenses (ex-VAT)
                    </th>
                    <th className="px-gutter-lg py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                      Net Profit (OMR)
                    </th>
                    <th className="px-gutter-lg py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                      Margin %
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {visibleProjects.map((proj) => {
                    const active = selected.name === proj.name && drawerOpen;
                    return (
                      <tr
                        key={proj.name}
                        onClick={() => {
                          setSelected(proj);
                          setDrawerOpen(true);
                        }}
                        className={`cursor-pointer transition-colors duration-state-change ${
                          active
                            ? 'bg-light-primary-container/30 hover:bg-light-primary-container/50'
                            : 'hover:bg-light-surface-container-low'
                        }`}
                      >
                        <td className="px-gutter-lg py-gutter-md font-medium text-light-on-surface">
                          {proj.name}
                        </td>
                        <td className="px-gutter-lg py-gutter-md text-right tabular-nums font-mono text-mono-sm">
                          {proj.quoted}
                        </td>
                        <td className="px-gutter-lg py-gutter-md text-right tabular-nums font-mono text-mono-sm">
                          {proj.invoiced}
                        </td>
                        <td className="px-gutter-lg py-gutter-md text-right tabular-nums font-mono text-mono-sm">
                          {proj.expenses}
                        </td>
                        <td className="px-gutter-lg py-gutter-md text-right text-on-success-container font-medium tabular-nums font-mono text-mono-sm">
                          {proj.netProfit}
                        </td>
                        <td className="px-gutter-lg py-gutter-md text-right tabular-nums">
                          <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-label-sm">
                            {proj.margin}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="sticky bottom-0 bg-light-surface-container-low/95 backdrop-blur-md border-t border-hairline-border font-semibold">
                  <tr>
                    <td className="px-gutter-lg py-gutter-sm font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                      Total ({visibleProjects.length} Active Projects)
                    </td>
                    <td className="px-gutter-lg py-gutter-sm text-right font-mono text-mono-sm tabular-nums text-light-on-surface">
                      268,400.000
                    </td>
                    <td className="px-gutter-lg py-gutter-sm text-right font-mono text-mono-sm tabular-nums text-light-on-surface">
                      195,500.000
                    </td>
                    <td className="px-gutter-lg py-gutter-sm text-right font-mono text-mono-sm tabular-nums text-light-on-surface-variant">
                      152,884.200
                    </td>
                    <td className="px-gutter-lg py-gutter-sm text-right font-mono text-mono-sm tabular-nums text-on-success-container">
                      42,615.800
                    </td>
                    <td className="px-gutter-lg py-gutter-sm text-right font-mono text-mono-sm tabular-nums text-on-success-container">
                      21.8%
                    </td>
                  </tr>
                </tfoot>
              </table>
              </div>
            </article>
          </div>
        </main>

        {/* Side Breakdown Drawer */}
        {drawerOpen && (
          <aside
            aria-label="Project cost breakdown"
            className="w-80 shrink-0 bg-light-surface border-l border-hairline-border p-gutter-lg pb-28 hidden xl:flex flex-col gap-gutter-lg"
          >
            <div className="flex items-start justify-between gap-2 pb-gutter-md border-b border-hairline-border">
              <div>
                <p className="font-label text-label-sm text-light-primary">
                  Cost Breakdown Drawer
                </p>
                <h2 className="font-title text-title-sm text-light-on-surface">{selected.name}</h2>
              </div>
              <button
                type="button"
                aria-label="Close breakdown drawer"
                onClick={() => setDrawerOpen(false)}
                className="p-1 rounded hover:bg-light-surface-container-low text-light-on-surface-variant"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              <p className="font-label text-label-md text-light-on-surface-variant">
                Expenses (ex-VAT)
              </p>
              <div className="bg-light-surface-container-low rounded p-gutter-md flex flex-col gap-2 border border-hairline-border">
                <div className="flex justify-between text-body-md">
                  <span>Materials</span>
                  <span className="tabular-nums font-medium">OMR {selected.mat}</span>
                </div>
                <div className="flex justify-between text-body-md">
                  <span>Site Labour</span>
                  <span className="tabular-nums font-medium">OMR {selected.lab}</span>
                </div>
                <div className="flex justify-between text-body-md">
                  <span>Overhead</span>
                  <span className="tabular-nums font-medium">OMR {selected.ovh}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              <p className="font-label text-label-md text-light-on-surface-variant">
                Posted Tax Invoices
              </p>
              <div className="divide-y divide-hairline-border border border-hairline-border rounded">
                {selected.invoices.map((inv) => (
                  <div key={inv.id} className="p-2.5 flex justify-between text-body-sm">
                    <span className="font-mono">{inv.id}</span>
                    <span className="tabular-nums">{inv.amount}</span>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        )}
      </div>
    </AppShell>
  );
};
