import React from 'react';

interface ConfirmDeleteModalProps {
  open: boolean;
  voucherNo: string;
  voucherTypeLabel: string;
  partyName?: string;
  amountOMR?: number;
  deleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  open,
  voucherNo,
  voucherTypeLabel,
  partyName,
  amountOMR,
  deleting = false,
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`Confirm delete ${voucherNo}`}
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-light-surface border border-hairline-border rounded-lg shadow-2xl p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]">warning</span>
          </span>
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Delete {voucherTypeLabel} {voucherNo}?
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
              This Admin-only action permanently deletes{' '}
              <strong className="font-mono text-light-on-surface">{voucherNo}</strong>
              {partyName ? ` (${partyName})` : ''}
              {amountOMR !== undefined ? ` for OMR ${fmtOMR(amountOMR)}` : ''}, reverses any linked
              bill-wise allocations or invoice settlements, and records a full snapshot in the
              immutable Audit Log.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-gutter-sm pt-2 border-t border-hairline-border">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-label text-label-md text-light-on-surface"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-error text-white font-label text-label-md shadow-sm hover:opacity-95 disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[16px]">delete_forever</span>
            <span>{deleting ? 'Deleting...' : 'Confirm Delete'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
