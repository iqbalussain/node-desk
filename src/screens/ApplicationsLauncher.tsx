import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppState } from '../context/AppContext';

type AppCategory =
  | 'all'
  | 'overview'
  | 'sales'
  | 'purchases'
  | 'banking'
  | 'masters'
  | 'reports'
  | 'system';

interface AppTile {
  label: string;
  to: string;
  cat: Exclude<AppCategory, 'all'>;
  keywords: string;
  icon: string;
  gradient: string;
}

const CATEGORIES: Array<{ id: AppCategory; label: string }> = [
  { id: 'all', label: 'All (24)' },
  { id: 'overview', label: 'Overview' },
  { id: 'sales', label: 'Sales' },
  { id: 'purchases', label: 'Purchases' },
  { id: 'banking', label: 'Banking' },
  { id: 'masters', label: 'Masters' },
  { id: 'reports', label: 'Reports' },
  { id: 'system', label: 'System' },
];

const APP_TILES: AppTile[] = [
  { label: 'Dashboard', to: '/', cat: 'overview', keywords: 'dashboard executive gateway overview', icon: 'dashboard', gradient: 'from-sky-500 to-blue-600' },
  { label: 'Quotations', to: '/quotations', cat: 'sales', keywords: 'quotations sales quote', icon: 'request_quote', gradient: 'from-emerald-400 to-teal-600' },
  { label: 'Delivery Notes', to: '/delivery-notes', cat: 'sales', keywords: 'delivery notes do dispatch sales', icon: 'local_shipping', gradient: 'from-teal-400 to-cyan-600' },
  { label: 'Tax Invoices', to: '/document-chain', cat: 'sales', keywords: 'tax invoices f8 sales document chain', icon: 'receipt_long', gradient: 'from-green-500 to-emerald-700' },
  { label: 'Credit Notes', to: '/credit-debit-note', cat: 'sales', keywords: 'credit notes debit returns sales', icon: 'assignment_return', gradient: 'from-rose-400 to-red-600' },
  { label: 'Purchase Bills', to: '/purchase-bill', cat: 'purchases', keywords: 'purchase bills f9 purchases', icon: 'shopping_bag', gradient: 'from-amber-400 to-orange-600' },
  { label: 'Direct Expenses', to: '/purchase-bill#expense', cat: 'purchases', keywords: 'direct expenses purchases', icon: 'payments', gradient: 'from-orange-400 to-red-500' },
  { label: 'Payments', to: '/voucher-entry', cat: 'banking', keywords: 'payments f5 banking voucher', icon: 'outbound', gradient: 'from-indigo-500 to-blue-700' },
  { label: 'Receipts', to: '/receipt-voucher', cat: 'banking', keywords: 'receipts f6 banking collection', icon: 'account_balance_wallet', gradient: 'from-cyan-500 to-blue-600' },
  { label: 'Contra', to: '/voucher-entry#contra', cat: 'banking', keywords: 'contra f4 banking cash transfer', icon: 'swap_horiz', gradient: 'from-violet-500 to-purple-700' },
  { label: 'Journal', to: '/voucher-entry#journal', cat: 'banking', keywords: 'journal f7 banking adjustment', icon: 'menu_book', gradient: 'from-fuchsia-500 to-pink-600' },
  { label: 'Bank Reconciliation', to: '/bank-reconciliation', cat: 'banking', keywords: 'bank reconciliation brs banking', icon: 'account_balance', gradient: 'from-blue-500 to-indigo-700' },
  { label: 'Customers', to: '/masters-directory', cat: 'masters', keywords: 'customers directory masters', icon: 'groups', gradient: 'from-purple-500 to-indigo-600' },
  { label: 'Suppliers', to: '/masters-directory#suppliers', cat: 'masters', keywords: 'suppliers vendors directory masters', icon: 'storefront', gradient: 'from-pink-500 to-rose-600' },
  { label: 'Chart of Accounts', to: '/chart-of-accounts', cat: 'masters', keywords: 'chart of accounts coa ledgers groups masters', icon: 'account_tree', gradient: 'from-slate-600 to-slate-800' },
  { label: 'Items & Stock', to: '/items-stock', cat: 'masters', keywords: 'items stock godowns inventory masters', icon: 'inventory_2', gradient: 'from-orange-500 to-amber-600' },
  { label: 'Project Costing', to: '/project-costing', cat: 'reports', keywords: 'project costing profitability cost centres reports', icon: 'engineering', gradient: 'from-emerald-500 to-green-700' },
  { label: 'Day Book', to: '/day-book', cat: 'reports', keywords: 'day book register reports', icon: 'today', gradient: 'from-sky-400 to-indigo-600' },
  { label: 'Voucher Registers', to: '/voucher-registers', cat: 'reports', keywords: 'voucher registers sales purchase receipt reports', icon: 'table_chart', gradient: 'from-blue-600 to-violet-600' },
  { label: 'Party SOA', to: '/ledger-statement', cat: 'reports', keywords: 'party soa ledger statement aging reports', icon: 'fact_check', gradient: 'from-teal-500 to-emerald-700' },
  { label: 'VAT Filing', to: '/vat-reports', cat: 'reports', keywords: 'vat filing oman 5% tax reports', icon: 'percent', gradient: 'from-red-500 to-orange-600' },
  { label: 'Financial Reports', to: '/financial-reports', cat: 'reports', keywords: 'financial reports balance sheet profit loss trial', icon: 'bar_chart', gradient: 'from-rose-500 to-pink-700' },
  { label: 'Features (F11)', to: '/company-features', cat: 'system', keywords: 'features f11 settings theme appearance system', icon: 'tune', gradient: 'from-gray-700 to-gray-900' },
  { label: 'Backup & Sync', to: '/backup-sync', cat: 'system', keywords: 'backup sync cloud migration system', icon: 'cloud_sync', gradient: 'from-cyan-600 to-teal-700' },
];

export const ApplicationsLauncher: React.FC = () => {
  const { activeCompany, activeFY } = useAppState();
  const [activeCat, setActiveCat] = useState<AppCategory>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return APP_TILES.filter((t) => {
      const catMatch = activeCat === 'all' || t.cat === activeCat;
      const qMatch = !q || t.label.toLowerCase().includes(q) || t.keywords.includes(q);
      return catMatch && qMatch;
    });
  }, [activeCat, search]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-100 via-light-background to-emerald-100 text-light-on-surface font-body antialiased relative overflow-x-hidden flex items-center justify-center p-3 md:p-gutter-xl">
      {/* Soft Blurred Pastel Purple & Emerald Ambient Gradient Wallpaper */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-purple-300/45 blur-3xl" />
        <div className="absolute top-1/3 -right-24 w-96 h-96 rounded-full bg-emerald-300/40 blur-3xl" />
        <div className="absolute -bottom-24 left-1/3 w-96 h-96 rounded-full bg-sky-200/40 blur-3xl" />
      </div>

      {/* Centered Frosted Liquid Glass Modal */}
      <main className="relative z-10 w-full max-w-5xl bg-light-surface/75 backdrop-blur-2xl border border-light-surface/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Modal Top Bar */}
        <header className="px-3 md:px-gutter-lg py-3 md:py-gutter-md bg-light-surface/60 border-b border-hairline-border/70 flex flex-wrap items-center justify-between gap-2 md:gap-gutter-md">
          <div className="flex items-center gap-2 md:gap-gutter-md min-w-0">
            <div className="flex items-center gap-2">
              <img
                src="./logo.png"
                alt="Node Desk ERP"
                className="w-8 h-8 rounded-lg object-contain bg-white/90 border border-hairline-border/80 shadow-sm p-0.5 shrink-0"
              />
              <h1
                data-design-text-token="title-sm"
                className="font-title text-title-sm font-semibold text-light-on-surface"
              >
                Node Desk ERP — Applications
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 md:gap-gutter-sm w-full sm:w-auto min-w-0">
            <div className="relative flex items-center flex-1 sm:flex-none min-w-0">
              <span
                className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute left-3 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search 24 modules..."
                aria-label="Search applications"
                className="w-full sm:w-64 pl-9 pr-3 py-1.5 rounded-full bg-light-surface/85 border border-hairline-border text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:ring-2 focus:ring-apple-blue"
              />
            </div>
            <Link
              to="/company-features"
              title="Company Features & Theme Settings (F11)"
              aria-label="Theme and Company Settings"
              className="w-8 h-8 shrink-0 rounded-full bg-light-surface/85 border border-hairline-border hover:bg-light-surface flex items-center justify-center text-light-on-surface-variant hover:text-light-primary transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                settings
              </span>
            </Link>
            <Link
              to="/"
              className="px-3 py-1.5 shrink-0 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap"
            >
              Gateway
            </Link>
          </div>
        </header>

        {/* Category Filter Pills */}
        <div className="px-3 md:px-gutter-lg pt-3 md:pt-gutter-md pb-2 md:pb-gutter-sm flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 md:gap-gutter-sm border-b border-hairline-border/50 bg-light-surface/40">
          <div
            role="tablist"
            aria-label="Module categories"
            className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0"
          >
            {CATEGORIES.map((c) => {
              const active = c.id === activeCat;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveCat(c.id)}
                  className={`px-3 py-1.5 sm:py-1 rounded-full font-label text-label-sm whitespace-nowrap shrink-0 transition-all ${
                    active
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'bg-light-surface/80 text-light-on-surface-variant hover:bg-light-surface border border-hairline-border/70'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          <span
            data-design-text-token="label-sm"
            className="font-label text-[11px] sm:text-label-sm text-light-on-surface-variant"
          >
            Showing {filtered.length} of {APP_TILES.length} modules
          </span>
        </div>

        {/* Glossy App Icon Grid (4-col frosted cards on mobile matching Stitch, 6-col desktop) */}
        <section aria-label="ERP Applications Grid" className="p-3 sm:p-6 md:p-gutter-xl">
          <div className="grid grid-cols-4 sm:grid-cols-4 md:grid-cols-6 gap-2 sm:gap-x-5 sm:gap-y-6">
            {filtered.map((tile) => (
              <Link
                key={tile.label}
                to={tile.to}
                className="group flex flex-col items-center gap-1.5 sm:gap-2 text-center active:scale-95 transition-transform rounded-2xl p-2 sm:p-0 bg-white/75 sm:bg-transparent border border-white/90 sm:border-0 shadow-sm sm:shadow-none"
              >
                <span
                  className={`w-10 h-10 sm:w-16 sm:h-16 rounded-xl sm:rounded-2xl bg-gradient-to-br ${tile.gradient} text-white shadow-sm sm:shadow-md ring-1 ring-inset ring-white/40 group-hover:scale-105 group-hover:shadow-lg transition-all duration-200 flex items-center justify-center`}
                >
                  <span className="material-symbols-outlined text-[20px] sm:text-[30px]" aria-hidden="true">
                    {tile.icon}
                  </span>
                </span>
                <span
                  data-design-text-token="label-md"
                  className="font-label text-[10px] sm:text-label-md text-light-on-surface group-hover:text-light-primary leading-tight line-clamp-2"
                >
                  {tile.label}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Modal Footer */}
        <footer className="px-3 md:px-gutter-lg py-2.5 md:py-gutter-sm bg-light-surface/60 border-t border-hairline-border/70 flex flex-wrap items-center justify-between gap-2 md:gap-gutter-sm">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-green inline-block shrink-0" />
            <span
              data-design-text-token="label-sm"
              className="font-label text-[11px] sm:text-label-sm text-light-on-surface-variant truncate"
            >
              {activeCompany} · {activeFY} · Oman 5% VAT
            </span>
          </div>
          <div className="flex items-center gap-gutter-md">
            <Link
              to="/company-launcher"
              className="font-label text-label-sm text-light-primary hover:underline"
            >
              Switch Company (F3)
            </Link>
            <Link
              to="/users-audit"
              className="font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
            >
              Users &amp; Audit
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
};
