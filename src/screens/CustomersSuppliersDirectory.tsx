import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { QuickPartyModal, type PartyKind } from '../components/QuickPartyModal';
import { useAppState } from '../context/AppContext';
import { fetchLedgers, type LedgerRecord } from '../services/mastersService';
import { fetchFinancialReportsBundle, fmtOMR } from '../services/reportService';
import { fetchOpenBillsForAllocation, type OpenBillRecord } from '../services/voucherService';

type PartyFilterTab = 'customer' | 'supplier' | 'all';

function getInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'PT';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export const CustomersSuppliersDirectory: React.FC = () => {
  const { activeCompany } = useAppState();
  const { hash } = useLocation();

  const [activeTab, setActiveTab] = useState<PartyFilterTab>(
    hash === '#suppliers' ? 'supplier' : 'customer'
  );
  const [search, setSearch] = useState('');
  const [partyLedgers, setPartyLedgers] = useState<LedgerRecord[]>([]);
  const [liveBalances, setLiveBalances] = useState<
    Record<string, { amount: number; drcr: 'Dr' | 'Cr' }>
  >({});
  const [openReceivables, setOpenReceivables] = useState<OpenBillRecord[]>([]);
  const [openPayables, setOpenPayables] = useState<OpenBillRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Create / Edit Party Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalKind, setModalKind] = useState<PartyKind>('customer');
  const [editingLedger, setEditingLedger] = useState<LedgerRecord | null>(null);

  useEffect(() => {
    if (hash === '#suppliers') setActiveTab('supplier');
    else if (hash === '#customers') setActiveTab('customer');
  }, [hash]);

  const loadParties = async () => {
    setLoading(true);
    const [ledRes, repRes, arRes, apRes] = await Promise.all([
      fetchLedgers(activeCompany),
      fetchFinancialReportsBundle(activeCompany),
      fetchOpenBillsForAllocation(activeCompany, 'receivable'),
      fetchOpenBillsForAllocation(activeCompany, 'payable'),
    ]);

    if (ledRes.data) {
      // Strictly filter ONLY Sundry Debtors (Customers) and Sundry Creditors (Suppliers) — NEVER stock items!
      const onlyParties = ledRes.data.filter(
        (l) => l.group_name === 'Sundry Debtors' || l.group_name === 'Sundry Creditors'
      );
      setPartyLedgers(onlyParties);
      if (!selectedId && onlyParties.length > 0) {
        setSelectedId(onlyParties[0].id);
      }
    }

    if (repRes.data) {
      const balMap: Record<string, { amount: number; drcr: 'Dr' | 'Cr' }> = {};
      repRes.data.trialBalance.ledgers.forEach((tbRow) => {
        balMap[tbRow.ledgerId] = {
          amount: Math.abs(tbRow.closingSigned),
          drcr: tbRow.closingSigned >= 0 ? 'Dr' : 'Cr',
        };
      });
      setLiveBalances(balMap);
    }

    if (arRes.data) setOpenReceivables(arRes.data);
    if (apRes.data) setOpenPayables(apRes.data);
    setLoading(false);
  };

  useEffect(() => {
    loadParties();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCompany]);

  const customers = useMemo(
    () => partyLedgers.filter((l) => l.group_name === 'Sundry Debtors'),
    [partyLedgers]
  );
  const suppliers = useMemo(
    () => partyLedgers.filter((l) => l.group_name === 'Sundry Creditors'),
    [partyLedgers]
  );

  const totalAR = useMemo(
    () =>
      customers.reduce((acc, c) => {
        const b = liveBalances[c.id];
        const amt = b ? b.amount : Number(c.opening_balance) || 0;
        const drcr = b ? b.drcr : c.opening_drcr;
        return drcr === 'Dr' ? acc + amt : acc - amt;
      }, 0),
    [customers, liveBalances]
  );

  const totalAP = useMemo(
    () =>
      suppliers.reduce((acc, s) => {
        const b = liveBalances[s.id];
        const amt = b ? b.amount : Number(s.opening_balance) || 0;
        const drcr = b ? b.drcr : s.opening_drcr;
        return drcr === 'Cr' ? acc + amt : acc - amt;
      }, 0),
    [suppliers, liveBalances]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return partyLedgers.filter((p) => {
      const matchTab =
        activeTab === 'all'
          ? true
          : activeTab === 'customer'
          ? p.group_name === 'Sundry Debtors'
          : p.group_name === 'Sundry Creditors';
      if (!matchTab) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.trn || '').toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q) ||
        (p.contact_person || '').toLowerCase().includes(q)
      );
    });
  }, [partyLedgers, activeTab, search]);

  const activeParty = useMemo(
    () => filtered.find((p) => p.id === selectedId) || filtered[0] || null,
    [filtered, selectedId]
  );

  const activeOpenDocs = useMemo(() => {
    if (!activeParty) return [];
    const pool =
      activeParty.group_name === 'Sundry Debtors' ? openReceivables : openPayables;
    return pool.filter(
      (b) => b.party_name.toLowerCase() === activeParty.name.toLowerCase()
    );
  }, [activeParty, openReceivables, openPayables]);

  const openCreateModal = (kind: PartyKind) => {
    setEditingLedger(null);
    setModalKind(kind);
    setModalOpen(true);
  };

  const openEditModal = (ledger: LedgerRecord) => {
    setEditingLedger(ledger);
    setModalKind(ledger.group_name === 'Sundry Creditors' ? 'supplier' : 'customer');
    setModalOpen(true);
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
                  Customers &amp; Suppliers Directory
                </h1>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container tabular-nums">
                  AR: OMR {fmtOMR(Math.max(0, totalAR))}
                </span>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container tabular-nums">
                  AP: OMR {fmtOMR(Math.max(0, totalAP))}
                </span>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container tabular-nums">
                  {loading ? 'Syncing...' : `${partyLedgers.length} Party Ledgers · Cloud Live`}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Dedicated directory of Sundry Debtors (Customers) and Sundry Creditors (Suppliers)
                with Oman VAT TRN profiles and live Dr/Cr balances.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                onClick={() => openCreateModal('supplier')}
                className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  person_add
                </span>
                <span>+ New Supplier</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  openCreateModal(activeTab === 'supplier' ? 'supplier' : 'customer')
                }
                className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 transition-opacity font-label text-label-md"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  add
                </span>
                <span>+ New Customer / Supplier (Alt+C)</span>
              </button>
            </div>
          </div>

          {toast && (
            <div className="px-gutter-lg py-gutter-sm rounded bg-success-container border border-hairline-border flex items-center justify-between">
              <span className="font-label text-label-md text-on-success-container">{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-on-success-container hover:opacity-75"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* Master-Detail Split Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            {/* Left Master List (Strictly Customers & Suppliers Only) */}
            <section className="lg:col-span-5 bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col">
              <div className="p-gutter-md border-b border-hairline-border bg-light-surface-container-low flex flex-col gap-gutter-sm">
                <div
                  role="tablist"
                  aria-label="Party type filter"
                  className="grid grid-cols-3 p-1 bg-light-surface-container rounded border border-hairline-border gap-1"
                >
                  {(
                    [
                      ['customer', `Customers (${customers.length})`],
                      ['supplier', `Suppliers (${suppliers.length})`],
                      ['all', `All Parties (${partyLedgers.length})`],
                    ] as Array<[PartyFilterTab, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === id}
                      onClick={() => setActiveTab(id)}
                      className={`px-2 py-1 rounded-sm font-label text-label-sm truncate transition-colors ${
                        activeTab === id
                          ? 'bg-light-surface text-light-on-surface shadow-sm'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="relative flex items-center">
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
                    placeholder="Search customer/supplier name, TRN, phone..."
                    aria-label="Search customers and suppliers"
                    className="w-full pl-9 pr-3 py-1.5 rounded bg-light-surface border border-hairline-border text-body-sm text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                  />
                </div>
              </div>

              <div className="divide-y divide-hairline-border">
                {filtered.map((p) => {
                  const active = activeParty?.id === p.id;
                  const bal = liveBalances[p.id] ?? {
                    amount: Number(p.opening_balance) || 0,
                    drcr: p.opening_drcr,
                  };
                  const isCustomer = p.group_name === 'Sundry Debtors';

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedId(p.id)}
                      className={`w-full text-left px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm transition-colors ${
                        active
                          ? 'bg-light-primary-container/60 border-l-2 border-apple-blue'
                          : 'hover:bg-light-surface-container-low'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="font-title text-title-sm text-light-on-surface truncate">
                            {p.name}
                          </p>
                          <span className="font-label text-[10px] px-1.5 py-0.2 rounded bg-light-surface-container text-light-on-surface-variant">
                            {isCustomer ? 'Customer' : 'Supplier'}
                          </span>
                        </div>
                        <p className="font-mono text-mono-sm text-light-on-surface-variant mt-0.5">
                          {p.trn ? `TRN: ${p.trn}` : 'TRN: Unregistered'}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          Net {p.credit_days ?? 30} Days · Limit OMR{' '}
                          {fmtOMR(Number(p.credit_limit) || 0)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`font-mono text-mono-sm tabular-nums font-medium ${
                            bal.drcr === 'Dr' ? 'text-on-success-container' : 'text-light-error'
                          }`}
                        >
                          OMR {fmtOMR(bal.amount)} {bal.drcr}
                        </p>
                      </div>
                    </button>
                  );
                })}
                {!loading && filtered.length === 0 && (
                  <div className="px-gutter-lg py-gutter-xl text-center text-body-sm text-light-on-surface-variant">
                    No matching {activeTab === 'supplier' ? 'suppliers' : 'customers'} found. Click{' '}
                    <strong>+ New Customer / Supplier</strong> above to add one.
                  </div>
                )}
              </div>
            </section>

            {/* Right Detail Card */}
            <section className="lg:col-span-7 flex flex-col gap-gutter-lg">
              {activeParty ? (
                <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                  {(() => {
                    const bal = liveBalances[activeParty.id] ?? {
                      amount: Number(activeParty.opening_balance) || 0,
                      drcr: activeParty.opening_drcr,
                    };
                    const limitNum = Number(activeParty.credit_limit) || 0;
                    const limitPct =
                      limitNum > 0 ? Math.min(100, Math.round((bal.amount / limitNum) * 100)) : 0;
                    const isCustomer = activeParty.group_name === 'Sundry Debtors';

                    return (
                      <>
                        <header className="px-gutter-lg py-gutter-md border-b border-hairline-border bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-sm">
                          <div className="flex items-center gap-gutter-md">
                            <div className="w-10 h-10 rounded bg-light-primary-container text-light-on-primary-container flex items-center justify-center font-headline text-headline-md">
                              {getInitials(activeParty.name)}
                            </div>
                            <div>
                              <div className="flex flex-wrap items-center gap-gutter-sm">
                                <h2 className="font-headline text-headline-md text-light-on-surface">
                                  {activeParty.name}
                                </h2>
                                <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-success-container text-on-success-container">
                                  {isCustomer
                                    ? 'Customer · Sundry Debtor'
                                    : 'Supplier · Sundry Creditor'}
                                </span>
                              </div>
                              <p className="font-mono text-mono-sm text-light-on-surface-variant">
                                {activeParty.trn
                                  ? `TRN: ${activeParty.trn}`
                                  : 'Non-VAT / No TRN set'}{' '}
                                · Net {activeParty.credit_days ?? 30} Days
                              </p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="font-label text-label-sm text-light-on-surface-variant">
                              Live Ledger Balance
                            </p>
                            <p
                              className={`font-headline text-headline-md tabular-nums ${
                                bal.drcr === 'Dr'
                                  ? 'text-on-success-container'
                                  : 'text-light-error'
                              }`}
                            >
                              OMR {fmtOMR(bal.amount)} {bal.drcr}
                            </p>
                          </div>
                        </header>

                        <div className="p-gutter-lg grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
                          <div className="flex flex-col gap-gutter-sm p-gutter-md rounded bg-light-surface-container-low border border-hairline-border">
                            <p className="font-label text-label-sm text-light-on-surface-variant">
                              CONTACT &amp; WHATSAPP
                            </p>
                            <div className="flex items-center gap-2">
                              <span className="material-symbols-outlined text-[16px] text-light-primary">
                                person
                              </span>
                              <span className="font-body text-body-md text-light-on-surface">
                                {activeParty.contact_person || 'Accounts Department'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="material-symbols-outlined text-[16px] text-success">
                                chat
                              </span>
                              <span className="font-mono text-mono-sm text-light-on-surface">
                                {activeParty.phone || '—'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant">
                                mail
                              </span>
                              <span className="font-body text-body-sm text-light-on-surface-variant">
                                {activeParty.email || '—'}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-col gap-gutter-sm p-gutter-md rounded bg-light-surface-container-low border border-hairline-border">
                            <p className="font-label text-label-sm text-light-on-surface-variant">
                              ADDRESS &amp; CREDIT LIMIT
                            </p>
                            <div className="flex items-start gap-2">
                              <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant mt-0.5">
                                location_on
                              </span>
                              <span className="font-body text-body-sm text-light-on-surface">
                                {activeParty.address || 'Sultanate of Oman'}
                              </span>
                            </div>
                            <div className="pt-1 flex items-center justify-between">
                              <span className="font-body text-body-sm text-light-on-surface-variant">
                                Credit Limit ({limitPct}% utilized)
                              </span>
                              <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">
                                OMR {fmtOMR(limitNum)}
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-light-surface-container-highest overflow-hidden">
                              <div
                                className="h-full bg-apple-blue rounded-full transition-all"
                                style={{ width: `${limitPct}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        {/* Open Invoices / Bills Summary */}
                        <div className="px-gutter-lg pb-gutter-lg">
                          <div className="flex items-center justify-between mb-gutter-sm">
                            <h3 className="font-title text-title-sm text-light-on-surface">
                              Open {isCustomer ? 'Tax Invoices' : 'Purchase Bills'}
                            </h3>
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              {activeOpenDocs.length} open document
                              {activeOpenDocs.length === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div className="border border-hairline-border rounded overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="bg-light-surface-container-low border-b border-hairline-border">
                                  <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm">
                                    Doc #
                                  </th>
                                  <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm">
                                    Date
                                  </th>
                                  <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm">
                                    Project
                                  </th>
                                  <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm text-right">
                                    Balance Due (OMR)
                                  </th>
                                  <th className="font-label text-label-sm text-light-on-surface-variant px-gutter-md py-gutter-sm text-right">
                                    Status
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-hairline-border">
                                {activeOpenDocs.map((doc) => (
                                  <tr
                                    key={doc.id}
                                    className="hover:bg-light-surface-container-low"
                                  >
                                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-primary">
                                      {doc.doc_no}
                                    </td>
                                    <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface-variant">
                                      {doc.doc_date}
                                    </td>
                                    <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface">
                                      {doc.project_name}
                                    </td>
                                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right text-light-on-surface">
                                      {fmtOMR(doc.balance_due)}
                                    </td>
                                    <td className="px-gutter-md py-gutter-sm text-right">
                                      <span
                                        className={`font-label text-label-sm px-2 py-0.5 rounded-full ${
                                          doc.overdue
                                            ? 'bg-light-error-container text-light-on-error-container'
                                            : 'bg-warning-container text-on-warning-container'
                                        }`}
                                      >
                                        {doc.overdue ? 'Overdue' : 'Open'}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                                {activeOpenDocs.length === 0 && (
                                  <tr>
                                    <td
                                      colSpan={5}
                                      className="px-gutter-md py-gutter-md text-center text-body-sm text-light-on-surface-variant"
                                    >
                                      No unpaid documents currently open for {activeParty.name}.
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {/* Card Footer Actions */}
                        <footer className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-t border-hairline-border flex flex-wrap items-center justify-between gap-gutter-sm">
                          <div className="flex items-center gap-gutter-sm">
                            <button
                              type="button"
                              onClick={() => openEditModal(activeParty)}
                              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container text-light-on-surface"
                            >
                              <span
                                className="material-symbols-outlined text-[16px]"
                                aria-hidden="true"
                              >
                                edit
                              </span>
                              <span className="font-label text-label-md">Edit Party</span>
                            </button>
                            <Link
                              to={`/ledger-statement?ledgerId=${activeParty.id}`}
                              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container text-light-on-surface"
                            >
                              <span
                                className="material-symbols-outlined text-[16px]"
                                aria-hidden="true"
                              >
                                description
                              </span>
                              <span className="font-label text-label-md">View Statement (SOA)</span>
                            </Link>
                          </div>
                          <Link
                            to={isCustomer ? '/receipt-voucher' : '/voucher-entry'}
                            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary-container text-light-on-primary-container hover:opacity-90"
                          >
                            <span
                              className="material-symbols-outlined text-[16px]"
                              aria-hidden="true"
                            >
                              payments
                            </span>
                            <span className="font-label text-label-md">
                              {isCustomer ? 'Record Receipt (F6)' : 'Record Payment (F5)'}
                            </span>
                          </Link>
                        </footer>
                      </>
                    );
                  })()}
                </article>
              ) : (
                <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-xl text-center text-body-md text-light-on-surface-variant">
                  Select a Customer or Supplier on the left, or click{' '}
                  <strong>+ New Customer / Supplier</strong> to create one.
                </article>
              )}
            </section>
          </div>
        </div>

        <QuickPartyModal
          open={modalOpen}
          companyName={activeCompany}
          defaultKind={modalKind}
          editLedger={editingLedger}
          onClose={() => setModalOpen(false)}
          onSaved={async (saved) => {
            setSelectedId(saved.id);
            setActiveTab(saved.group_name === 'Sundry Creditors' ? 'supplier' : 'customer');
            setToast(
              `Saved ${saved.group_name === 'Sundry Creditors' ? 'Supplier' : 'Customer'} "${
                saved.name
              }"`
            );
            await loadParties();
          }}
        />
      </main>
    </AppShell>
  );
};
