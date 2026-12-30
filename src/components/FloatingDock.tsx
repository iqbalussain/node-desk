import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { DockCategory } from '../routes';

interface FloatingDockProps {
  activeCategory: DockCategory;
}

interface DockLink {
  label: string;
  to: string;
  badge?: string;
}

interface DockGroup {
  id: Exclude<DockCategory, 'none'>;
  label: string;
  heading: string;
  icon: string;
  badgeBg: string;
  links: DockLink[];
}

const LEFT_GROUPS: DockGroup[] = [
  {
    id: 'overview',
    label: 'Overview',
    heading: 'OVERVIEW',
    icon: 'apps',
    badgeBg: 'bg-light-primary text-light-on-primary',
    links: [
      { label: 'Company Launcher', to: '/company-launcher', badge: 'F3' },
      { label: 'Executive Gateway Dashboard', to: '/' },
      { label: 'Company Features', to: '/company-features', badge: 'F11' },
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    heading: 'SALES',
    icon: 'receipt_long',
    badgeBg: 'bg-success text-on-success',
    links: [
      { label: 'Quotations', to: '/quotations', badge: 'QT' },
      { label: 'Delivery Notes (DO)', to: '/delivery-notes', badge: 'DO' },
      { label: 'Tax Invoices', to: '/document-chain', badge: 'F8' },
      { label: 'Credit Notes', to: '/credit-debit-note', badge: 'CN' },
      { label: 'Sales Register', to: '/voucher-registers' },
    ],
  },
  {
    id: 'purchases',
    label: 'Purchases',
    heading: 'PURCHASES',
    icon: 'shopping_bag',
    badgeBg: 'bg-warning text-on-warning',
    links: [
      { label: 'Purchase Bills', to: '/purchase-bill', badge: 'F9' },
      { label: 'Direct Expenses', to: '/purchase-bill#expense' },
      { label: 'Debit Notes', to: '/credit-debit-note#debit', badge: 'DN' },
      { label: 'Purchase Register', to: '/voucher-registers#purchase' },
    ],
  },
  {
    id: 'banking',
    label: 'Banking',
    heading: 'BANKING & CASH',
    icon: 'account_balance_wallet',
    badgeBg: 'bg-light-secondary text-light-on-secondary',
    links: [
      { label: 'Payments', to: '/voucher-entry', badge: 'F5' },
      { label: 'Receipts', to: '/receipt-voucher', badge: 'F6' },
      { label: 'Contra', to: '/voucher-entry#contra', badge: 'F4' },
      { label: 'Journal', to: '/voucher-entry#journal', badge: 'F7' },
      { label: 'Bank Reconciliation (BRS)', to: '/bank-reconciliation' },
      { label: 'Receipt & Payment Registers', to: '/voucher-registers#receipt' },
    ],
  },
];

const RIGHT_GROUPS: DockGroup[] = [
  {
    id: 'masters',
    label: 'Masters',
    heading: 'MASTERS',
    icon: 'folder_shared',
    badgeBg: 'bg-light-tertiary text-light-on-tertiary',
    links: [
      { label: 'Customers & Suppliers', to: '/masters-directory' },
      { label: 'Chart of Accounts', to: '/chart-of-accounts' },
      { label: 'Items, Stock & Godowns', to: '/items-stock' },
      { label: 'Create Item & Service', to: '/item-master', badge: 'Alt+C' },
      { label: 'Projects & Cost Centres', to: '/project-costing' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    heading: 'REPORTS',
    icon: 'bar_chart',
    badgeBg: 'bg-light-error text-light-on-error',
    links: [
      { label: 'Day Book', to: '/day-book' },
      { label: 'Voucher Registers', to: '/voucher-registers' },
      { label: 'Party Statements (SOA)', to: '/ledger-statement' },
      { label: 'Financial Reports', to: '/financial-reports' },
      { label: 'Oman 5% VAT Filing', to: '/vat-reports' },
      { label: 'Project Costing', to: '/project-costing' },
    ],
  },
  {
    id: 'system',
    label: 'System',
    heading: 'SYSTEM',
    icon: 'tune',
    badgeBg: 'bg-light-inverse-surface text-light-inverse-on-surface',
    links: [
      { label: 'Company Features', to: '/company-features', badge: 'F11' },
      { label: 'Users, Roles & Audit Log', to: '/users-audit' },
      { label: 'Backup, Cloud Sync & Migration', to: '/backup-sync' },
    ],
  },
];

export const FloatingDock: React.FC<FloatingDockProps> = ({ activeCategory }) => {
  const { pathname } = useLocation();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const cancelClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      setOpenMenu(null);
      closeTimerRef.current = null;
    }, 180);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openMenu) {
        e.preventDefault();
        setOpenMenu(null);
      }
    };
    document.addEventListener('click', handleClickOutside);
    window.addEventListener('keydown', handleEsc, true);
    return () => {
      document.removeEventListener('click', handleClickOutside);
      window.removeEventListener('keydown', handleEsc, true);
      cancelClose();
    };
  }, [openMenu]);

  const renderGroup = (group: DockGroup) => {
    const isActive = activeCategory === group.id;
    const isOpen = openMenu === group.id;
    return (
      <div
        key={group.id}
        className="relative"
        data-dock-menu={isOpen ? 'open' : undefined}
        onMouseEnter={() => {
          cancelClose();
          setOpenMenu(group.id);
        }}
        onMouseLeave={scheduleClose}
      >
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={(e) => {
            e.stopPropagation();
            cancelClose();
            setOpenMenu(isOpen ? null : group.id);
          }}
          className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded transition-all duration-200 ${
            isActive
              ? 'bg-light-primary-container ring-1 ring-apple-blue/30'
              : 'hover:bg-light-surface-container-low'
          }`}
        >
          <span
            className={`w-9 h-9 rounded-xl ring-1 ring-inset ring-white/40 ${group.badgeBg} shadow-sm flex items-center justify-center`}
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              {group.icon}
            </span>
          </span>
          <span
            data-design-text-token="label-sm"
            className={`font-label text-label-sm ${
              isActive ? 'text-light-on-primary-container' : 'text-light-on-surface-variant'
            }`}
          >
            {group.label}
          </span>
          {isActive && <span className="w-1.5 h-1.5 rounded-full bg-apple-blue inline-block" />}
        </button>

        {isOpen && (
          <div
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            className="absolute bottom-full left-1/2 -translate-x-1/2 pb-3 z-50"
          >
            <div className="w-64 bg-light-surface/95 backdrop-blur-xl border border-hairline-border rounded-md shadow-xl p-gutter-sm flex flex-col gap-0.5">
              <p
                data-design-text-token="label-sm"
                className="font-label text-label-sm text-light-on-surface-variant px-2 py-1"
              >
                {group.heading}
              </p>
              {group.links.map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  onClick={() => setOpenMenu(null)}
                  className="flex items-center justify-between px-2 py-1.5 rounded-sm hover:bg-light-surface-container-low text-light-on-surface transition-colors"
                >
                  <span className="font-label text-label-md">{item.label}</span>
                  {item.badge && (
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">
                      {item.badge}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const isMobileVouchers =
    pathname === '/day-book' ||
    pathname === '/voucher-registers' ||
    pathname === '/voucher-entry' ||
    pathname === '/receipt-voucher' ||
    pathname === '/purchase-bill' ||
    pathname === '/credit-debit-note';

  const mobileItemClass = (isActive: boolean) =>
    `flex-1 min-h-[46px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-all active:scale-95 ${
      isActive ? 'bg-emerald-100/90 text-emerald-900 font-semibold shadow-sm' : 'text-light-on-surface-variant hover:text-light-on-surface'
    }`;

  return (
    <>
      {/* Desktop macOS Floating Dock (>= 1024px) */}
      <nav
        ref={navRef}
        aria-label="macOS Floating Dock"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 bg-light-surface/75 backdrop-blur-2xl border border-light-surface/80 rounded-2xl shadow-xl px-gutter-md py-1.5 hidden lg:flex items-center gap-gutter-sm max-w-[96vw] overflow-visible"
      >
        {LEFT_GROUPS.map(renderGroup)}

        {/* Center Logo App Launcher (Icon Only, Elevated) */}
        <Link
          to="/apps"
          title="Node Desk ERP — Applications Launcher"
          aria-label="Open Applications Launcher"
          className="relative -translate-y-1.5 mx-1 group flex items-center justify-center w-12 h-12 rounded-2xl bg-light-surface/95 backdrop-blur-xl border border-purple-300/70 ring-2 ring-purple-400/30 shadow-lg hover:scale-110 hover:ring-purple-500/60 transition-all duration-200 shrink-0"
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl bg-gradient-to-br from-purple-400/20 via-transparent to-orange-400/20 pointer-events-none"
          />
          <img
            src="./logo.png"
            alt="Node Desk ERP"
            className="w-8 h-8 object-contain relative z-10"
          />
        </Link>

        {RIGHT_GROUPS.map(renderGroup)}

        <Link
          to="/company-features"
          title="Theme & Company Features (F11)"
          className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded hover:bg-light-surface-container-low transition-all duration-200"
        >
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500 to-indigo-600 text-white shadow-sm ring-1 ring-inset ring-white/40 flex items-center justify-center">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              palette
            </span>
          </span>
          <span
            data-design-text-token="label-sm"
            className="font-label text-label-sm text-light-on-surface-variant"
          >
            Themes
          </span>
        </Link>
      </nav>

      {/* Mobile & Tablet Thumb-Friendly Bottom Dock (< 1024px) — Stitch Layout */}
      <nav
        aria-label="Mobile Navigation Dock"
        className="fixed bottom-[max(0.65rem,env(safe-area-inset-bottom))] left-3 right-3 max-w-[440px] mx-auto z-40 bg-white/85 backdrop-blur-2xl border border-white/90 rounded-2xl shadow-[0_8px_32px_rgba(15,23,42,0.12)] px-2 py-1.5 flex lg:hidden items-center justify-around gap-1 no-print"
      >
        <Link to="/" className={mobileItemClass(pathname === '/' || activeCategory === 'overview')}>
          <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
            home
          </span>
          <span className="font-label text-[10px] font-medium leading-none">Home</span>
        </Link>
        <Link to="/day-book" className={mobileItemClass(isMobileVouchers || activeCategory === 'banking')}>
          <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
            receipt_long
          </span>
          <span className="font-label text-[10px] font-medium leading-none">Vouchers</span>
        </Link>
        <Link
          to="/masters-directory"
          className={mobileItemClass(pathname === '/masters-directory')}
        >
          <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
            groups
          </span>
          <span className="font-label text-[10px] font-medium leading-none">Parties</span>
        </Link>
        <Link
          to="/apps"
          title="Applications Launcher"
          aria-label="Open Applications Launcher"
          className="relative flex items-center justify-center w-11 h-11 rounded-2xl bg-white border border-purple-300/70 ring-2 ring-purple-400/25 shadow-md shrink-0 active:scale-95 transition-transform"
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl bg-gradient-to-br from-purple-400/20 via-transparent to-orange-400/20 pointer-events-none"
          />
          <img
            src="./logo.png"
            alt="Node Desk ERP"
            className="w-7 h-7 object-contain relative z-10"
          />
        </Link>
        <Link
          to="/voucher-entry"
          aria-label="New Voucher"
          title="New Voucher"
          className="w-10 h-10 rounded-full bg-white/95 border border-hairline-border/80 shadow-sm flex items-center justify-center text-emerald-700 shrink-0 active:scale-95 transition-transform"
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            add
          </span>
        </Link>
      </nav>
    </>
  );
};
