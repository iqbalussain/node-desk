import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { A4PrintDocument } from '../components/A4PrintDocument';
import { AppShell } from '../components/AppShell';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { QuickPartyModal } from '../components/QuickPartyModal';
import { useAppState } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useVoucherNavigation } from '../hooks/useVoucherNavigation';
import {
  calculateDiscountedDocument,
  fetchDeliveryOrders,
  fetchQuotations,
  fetchTaxInvoices,
  postTaxInvoice,
  roundOMR,
  updateTaxInvoiceInPlace,
  type DeliveryOrderRecord,
  type DiscountMode,
  type QuotationRecord,
  type TaxInvoiceItemLine,
  type TaxInvoiceRecord,
} from '../services/documentChainService';
import {
  fetchItemMasters,
  fetchLedgers,
  type ItemMasterRecord,
  type LedgerRecord,
} from '../services/mastersService';
import { triggerPrintPdf } from '../services/reportService';
import { deleteVoucherAtomic, type VoucherRecord } from '../services/voucherService';

type Stage = 'quote' | 'do' | 'invoice';

interface DirectInvoiceRow {
  localId: number;
  item_id: string | null;
  description: string;
  qty: number;
  uom: string;
  rate: number;
  discount_mode: DiscountMode;
  discount_value: number;
  vat_rate: number;
}

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

const todayISO = () => new Date().toISOString().slice(0, 10);

const makeBlankDirectRow = (localId = Date.now()): DirectInvoiceRow => ({
  localId,
  item_id: null,
  description: '',
  qty: 1,
  uom: 'Pcs',
  rate: 0,
  discount_mode: 'pct',
  discount_value: 0,
  vat_rate: 5,
});

export const DocumentChainWorkspace: React.FC = () => {
  const { activeCompany } = useAppState();
  const { canDelete, canWrite } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const navState = location.state as {
    stage?: Stage;
    preselectDoNo?: string;
    editVoucherId?: string;
  } | null;

  const [stage, setStage] = useState<Stage>(
    navState?.editVoucherId ? 'invoice' : navState?.stage ?? 'invoice'
  );
  const [quotations, setQuotations] = useState<QuotationRecord[]>([]);
  const [deliveryOrders, setDeliveryOrders] = useState<DeliveryOrderRecord[]>([]);
  const [taxInvoices, setTaxInvoices] = useState<TaxInvoiceRecord[]>([]);
  const [catalog, setCatalog] = useState<ItemMasterRecord[]>([]);
  const [customers, setCustomers] = useState<LedgerRecord[]>([]);

  const [selectedDOs, setSelectedDOs] = useState<string[]>(
    navState?.preselectDoNo ? [navState.preselectDoNo] : []
  );
  const [directRows, setDirectRows] = useState<DirectInvoiceRow[]>([makeBlankDirectRow(1)]);
  const [overallDiscountStr, setOverallDiscountStr] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [invoiceNo, setInvoiceNo] = useState(
    () => `INV-2026-${String(Math.floor(200 + Math.random() * 799))}`
  );
  const [invoiceDate, setInvoiceDate] = useState(todayISO);
  const [posting, setPosting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [dataSource, setDataSource] = useState<'supabase' | 'local'>('local');

  // Ctrl+Up / Ctrl+Down Sales Voucher (F8) Scroller
  const nav = useVoucherNavigation({
    companyName: activeCompany,
    voucherType: 'sales',
    initialVoucherId: navState?.editVoucherId ?? null,
    onLoadVoucher: (v: VoucherRecord) => {
      setStage('invoice');
      setInvoiceNo(v.voucher_no);
      setInvoiceDate(v.voucher_date);
      setCustomerName(v.party_name);
      setProjectName(v.project_name);
      setSelectedDOs([]);

      const matchingInv = taxInvoices.find(
        (inv) => inv.voucher_id === v.id || inv.invoice_no === v.voucher_no
      );
      if (matchingInv && matchingInv.items && matchingInv.items.length > 0) {
        setOverallDiscountStr(
          matchingInv.overall_discount > 0 ? matchingInv.overall_discount.toFixed(3) : ''
        );
        setDirectRows(
          matchingInv.items.map((it, idx) => ({
            localId: Date.now() + idx,
            item_id: it.item_id ?? null,
            description: it.description,
            qty: it.qty,
            uom: it.uom || 'Unit',
            rate: it.rate,
            discount_mode: it.discount_mode || 'pct',
            discount_value: it.discount_value || 0,
            vat_rate: it.vat_rate ?? 5,
          }))
        );
      } else {
        setOverallDiscountStr('');
        const exVat = roundOMR(v.taxable_amount || Math.max(0, v.total_debit - v.vat_amount));
        setDirectRows([
          {
            localId: Date.now(),
            item_id: null,
            description: v.narration || `Sales Voucher ${v.voucher_no}`,
            qty: 1,
            uom: 'Job',
            rate: exVat,
            discount_mode: 'pct',
            discount_value: 0,
            vat_rate: v.vat_amount > 0 ? 5 : 0,
          },
        ]);
      }
      setStatusMessage({
        tone: 'info',
        text: `Editing ${v.voucher_no} (${v.voucher_date}) — modify items/discounts and click "Update ${v.voucher_no}" to save in place.`,
      });
    },
    onResetNew: () => {
      setInvoiceNo(`INV-2026-${String(Math.floor(200 + Math.random() * 799))}`);
      setInvoiceDate(todayISO());
      setCustomerName('');
      setProjectName('');
      setSelectedDOs([]);
      setOverallDiscountStr('');
      setDirectRows([makeBlankDirectRow()]);
      setStatusMessage(null);
    },
    onBoundary: (edge) => {
      setStatusMessage({
        tone: 'info',
        text:
          edge === 'first'
            ? 'Reached the earliest saved Sales Voucher (F8).'
            : edge === 'last'
            ? 'Reached the latest saved Sales Voucher (F8).'
            : 'No saved Sales Vouchers yet.',
      });
    },
  });

  const loadChain = async () => {
    const [qRes, doRes, invRes, itemRes, ledRes] = await Promise.all([
      fetchQuotations(activeCompany),
      fetchDeliveryOrders(activeCompany),
      fetchTaxInvoices(activeCompany),
      fetchItemMasters(activeCompany),
      fetchLedgers(activeCompany),
    ]);
    if (qRes.source === 'supabase' && qRes.data) {
      setQuotations(qRes.data);
      setDataSource('supabase');
    }
    if (doRes.source === 'supabase' && doRes.data) {
      setDeliveryOrders(doRes.data);
      setDataSource('supabase');
      if (navState?.preselectDoNo) {
        const pre = doRes.data.find((d) => d.do_no === navState.preselectDoNo);
        if (pre) {
          setCustomerName(pre.customer_name);
          setProjectName(pre.project_name);
          setOverallDiscountStr(pre.overall_discount > 0 ? pre.overall_discount.toFixed(3) : '');
        }
      }
    }
    if (invRes.data) setTaxInvoices(invRes.data);
    if (itemRes.data) setCatalog(itemRes.data);
    if (ledRes.data) {
      setCustomers(ledRes.data.filter((l) => l.group_name === 'Sundry Debtors'));
    }
  };

  useEffect(() => {
    loadChain();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCompany]);

  const toggleDO = (doNum: string) => {
    setSelectedDOs((prev) => {
      const next = prev.includes(doNum) ? prev.filter((x) => x !== doNum) : [...prev, doNum];
      const matching = deliveryOrders.filter((d) => next.includes(d.do_no));
      if (matching.length > 0) {
        setCustomerName(matching[0].customer_name);
        setProjectName(matching[0].project_name);
        const carriedOverall = roundOMR(
          matching.reduce((acc, d) => acc + (d.overall_discount || 0), 0)
        );
        setOverallDiscountStr(carriedOverall > 0 ? carriedOverall.toFixed(3) : '');
      }
      return next;
    });
  };

  const handleConvertSingleDO = (d: DeliveryOrderRecord) => {
    setSelectedDOs([d.do_no]);
    setCustomerName(d.customer_name);
    setProjectName(d.project_name);
    setOverallDiscountStr(d.overall_discount > 0 ? d.overall_discount.toFixed(3) : '');
    setStage('invoice');
    setStatusMessage({
      tone: 'info',
      text: `Carried forward all items, quantities, rates, discounts & VAT from ${d.do_no} into Tax Invoice ${invoiceNo}.`,
    });
  };

  const selectedDoRecords = useMemo(
    () => deliveryOrders.filter((d) => selectedDOs.includes(d.do_no)),
    [deliveryOrders, selectedDOs]
  );

  // Unified discount + Oman 5% VAT calculation (on net taxable amount AFTER line & overall discounts)
  const calc = useMemo(() => {
    const overallOMR = parseFloat(overallDiscountStr) || 0;
    if (selectedDoRecords.length > 0) {
      const rawDoItems: Array<{
        localId: number;
        source_do_id: string | null;
        source_do_no: string;
        item_id: string | null;
        description: string;
        qty: number;
        uom: string;
        rate: number;
        discount_mode: DiscountMode;
        discount_value: number;
        vat_rate: number;
      }> = [];
      let idx = 1;
      selectedDoRecords.forEach((d) => {
        d.items.forEach((it) => {
          rawDoItems.push({
            localId: idx++,
            source_do_id: d.id,
            source_do_no: d.do_no,
            item_id: it.item_id ?? null,
            description: it.description,
            qty: it.delivered_qty,
            uom: it.uom,
            rate: it.rate,
            discount_mode: it.discount_mode || 'pct',
            discount_value: it.discount_value || 0,
            vat_rate: it.vat_rate ?? 5,
          });
        });
      });
      return calculateDiscountedDocument(rawDoItems, overallOMR);
    }

    const rawDirect = directRows.map((r) => ({
      ...r,
      source_do_id: null as string | null,
      source_do_no: 'Direct',
    }));
    return calculateDiscountedDocument(rawDirect, overallOMR);
  }, [selectedDoRecords, directRows, overallDiscountStr]);

  const activeLines: TaxInvoiceItemLine[] = useMemo(() => {
    return calc.lines
      .filter((l) => l.description.trim() && l.qty > 0)
      .map((l) => ({
        source_do_id: l.source_do_id,
        source_do_no: l.source_do_no,
        item_id: l.item_id,
        description: l.description.trim(),
        qty: l.qty,
        uom: l.uom,
        rate: l.rate,
        discount_mode: l.discount_mode,
        discount_value: l.discount_value,
        discount_omr: roundOMR(l.lineDiscountOMR + l.allocatedOverallDisc),
        vat_rate: l.vat_rate,
        ex_vat: l.netTaxable,
        vat_amount: l.vatAmount,
        line_total: l.lineTotal,
      }));
  }, [calc.lines]);

  const selectedCustomerRecord = useMemo(
    () =>
      customers.find((c) => c.name.toLowerCase() === customerName.trim().toLowerCase()) ?? null,
    [customers, customerName]
  );

  const applyCatalogItem = (localId: number, itemId: string) => {
    const item = catalog.find((c) => c.id === itemId);
    if (!item) return;
    setDirectRows((prev) =>
      prev.map((r) =>
        r.localId === localId
          ? {
              ...r,
              item_id: item.id ?? null,
              description: item.name,
              uom: item.uom,
              rate: item.sales_rate || r.rate,
              vat_rate: item.is_taxable && item.tax_treatment === 'standard' ? 5 : 0,
            }
          : r
      )
    );
  };

  const handlePostInvoice = async () => {
    if (!customerName.trim()) {
      setStatusMessage({
        tone: 'error',
        text: 'Please select or enter a Customer Party Ledger before posting.',
      });
      return;
    }
    if (activeLines.length === 0 || calc.grandTotal <= 0) {
      setStatusMessage({
        tone: 'error',
        text: 'Add at least one billable item (with net total > 0) or link a Delivery Order.',
      });
      return;
    }

    setPosting(true);
    const invPayload = {
      invoice_no: invoiceNo,
      invoice_date: invoiceDate,
      customer_name: customerName.trim(),
      project_name: projectName.trim() || 'Head Office',
      linked_do_ids: selectedDoRecords.map((d) => d.id),
      linked_do_nos:
        selectedDoRecords.length > 0 ? selectedDoRecords.map((d) => d.do_no) : ['Direct Invoice'],
      overall_discount: calc.overallDiscount,
      items: activeLines,
    };

    const isEditing = Boolean(nav.activeVoucher?.id);
    const res =
      isEditing && nav.activeVoucher
        ? await updateTaxInvoiceInPlace(activeCompany, nav.activeVoucher.id, invPayload)
        : await postTaxInvoice(activeCompany, invPayload);
    setPosting(false);

    if (res.error || !res.data) {
      setStatusMessage({
        tone: 'error',
        text: res.error || 'Failed to save Tax Invoice.',
      });
      return;
    }

    setStatusMessage({
      tone: 'success',
      text: isEditing
        ? `Updated Tax Invoice ${res.data.invoice_no} in place (OMR ${fmtOMR(
            res.data.grand_total
          )}) and logged before/after snapshot to Audit Trail.`
        : `Tax Invoice ${res.data.invoice_no} posted (OMR ${fmtOMR(
            res.data.grand_total
          )}) with balanced F8 Sales Voucher.`,
    });
    nav.startNew();
    await Promise.all([loadChain(), nav.reloadVouchers()]);
  };

  const handleConfirmDelete = async () => {
    if (!nav.activeVoucher?.id || !canDelete) return;
    const deletedNo = nav.activeVoucher.voucher_no;
    setDeleting(true);
    const res = await deleteVoucherAtomic(nav.activeVoucher.id);
    setDeleting(false);
    setDeleteConfirmOpen(false);
    if (res.error) {
      setStatusMessage({ tone: 'error', text: res.error });
      return;
    }
    nav.startNew();
    await Promise.all([loadChain(), nav.reloadVouchers()]);
    setStatusMessage({
      tone: 'success',
      text: `Deleted Tax Invoice / Sales Voucher ${deletedNo}, reopened any linked DOs, and logged to Audit Trail.`,
    });
  };

  const today = todayISO();

  return (
    <AppShell activeCategory="sales">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-40 lg:pb-28">
        <div className="flex flex-col gap-gutter-lg screen-only">
          {/* Top Segmented Workflow Bar + Direct Creation Shortcuts */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div
              role="tablist"
              aria-label="Document Chain Stages"
              className="inline-flex flex-wrap items-center gap-gutter-xs p-1 rounded bg-light-surface-container border border-hairline-border"
            >
              <button
                type="button"
                role="tab"
                aria-selected={stage === 'quote'}
                onClick={() => setStage('quote')}
                className={`inline-flex items-center gap-1 px-gutter-md py-1 rounded-sm transition-colors ${
                  stage === 'quote'
                    ? 'bg-light-surface text-light-on-surface shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="font-label text-label-md">1. Quotations ({quotations.length})</span>
              </button>
              <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant">
                arrow_forward
              </span>
              <button
                type="button"
                role="tab"
                aria-selected={stage === 'do'}
                onClick={() => setStage('do')}
                className={`inline-flex items-center gap-1 px-gutter-md py-1 rounded-sm transition-colors ${
                  stage === 'do'
                    ? 'bg-light-surface text-light-on-surface shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="font-label text-label-md">
                  2. Delivery Orders ({deliveryOrders.length})
                </span>
              </button>
              <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant">
                arrow_forward
              </span>
              <button
                type="button"
                role="tab"
                aria-selected={stage === 'invoice'}
                onClick={() => setStage('invoice')}
                className={`inline-flex items-center gap-1 px-gutter-md py-1 rounded-sm transition-colors ${
                  stage === 'invoice'
                    ? 'bg-light-surface text-light-on-surface shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="font-label text-label-md">3. Tax Invoices (F8)</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                onClick={() => {
                  nav.startNew();
                  setStage('invoice');
                }}
                className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm shadow-sm hover:opacity-95"
              >
                + Direct Tax Invoice (F8)
              </button>
              <Link
                to="/delivery-notes"
                className="px-3 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
              >
                + Direct DO
              </Link>
              <Link
                to="/purchase-bill"
                className="px-3 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
              >
                + Direct Purchase (F9)
              </Link>
              <span
                className={`font-label text-label-sm px-2.5 py-1 rounded-full ${
                  dataSource === 'supabase'
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                {dataSource === 'supabase' ? 'Cloud Live' : 'Connecting...'}
              </span>
            </div>
          </div>

          {statusMessage && (
            <div
              className={`px-gutter-lg py-gutter-sm rounded border border-hairline-border flex items-center justify-between gap-3 ${
                statusMessage.tone === 'success'
                  ? 'bg-success-container text-on-success-container'
                  : statusMessage.tone === 'error'
                  ? 'bg-light-error-container text-light-on-error-container'
                  : 'bg-light-primary-container text-light-on-primary-container'
              }`}
            >
              <span className="font-label text-label-md">{statusMessage.text}</span>
              <button type="button" onClick={() => setStatusMessage(null)}>
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* STAGE 1: QUOTATIONS PANEL */}
          {stage === 'quote' && (
            <section role="tabpanel" className="flex flex-col gap-gutter-lg">
              <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-md">
                <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-hairline-border pb-gutter-md">
                  <div>
                    <h1 className="font-headline text-headline-lg text-light-on-surface">
                      Sales Quotations
                    </h1>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Convert active quotations to a Delivery Order (discounts carry forward
                      automatically; expired unconverted quotes are excluded from DO dropdowns).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/quotations')}
                    className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 font-label text-label-md"
                  >
                    <span className="material-symbols-outlined text-[16px]">add</span>
                    New Quotation
                  </button>
                </div>

                <div className="border border-hairline-border rounded overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low border-b border-hairline-border">
                      <tr>
                        <th className="px-gutter-md py-gutter-sm text-label-md font-label text-light-on-surface-variant">
                          Quote #
                        </th>
                        <th className="px-gutter-md py-gutter-sm text-label-md font-label text-light-on-surface-variant">
                          Customer
                        </th>
                        <th className="px-gutter-md py-gutter-sm text-label-md font-label text-light-on-surface-variant">
                          Valid Until
                        </th>
                        <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                          Grand Total (OMR)
                        </th>
                        <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                          Status
                        </th>
                        <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-border">
                      {quotations.map((q) => {
                        const isExpired =
                          Boolean(q.valid_until && q.valid_until < today) &&
                          q.status !== 'converted';
                        return (
                          <tr key={q.id} className="hover:bg-light-surface-container-low">
                            <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-primary">
                              {q.quote_no}
                            </td>
                            <td className="px-gutter-md py-gutter-sm font-title text-title-sm">
                              {q.customer_name}
                            </td>
                            <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
                              {q.valid_until || '—'}
                            </td>
                            <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums font-medium">
                              {fmtOMR(q.grand_total)}
                            </td>
                            <td className="px-gutter-md py-gutter-sm text-right">
                              <span
                                className={`px-2 py-0.5 rounded-full font-label text-label-sm capitalize ${
                                  isExpired
                                    ? 'bg-light-error-container text-light-on-error-container'
                                    : 'bg-light-primary-container text-light-on-primary-container'
                                }`}
                              >
                                {isExpired ? 'Expired' : q.status}
                              </span>
                            </td>
                            <td className="px-gutter-md py-gutter-sm text-right">
                              <button
                                type="button"
                                disabled={isExpired}
                                onClick={() =>
                                  navigate('/delivery-notes', { state: { fromQuotation: q } })
                                }
                                className="px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                {isExpired ? 'Expired' : 'Convert to DO →'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </article>
            </section>
          )}

          {/* STAGE 2: DELIVERY ORDERS PANEL (ALL DOs CONVERTIBLE) */}
          {stage === 'do' && (
            <section role="tabpanel" className="flex flex-col gap-gutter-lg">
              <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
                <div className="flex flex-wrap items-center justify-between gap-gutter-md mb-4">
                  <div>
                    <h1 className="font-headline text-headline-lg text-light-on-surface mb-1">
                      Delivery Orders (DO)
                    </h1>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Every Delivery Order (direct or from Quotation) carries items, rates &amp;
                      discounts into a Tax Invoice in one click.
                    </p>
                  </div>
                  <div className="flex items-center gap-gutter-sm">
                    <button
                      type="button"
                      onClick={() => navigate('/delivery-notes')}
                      className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-label text-label-md text-light-on-surface"
                    >
                      + Direct Delivery Order
                    </button>
                    <button
                      type="button"
                      onClick={() => setStage('invoice')}
                      className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 font-label text-label-md"
                    >
                      Bill Selected DOs ({selectedDOs.length})
                    </button>
                  </div>
                </div>
                <div className="border border-hairline-border rounded overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low border-b border-hairline-border">
                      <tr>
                        <th className="px-gutter-md py-gutter-sm w-10" />
                        <th className="px-gutter-md py-gutter-sm text-label-md font-label text-light-on-surface-variant">
                          DO #
                        </th>
                        <th className="px-gutter-md py-gutter-sm text-label-md font-label text-light-on-surface-variant">
                          Customer &amp; Site
                        </th>
                        <th className="px-gutter-md py-gutter-sm text-label-md font-label text-light-on-surface-variant">
                          Date
                        </th>
                        <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                          Net Taxable (ex-VAT)
                        </th>
                        <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                          Status
                        </th>
                        <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-border">
                      {deliveryOrders.map((d) => (
                        <tr key={d.id} className="hover:bg-light-surface-container-low">
                          <td className="px-gutter-md py-gutter-sm">
                            <input
                              type="checkbox"
                              checked={selectedDOs.includes(d.do_no)}
                              onChange={() => toggleDO(d.do_no)}
                              className="rounded-sm text-light-primary"
                            />
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-primary">
                            {d.do_no}
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-body-md">
                            <div className="font-medium">{d.customer_name}</div>
                            <div className="text-body-sm text-light-on-surface-variant">
                              {d.project_name} · {d.items.length} item(s)
                            </div>
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-body-md tabular-nums">
                            {d.dispatch_date}
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                            OMR {fmtOMR(d.subtotal_ex_vat)}
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-right">
                            <span
                              className={`px-2 py-0.5 rounded-full text-label-sm font-label ${
                                d.status === 'invoiced'
                                  ? 'bg-success-container text-on-success-container'
                                  : 'bg-warning-container text-on-warning-container'
                              }`}
                            >
                              {d.status === 'invoiced' ? 'Invoiced' : 'Pending Invoice'}
                            </span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-right">
                            <button
                              type="button"
                              onClick={() => handleConvertSingleDO(d)}
                              className="px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:opacity-95"
                            >
                              Convert to Tax Invoice →
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>
            </section>
          )}

          {/* STAGE 3: TAX INVOICE PANEL (DIRECT OR FROM DO) */}
          {stage === 'invoice' && (
            <section role="tabpanel" className="flex flex-col gap-gutter-lg">
              <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-lg">
                <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
                  <div>
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <h1 className="font-headline text-headline-lg text-light-on-surface">
                        Tax Invoice · {invoiceNo}
                      </h1>
                      <span
                        className={`inline-flex items-center gap-1 font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                          nav.isViewingSaved
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-light-primary-container text-light-on-primary-container'
                        }`}
                      >
                        {nav.isViewingSaved ? (
                          <>
                            <span className="material-symbols-outlined text-[13px]">edit_note</span>
                            Editing {invoiceNo} ({(nav.cursor ?? 0) + 1}/{nav.totalCount})
                          </>
                        ) : selectedDoRecords.length > 0 ? (
                          `From ${selectedDoRecords.length} DO(s)`
                        ) : (
                          'Direct Sales (F8)'
                        )}
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Oman 5% VAT calculated on net taxable value after line &amp; overall discounts
                      · Press{' '}
                      <kbd className="font-mono text-[11px] px-1 rounded bg-light-surface-container border border-hairline-border">
                        Ctrl+↑
                      </kbd>{' '}
                      /{' '}
                      <kbd className="font-mono text-[11px] px-1 rounded bg-light-surface-container border border-hairline-border">
                        Ctrl+↓
                      </kbd>{' '}
                      to scroll saved Sales Vouchers.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    <button
                      type="button"
                      onClick={nav.goPrevious}
                      title="Previous Sales Voucher (Ctrl+Up)"
                      className="px-2 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low"
                    >
                      <span className="material-symbols-outlined text-[16px]">arrow_upward</span>
                    </button>
                    <button
                      type="button"
                      onClick={nav.goNext}
                      title="Next Sales Voucher (Ctrl+Down)"
                      className="px-2 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low"
                    >
                      <span className="material-symbols-outlined text-[16px]">arrow_downward</span>
                    </button>
                    <input
                      type="date"
                      value={invoiceDate}
                      onChange={(e) => setInvoiceDate(e.target.value)}
                      className="px-3 py-1.5 rounded bg-light-surface border border-hairline-border font-mono text-mono-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low font-label text-label-sm text-light-on-surface"
                    >
                      <span className="material-symbols-outlined text-[16px]">visibility</span>
                      <span>Preview A4</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerPrintPdf(`${activeCompany}_TAX_INVOICE_${invoiceNo}`)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border hover:bg-light-surface-container-low font-label text-label-sm text-light-primary"
                    >
                      <span className="material-symbols-outlined text-[16px]">picture_as_pdf</span>
                      <span>Print / Save PDF</span>
                    </button>
                    {nav.isViewingSaved && canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmOpen(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-error-container text-light-on-error-container border border-hairline-border font-label text-label-sm hover:opacity-90"
                      >
                        <span className="material-symbols-outlined text-[15px]">delete</span>
                        <span>Delete</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={posting || !canWrite}
                      onClick={handlePostInvoice}
                      className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 disabled:opacity-60"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        check
                      </span>
                      <span className="font-label text-label-md">
                        {posting
                          ? 'Saving...'
                          : nav.isViewingSaved
                          ? `Update ${invoiceNo} (Ctrl+A)`
                          : 'Save & Post Voucher (Ctrl+A)'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Optional DO Link + Editable Customer & Project Metadata */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-start bg-light-surface-container-low p-gutter-md rounded border border-hairline-border">
                  <div className="lg:col-span-4 relative">
                    <label className="block text-label-md font-label text-light-on-surface mb-1">
                      Optional: Link Delivery Order (DO #)
                    </label>
                    <button
                      type="button"
                      onClick={() => setDropdownOpen((v) => !v)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded bg-light-surface border border-hairline-border text-left shadow-sm"
                    >
                      <div className="flex flex-wrap items-center gap-1">
                        {selectedDOs.length === 0 ? (
                          <span className="text-body-sm text-light-on-surface-variant">
                            Direct Invoice (No DO linked)
                          </span>
                        ) : (
                          selectedDOs.map((doNum) => (
                            <span
                              key={doNum}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-light-primary-container text-light-on-primary-container text-mono-sm font-mono"
                            >
                              {doNum}
                            </span>
                          ))
                        )}
                      </div>
                      <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant">
                        expand_more
                      </span>
                    </button>
                    {dropdownOpen && (
                      <div className="absolute left-0 right-0 mt-1 bg-light-surface border border-hairline-border rounded shadow-lg p-2 z-20 flex flex-col gap-1 max-h-60 overflow-y-auto">
                        {deliveryOrders.map((opt) => (
                          <label
                            key={opt.id}
                            className="flex items-center gap-2 px-2 py-1 rounded-sm hover:bg-light-surface-container-low cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={selectedDOs.includes(opt.do_no)}
                              onChange={() => toggleDO(opt.do_no)}
                              className="rounded-sm text-light-primary"
                            />
                            <span className="text-body-sm font-mono">{opt.do_no}</span>
                            <span className="text-body-sm text-light-on-surface-variant ml-auto tabular-nums">
                              OMR {fmtOMR(opt.subtotal_ex_vat)}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-4">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-label-md font-label text-light-on-surface">
                        Customer Party Ledger <span className="text-light-error">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setPartyModalOpen(true)}
                        className="font-label text-label-sm text-light-primary hover:underline"
                      >
                        + New Customer
                      </button>
                    </div>
                    <input
                      type="text"
                      list="inv-customer-list"
                      placeholder="Select or type customer..."
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-md"
                    />
                    <datalist id="inv-customer-list">
                      {customers.map((c) => (
                        <option key={c.id} value={c.name} />
                      ))}
                    </datalist>
                  </div>

                  <div className="lg:col-span-4">
                    <label className="block text-label-md font-label text-light-on-surface mb-1">
                      Project / Cost Centre
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Al Khoudh Commercial Tower"
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      className="w-full rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-md"
                    />
                  </div>
                </div>

                {/* Line Items Grid (Direct editable rows OR auto-populated DO rows) */}
                {selectedDoRecords.length === 0 ? (
                  <div className="bg-white/75 md:bg-transparent border border-white/90 md:border-hairline-border rounded-2xl md:rounded overflow-hidden">
                    <div className="px-3.5 md:px-gutter-md py-2 bg-white/55 md:bg-light-surface-container-low border-b border-hairline-border/70 flex items-center justify-between">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        <span className="md:hidden">Line Items ({directRows.length})</span>
                        <span className="hidden md:inline">Direct Tax Invoice Line Items (% or flat OMR discount before 5% VAT)</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDirectRows((prev) => [...prev, makeBlankDirectRow()])
                        }
                        className="font-label text-label-sm text-emerald-700 md:text-light-primary hover:underline"
                      >
                        + Add Line
                      </button>
                    </div>

                    {/* Mobile Stacked Line Item Cards (< 768px) — Stitch Layout */}
                    <div className="md:hidden divide-y divide-hairline-border/70">
                      {directRows.map((r, idx) => {
                        const lineCalc = calc.lines[idx];
                        return (
                          <div key={r.localId} className="p-3.5 flex flex-col gap-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                                {catalog.length > 0 && (
                                  <select
                                    value={r.item_id ?? ''}
                                    onChange={(e) => applyCatalogItem(r.localId, e.target.value)}
                                    className="w-full min-h-9 px-2.5 py-1 rounded-xl border border-hairline-border bg-white/90 font-label text-label-sm text-emerald-800"
                                  >
                                    <option value="">— Pick from Item Master —</option>
                                    {catalog.map((c) => (
                                      <option key={c.id ?? c.sku} value={c.id ?? ''}>
                                        {c.sku} · {c.name} ({c.is_taxable ? '5%' : '0%'})
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <input
                                  type="text"
                                  placeholder="Item or service description..."
                                  value={r.description}
                                  onChange={(e) =>
                                    setDirectRows((prev) =>
                                      prev.map((x) =>
                                        x.localId === r.localId
                                          ? { ...x, description: e.target.value }
                                          : x
                                      )
                                    )
                                  }
                                  className="w-full min-h-9 px-2.5 py-1 rounded-xl border border-hairline-border bg-white/85 text-body-sm"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setDirectRows((prev) => prev.filter((x) => x.localId !== r.localId))
                                }
                                aria-label="Remove line"
                                className="p-1.5 rounded-full bg-light-error-container/50 text-light-error shrink-0"
                              >
                                <span className="material-symbols-outlined text-[16px]">delete</span>
                              </button>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <label className="flex flex-col gap-0.5">
                                <span className="font-label text-[10px] text-light-on-surface-variant">Qty ({r.uom})</span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step="0.001"
                                  value={r.qty}
                                  onChange={(e) =>
                                    setDirectRows((prev) =>
                                      prev.map((x) =>
                                        x.localId === r.localId
                                          ? { ...x, qty: parseFloat(e.target.value) || 0 }
                                          : x
                                      )
                                    )
                                  }
                                  className="min-h-9 w-full px-2 py-1 rounded-xl border border-hairline-border bg-white/90 font-mono text-mono-sm text-right"
                                />
                              </label>
                              <label className="flex flex-col gap-0.5">
                                <span className="font-label text-[10px] text-light-on-surface-variant">Rate (OMR)</span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step="0.001"
                                  value={r.rate}
                                  onChange={(e) =>
                                    setDirectRows((prev) =>
                                      prev.map((x) =>
                                        x.localId === r.localId
                                          ? { ...x, rate: parseFloat(e.target.value) || 0 }
                                          : x
                                      )
                                    )
                                  }
                                  className="min-h-9 w-full px-2 py-1 rounded-xl border border-hairline-border bg-white/90 font-mono text-mono-sm text-right"
                                />
                              </label>
                              <label className="flex flex-col gap-0.5">
                                <span className="font-label text-[10px] text-light-on-surface-variant">VAT %</span>
                                <select
                                  value={r.vat_rate}
                                  onChange={(e) =>
                                    setDirectRows((prev) =>
                                      prev.map((x) =>
                                        x.localId === r.localId
                                          ? { ...x, vat_rate: parseFloat(e.target.value) || 0 }
                                          : x
                                      )
                                    )
                                  }
                                  className="min-h-9 w-full px-2 py-1 rounded-xl border border-hairline-border bg-white/90 font-mono text-mono-sm"
                                >
                                  <option value={5}>5%</option>
                                  <option value={0}>0%</option>
                                </select>
                              </label>
                            </div>
                            <div className="flex items-center justify-between pt-1">
                              <span className="font-label text-[11px] text-light-on-surface-variant">
                                Line Total (incl. VAT)
                              </span>
                              <span className="font-mono text-title-sm font-semibold tabular-nums text-emerald-700">
                                OMR {fmtOMR(lineCalc?.lineTotal ?? 0)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Table (>= 768px) */}
                    <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-light-surface-container-low border-b border-hairline-border">
                        <tr>
                          <th className="px-gutter-md py-gutter-sm text-label-sm font-label text-light-on-surface-variant">
                            Item &amp; Description
                          </th>
                          <th className="px-gutter-md py-gutter-sm w-20 text-right text-label-sm font-label text-light-on-surface-variant">
                            Qty
                          </th>
                          <th className="px-gutter-md py-gutter-sm w-20 text-label-sm font-label text-light-on-surface-variant">
                            UOM
                          </th>
                          <th className="px-gutter-md py-gutter-sm w-28 text-right text-label-sm font-label text-light-on-surface-variant">
                            Rate (OMR)
                          </th>
                          <th className="px-gutter-md py-gutter-sm w-36 text-right text-label-sm font-label text-light-on-surface-variant">
                            Discount
                          </th>
                          <th className="px-gutter-md py-gutter-sm w-20 text-right text-label-sm font-label text-light-on-surface-variant">
                            VAT %
                          </th>
                          <th className="px-gutter-md py-gutter-sm w-32 text-right text-label-sm font-label text-light-on-surface-variant">
                            Line Total
                          </th>
                          <th className="w-10" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline-border">
                        {directRows.map((r, idx) => {
                          const lineCalc = calc.lines[idx];
                          return (
                            <tr key={r.localId}>
                              <td className="px-gutter-md py-gutter-sm">
                                <div className="flex flex-col gap-1">
                                  {catalog.length > 0 && (
                                    <select
                                      value={r.item_id ?? ''}
                                      onChange={(e) => applyCatalogItem(r.localId, e.target.value)}
                                      className="w-full px-2 py-1 rounded border border-hairline-border bg-light-surface-container-low font-label text-label-sm text-light-primary"
                                    >
                                      <option value="">— Pick from Item Master —</option>
                                      {catalog.map((c) => (
                                        <option key={c.id ?? c.sku} value={c.id ?? ''}>
                                          {c.sku} · {c.name} ({c.is_taxable ? '5%' : '0%'})
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  <input
                                    type="text"
                                    placeholder="Item or service description..."
                                    value={r.description}
                                    onChange={(e) =>
                                      setDirectRows((prev) =>
                                        prev.map((x) =>
                                          x.localId === r.localId
                                            ? { ...x, description: e.target.value }
                                            : x
                                        )
                                      )
                                    }
                                    className="w-full px-2 py-1 rounded border border-hairline-border text-body-sm"
                                  />
                                </div>
                              </td>
                              <td className="px-gutter-md py-gutter-sm">
                                <input
                                  type="number" inputMode="decimal"
                                  step="0.001"
                                  value={r.qty}
                                  onChange={(e) =>
                                    setDirectRows((prev) =>
                                      prev.map((x) =>
                                        x.localId === r.localId
                                          ? { ...x, qty: parseFloat(e.target.value) || 0 }
                                          : x
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm text-right"
                                />
                              </td>
                              <td className="px-gutter-md py-gutter-sm">
                                <input
                                  type="text"
                                  value={r.uom}
                                  onChange={(e) =>
                                    setDirectRows((prev) =>
                                      prev.map((x) =>
                                        x.localId === r.localId ? { ...x, uom: e.target.value } : x
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1 rounded border border-hairline-border text-body-sm"
                                />
                              </td>
                              <td className="px-gutter-md py-gutter-sm">
                                <input
                                  type="number" inputMode="decimal"
                                  step="0.001"
                                  value={r.rate}
                                  onChange={(e) =>
                                    setDirectRows((prev) =>
                                      prev.map((x) =>
                                        x.localId === r.localId
                                          ? { ...x, rate: parseFloat(e.target.value) || 0 }
                                          : x
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm text-right"
                                />
                              </td>
                              <td className="px-gutter-md py-gutter-sm">
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number" inputMode="decimal"
                                    step="0.001"
                                    min={0}
                                    aria-label="Line discount"
                                    value={r.discount_value}
                                    onChange={(e) =>
                                      setDirectRows((prev) =>
                                        prev.map((x) =>
                                          x.localId === r.localId
                                            ? {
                                                ...x,
                                                discount_value: Math.max(
                                                  0,
                                                  parseFloat(e.target.value) || 0
                                                ),
                                              }
                                            : x
                                        )
                                      )
                                    }
                                    className="w-20 px-2 py-1 rounded border border-hairline-border font-mono text-mono-sm text-right"
                                  />
                                  <select
                                    aria-label="Line discount mode"
                                    value={r.discount_mode}
                                    onChange={(e) =>
                                      setDirectRows((prev) =>
                                        prev.map((x) =>
                                          x.localId === r.localId
                                            ? {
                                                ...x,
                                                discount_mode: e.target.value as DiscountMode,
                                              }
                                            : x
                                        )
                                      )
                                    }
                                    className="px-1.5 py-1 rounded border border-hairline-border font-mono text-mono-sm bg-light-surface"
                                  >
                                    <option value="pct">%</option>
                                    <option value="omr">OMR</option>
                                  </select>
                                </div>
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right">
                                <select
                                  value={r.vat_rate}
                                  onChange={(e) =>
                                    setDirectRows((prev) =>
                                      prev.map((x) =>
                                        x.localId === r.localId
                                          ? { ...x, vat_rate: parseFloat(e.target.value) || 0 }
                                          : x
                                      )
                                    )
                                  }
                                  className="px-1.5 py-1 rounded border border-hairline-border font-mono text-mono-sm bg-light-surface"
                                >
                                  <option value={5}>5%</option>
                                  <option value={0}>0%</option>
                                </select>
                              </td>
                              <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right font-medium">
                                {fmtOMR(lineCalc ? lineCalc.lineTotal : 0)}
                              </td>
                              <td className="px-2 py-gutter-sm text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDirectRows((prev) =>
                                      prev.length > 1
                                        ? prev.filter((x) => x.localId !== r.localId)
                                        : prev
                                    )
                                  }
                                  className="text-light-on-surface-variant hover:text-light-error"
                                >
                                  <span className="material-symbols-outlined text-[16px]">
                                    delete
                                  </span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    </div>
                  </div>
                ) : (
                  <div className="border border-hairline-border rounded overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-light-surface-container-low border-b border-hairline-border">
                        <tr>
                          <th className="px-gutter-md py-gutter-sm text-label-md font-label text-light-on-surface-variant">
                            Source DO
                          </th>
                          <th className="px-gutter-md py-gutter-sm text-label-md font-label text-light-on-surface-variant">
                            Item &amp; Description
                          </th>
                          <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                            Qty
                          </th>
                          <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                            Rate (OMR)
                          </th>
                          <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                            Disc (OMR)
                          </th>
                          <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                            Net Taxable
                          </th>
                          <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                            VAT (OMR)
                          </th>
                          <th className="px-gutter-md py-gutter-sm text-right text-label-md font-label text-light-on-surface-variant">
                            Line Total (OMR)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline-border">
                        {activeLines.map((line, idx) => (
                          <tr key={`${line.source_do_no}-${idx}`}>
                            <td className="px-gutter-md py-gutter-md font-mono text-mono-sm text-light-primary">
                              {line.source_do_no}
                            </td>
                            <td className="px-gutter-md py-gutter-md text-body-md text-light-on-surface">
                              {line.description} ({line.vat_rate}%)
                            </td>
                            <td className="px-gutter-md py-gutter-md text-right font-mono text-mono-sm tabular-nums">
                              {line.qty} {line.uom}
                            </td>
                            <td className="px-gutter-md py-gutter-md text-right font-mono text-mono-sm tabular-nums">
                              {fmtOMR(line.rate)}
                            </td>
                            <td className="px-gutter-md py-gutter-md text-right font-mono text-mono-sm tabular-nums text-light-error">
                              {line.discount_omr && line.discount_omr > 0
                                ? `-${fmtOMR(line.discount_omr)}`
                                : '0.000'}
                            </td>
                            <td className="px-gutter-md py-gutter-md text-right font-mono text-mono-sm tabular-nums">
                              {fmtOMR(line.ex_vat)}
                            </td>
                            <td className="px-gutter-md py-gutter-md text-right font-mono text-mono-sm tabular-nums">
                              {fmtOMR(line.vat_amount)}
                            </td>
                            <td className="px-gutter-md py-gutter-md text-right font-mono text-mono-sm font-medium tabular-nums">
                              {fmtOMR(line.line_total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Totals Summary with Overall Discount */}
                <div className="flex justify-end">
                  <div className="w-88 bg-light-surface-container-low border border-hairline-border rounded p-gutter-md flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Gross Amount
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                        OMR {fmtOMR(calc.grossSubtotal)}
                      </span>
                    </div>
                    {calc.lineDiscountTotal > 0 && (
                      <div className="flex items-center justify-between text-light-error">
                        <span className="font-body text-body-sm">Line Discounts</span>
                        <span className="font-mono text-mono-sm tabular-nums">
                          -OMR {fmtOMR(calc.lineDiscountTotal)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor="inv-overall-discount"
                        className="font-body text-body-sm text-light-on-surface-variant"
                      >
                        Overall Discount (OMR)
                      </label>
                      <input
                        id="inv-overall-discount"
                        type="number" inputMode="decimal"
                        step="0.001"
                        min={0}
                        placeholder="0.000"
                        value={overallDiscountStr}
                        onChange={(e) => setOverallDiscountStr(e.target.value)}
                        className="w-28 px-2 py-1 rounded border border-hairline-border bg-light-surface font-mono text-mono-sm tabular-nums text-right"
                      />
                    </div>
                    <div className="flex items-center justify-between border-t border-hairline-border pt-1.5">
                      <span className="font-body text-body-md text-light-on-surface-variant">
                        Net Taxable (ex-VAT)
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface tabular-nums font-semibold">
                        OMR {fmtOMR(calc.netTaxableSubtotal)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-body text-body-md text-light-on-surface-variant">
                        Oman VAT (5%)
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                        OMR {fmtOMR(calc.vatTotal)}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-hairline-border flex items-center justify-between">
                      <span className="font-title text-title-sm text-light-on-surface">
                        Grand Total
                      </span>
                      <span className="font-headline text-headline-md text-light-primary tabular-nums">
                        OMR {fmtOMR(calc.grandTotal)}
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            </section>
          )}
        </div>

        {/* Inline New Customer Modal */}
        <QuickPartyModal
          open={partyModalOpen}
          companyName={activeCompany}
          defaultKind="customer"
          onClose={() => setPartyModalOpen(false)}
          onSaved={(saved) => {
            setCustomers((prev) => [...prev, saved]);
            setCustomerName(saved.name);
          }}
        />

        {/* Admin-Only Delete Voucher Confirmation */}
        <ConfirmDeleteModal
          open={deleteConfirmOpen}
          voucherNo={invoiceNo}
          voucherTypeLabel="TAX INVOICE (F8)"
          partyName={customerName}
          amountOMR={calc.grandTotal}
          deleting={deleting}
          onCancel={() => setDeleteConfirmOpen(false)}
          onConfirm={handleConfirmDelete}
        />

        {/* Print-Ready A4 Tax Invoice Sheet & Preview Modal */}
        <A4PrintDocument
          companyName={activeCompany}
          documentTitle="TAX INVOICE"
          documentNo={invoiceNo}
          documentDate={invoiceDate}
          partyLabel="Billed To (Customer)"
          partyName={customerName || '—'}
          partyTrn={selectedCustomerRecord?.trn || undefined}
          partyAddress={selectedCustomerRecord?.address || undefined}
          projectName={projectName || undefined}
          extraMeta={[
            {
              label: 'Linked DO(s)',
              value:
                selectedDoRecords.length > 0
                  ? selectedDoRecords.map((d) => d.do_no).join(', ')
                  : 'Direct Tax Invoice',
            },
          ]}
          itemLines={activeLines.map((l) => ({
            description: l.description,
            qty: l.qty,
            uom: l.uom,
            rate: l.rate,
            discountOMR: l.discount_omr || 0,
            taxableOMR: l.ex_vat,
            vatRate: l.vat_rate,
            vatOMR: l.vat_amount,
            totalOMR: l.line_total,
          }))}
          grossSubtotal={calc.grossSubtotal}
          lineDiscountTotal={calc.lineDiscountTotal}
          overallDiscount={calc.overallDiscount}
          netTaxableSubtotal={calc.netTaxableSubtotal}
          vatTotal={calc.vatTotal}
          grandTotal={calc.grandTotal}
          notesOrTerms="Compliant with Sultanate of Oman Tax Authority (OTA) 5% VAT invoicing requirements."
          previewOpen={previewOpen}
          onClosePreview={() => setPreviewOpen(false)}
        />
        {/* Mobile Sticky Action Bar */}
        <div className="lg:hidden fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 right-3 z-30 no-print bg-light-surface/95 backdrop-blur-xl border border-hairline-border rounded-xl shadow-lg px-3 py-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-light-surface-container border border-hairline-border font-label text-label-sm text-light-on-surface"
          >
            <span className="material-symbols-outlined text-[16px]">print</span>
            <span>Preview PDF</span>
          </button>
          <button
            type="button"
            disabled={posting || !canWrite}
            onClick={handlePostInvoice}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-light-primary text-light-on-primary font-label text-label-sm shadow-sm disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[16px]">save</span>
            <span>{posting ? 'Saving...' : 'Save / Post'}</span>
          </button>
        </div>
      </main>
    </AppShell>
  );
};
