import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { useAppState } from '../context/AppContext';
import {
  fetchLedgers,
  inferNatureFromGroup,
  saveLedger,
  type LedgerRecord,
} from '../services/mastersService';

type CoaCategory = 'all' | 'assets' | 'liabilities' | 'income' | 'expenses';

interface LedgerNode {
  id: string;
  cat: Exclude<CoaCategory, 'all'>;
  treeLabel: string;
  name: string;
  parent: string;
  bal: string;
  drcr: 'Dr' | 'Cr';
  billWise: boolean;
  tax: '0' | '5';
}

const INITIAL_LEDGERS: LedgerNode[] = [
  {
    id: '1',
    cat: 'assets',
    treeLabel: 'Bank Accounts → Bank Muscat Current',
    name: 'Bank Muscat — Current A/C',
    parent: 'Bank Accounts',
    bal: '112,480.500',
    drcr: 'Dr',
    billWise: false,
    tax: '0',
  },
  {
    id: '2',
    cat: 'assets',
    treeLabel: 'Cash-in-Hand → Petty Cash HQ',
    name: 'Petty Cash — Muscat HQ',
    parent: 'Cash-in-Hand',
    bal: '36,440.000',
    drcr: 'Dr',
    billWise: false,
    tax: '0',
  },
  {
    id: '3',
    cat: 'assets',
    treeLabel: 'Sundry Debtors → Oman Infrastructure',
    name: 'Oman Infrastructure Co. LLC',
    parent: 'Sundry Debtors',
    bal: '14,250.000',
    drcr: 'Dr',
    billWise: true,
    tax: '5',
  },
  {
    id: '4',
    cat: 'liabilities',
    treeLabel: 'Sundry Creditors → Gulf Steel & Cement',
    name: 'Gulf Steel & Cement LLC',
    parent: 'Sundry Creditors',
    bal: '9,420.000',
    drcr: 'Cr',
    billWise: true,
    tax: '5',
  },
  {
    id: '5',
    cat: 'liabilities',
    treeLabel: 'Duties & Taxes → Oman VAT Output 5%',
    name: 'Oman VAT Output (5%)',
    parent: 'Duties & Taxes',
    bal: '3,842.150',
    drcr: 'Cr',
    billWise: false,
    tax: '5',
  },
  {
    id: '6',
    cat: 'income',
    treeLabel: 'Sales Accounts → Contract Revenue',
    name: 'Construction Contract Sales',
    parent: 'Sales Accounts',
    bal: '195,500.000',
    drcr: 'Cr',
    billWise: false,
    tax: '5',
  },
  {
    id: '7',
    cat: 'expenses',
    treeLabel: 'Direct Expenses → Site Materials',
    name: 'Site Materials & Subcontracting',
    parent: 'Direct Expenses',
    bal: '124,180.000',
    drcr: 'Dr',
    billWise: false,
    tax: '5',
  },
  {
    id: '8',
    cat: 'expenses',
    treeLabel: 'Indirect Expenses → Staff Salaries',
    name: 'Staff Salaries & Accommodation',
    parent: 'Indirect Expenses',
    bal: '28,704.200',
    drcr: 'Dr',
    billWise: false,
    tax: '0',
  },
];

const GROUPS: Array<{
  cat: Exclude<CoaCategory, 'all'>;
  title: string;
  total: string;
  tone: string;
}> = [
  { cat: 'assets', title: 'Assets (Current & Fixed)', total: '213,230.500 Dr', tone: 'text-on-success-container' },
  { cat: 'liabilities', title: 'Liabilities & Duties', total: '32,582.400 Cr', tone: 'text-light-error' },
  { cat: 'income', title: 'Income & Revenue', total: '195,500.000 Cr', tone: 'text-light-error' },
  { cat: 'expenses', title: 'Direct & Indirect Expenses', total: '152,884.200 Dr', tone: 'text-on-success-container' },
];

export const ChartOfAccountsTree: React.FC = () => {
  const { activeCompany } = useAppState();
  const [ledgers, setLedgers] = useState<LedgerNode[]>(INITIAL_LEDGERS);
  const [catFilter, setCatFilter] = useState<CoaCategory>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(INITIAL_LEDGERS[0].id);
  const [toast, setToast] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [dataSource, setDataSource] = useState<'supabase' | 'local'>('local');
  const [syncHint, setSyncHint] = useState<string | null>(null);

  const activeLedger = useMemo(
    () => ledgers.find((l) => l.id === selectedId) || ledgers[0],
    [ledgers, selectedId]
  );

  const [formName, setFormName] = useState(activeLedger.name);
  const [formParent, setFormParent] = useState(activeLedger.parent);
  const [formBal, setFormBal] = useState(activeLedger.bal);
  const [formDrCr, setFormDrCr] = useState<'Dr' | 'Cr'>(activeLedger.drcr);
  const [formTax, setFormTax] = useState<'0' | '5'>(activeLedger.tax);
  const [formBill, setFormBill] = useState(activeLedger.billWise);

  const mapRecordToNode = (rec: LedgerRecord): LedgerNode => ({
    id: rec.id,
    cat: rec.nature,
    treeLabel: `${rec.group_name} → ${rec.name}`,
    name: rec.name,
    parent: rec.group_name,
    bal: Number(rec.opening_balance).toLocaleString('en-US', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    }),
    drcr: rec.opening_drcr,
    billWise: rec.bill_wise_enabled,
    tax: rec.default_tax_rate >= 5 ? '5' : '0',
  });

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetchLedgers(activeCompany);
      if (!active) return;
      if (res.source === 'supabase' && res.data && res.data.length > 0) {
        const mapped = res.data.map(mapRecordToNode);
        setLedgers(mapped);
        setDataSource('supabase');
        setSyncHint(null);
        const first = mapped[0];
        setSelectedId(first.id);
        setFormName(first.name);
        setFormParent(first.parent);
        setFormBal(first.bal);
        setFormDrCr(first.drcr);
        setFormTax(first.tax);
        setFormBill(first.billWise);
      } else if (res.error) {
        setDataSource('local');
        setSyncHint(res.error);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeCompany]);

  const selectNode = (node: LedgerNode) => {
    setSelectedId(node.id);
    setFormName(node.name);
    setFormParent(node.parent);
    setFormBal(node.bal);
    setFormDrCr(node.drcr);
    setFormTax(node.tax);
    setFormBill(node.billWise);
  };

  const handleSave = async () => {
    setSaving(true);
    const numericBal = parseFloat(formBal.replace(/,/g, '')) || 0;
    const formattedBal = numericBal.toLocaleString('en-US', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    });
    const nature = inferNatureFromGroup(formParent);

    const res = await saveLedger(activeCompany, {
      id: selectedId,
      group_name: formParent,
      nature,
      name: formName,
      opening_balance: numericBal,
      opening_drcr: formDrCr,
      credit_limit: 25000,
      credit_days: 30,
      default_tax_rate: formTax === '5' ? 5 : 0,
      bill_wise_enabled: formBill,
      cost_centre_enabled: false,
    });

    setSaving(false);

    if (res.source === 'supabase' && res.data) {
      const savedNode = mapRecordToNode(res.data);
      setDataSource('supabase');
      setSyncHint(null);
      setLedgers((prev) => prev.map((l) => (l.id === selectedId ? savedNode : l)));
      setSelectedId(savedNode.id);
      setFormBal(savedNode.bal);
      setToast({ tone: 'success', text: `Ledger "${savedNode.name}" saved.` });
      return;
    }

    setLedgers((prev) =>
      prev.map((l) =>
        l.id === selectedId
          ? {
              ...l,
              cat: nature,
              treeLabel: `${formParent} → ${formName}`,
              name: formName,
              parent: formParent,
              bal: formattedBal,
              drcr: formDrCr,
              tax: formTax,
              billWise: formBill,
            }
          : l
      )
    );
    setFormBal(formattedBal);
    setToast({
      tone: 'warning',
      text: res.error
        ? `Ledger "${formName}" updated locally. (${res.error})`
        : `Ledger "${formName}" updated locally.`,
    });
  };

  const handleNewLedger = () => {
    const newId = String(Date.now());
    const newNode: LedgerNode = {
      id: newId,
      cat: 'assets',
      treeLabel: 'Bank Accounts → New Ledger',
      name: 'New Ledger Account',
      parent: 'Bank Accounts',
      bal: '0.000',
      drcr: 'Dr',
      billWise: false,
      tax: '5',
    };
    setLedgers((prev) => [newNode, ...prev]);
    selectNode(newNode);
    setToast({
      tone: 'success',
      text: 'New ledger created. Configure properties on the right and click Save Changes.',
    });
  };

  return (
    <AppShell activeCategory="masters">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-lg">
          {/* Page Header */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Chart of Accounts (Groups &amp; Ledgers)
                </h1>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container tabular-nums">
                  Assets: OMR 213,230.500 Dr
                </span>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container tabular-nums">
                  Liabilities: OMR 32,582.400 Cr
                </span>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container tabular-nums">
                  {ledgers.length} Ledgers
                </span>
                <span
                  className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                    dataSource === 'supabase'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-surface-container text-light-on-surface-variant'
                  }`}
                >
                  {dataSource === 'supabase' ? 'Cloud Live' : 'Local Workspace'}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Hierarchical double-entry ledger tree with live OMR Dr/Cr closing balances.
              </p>
            </div>
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() =>
                  setToast({ tone: 'success', text: 'New Account Group dialog ready.' })
                }
                className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border text-light-on-surface hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  create_new_folder
                </span>
                <span className="font-label text-label-md">+ New Group</span>
              </button>
              <button
                type="button"
                onClick={handleNewLedger}
                className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  add
                </span>
                <span className="font-label text-label-md">+ New Ledger (Alt+C)</span>
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div
              role="tablist"
              aria-label="Account group filter"
              className="inline-flex flex-wrap p-1 rounded bg-light-surface-container border border-hairline-border gap-1"
            >
              {(
                [
                  ['all', 'All Groups'],
                  ['assets', 'Assets'],
                  ['liabilities', 'Liabilities'],
                  ['income', 'Income'],
                  ['expenses', 'Expenses'],
                ] as Array<[CoaCategory, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={catFilter === id}
                  onClick={() => setCatFilter(id)}
                  className={`px-gutter-md py-1 rounded-sm font-label text-label-md transition-colors ${
                    catFilter === id
                      ? 'bg-light-surface text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative w-72">
              <span
                className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter groups or ledgers..."
                aria-label="Filter chart of accounts"
                className="w-full pl-9 pr-3 py-1.5 rounded bg-light-surface border border-hairline-border text-body-sm focus:outline-none focus:ring-2 focus:ring-apple-blue"
              />
            </div>
          </div>

          {syncHint && (
            <div className="px-gutter-lg py-gutter-sm rounded bg-warning-container/80 border border-hairline-border flex items-center justify-between gap-3">
              <span className="font-body text-body-sm text-on-warning-container">{syncHint}</span>
              <button
                type="button"
                onClick={() => setSyncHint(null)}
                aria-label="Dismiss sync notice"
                className="text-on-warning-container"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {toast && (
            <div
              className={`px-gutter-lg py-gutter-sm rounded border border-hairline-border flex items-center justify-between gap-3 ${
                toast.tone === 'success'
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-warning-container text-on-warning-container'
              }`}
            >
              <span className="font-label text-label-md">{toast.text}</span>
              <button type="button" onClick={() => setToast(null)} aria-label="Dismiss alert">
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* Master-Detail Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            {/* Left Hierarchy Tree */}
            <section className="lg:col-span-5 bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
              <header className="px-gutter-lg py-gutter-sm bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  PRIMARY &amp; SUBGROUPS
                </span>
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  CLOSING (OMR)
                </span>
              </header>
              <div className="divide-y divide-hairline-border">
                {GROUPS.filter((g) => catFilter === 'all' || g.cat === catFilter).map((g) => {
                  const q = search.trim().toLowerCase();
                  const nodes = ledgers.filter(
                    (l) =>
                      l.cat === g.cat &&
                      (!q ||
                        l.name.toLowerCase().includes(q) ||
                        l.treeLabel.toLowerCase().includes(q) ||
                        l.parent.toLowerCase().includes(q))
                  );
                  if (nodes.length === 0) return null;
                  return (
                    <div key={g.cat}>
                      <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low/70 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-title text-title-sm text-light-on-surface">
                          <span
                            className="material-symbols-outlined text-[16px] text-light-primary"
                            aria-hidden="true"
                          >
                            expand_more
                          </span>
                          {g.title}
                        </span>
                        <span className={`font-mono text-mono-sm tabular-nums ${g.tone}`}>
                          {g.total}
                        </span>
                      </div>
                      <div className="divide-y divide-hairline-border">
                        {nodes.map((n) => {
                          const isSelected = n.id === selectedId;
                          return (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => selectNode(n)}
                              className={`w-full text-left pl-8 pr-gutter-md py-gutter-sm flex items-center justify-between transition-colors ${
                                isSelected
                                  ? 'bg-light-primary-container/60 border-l-2 border-apple-blue'
                                  : 'hover:bg-light-surface-container-low'
                              }`}
                            >
                              <span className="font-body text-body-md text-light-on-surface">
                                {n.treeLabel}
                              </span>
                              <span
                                className={`font-mono text-mono-sm tabular-nums ${
                                  n.drcr === 'Dr' ? 'text-on-success-container' : 'text-light-error'
                                }`}
                              >
                                {n.bal} {n.drcr}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Right Inspector Card */}
            <section className="lg:col-span-7 bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
              <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
                <div>
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    {formName}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Configure ledger hierarchy, opening balance, bill-wise tracking, and Oman VAT
                    rate.
                  </p>
                </div>
                <span className="font-mono text-mono-sm px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container tabular-nums">
                  {formBal} {formDrCr}
                </span>
              </header>

              <div className="p-gutter-lg grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-1 md:col-span-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Ledger Name
                  </span>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md focus:outline-none focus:ring-2 focus:ring-apple-blue"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Parent Group
                  </span>
                  <select
                    value={formParent}
                    onChange={(e) => setFormParent(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md"
                  >
                    <option>Bank Accounts</option>
                    <option>Cash-in-Hand</option>
                    <option>Sundry Debtors</option>
                    <option>Sundry Creditors</option>
                    <option>Duties &amp; Taxes</option>
                    <option>Sales Accounts</option>
                    <option>Direct Expenses</option>
                    <option>Indirect Expenses</option>
                  </select>
                </label>

                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Opening Balance (OMR) &amp; Dr/Cr
                  </span>
                  <div className="flex items-center gap-gutter-xs">
                    <input
                      type="text"
                      value={formBal}
                      onChange={(e) => setFormBal(e.target.value)}
                      className="flex-1 rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm tabular-nums text-right"
                    />
                    <select
                      value={formDrCr}
                      onChange={(e) => setFormDrCr(e.target.value as 'Dr' | 'Cr')}
                      className="w-20 rounded border border-hairline-border bg-light-surface px-2 py-1.5 font-mono text-mono-sm"
                    >
                      <option value="Dr">Dr</option>
                      <option value="Cr">Cr</option>
                    </select>
                  </div>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Credit Limit (OMR) / Days
                  </span>
                  <input
                    type="text"
                    defaultValue="OMR 25,000.000 · Net 30 Days"
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Default Tax Rate (%)
                  </span>
                  <select
                    value={formTax}
                    onChange={(e) => setFormTax(e.target.value as '0' | '5')}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md"
                  >
                    <option value="0">0% (Exempt / Non-Taxable)</option>
                    <option value="5">5% (Oman Standard VAT)</option>
                  </select>
                </label>

                <div className="md:col-span-2 p-gutter-md rounded bg-light-surface-container-low border border-hairline-border flex items-center justify-between">
                  <div>
                    <p className="font-title text-title-sm text-light-on-surface">
                      Track Bill-Wise Balances
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Enable invoice-by-invoice aging and receipt/payment allocation.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={formBill}
                    onChange={(e) => setFormBill(e.target.checked)}
                    className="h-5 w-9 rounded-full border-hairline-border text-light-primary focus:ring-apple-blue"
                  />
                </div>
              </div>

              <footer className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-t border-hairline-border flex flex-wrap items-center justify-between gap-gutter-sm">
                <Link
                  to="/financial-reports"
                  className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border text-light-on-surface hover:bg-light-surface-container"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    receipt_long
                  </span>
                  <span className="font-label text-label-md">View Ledger Vouchers</span>
                </Link>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    save
                  </span>
                  <span className="font-label text-label-md">
                    {saving ? 'Saving...' : 'Save Changes'}
                  </span>
                </button>
              </footer>
            </section>
          </div>
        </div>
      </main>
    </AppShell>
  );
};
