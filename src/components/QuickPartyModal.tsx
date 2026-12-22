import React, { useEffect, useState } from 'react';
import {
  inferNatureFromGroup,
  saveLedger,
  type DrCrType,
  type LedgerRecord,
} from '../services/mastersService';

export type PartyKind = 'customer' | 'supplier';

interface QuickPartyModalProps {
  open: boolean;
  companyName: string;
  defaultKind?: PartyKind;
  editLedger?: LedgerRecord | null;
  onClose: () => void;
  onSaved: (saved: LedgerRecord) => void;
}

export const QuickPartyModal: React.FC<QuickPartyModalProps> = ({
  open,
  companyName,
  defaultKind = 'customer',
  editLedger = null,
  onClose,
  onSaved,
}) => {
  const [kind, setKind] = useState<PartyKind>(defaultKind);
  const [name, setName] = useState('');
  const [trn, setTrn] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [openingBal, setOpeningBal] = useState('');
  const [openingDrCr, setOpeningDrCr] = useState<DrCrType>(
    defaultKind === 'customer' ? 'Dr' : 'Cr'
  );
  const [creditDays, setCreditDays] = useState('30');
  const [creditLimit, setCreditLimit] = useState('25000');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editLedger) {
      const isSupplier = editLedger.group_name === 'Sundry Creditors';
      setKind(isSupplier ? 'supplier' : 'customer');
      setName(editLedger.name);
      setTrn(editLedger.trn || '');
      setContactPerson(editLedger.contact_person || '');
      setPhone(editLedger.phone || '');
      setEmail(editLedger.email || '');
      setAddress(editLedger.address || '');
      setOpeningBal(editLedger.opening_balance > 0 ? editLedger.opening_balance.toFixed(3) : '');
      setOpeningDrCr(editLedger.opening_drcr);
      setCreditDays(String(editLedger.credit_days ?? 30));
      setCreditLimit(String(editLedger.credit_limit ?? 25000));
    } else {
      setKind(defaultKind);
      setName('');
      setTrn('');
      setContactPerson('');
      setPhone('');
      setEmail('');
      setAddress('');
      setOpeningBal('');
      setOpeningDrCr(defaultKind === 'customer' ? 'Dr' : 'Cr');
      setCreditDays('30');
      setCreditLimit('25000');
    }
  }, [open, defaultKind, editLedger]);

  if (!open) return null;

  const handleKindSwitch = (next: PartyKind) => {
    setKind(next);
    if (!editLedger) {
      setOpeningDrCr(next === 'customer' ? 'Dr' : 'Cr');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter the Customer or Supplier name.');
      return;
    }

    const groupName = kind === 'customer' ? 'Sundry Debtors' : 'Sundry Creditors';
    setSaving(true);
    setError(null);

    const res = await saveLedger(companyName, {
      id: editLedger?.id,
      group_name: groupName,
      nature: inferNatureFromGroup(groupName),
      name: name.trim(),
      opening_balance: parseFloat(openingBal) || 0,
      opening_drcr: openingDrCr,
      credit_limit: parseFloat(creditLimit) || 0,
      credit_days: parseInt(creditDays, 10) || 30,
      default_tax_rate: 5,
      bill_wise_enabled: true,
      cost_centre_enabled: false,
      trn: trn.trim() || null,
      contact_person: contactPerson.trim() || null,
      phone: phone.trim() || null,
      email: email.trim() || null,
      address: address.trim() || null,
    });

    setSaving(false);
    if (res.error || !res.data) {
      setError(res.error || 'Failed to save party ledger.');
      return;
    }

    onSaved(res.data);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={editLedger ? 'Edit Party Ledger' : 'Create Customer or Supplier'}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-light-surface border border-hairline-border rounded-lg shadow-2xl p-gutter-lg flex flex-col gap-gutter-md max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-hairline-border pb-gutter-sm">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              {editLedger
                ? `Edit ${kind === 'customer' ? 'Customer' : 'Supplier'}`
                : `New ${kind === 'customer' ? 'Customer' : 'Supplier'} (Alt+C)`}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Saves directly to the Cloud Database under{' '}
              {kind === 'customer' ? 'Sundry Debtors' : 'Sundry Creditors'}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-light-on-surface-variant hover:text-light-on-surface"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Party Type Segmented Pill */}
        <div
          role="tablist"
          aria-label="Party type"
          className="grid grid-cols-2 p-1 rounded-md bg-light-surface-container border border-hairline-border"
        >
          <button
            type="button"
            role="tab"
            aria-selected={kind === 'customer'}
            onClick={() => handleKindSwitch('customer')}
            className={`py-1.5 rounded font-label text-label-md transition-colors ${
              kind === 'customer'
                ? 'bg-light-surface text-light-primary shadow-sm'
                : 'text-light-on-surface-variant'
            }`}
          >
            Customer (Sundry Debtor)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={kind === 'supplier'}
            onClick={() => handleKindSwitch('supplier')}
            className={`py-1.5 rounded font-label text-label-md transition-colors ${
              kind === 'supplier'
                ? 'bg-light-surface text-light-primary shadow-sm'
                : 'text-light-on-surface-variant'
            }`}
          >
            Supplier (Sundry Creditor)
          </button>
        </div>

        {error && (
          <div className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-label text-label-sm">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
          <label className="sm:col-span-2 flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface">
              {kind === 'customer' ? 'Customer' : 'Supplier'} Legal / Trade Name{' '}
              <span className="text-light-error">*</span>
            </span>
            <input
              type="text"
              required
              autoFocus
              placeholder={
                kind === 'customer'
                  ? 'e.g. Muscat Coastal Engineering LLC'
                  : 'e.g. Sohar Cement & Aggregates SPC'
              }
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-md focus:outline-none focus:ring-2 focus:ring-apple-blue"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Oman VAT / TRN Number
            </span>
            <input
              type="text"
              placeholder="e.g. OM11004829100001"
              value={trn}
              onChange={(e) => setTrn(e.target.value)}
              className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Contact Person
            </span>
            <input
              type="text"
              placeholder="e.g. Eng. Salim Al-Riyami"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Phone / WhatsApp
            </span>
            <input
              type="text"
              placeholder="e.g. +968 9942 1830"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">Email</span>
            <input
              type="email"
              placeholder="accounts@company.om"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-sm"
            />
          </label>

          <label className="sm:col-span-2 flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Address (Muscat / Oman)
            </span>
            <input
              type="text"
              placeholder="Building / Way / Industrial Area, Sultanate of Oman"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 text-body-sm"
            />
          </label>

          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Opening Balance (OMR)
            </span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                step="0.001"
                placeholder="0.000"
                value={openingBal}
                onChange={(e) => setOpeningBal(e.target.value)}
                className="w-full rounded border border-hairline-border bg-light-surface px-2.5 py-1.5 font-mono text-mono-sm text-right"
              />
              <select
                value={openingDrCr}
                onChange={(e) => setOpeningDrCr(e.target.value as DrCrType)}
                className="rounded border border-hairline-border bg-light-surface px-2 py-1.5 font-mono text-mono-sm"
              >
                <option value="Dr">Dr</option>
                <option value="Cr">Cr</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Credit Days
              </span>
              <input
                type="number"
                min={0}
                value={creditDays}
                onChange={(e) => setCreditDays(e.target.value)}
                className="rounded border border-hairline-border bg-light-surface px-2.5 py-1.5 font-mono text-mono-sm text-right"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Limit (OMR)
              </span>
              <input
                type="number"
                min={0}
                step="100"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                className="rounded border border-hairline-border bg-light-surface px-2.5 py-1.5 font-mono text-mono-sm text-right"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-gutter-sm pt-2 border-t border-hairline-border">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-label text-label-md"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md shadow-sm hover:opacity-95 disabled:opacity-60"
          >
            {saving ? 'Saving...' : editLedger ? 'Update Party' : 'Save Party'}
          </button>
        </div>
      </form>
    </div>
  );
};
