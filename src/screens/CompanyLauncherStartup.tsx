import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { useAppState } from '../context/AppContext';
import {
  createCompanyWorkspace,
  uploadOrEncodeCompanyLogo,
} from '../services/companyService';

export const CompanyLauncherStartup: React.FC = () => {
  const { companies, activeCompany, setActiveCompany, syncProfileUpdate } = useAppState();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [newName, setNewName] = useState('');
  const [newLegal, setNewLegal] = useState('');
  const [newTrn, setNewTrn] = useState('');
  const [newCrNo, setNewCrNo] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newLogoUrl, setNewLogoUrl] = useState<string | null>(null);
  const [newCurrency, setNewCurrency] = useState('OMR');
  const [newFy, setNewFy] = useState('FY 2026-27');
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const navigate = useNavigate();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.trn.toLowerCase().includes(q) ||
        (c.crNo && c.crNo.toLowerCase().includes(q)) ||
        c.countryTax.toLowerCase().includes(q)
    );
  }, [companies, search]);

  const handleLogoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await uploadOrEncodeCompanyLogo(file);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    setNewLogoUrl(res.url);
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setErrorMsg('Please enter a Company Name.');
      return;
    }

    setCreating(true);
    setErrorMsg(null);
    const res = await createCompanyWorkspace({
      name: trimmed,
      legal_name: newLegal.trim() || trimmed,
      trn: newTrn.trim() || undefined,
      cr_no: newCrNo.trim() || undefined,
      currency_code: newCurrency,
      fy_label: newFy.trim() || 'FY 2026-27',
      address: newAddress.trim() || undefined,
      phone: newPhone.trim() || undefined,
      email: newEmail.trim() || undefined,
      logo_url: newLogoUrl,
    });
    setCreating(false);

    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not create company in the cloud database.');
      return;
    }

    syncProfileUpdate(res.data);
    setShowCreate(false);
    navigate('/company-features');
  };

  return (
    <AppShell
      activeCategory="overview"
      showDock={false}
      bodyClassName="bg-gradient-to-br from-light-background via-light-primary-container/25 to-light-background"
    >
      <main className="flex-1 min-w-0 p-gutter-xl flex items-center justify-center">
        <div className="w-full max-w-5xl bg-light-surface border border-hairline-border rounded-lg shadow-[0_8px_30px_rgba(0,0,0,0.06)] overflow-hidden">
          {/* Welcome Header */}
          <div className="px-gutter-xl py-gutter-lg border-b border-hairline-border bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-md">
              <img
                src="./logo.png"
                alt="Node Desk ERP"
                className="w-11 h-11 rounded-xl object-contain shadow-sm bg-white"
              />
              <div>
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Node Desk ERP — Company Workspaces
                </h1>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Select an active company workspace, edit its profile &amp; logo (F11), or create a new Oman VAT-ready entity.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => setShowCreate((v) => !v)}
                className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border text-light-on-surface hover:bg-light-surface-container transition-colors"
              >
                <span
                  className="material-symbols-outlined text-[16px] text-light-primary"
                  aria-hidden="true"
                >
                  add_business
                </span>
                <span className="font-label text-label-md">Create New Company</span>
              </button>
              <Link
                to="/company-features"
                className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border text-light-primary hover:bg-light-surface-container"
              >
                <span className="material-symbols-outlined text-[16px]">tune</span>
                <span className="font-label text-label-md">Edit Profile &amp; Logo (F11)</span>
              </Link>
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  login
                </span>
                <span className="font-label text-label-md">Open Workspace</span>
              </Link>
            </div>
          </div>

          {/* Split Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-hairline-border">
            <section className="lg:col-span-8 p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-sm text-light-on-surface">
                  Available Companies ({filtered.length})
                </h2>
                <div className="relative w-64">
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
                    placeholder="Filter by name, CR, or TRN..."
                    aria-label="Search companies"
                    className="w-full pl-9 pr-3 py-1 rounded bg-light-surface-container-low border border-hairline-border text-body-sm text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                  />
                </div>
              </div>

              {/* Mobile Stitch Company Cards (< 768px) */}
              <div className="md:hidden flex flex-col gap-2">
                {filtered.map((c) => {
                  const active = c.name === activeCompany;
                  return (
                    <button
                      key={c.id ?? c.name}
                      type="button"
                      onClick={() => setActiveCompany(c.name)}
                      className={`text-left w-full backdrop-blur-xl rounded-2xl px-3.5 py-3 shadow-sm flex items-center justify-between gap-3 transition-all active:scale-[0.99] border ${
                        active
                          ? 'bg-white/90 border-emerald-400/70'
                          : 'bg-white/75 border-white/90'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-title text-title-sm font-semibold text-light-on-surface truncate">
                          {c.name}
                        </p>
                        <p className="font-mono text-[11px] text-light-on-surface-variant truncate mt-0.5">
                          {c.trn}
                          {c.crNo ? ` · CR: ${c.crNo}` : ''}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-emerald-700 font-medium shrink-0">
                        <span className="w-2 h-2 rounded-full bg-emerald-600" />
                        Synced
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Table (>= 768px) */}
              <div className="hidden md:block border border-hairline-border rounded overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-hairline-border">
                    <tr>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        Company &amp; Registration
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        Tax Mode
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        Active FY
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Sync Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    {filtered.map((c) => {
                      const active = c.name === activeCompany;
                      return (
                        <tr
                          key={c.id ?? c.name}
                          onClick={() => setActiveCompany(c.name)}
                          className={`cursor-pointer transition-colors ${
                            active
                              ? 'bg-light-primary-container/60'
                              : 'hover:bg-light-surface-container-low'
                          }`}
                        >
                          <td className="px-gutter-md py-gutter-md">
                            <div className="flex items-center gap-3">
                              {c.logoUrl ? (
                                <img
                                  src={c.logoUrl}
                                  alt={`${c.name} logo`}
                                  className="w-9 h-9 object-contain rounded border border-hairline-border bg-white p-0.5 shrink-0"
                                />
                              ) : (
                                <span className="w-9 h-9 rounded bg-light-surface-container flex items-center justify-center text-light-primary font-title text-title-sm shrink-0">
                                  {c.name.slice(0, 2).toUpperCase()}
                                </span>
                              )}
                              <div>
                                <p className="font-title text-title-sm text-light-on-surface">
                                  {c.name}
                                </p>
                                <p className="font-mono text-mono-sm text-light-on-surface-variant">
                                  {c.trn}
                                  {c.crNo ? ` · CR: ${c.crNo}` : ''}
                                </p>
                                {c.address && (
                                  <p className="font-body text-[11px] text-light-on-surface-variant truncate max-w-xs">
                                    {c.address}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-gutter-md py-gutter-md font-body text-body-sm text-light-on-surface">
                            {c.countryTax}
                          </td>
                          <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-light-on-surface">
                            {c.fy}
                          </td>
                          <td className="px-gutter-md py-gutter-md text-right">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-green" />
                              Cloud Live
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Selected Company Quick Bar */}
              <div className="px-gutter-md py-gutter-sm rounded bg-light-surface-container-low border border-hairline-border flex flex-wrap items-center justify-between gap-gutter-sm">
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Active Workspace: <strong className="text-light-on-surface">{activeCompany}</strong>
                </p>
                <div className="flex items-center gap-2">
                  <Link
                    to="/company-features"
                    className="inline-flex items-center gap-1 px-3 py-1 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-on-surface"
                  >
                    <span>Edit Profile &amp; Logo (F11)</span>
                  </Link>
                  <Link
                    to="/"
                    className="inline-flex items-center gap-1 px-gutter-md py-1 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-95"
                  >
                    <span>Open Dashboard</span>
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      arrow_forward
                    </span>
                  </Link>
                </div>
              </div>

              {/* Inline Toggleable Create New Company Form */}
              {showCreate && (
                <form
                  onSubmit={handleCreateCompany}
                  className="p-gutter-lg rounded-md bg-light-surface-container-low border border-hairline-border flex flex-col gap-gutter-md"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-headline text-headline-md text-light-on-surface">
                      Create New Company
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowCreate(false)}
                      className="text-light-on-surface-variant hover:text-light-on-surface"
                    >
                      <span className="material-symbols-outlined text-[18px]">close</span>
                    </button>
                  </div>

                  {errorMsg && (
                    <div className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-label text-label-sm">
                      {errorMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Company Name <span className="text-light-error">*</span>
                      </span>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Al Batinah Contracting LLC"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Legal Name
                      </span>
                      <input
                        type="text"
                        placeholder="e.g. Al Batinah Civil & MEP Contracting LLC"
                        value={newLegal}
                        onChange={(e) => setNewLegal(e.target.value)}
                        className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Oman VATIN / TRN No.
                      </span>
                      <input
                        type="text"
                        placeholder="e.g. OM1100994412"
                        value={newTrn}
                        onChange={(e) => setNewTrn(e.target.value)}
                        className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Commercial Registration (CR No.)
                      </span>
                      <input
                        type="text"
                        placeholder="e.g. CR-1394021"
                        value={newCrNo}
                        onChange={(e) => setNewCrNo(e.target.value)}
                        className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Phone
                      </span>
                      <input
                        type="text"
                        placeholder="+968 2450 0000"
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Email
                      </span>
                      <input
                        type="email"
                        placeholder="accounts@company.om"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-sm"
                      />
                    </label>
                    <label className="md:col-span-2 flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Registered Address
                      </span>
                      <input
                        type="text"
                        placeholder="P.O. Box, Industrial Area, Muscat, Sultanate of Oman"
                        value={newAddress}
                        onChange={(e) => setNewAddress(e.target.value)}
                        className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-sm"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-gutter-sm">
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          Base Currency
                        </span>
                        <select
                          value={newCurrency}
                          onChange={(e) => setNewCurrency(e.target.value)}
                          className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md"
                        >
                          <option value="OMR">OMR (Omani Rial)</option>
                          <option value="AED">AED (UAE Dirham)</option>
                          <option value="USD">USD (US Dollar)</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          Financial Year
                        </span>
                        <input
                          type="text"
                          value={newFy}
                          onChange={(e) => setNewFy(e.target.value)}
                          className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
                        />
                      </label>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Company Logo (Optional)
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={handleLogoPick}
                          className="text-body-sm"
                        />
                        {newLogoUrl && (
                          <img
                            src={newLogoUrl}
                            alt="New company logo"
                            className="h-8 w-8 object-contain border border-hairline-border rounded bg-white p-0.5"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-hairline-border">
                    <button
                      type="submit"
                      disabled={creating}
                      className="inline-flex items-center gap-1.5 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 disabled:opacity-60"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        tune
                      </span>
                      <span className="font-label text-label-md">
                        {creating ? 'Creating...' : 'Create & Configure Features (F11)'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </section>

            {/* Right Panel: Quick Actions */}
            <aside className="lg:col-span-4 p-gutter-lg bg-light-surface-container-low/50 flex flex-col gap-gutter-sm">
              <h2 className="font-title text-title-sm text-light-on-surface mb-1">
                Quick Actions
              </h2>

              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="text-left p-gutter-md rounded-md bg-light-surface border border-hairline-border hover:border-apple-blue transition-colors flex items-start gap-gutter-md"
              >
                <span className="w-9 h-9 rounded bg-light-primary-container text-light-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    add_business
                  </span>
                </span>
                <div>
                  <p className="font-title text-title-sm text-light-on-surface">
                    + Create New Company
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Synced to Cloud Database with OMR 3-decimal ledgers &amp; 5% VAT.
                  </p>
                </div>
              </button>

              <Link
                to="/company-features"
                className="text-left p-gutter-md rounded-md bg-light-surface border border-hairline-border hover:border-apple-blue transition-colors flex items-start gap-gutter-md"
              >
                <span className="w-9 h-9 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    badge
                  </span>
                </span>
                <div>
                  <p className="font-title text-title-sm text-light-on-surface">
                    Company Profile &amp; Logo (F11)
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Update CR No., TRN, Address, Phone &amp; A4 Header Logo.
                  </p>
                </div>
              </Link>

              <Link
                to="/backup-sync"
                className="text-left p-gutter-md rounded-md bg-light-surface border border-hairline-border hover:border-apple-blue transition-colors flex items-start gap-gutter-md"
              >
                <span className="w-9 h-9 rounded bg-success-container text-on-success-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    cloud_download
                  </span>
                </span>
                <div>
                  <p className="font-title text-title-sm text-light-on-surface">
                    Backup &amp; Export Hub
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    One-click JSON / CSV database backup snapshot.
                  </p>
                </div>
              </Link>

              <Link
                to="/users-audit"
                className="text-left p-gutter-md rounded-md bg-light-surface border border-hairline-border hover:border-apple-blue transition-colors flex items-start gap-gutter-md"
              >
                <span className="w-9 h-9 rounded bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    admin_panel_settings
                  </span>
                </span>
                <div>
                  <p className="font-title text-title-sm text-light-on-surface">
                    Users, RBAC &amp; Audit Log
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Manage Admin / Accountant / Viewer roles &amp; logs.
                  </p>
                </div>
              </Link>
            </aside>
          </div>
        </div>
      </main>
    </AppShell>
  );
};
