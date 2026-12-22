import React from 'react';
import { useAppState } from '../context/AppContext';
import { triggerPrintPdf } from '../services/reportService';

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function intToWords(n: number): string {
  if (n === 0) return 'Zero';
  if (n < 20) return ONES[n];
  if (n < 100) {
    return `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`;
  }
  if (n < 1000) {
    return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${intToWords(n % 100)}` : ''}`;
  }
  if (n < 1_000_000) {
    return `${intToWords(Math.floor(n / 1000))} Thousand${
      n % 1000 ? ` ${intToWords(n % 1000)}` : ''
    }`;
  }
  return `${intToWords(Math.floor(n / 1_000_000))} Million${
    n % 1_000_000 ? ` ${intToWords(n % 1_000_000)}` : ''
  }`;
}

export function omrAmountInWords(amount: number): string {
  const abs = Math.max(0, Math.round((Math.abs(amount) + Number.EPSILON) * 1000) / 1000);
  const rials = Math.floor(abs);
  const baisa = Math.round((abs - rials) * 1000);
  const rialPart = `Omani Rials ${intToWords(rials)}`;
  const baisaPart = baisa > 0 ? ` and ${String(baisa).padStart(3, '0')}/1000 Baisa` : '';
  return `${rialPart}${baisaPart} Only`;
}

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export interface PrintItemLine {
  item?: string;
  description: string;
  qty: number;
  uom?: string;
  rate: number;
  discountOMR?: number;
  taxableOMR: number;
  vatRate?: number;
  vatOMR: number;
  totalOMR: number;
}

export interface PrintLedgerEntry {
  ledgerName: string;
  narration?: string;
  debit: number;
  credit: number;
}

export interface A4PrintDocumentProps {
  companyName: string;
  companyLegalName?: string | null;
  companyAddress?: string | null;
  companyTrn?: string | null;
  companyCrNo?: string | null;
  companyPhone?: string | null;
  companyEmail?: string | null;
  companyLogoUrl?: string | null;
  documentTitle: string;
  documentNo: string;
  documentDate: string;
  partyLabel?: string;
  partyName: string;
  partyTrn?: string;
  partyAddress?: string;
  projectName?: string;
  extraMeta?: Array<{ label: string; value: string }>;
  itemLines?: PrintItemLine[];
  ledgerEntries?: PrintLedgerEntry[];
  settledBills?: Array<{ refNo: string; date?: string; amount: number }>;
  grossSubtotal?: number;
  lineDiscountTotal?: number;
  overallDiscount?: number;
  netTaxableSubtotal?: number;
  vatTotal?: number;
  grandTotal: number;
  notesOrTerms?: string;
  previewOpen?: boolean;
  onClosePreview?: () => void;
}

export const A4PrintSheet: React.FC<Omit<A4PrintDocumentProps, 'previewOpen' | 'onClosePreview'>> = ({
  companyName,
  companyLegalName,
  companyAddress,
  companyTrn,
  companyCrNo,
  companyPhone,
  companyEmail,
  companyLogoUrl,
  documentTitle,
  documentNo,
  documentDate,
  partyLabel = 'Billed To / Party',
  partyName,
  partyTrn,
  partyAddress,
  projectName,
  extraMeta = [],
  itemLines,
  ledgerEntries,
  settledBills = [],
  grossSubtotal,
  lineDiscountTotal = 0,
  overallDiscount = 0,
  netTaxableSubtotal,
  vatTotal = 0,
  grandTotal,
  notesOrTerms,
}) => {
  const totalDiscounts = (lineDiscountTotal || 0) + (overallDiscount || 0);
  const displayCompanyTitle = companyLegalName || companyName;

  return (
    <div className="bg-white text-gray-900 p-8 border border-gray-300 rounded shadow-sm font-body text-[12px] leading-relaxed">
      {/* Header: Live Cloud Company Identity + Logo + Document Title */}
      <div className="flex items-start justify-between border-b-2 border-gray-900 pb-4 mb-5 gap-4">
        <div className="flex items-start gap-3.5">
          {companyLogoUrl && (
            <img
              src={companyLogoUrl}
              alt={`${companyName} logo`}
              className="max-h-14 max-w-[140px] object-contain rounded-sm border border-gray-200 p-1 bg-white shrink-0"
            />
          )}
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-gray-900 uppercase">
              {displayCompanyTitle}
            </h1>
            {companyLegalName && companyLegalName !== companyName && (
              <p className="text-[11px] font-medium text-gray-700">{companyName}</p>
            )}
            {companyAddress && <p className="text-[11px] text-gray-600 mt-0.5">{companyAddress}</p>}
            <p className="font-mono text-[11px] font-semibold text-gray-800 mt-1">
              {companyCrNo ? `CR No: ${companyCrNo} · ` : ''}
              VATIN / TRN: {companyTrn || 'Exempt / Non-VAT'}
            </p>
            {(companyPhone || companyEmail) && (
              <p className="font-mono text-[11px] text-gray-600 mt-0.5">
                {companyPhone ? `Tel: ${companyPhone}` : ''}
                {companyPhone && companyEmail ? ' · ' : ''}
                {companyEmail ? `Email: ${companyEmail}` : ''}
              </p>
            )}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="inline-block px-3 py-1 bg-gray-900 text-white font-bold text-[13px] tracking-wider uppercase rounded-sm">
            {documentTitle}
          </div>
          <p className="font-mono text-[13px] font-bold text-gray-900 mt-2">{documentNo}</p>
          <p className="font-mono text-[11px] text-gray-600">Date: {documentDate}</p>
        </div>
      </div>

      {/* Party & Metadata Box */}
      <div className="grid grid-cols-2 gap-6 mb-5 p-3.5 border border-gray-300 rounded-sm bg-gray-50/70">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
            {partyLabel}
          </p>
          <p className="text-[14px] font-bold text-gray-900 mt-0.5">{partyName || '—'}</p>
          {partyTrn && (
            <p className="font-mono text-[11px] text-gray-700 mt-0.5">Party TRN: {partyTrn}</p>
          )}
          {partyAddress && <p className="text-[11px] text-gray-600 mt-0.5">{partyAddress}</p>}
          {projectName && (
            <p className="text-[11px] text-gray-700 mt-1">
              <strong>Project / Cost Centre:</strong> {projectName}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1 text-right">
          <div className="flex justify-between border-b border-gray-200 pb-0.5">
            <span className="text-gray-500">Document No:</span>
            <span className="font-mono font-semibold text-gray-900">{documentNo}</span>
          </div>
          <div className="flex justify-between border-b border-gray-200 pb-0.5">
            <span className="text-gray-500">Document Date:</span>
            <span className="font-mono text-gray-900">{documentDate}</span>
          </div>
          {extraMeta.map((m) => (
            <div key={m.label} className="flex justify-between border-b border-gray-200 pb-0.5">
              <span className="text-gray-500">{m.label}:</span>
              <span className="font-mono text-gray-900">{m.value || '—'}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Commercial Item Table */}
      {itemLines && itemLines.length > 0 && (
        <table className="w-full text-left border-collapse border border-gray-300 mb-5">
          <thead>
            <tr className="bg-gray-100 border-b border-gray-300 text-[11px] font-bold text-gray-700 uppercase">
              <th className="py-2 px-2.5 border-r border-gray-300 w-8">#</th>
              <th className="py-2 px-2.5 border-r border-gray-300 w-40">Item</th>
              <th className="py-2 px-2.5 border-r border-gray-300">Description</th>
              <th className="py-2 px-2.5 border-r border-gray-300 text-right w-20">Qty</th>
              <th className="py-2 px-2.5 border-r border-gray-300 text-right w-24">Rate</th>
              <th className="py-2 px-2.5 border-r border-gray-300 text-right w-24">Disc</th>
              <th className="py-2 px-2.5 text-right w-28">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {itemLines.map((line, idx) => {
              const discVal = line.discountOMR && line.discountOMR > 0 ? line.discountOMR : 0;
              const preVatTotal = Math.max(0, Math.round((line.qty * line.rate - discVal + Number.EPSILON) * 1000) / 1000);
              const itemLabel = line.item || line.description;
              const descLabel = line.item ? line.description : '';
              return (
                <tr key={idx}>
                  <td className="py-2 px-2.5 border-r border-gray-200 font-mono text-gray-500">
                    {idx + 1}
                  </td>
                  <td className="py-2 px-2.5 border-r border-gray-200 font-medium text-gray-900">
                    {itemLabel}
                  </td>
                  <td className="py-2 px-2.5 border-r border-gray-200 text-gray-700">
                    {descLabel}
                  </td>
                  <td className="py-2 px-2.5 border-r border-gray-200 font-mono text-right tabular-nums">
                    {line.qty} {line.uom || ''}
                  </td>
                  <td className="py-2 px-2.5 border-r border-gray-200 font-mono text-right tabular-nums">
                    {fmtOMR(line.rate)}
                  </td>
                  <td className="py-2 px-2.5 border-r border-gray-200 font-mono text-right tabular-nums text-gray-600">
                    {fmtOMR(discVal)}
                  </td>
                  <td className="py-2 px-2.5 font-mono text-right font-semibold tabular-nums">
                    {fmtOMR(preVatTotal)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {/* Double-Entry Accounting Voucher Table */}
      {ledgerEntries && ledgerEntries.length > 0 && (
        <table className="w-full text-left border-collapse border border-gray-300 mb-5">
          <thead>
            <tr className="bg-gray-100 border-b border-gray-300 text-[11px] font-bold text-gray-700 uppercase">
              <th className="py-2 px-2.5 border-r border-gray-300 w-10">#</th>
              <th className="py-2 px-2.5 border-r border-gray-300">Particulars / Ledger Account</th>
              <th className="py-2 px-2.5 border-r border-gray-300 text-right w-32">Debit (OMR)</th>
              <th className="py-2 px-2.5 text-right w-32">Credit (OMR)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {ledgerEntries.map((entry, idx) => (
              <tr key={idx}>
                <td className="py-2 px-2.5 border-r border-gray-200 font-mono text-gray-500">
                  {idx + 1}
                </td>
                <td className="py-2 px-2.5 border-r border-gray-200">
                  <div className="font-semibold text-gray-900">
                    {entry.debit > 0 ? `Dr  ${entry.ledgerName}` : `Cr  ${entry.ledgerName}`}
                  </div>
                  {entry.narration && (
                    <div className="text-[11px] text-gray-500">{entry.narration}</div>
                  )}
                </td>
                <td className="py-2 px-2.5 border-r border-gray-200 font-mono text-right tabular-nums">
                  {entry.debit > 0 ? fmtOMR(entry.debit) : '—'}
                </td>
                <td className="py-2 px-2.5 font-mono text-right tabular-nums">
                  {entry.credit > 0 ? fmtOMR(entry.credit) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Bill-Wise Settlements if present */}
      {settledBills.length > 0 && (
        <div className="mb-5 border border-gray-300 rounded-sm p-3 bg-gray-50/50">
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-600 mb-1.5">
            Bill-Wise Invoice / Bill Settlements
          </p>
          <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
            {settledBills.map((b) => (
              <div key={b.refNo} className="flex justify-between border-b border-gray-200 pb-0.5">
                <span>{b.refNo}</span>
                <span className="font-semibold">OMR {fmtOMR(b.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Summary & Amount in Words */}
      <div className="grid grid-cols-12 gap-6 items-start mb-8">
        <div className="col-span-7 flex flex-col gap-2">
          <div className="p-3 border border-gray-300 rounded-sm bg-gray-50">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 block">
              Amount in Words (OMR)
            </span>
            <p className="font-semibold text-gray-900 mt-0.5">{omrAmountInWords(grandTotal)}</p>
          </div>
          {notesOrTerms && (
            <div className="text-[11px] text-gray-600">
              <strong className="text-gray-800">Narration / Terms:</strong> {notesOrTerms}
            </div>
          )}
        </div>

        <div className="col-span-5 border border-gray-300 rounded-sm p-3 flex flex-col gap-1.5">
          {grossSubtotal !== undefined && totalDiscounts > 0 && (
            <div className="flex justify-between text-[11px]">
              <span className="text-gray-600">Gross Amount:</span>
              <span className="font-mono tabular-nums">OMR {fmtOMR(grossSubtotal)}</span>
            </div>
          )}
          {lineDiscountTotal > 0 && (
            <div className="flex justify-between text-[11px] text-red-700">
              <span>Line Discounts:</span>
              <span className="font-mono tabular-nums">-OMR {fmtOMR(lineDiscountTotal)}</span>
            </div>
          )}
          {overallDiscount > 0 && (
            <div className="flex justify-between text-[11px] text-red-700">
              <span>Overall Discount:</span>
              <span className="font-mono tabular-nums">-OMR {fmtOMR(overallDiscount)}</span>
            </div>
          )}
          {netTaxableSubtotal !== undefined && (
            <div className="flex justify-between text-[11px]">
              <span className="text-gray-600">Net Taxable (Ex-VAT):</span>
              <span className="font-mono tabular-nums">OMR {fmtOMR(netTaxableSubtotal)}</span>
            </div>
          )}
          {itemLines && (
            <div className="flex justify-between text-[11px]">
              <span className="text-gray-600">Oman VAT (5%):</span>
              <span className="font-mono tabular-nums">OMR {fmtOMR(vatTotal)}</span>
            </div>
          )}
          <div className="flex justify-between pt-1.5 border-t-2 border-gray-900 font-bold text-[13px] text-gray-900">
            <span>Total (OMR):</span>
            <span className="font-mono tabular-nums">OMR {fmtOMR(grandTotal)}</span>
          </div>
        </div>
      </div>

      {/* Signature Blocks */}
      <div className="grid grid-cols-3 gap-8 pt-10 border-t border-gray-300 text-center text-[11px] text-gray-600">
        <div>
          <div className="border-b border-gray-400 h-8 mb-1.5" />
          <p className="font-semibold text-gray-800">Prepared By</p>
        </div>
        <div>
          <div className="border-b border-gray-400 h-8 mb-1.5" />
          <p className="font-semibold text-gray-800">Checked &amp; Approved By</p>
        </div>
        <div>
          <div className="border-b border-gray-400 h-8 mb-1.5" />
          <p className="font-semibold text-gray-800">Receiver / Party Signature &amp; Stamp</p>
        </div>
      </div>
    </div>
  );
};

export const A4PrintDocument: React.FC<A4PrintDocumentProps> = ({
  previewOpen = false,
  onClosePreview,
  ...rawProps
}) => {
  const { activeCompanyProfile } = useAppState();

  // Pull live Cloud Company Profile & Logo automatically whenever props aren't explicitly overridden
  const sheetProps: Omit<A4PrintDocumentProps, 'previewOpen' | 'onClosePreview'> = {
    ...rawProps,
    companyName: activeCompanyProfile?.name || rawProps.companyName,
    companyLegalName: rawProps.companyLegalName ?? activeCompanyProfile?.legal_name ?? null,
    companyAddress: rawProps.companyAddress ?? activeCompanyProfile?.address ?? null,
    companyTrn: rawProps.companyTrn ?? activeCompanyProfile?.trn ?? null,
    companyCrNo: rawProps.companyCrNo ?? activeCompanyProfile?.cr_no ?? null,
    companyPhone: rawProps.companyPhone ?? activeCompanyProfile?.phone ?? null,
    companyEmail: rawProps.companyEmail ?? activeCompanyProfile?.email ?? null,
    companyLogoUrl: rawProps.companyLogoUrl ?? activeCompanyProfile?.logo_url ?? null,
  };

  return (
    <>
      {/* Dedicated A4 Print DOM (hidden on screen, active on @media print) */}
      <div className="hidden a4-print-root">
        <A4PrintSheet {...sheetProps} />
      </div>

      {/* Optional On-Screen A4 Print Preview Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={`A4 Print Preview — ${sheetProps.documentNo}`}
          onClick={onClosePreview}
        >
          <div
            className="w-full max-w-4xl max-h-[92vh] bg-light-surface border border-hairline-border rounded-lg shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="px-gutter-lg py-gutter-sm bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-light-primary">
                  print
                </span>
                <span className="font-title text-title-sm text-light-on-surface">
                  A4 Print &amp; PDF Preview · {sheetProps.documentTitle} ({sheetProps.documentNo})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    triggerPrintPdf(
                      `${sheetProps.companyName}_${sheetProps.documentTitle}_${sheetProps.documentNo}`
                    )
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm shadow-sm hover:opacity-95"
                >
                  <span className="material-symbols-outlined text-[15px]">picture_as_pdf</span>
                  <span>Print / Save as PDF</span>
                </button>
                <button
                  type="button"
                  onClick={onClosePreview}
                  aria-label="Close print preview"
                  className="px-2.5 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm"
                >
                  Close (Esc)
                </button>
              </div>
            </header>
            <div className="p-6 overflow-y-auto bg-gray-100">
              <div className="max-w-[210mm] mx-auto">
                <A4PrintSheet {...sheetProps} />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
