import React, { useEffect, useState } from 'react';
import {
  inferNatureFromGroup,
  saveLedger,
  type DrCrType,
  type LedgerRecord,
} from '../services/mastersService';

export type CashBankKind = 'bank' | 'cash';

interface QuickCashBankModalProps {
  open: boolean;
  companyName: string;
  defaultKind?: CashBankKind;
  onClose: () => void;
  onSaved: (saved: LedgerRecord) => void;
}

export const QuickCashBankModal: React.FC<QuickCashBankModalProps> = ({
  open,
  companyName,
  defaultKind = 'bank',
  onClose,
  onSaved,
}) => {
  const [kind, setKind] = useState<CashBankKind>(defaultKind);
  const [name, setName] = useState('');
  const [bankAccountNo, setBankAccountNo] = useState('');
  const [iban, setIban] = useState('');
  const [openingBal, setOpeningBal] = useState('');
  const [openingDrCr, setOpeningDrCr] = useState<DrCrType>('Dr');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setKind(defaultKind);
    setName('');
    setBankAccountNo('');
    setIban('');
    setOpeningBal('');
    setOpeningDrCr('Dr');
    setError(null);
  }, [open, defaultKind]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a Cash or Bank Ledger Name.');
      return;
    }

    const groupName = kind === 'bank' ? 'Bank Accounts' : 'Cash-in-Hand';
    setSaving(true);
    setError(null);

    const res = await saveLedger(companyName, {
      group_name: groupName,
      nature: inferNatureFromGroup(groupName),
      name: name.trim(),
      opening_balance: parseFloat(openingBal) || 0,
      opening_drcr: openingDrCr,
      credit_limit: 0,
      credit_days: 0,
      default_tax_rate: 0,
      bill_wise_enabled: false,
      cost_centre_enabled: false,
      bank_account_no: kind === 'bank' ? bankAccountNo.trim() || null : null,
      iban: kind === 'bank' ? iban.trim() || null : null,
    });
    setSaving(false);

    if (res.error || !res.data) {
      setError(res.error || 'Could not save Cash/Bank ledger.');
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
      aria-label="Create Cash or Bank Account"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-light-surface border border-hairline-border rounded-lg shadow-2xl p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-center justify-between border-b border-hairline-border pb-gutter-sm">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              New Cash / Bank Account
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Saves directly to the Cloud Database under{' '}
              {kind === 'bank' ? 'Bank Accounts' : 'Cash-in-Hand'}.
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

        <div
          role="tablist"
          aria-label="Account type"
          className="grid grid-cols-2 p-1 rounded-md bg-light-surface-container border border-hairline-border"
        >
          <button
            type="button"
            role="tab"
            aria-selected={kind === 'bank'}
            onClick={() => setKind('bank')}
            className={`py-1.5 rounded font-label text-label-md transition-colors ${
              kind === 'bank'
                ? 'bg-light-surface text-light-primary shadow-sm'
                : 'text-light-on-surface-variant'
            }`}
          >
            Bank Account
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={kind === 'cash'}
            onClick={() => setKind('cash')}
            className={`py-1.5 rounded font-label text-label-md transition-colors ${
              kind === 'cash'
                ? 'bg-light-surface text-light-primary shadow-sm'
                : 'text-light-on-surface-variant'
            }`}
          >
            Cash-in-Hand / Petty Cash
          </button>
        </div>

        {error && (
          <div className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-label text-label-sm">
            {error}
          </div>
        )}

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface">
            Account / Ledger Name <span className="text-light-error">*</span>
          </span>
          <input
            type="text"
            required
            autoFocus
            placeholder={
              kind === 'bank'
                ? 'e.g. Sohar International — Corporate OMR A/C'
                : 'e.g. Sohar Site Petty Cash'
            }
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-md focus:outline-none focus:ring-2 focus:ring-apple-blue"
          />
        </label>

        {kind === 'bank' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Bank Account No.
              </span>
              <input
                type="text"
                placeholder="e.g. 0311-0944821-001"
                value={bankAccountNo}
                onChange={(e) => setBankAccountNo(e.target.value)}
                className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Oman IBAN
              </span>
              <input
                type="text"
                placeholder="e.g. OM44027031109448210001"
                value={iban}
                onChange={(e) => setIban(e.target.value)}
                className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm"
              />
            </label>
          </div>
        )}

        <div className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Opening Balance (OMR)
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              step="0.001"
              placeholder="0.000"
              value={openingBal}
              onChange={(e) => setOpeningBal(e.target.value)}
              className="w-full rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-mono text-mono-sm text-right"
            />
            <select
              value={openingDrCr}
              onChange={(e) => setOpeningDrCr(e.target.value as DrCrType)}
              className="rounded border border-hairline-border bg-light-surface px-2.5 py-1.5 font-mono text-mono-sm"
            >
              <option value="Dr">Dr</option>
              <option value="Cr">Cr</option>
            </select>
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
            {saving ? 'Saving...' : 'Save Account'}
          </button>
        </div>
      </form>
    </div>
  );
};
