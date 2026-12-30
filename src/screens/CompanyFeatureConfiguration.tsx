import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import {
  useAppState,
  type AccentColor,
  type AmbientTheme,
} from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  updateCompanyProfile,
  uploadOrEncodeCompanyLogo,
} from '../services/companyService';

type DetailLevel = 'basic' | 'more' | 'all';

interface FeatureFlags {
  maintainAccounts: boolean;
  billWise: boolean;
  costCentres: boolean;
  enableVat: boolean;
  autoTax: boolean;
  vatLocking: boolean;
  maintainInventory: boolean;
  integrateAccountsInventory: boolean;
  multiPriceLevels: boolean;
  enableBatches: boolean;
  batchExpiry: boolean;
  discountColumn: boolean;
  separateActualBilled: boolean;
  browserReports: boolean;
  cloudSync: boolean;
  multipleAddresses: boolean;
  auditTrail: boolean;
}

const DEFAULT_FLAGS: FeatureFlags = {
  maintainAccounts: true,
  billWise: true,
  costCentres: true,
  enableVat: true,
  autoTax: true,
  vatLocking: true,
  maintainInventory: true,
  integrateAccountsInventory: true,
  multiPriceLevels: false,
  enableBatches: false,
  batchExpiry: false,
  discountColumn: true,
  separateActualBilled: false,
  browserReports: true,
  cloudSync: true,
  multipleAddresses: false,
  auditTrail: true,
};

const AMBIENT_OPTIONS: Array<{ id: AmbientTheme; label: string; swatch: string; bg: string }> = [
  {
    id: 'aurora',
    label: 'Aurora Purple-Mint',
    swatch: 'from-purple-400 via-sky-300 to-emerald-300',
    bg: 'bg-gradient-to-br from-purple-50 via-light-background to-emerald-50',
  },
  {
    id: 'ocean',
    label: 'Ocean Blue',
    swatch: 'from-sky-400 to-blue-600',
    bg: 'bg-gradient-to-br from-sky-50 via-light-background to-blue-50',
  },
  {
    id: 'emerald',
    label: 'Emerald Sage',
    swatch: 'from-emerald-300 to-teal-600',
    bg: 'bg-gradient-to-br from-emerald-50 via-light-background to-teal-50',
  },
  {
    id: 'sunset',
    label: 'Warm Sunset',
    swatch: 'from-amber-300 via-orange-400 to-rose-400',
    bg: 'bg-gradient-to-br from-amber-50 via-light-background to-rose-50',
  },
  {
    id: 'neutral',
    label: 'Minimal Neutral',
    swatch: 'from-slate-100 to-slate-300',
    bg: 'bg-light-background',
  },
];

const ACCENT_OPTIONS: Array<{ id: AccentColor; label: string; dot: string }> = [
  { id: 'blue', label: 'Apple Blue', dot: 'bg-apple-blue' },
  { id: 'purple', label: 'Royal Purple', dot: 'bg-purple-600' },
  { id: 'emerald', label: 'Emerald', dot: 'bg-emerald-green' },
  { id: 'orange', label: 'Sunset Orange', dot: 'bg-warm-amber' },
];

const SwitchRow: React.FC<{
  label: string;
  sublabel?: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}> = ({ label, sublabel, checked, disabled, onToggle }) => (
  <label
    className={`flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md ${
      disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
    }`}
  >
    <div className="flex flex-col">
      <span className="font-body text-body-md text-light-on-surface">{label}</span>
      {sublabel && (
        <span className="font-body text-body-sm text-light-on-surface-variant">{sublabel}</span>
      )}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full p-1 transition-colors duration-state-change ${
        checked ? 'bg-apple-blue' : 'bg-light-surface-container-highest'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-light-surface shadow-sm transition-transform duration-state-change ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  </label>
);

export const CompanyFeatureConfiguration: React.FC = () => {
  const {
    activeCompany,
    activeCompanyProfile,
    syncProfileUpdate,
    ambient,
    setAmbient,
    accent,
    setAccent,
    surface,
    setSurface,
  } = useAppState();
  const { isAdmin } = useAuth();

  const [level, setLevel] = useState<DetailLevel>('all');
  const [flags, setFlags] = useState<FeatureFlags>(DEFAULT_FLAGS);

  // Live Cloud Company Profile fields
  const [companyName, setCompanyName] = useState(activeCompany);
  const [legalName, setLegalName] = useState('');
  const [trn, setTrn] = useState('');
  const [crNo, setCrNo] = useState('');
  const [fyLabel, setFyLabel] = useState('FY 2026-27');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!activeCompanyProfile) return;
    setCompanyName(activeCompanyProfile.name);
    setLegalName(activeCompanyProfile.legal_name || '');
    setTrn(activeCompanyProfile.trn || '');
    setCrNo(activeCompanyProfile.cr_no || '');
    setFyLabel(activeCompanyProfile.fy_label || 'FY 2026-27');
    setPhone(activeCompanyProfile.phone || '');
    setEmail(activeCompanyProfile.email || '');
    setAddress(activeCompanyProfile.address || '');
    setLogoUrl(activeCompanyProfile.logo_url || null);
    if (
      activeCompanyProfile.feature_flags &&
      Object.keys(activeCompanyProfile.feature_flags).length > 0
    ) {
      setFlags({
        ...DEFAULT_FLAGS,
        ...(activeCompanyProfile.feature_flags as Partial<FeatureFlags>),
      });
    }
  }, [activeCompanyProfile]);

  const toggle = (key: keyof FeatureFlags) => {
    setFlags((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (key === 'enableBatches' && !next.enableBatches) {
        next.batchExpiry = false;
      }
      return next;
    });
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    const res = await uploadOrEncodeCompanyLogo(file, activeCompanyProfile?.id);
    setUploadingLogo(false);
    if (res.error) {
      setSavedNotice({ tone: 'error', text: res.error });
      return;
    }
    setLogoUrl(res.url);
    setSavedNotice({
      tone: 'success',
      text: 'Logo ready — click "Save Profile & Features" to save to Cloud Database and A4 print headers.',
    });
  };

  const handleSaveAll = async () => {
    if (!activeCompanyProfile?.id) {
      setSavedNotice({
        tone: 'error',
        text: 'Active company record is still loading from Cloud Database.',
      });
      return;
    }
    if (!isAdmin) {
      setSavedNotice({
        tone: 'error',
        text: 'Only Admin users can modify company profile, TRN/CR, and F11 settings.',
      });
      return;
    }
    if (!companyName.trim()) {
      setSavedNotice({ tone: 'error', text: 'Company Name cannot be blank.' });
      return;
    }

    setSaving(true);
    const prevName = activeCompanyProfile.name;
    const res = await updateCompanyProfile(activeCompanyProfile.id, {
      name: companyName.trim(),
      legal_name: legalName.trim() || companyName.trim(),
      trn: trn.trim() || null,
      cr_no: crNo.trim() || null,
      fy_label: fyLabel.trim() || 'FY 2026-27',
      vat_enabled: flags.enableVat,
      phone: phone.trim() || null,
      email: email.trim() || null,
      address: address.trim() || null,
      logo_url: logoUrl,
      feature_flags: flags as unknown as Record<string, boolean>,
    });
    setSaving(false);

    if (res.error || !res.data) {
      setSavedNotice({
        tone: 'error',
        text: res.error || 'Could not save company profile.',
      });
      return;
    }

    syncProfileUpdate(res.data, prevName);
    setSavedNotice({
      tone: 'success',
      text: `Company Profile, Logo, TRN/CR & F11 Features saved for "${res.data.name}". All A4 Prints & VAT Returns now pull these live details.`,
    });
  };

  const showMore = level === 'more' || level === 'all';
  const showAll = level === 'all';

  const currentAmbient = AMBIENT_OPTIONS.find((a) => a.id === ambient)!;
  const currentAccent = ACCENT_OPTIONS.find((a) => a.id === accent)!;
  const cardSurface =
    surface === 'liquid'
      ? 'bg-light-surface/85 backdrop-blur-xl border-hairline-border/80'
      : 'bg-light-surface border-hairline-border';

  return (
    <AppShell activeCategory="system" bodyClassName={currentAmbient.bg}>
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-40 lg:pb-28">
        <div className="max-w-4xl mx-auto flex flex-col gap-gutter-lg">
          {/* Page Header */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-gutter-sm">
                <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-success-container text-on-success-container">
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    verified
                  </span>
                  <span className="font-label text-label-sm">{activeCompany}</span>
                </span>
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  F11 Company Profile &amp; Features · Cloud Live
                </span>
              </div>
              <h1 className="font-headline text-headline-lg text-light-on-surface">
                Company Profile, Logo &amp; Feature Configuration (F11)
              </h1>
            </div>

            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => {
                  setFlags(DEFAULT_FLAGS);
                  setAmbient('aurora');
                  setAccent('blue');
                  setSurface('liquid');
                  setSavedNotice({
                    tone: 'success',
                    text: 'Feature toggles reset to Oman 5% VAT defaults.',
                  });
                }}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface text-light-on-surface border border-hairline-border shadow-sm hover:bg-light-surface-container-low"
              >
                <span className="font-label text-label-md">Reset Toggles</span>
              </button>
              <button
                type="button"
                disabled={saving || !isAdmin}
                onClick={handleSaveAll}
                className="inline-flex items-center justify-center gap-1.5 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  save
                </span>
                <span className="font-label text-label-lg">
                  {saving ? 'Saving...' : 'Save Profile & Features'}
                </span>
              </button>
            </div>
          </div>

          {savedNotice && (
            <div
              className={`px-gutter-lg py-gutter-sm rounded border border-hairline-border flex items-center justify-between gap-3 ${
                savedNotice.tone === 'success'
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-light-error-container text-light-on-error-container'
              }`}
            >
              <span className="font-label text-label-md">{savedNotice.text}</span>
              <button type="button" onClick={() => setSavedNotice(null)}>
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* LIVE COMPANY PROFILE & LOGO CARD (A4 Print Header Source) */}
          <article className={`${cardSurface} border rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden`}>
            <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                  domain
                </span>
                <div>
                  <h2 className="font-title text-title-sm text-light-on-surface">
                    Company Profile, Oman CR / VAT Registration &amp; Logo
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Appears automatically on all printed A4 Quotations, Delivery Orders, Tax Invoices, Purchase Bills, and Accounting Vouchers.
                  </p>
                </div>
              </div>
              {!isAdmin && (
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container">
                  Admin role required to edit
                </span>
              )}
            </header>

            <div className="p-gutter-lg grid grid-cols-1 md:grid-cols-12 gap-gutter-md items-start">
              {/* Logo Upload & Preview */}
              <div className="md:col-span-4 flex flex-col gap-2 p-gutter-md rounded border border-hairline-border bg-light-surface-container-low/60">
                <span className="font-label text-label-sm text-light-on-surface">
                  Company Logo (A4 Header)
                </span>
                <div className="h-24 rounded border border-dashed border-hairline-border bg-white flex items-center justify-center p-2 overflow-hidden">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt="Company logo preview"
                      className="max-h-20 max-w-full object-contain"
                    />
                  ) : (
                    <div className="text-center text-light-on-surface-variant font-body text-body-sm">
                      <span className="material-symbols-outlined text-[24px] block mx-auto mb-0.5">
                        image
                      </span>
                      No logo uploaded yet
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-primary cursor-pointer hover:bg-light-surface-container">
                    <span className="material-symbols-outlined text-[15px]">upload</span>
                    <span>{uploadingLogo ? 'Encoding...' : 'Upload Logo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      disabled={!isAdmin || uploadingLogo}
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                  {logoUrl && (
                    <button
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => setLogoUrl(null)}
                      className="px-2.5 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-error"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              {/* Text Profile Fields */}
              <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Company Display Name <span className="text-light-error">*</span>
                  </span>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Legal Registered Name (A4 Header)
                  </span>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    placeholder="e.g. Al Amana Civil & Construction LLC"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-md"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Oman VATIN / TRN Number
                  </span>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    placeholder="e.g. OM1100482910"
                    value={trn}
                    onChange={(e) => setTrn(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Commercial Registration (CR No.)
                  </span>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    placeholder="e.g. CR-1284920"
                    value={crNo}
                    onChange={(e) => setCrNo(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Phone / Landline
                  </span>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    placeholder="e.g. +968 2459 1800"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Official Email
                  </span>
                  <input
                    type="email"
                    disabled={!isAdmin}
                    placeholder="accounts@company.om"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-sm"
                  />
                </label>

                <label className="sm:col-span-2 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Registered Address (Muscat / Sultanate of Oman)
                  </span>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    placeholder="P.O. Box, Postal Code, Industrial Area / Governorate, Sultanate of Oman"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-sm"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Active Financial Year Label
                  </span>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={fyLabel}
                    onChange={(e) => setFyLabel(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
                  />
                </label>
              </div>
            </div>
          </article>

          {/* Segmented Feature Level Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <p className="font-body text-body-md text-light-on-surface-variant">
              Enable modules and compliance rules for this company. Changes persist in the Cloud Database.
            </p>
            <div
              role="tablist"
              aria-label="Feature detail level"
              className="inline-flex items-center p-1 rounded bg-light-surface-container border border-hairline-border shrink-0"
            >
              {(
                [
                  ['basic', 'Basic'],
                  ['more', 'Show More'],
                  ['all', 'Show All Features'],
                ] as Array<[DetailLevel, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={level === id}
                  onClick={() => setLevel(id)}
                  className={`px-gutter-md py-1 rounded-sm transition-colors ${
                    level === id
                      ? 'bg-light-surface text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <span className="font-label text-label-md">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Settings Cards Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-start">
            {/* Accounting Card */}
            <article className={`${cardSurface} border rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden`}>
              <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                  account_balance_wallet
                </span>
                <h2 className="font-title text-title-sm text-light-on-surface">Accounting</h2>
              </header>
              <div className="divide-y divide-hairline-border">
                <SwitchRow
                  label="Maintain Accounts"
                  checked={flags.maintainAccounts}
                  onToggle={() => toggle('maintainAccounts')}
                />
                <SwitchRow
                  label="Enable Bill-wise Entry"
                  checked={flags.billWise}
                  onToggle={() => toggle('billWise')}
                />
                {showMore && (
                  <SwitchRow
                    label="Enable Cost Centres / Projects"
                    checked={flags.costCentres}
                    onToggle={() => toggle('costCentres')}
                  />
                )}
              </div>
            </article>

            {/* Taxation & Compliance Card */}
            <article className={`${cardSurface} border rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden`}>
              <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                  verified_user
                </span>
                <h2 className="font-title text-title-sm text-light-on-surface">
                  Taxation &amp; Compliance
                </h2>
              </header>
              <div className="divide-y divide-hairline-border">
                <SwitchRow
                  label="Enable Oman 5% VAT"
                  checked={flags.enableVat}
                  onToggle={() => toggle('enableVat')}
                />
                <SwitchRow
                  label="Auto-Calculate Tax on Invoices"
                  checked={flags.autoTax}
                  onToggle={() => toggle('autoTax')}
                />
                {showMore && (
                  <SwitchRow
                    label="VAT Return Period Locking"
                    checked={flags.vatLocking}
                    onToggle={() => toggle('vatLocking')}
                  />
                )}
              </div>
            </article>

            {/* Inventory Card */}
            <article className={`${cardSurface} border rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden lg:row-span-2`}>
              <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                  inventory_2
                </span>
                <h2 className="font-title text-title-sm text-light-on-surface">Inventory</h2>
              </header>
              <div className="divide-y divide-hairline-border">
                <SwitchRow
                  label="Maintain Inventory"
                  checked={flags.maintainInventory}
                  onToggle={() => toggle('maintainInventory')}
                />
                <SwitchRow
                  label="Integrate Accounts with Inventory"
                  checked={flags.integrateAccountsInventory}
                  onToggle={() => toggle('integrateAccountsInventory')}
                />
                {showMore && (
                  <SwitchRow
                    label="Enable Multiple Price Levels"
                    checked={flags.multiPriceLevels}
                    onToggle={() => toggle('multiPriceLevels')}
                  />
                )}
                {showAll && (
                  <>
                    <SwitchRow
                      label="Enable Batches"
                      checked={flags.enableBatches}
                      onToggle={() => toggle('enableBatches')}
                    />
                    <SwitchRow
                      label="Maintain Expiry Date for Batches"
                      sublabel="Requires Enable Batches to be active"
                      checked={flags.batchExpiry}
                      disabled={!flags.enableBatches}
                      onToggle={() => toggle('batchExpiry')}
                    />
                  </>
                )}
                {showMore && (
                  <SwitchRow
                    label="Use Discount Column in Invoices"
                    checked={flags.discountColumn}
                    onToggle={() => toggle('discountColumn')}
                  />
                )}
                {showAll && (
                  <SwitchRow
                    label="Use Separate Actual & Billed Quantity Columns"
                    checked={flags.separateActualBilled}
                    onToggle={() => toggle('separateActualBilled')}
                  />
                )}
              </div>
            </article>

            {/* Online Access & Sync Card */}
            <article className={`${cardSurface} border rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden`}>
              <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                  cloud_sync
                </span>
                <h2 className="font-title text-title-sm text-light-on-surface">
                  Online Access &amp; Sync
                </h2>
              </header>
              <div className="divide-y divide-hairline-border">
                <SwitchRow
                  label="Enable Browser Access for Reports"
                  checked={flags.browserReports}
                  onToggle={() => toggle('browserReports')}
                />
                {showMore && (
                  <SwitchRow
                    label="Enable Cloud Remote Access & Sync"
                    checked={flags.cloudSync}
                    onToggle={() => toggle('cloudSync')}
                  />
                )}
              </div>
            </article>

            {/* Others Card */}
            {showAll && (
              <article className={`${cardSurface} border rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden`}>
                <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex items-center gap-gutter-sm">
                  <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                    settings_applications
                  </span>
                  <h2 className="font-title text-title-sm text-light-on-surface">Others</h2>
                </header>
                <div className="divide-y divide-hairline-border">
                  <SwitchRow
                    label="Enable Multiple Addresses"
                    checked={flags.multipleAddresses}
                    onToggle={() => toggle('multipleAddresses')}
                  />
                  <SwitchRow
                    label="Mark Modified Vouchers / Audit Trail"
                    checked={flags.auditTrail}
                    onToggle={() => toggle('auditTrail')}
                  />
                </div>
              </article>
            )}

            {/* Appearance & Theme Card */}
            <article className={`lg:col-span-2 ${cardSurface} border rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden`}>
              <header className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-hairline-border flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-sm">
                  <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                    palette
                  </span>
                  <h2 className="font-title text-title-sm text-light-on-surface">
                    Appearance &amp; Theme
                  </h2>
                </div>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container">
                  {currentAmbient.label} · {currentAccent.label} ·{' '}
                  {surface === 'liquid' ? 'Liquid Glass' : 'High-Contrast Crisp Tables'}
                </span>
              </header>
              <div className="p-gutter-lg grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg">
                {/* Ambient Theme Swatches */}
                <div className="flex flex-col gap-2">
                  <span className="font-label text-label-md text-light-on-surface">
                    Ambient Backdrop
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
                    {AMBIENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAmbient(opt.id)}
                        className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded border text-left transition-all ${
                          ambient === opt.id
                            ? 'border-apple-blue bg-light-primary-container/50'
                            : 'border-hairline-border bg-light-surface hover:bg-light-surface-container-low'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full bg-gradient-to-br ${opt.swatch} ring-1 ring-hairline-border shrink-0`}
                        />
                        <span className="font-label text-label-sm text-light-on-surface">
                          {opt.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Accent Color Picker */}
                <div className="flex flex-col gap-2">
                  <span className="font-label text-label-md text-light-on-surface">
                    Accent Color
                  </span>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {ACCENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAccent(opt.id)}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded border transition-all ${
                          accent === opt.id
                            ? 'border-apple-blue bg-light-primary-container/50'
                            : 'border-hairline-border bg-light-surface hover:bg-light-surface-container-low'
                        }`}
                      >
                        <span className={`w-4 h-4 rounded-full ${opt.dot} ring-2 ring-white shadow-sm`} />
                        <span className="font-label text-label-sm text-light-on-surface">
                          {opt.label}
                        </span>
                      </button>
                    ))}
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    Applies to active dock indicators, focus rings, and primary action buttons
                    across all 24 modules.
                  </p>
                </div>

                {/* Surface Contrast Mode */}
                <div className="flex flex-col gap-2">
                  <span className="font-label text-label-md text-light-on-surface">
                    Surface Contrast Mode
                  </span>
                  <div className="inline-flex flex-col gap-1.5 bg-light-surface-container-low p-1.5 rounded border border-hairline-border">
                    <button
                      type="button"
                      onClick={() => setSurface('liquid')}
                      className={`px-3 py-2 rounded text-left flex items-center justify-between transition-all ${
                        surface === 'liquid'
                          ? 'bg-light-surface text-light-on-surface shadow-sm'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      <div>
                        <div className="font-label text-label-sm font-semibold">Liquid Glass</div>
                        <div className="font-body text-body-sm text-light-on-surface-variant">
                          Translucent frosted cards over ambient backdrop
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-[18px] text-light-primary">
                        blur_on
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSurface('crisp')}
                      className={`px-3 py-2 rounded text-left flex items-center justify-between transition-all ${
                        surface === 'crisp'
                          ? 'bg-light-surface text-light-on-surface shadow-sm'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      <div>
                        <div className="font-label text-label-sm font-semibold">
                          High-Contrast Crisp Tables
                        </div>
                        <div className="font-body text-body-sm text-light-on-surface-variant">
                          Opaque white surfaces for dense OMR ledgers
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-[18px]">contrast</span>
                    </button>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </div>
        {/* Mobile Sticky Action Bar — Stitch Emerald Pill */}
        <div className="lg:hidden fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 right-3 z-30 no-print bg-white/90 backdrop-blur-2xl border border-white/90 rounded-2xl shadow-lg px-3 py-2 flex items-center gap-2">
          <button
            type="button"
            disabled={saving || !isAdmin}
            onClick={handleSaveAll}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-gradient-to-r from-emerald-700 to-teal-700 text-white font-label text-label-sm shadow-sm disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[16px]">save</span>
            <span>{saving ? 'Saving...' : 'Save Profile & Features'}</span>
          </button>
        </div>
      </main>
    </AppShell>
  );
};
