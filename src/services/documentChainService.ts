import {
  formatSupabaseError,
  getSupabaseConfigError,
  supabase,
} from '../lib/supabase';
import { logAuditEvent } from './auditService';
import type { ServiceResult } from './mastersService';
import {
  postBalancedVoucher,
  updateBalancedVoucher,
  type VoucherEntryInput,
} from './voucherService';

export type DiscountMode = 'pct' | 'omr';

export const roundOMR = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

export interface DiscountCalcInputLine {
  qty: number;
  rate: number;
  discount_mode?: DiscountMode;
  discount_value?: number;
  vat_rate: number;
}

export interface DiscountCalcLineResult {
  gross: number;
  lineDiscountOMR: number;
  netAfterLineDisc: number;
  allocatedOverallDisc: number;
  netTaxable: number;
  vatAmount: number;
  lineTotal: number;
}

/**
 * Computes exact 3-decimal OMR line discounts (% or flat OMR) + proportional overall discount,
 * ensuring Oman 5% VAT is strictly calculated on the net taxable amount AFTER all discounts.
 */
export function calculateDiscountedDocument<T extends DiscountCalcInputLine>(
  lines: T[],
  overallDiscountOMR = 0
): {
  lines: Array<T & DiscountCalcLineResult>;
  grossSubtotal: number;
  lineDiscountTotal: number;
  overallDiscount: number;
  netTaxableSubtotal: number;
  vatTotal: number;
  grandTotal: number;
} {
  let grossSubtotal = 0;
  let lineDiscountTotal = 0;
  let sumAfterLineDisc = 0;

  const stage1 = lines.map((l) => {
    const gross = roundOMR(Math.max(0, l.qty) * Math.max(0, l.rate));
    const dVal = Math.max(0, l.discount_value || 0);
    const dMode: DiscountMode = l.discount_mode || 'pct';
    const lineDiscountOMR =
      dMode === 'pct'
        ? roundOMR(gross * (Math.min(100, dVal) / 100))
        : roundOMR(Math.min(gross, dVal));
    const netAfterLineDisc = roundOMR(Math.max(0, gross - lineDiscountOMR));

    grossSubtotal = roundOMR(grossSubtotal + gross);
    lineDiscountTotal = roundOMR(lineDiscountTotal + lineDiscountOMR);
    sumAfterLineDisc = roundOMR(sumAfterLineDisc + netAfterLineDisc);

    return { ...l, gross, lineDiscountOMR, netAfterLineDisc };
  });

  const overallDiscount = roundOMR(Math.min(sumAfterLineDisc, Math.max(0, overallDiscountOMR)));

  let netTaxableSubtotal = 0;
  let vatTotal = 0;
  let remainingOverall = overallDiscount;

  const finalLines = stage1.map((l, idx) => {
    let allocatedOverallDisc = 0;
    if (overallDiscount > 0 && sumAfterLineDisc > 0) {
      if (idx === stage1.length - 1) {
        allocatedOverallDisc = roundOMR(Math.min(l.netAfterLineDisc, remainingOverall));
      } else {
        allocatedOverallDisc = roundOMR(
          overallDiscount * (l.netAfterLineDisc / sumAfterLineDisc)
        );
        remainingOverall = roundOMR(Math.max(0, remainingOverall - allocatedOverallDisc));
      }
    }
    const netTaxable = roundOMR(Math.max(0, l.netAfterLineDisc - allocatedOverallDisc));
    const vatAmount = roundOMR(netTaxable * ((l.vat_rate ?? 5) / 100));
    const lineTotal = roundOMR(netTaxable + vatAmount);

    netTaxableSubtotal = roundOMR(netTaxableSubtotal + netTaxable);
    vatTotal = roundOMR(vatTotal + vatAmount);

    return {
      ...l,
      allocatedOverallDisc,
      netTaxable,
      vatAmount,
      lineTotal,
    };
  });

  return {
    lines: finalLines,
    grossSubtotal,
    lineDiscountTotal,
    overallDiscount,
    netTaxableSubtotal,
    vatTotal,
    grandTotal: roundOMR(netTaxableSubtotal + vatTotal),
  };
}

export interface QuotationItemLine {
  id?: string;
  item_id?: string | null;
  description: string;
  qty: number;
  uom: string;
  rate: number;
  discount_pct: number;
  discount_mode?: DiscountMode;
  discount_value?: number;
  vat_rate: number;
  line_total?: number;
}

export interface QuotationRecord {
  id: string;
  company_id: string;
  quote_no: string;
  quote_date: string;
  valid_until: string | null;
  customer_name: string;
  project_name: string;
  overall_discount: number;
  subtotal: number;
  vat_amount: number;
  grand_total: number;
  status: 'draft' | 'sent' | 'approved' | 'converted' | 'expired';
  terms?: string | null;
  items: QuotationItemLine[];
}

export interface DeliveryOrderItemLine {
  id?: string;
  quotation_item_id?: string | null;
  item_id?: string | null;
  description: string;
  ordered_qty: number;
  prev_delivered_qty: number;
  delivered_qty: number;
  uom: string;
  rate: number;
  discount_mode?: DiscountMode;
  discount_value?: number;
  vat_rate: number;
}

export interface DeliveryOrderRecord {
  id: string;
  company_id: string;
  do_no: string;
  dispatch_date: string;
  quotation_id?: string | null;
  customer_name: string;
  project_name: string;
  vehicle_receiver: string;
  overall_discount: number;
  subtotal_ex_vat: number;
  status: 'draft' | 'dispatched' | 'pending_invoice' | 'invoiced';
  items: DeliveryOrderItemLine[];
}

export interface TaxInvoiceItemLine {
  id?: string;
  source_do_id?: string | null;
  source_do_no?: string;
  item_id?: string | null;
  description: string;
  qty: number;
  uom: string;
  rate: number;
  discount_mode?: DiscountMode;
  discount_value?: number;
  discount_omr?: number;
  vat_rate: number;
  ex_vat: number;
  vat_amount: number;
  line_total: number;
}

export interface TaxInvoiceRecord {
  id: string;
  company_id: string;
  invoice_no: string;
  invoice_date: string;
  customer_name: string;
  project_name: string;
  voucher_id?: string | null;
  linked_do_ids: string[];
  overall_discount: number;
  subtotal_ex_vat: number;
  vat_amount: number;
  grand_total: number;
  paid_amount: number;
  status: 'draft' | 'posted' | 'paid' | 'cancelled';
  items?: TaxInvoiceItemLine[];
}

async function resolveCompanyId(
  companyName: string
): Promise<{ id: string | null; error: string | null }> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { id: null, error: cfgErr };

  const { data: existing, error: selErr } = await supabase
    .from('companies')
    .select('id')
    .eq('name', companyName)
    .maybeSingle();

  if (selErr) return { id: null, error: formatSupabaseError(selErr) };
  if (existing?.id) return { id: existing.id as string, error: null };

  const { data: firstAny, error: anyErr } = await supabase
    .from('companies')
    .select('id')
    .limit(1)
    .maybeSingle();

  if (anyErr) return { id: null, error: formatSupabaseError(anyErr) };
  return { id: (firstAny?.id as string) ?? null, error: null };
}

export async function fetchQuotations(
  companyName: string
): Promise<ServiceResult<QuotationRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) return { data: null, error: cmpErr, source: 'local' };

  const { data, error } = await supabase
    .from('quotations')
    .select(
      `
      id, company_id, quote_no, quote_date, valid_until, customer_name, project_name,
      overall_discount, subtotal, vat_amount, grand_total, status, terms,
      quotation_items (id, item_id, description, qty, uom, rate, discount_pct, discount_mode, discount_value, vat_rate, line_total)
    `
    )
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };

  const mapped: QuotationRecord[] = (data || []).map((q: Record<string, unknown>) => ({
    id: q.id as string,
    company_id: q.company_id as string,
    quote_no: q.quote_no as string,
    quote_date: q.quote_date as string,
    valid_until: (q.valid_until as string | null) ?? null,
    customer_name: (q.customer_name as string) || 'Oman Infrastructure Co. LLC',
    project_name: (q.project_name as string) || 'Al Khoudh Commercial Tower',
    overall_discount: Number(q.overall_discount) || 0,
    subtotal: Number(q.subtotal) || 0,
    vat_amount: Number(q.vat_amount) || 0,
    grand_total: Number(q.grand_total) || 0,
    status: (q.status as QuotationRecord['status']) || 'draft',
    terms: (q.terms as string | null) ?? null,
    items: ((q.quotation_items as Array<Record<string, unknown>>) || []).map((it) => {
      const mode = ((it.discount_mode as DiscountMode) || 'pct') as DiscountMode;
      const val =
        Number(it.discount_value) > 0
          ? Number(it.discount_value)
          : Number(it.discount_pct) || 0;
      return {
        id: it.id as string,
        item_id: (it.item_id as string | null) ?? null,
        description: it.description as string,
        qty: Number(it.qty) || 0,
        uom: (it.uom as string) || 'Unit',
        rate: Number(it.rate) || 0,
        discount_pct: mode === 'pct' ? val : 0,
        discount_mode: mode,
        discount_value: val,
        vat_rate: Number(it.vat_rate ?? 5),
        line_total: Number(it.line_total) || 0,
      };
    }),
  }));

  return { data: mapped, error: null, source: 'supabase' };
}

export async function saveQuotation(
  companyName: string,
  payload: {
    quote_no: string;
    quote_date: string;
    valid_until: string;
    customer_name: string;
    project_name: string;
    overall_discount?: number;
    status?: QuotationRecord['status'];
    terms?: string;
    items: QuotationItemLine[];
  }
): Promise<ServiceResult<QuotationRecord>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) return { data: null, error: cmpErr, source: 'local' };

  const calc = calculateDiscountedDocument(
    payload.items.map((it) => ({
      ...it,
      discount_mode: it.discount_mode || 'pct',
      discount_value: it.discount_value ?? it.discount_pct ?? 0,
    })),
    payload.overall_discount || 0
  );

  const { data: qData, error: qErr } = await supabase
    .from('quotations')
    .upsert(
      {
        company_id: companyId,
        quote_no: payload.quote_no.trim(),
        quote_date: payload.quote_date,
        valid_until: payload.valid_until || null,
        customer_name: payload.customer_name,
        project_name: payload.project_name,
        overall_discount: calc.overallDiscount,
        subtotal: calc.netTaxableSubtotal,
        vat_amount: calc.vatTotal,
        grand_total: calc.grandTotal,
        status: payload.status || 'approved',
        terms: payload.terms || null,
      },
      { onConflict: 'company_id,quote_no' }
    )
    .select()
    .single();

  if (qErr || !qData) {
    return { data: null, error: formatSupabaseError(qErr), source: 'local' };
  }

  const quotationId = qData.id as string;
  await supabase.from('quotation_items').delete().eq('quotation_id', quotationId);

  const lineRows = calc.lines.map((it) => ({
    quotation_id: quotationId,
    item_id: it.item_id || null,
    description: it.description,
    qty: roundOMR(it.qty),
    uom: it.uom || 'Unit',
    rate: roundOMR(it.rate),
    discount_pct: it.discount_mode === 'pct' ? it.discount_value || 0 : 0,
    discount_mode: it.discount_mode || 'pct',
    discount_value: roundOMR(it.discount_value || 0),
    vat_rate: it.vat_rate ?? 5,
    line_total: it.lineTotal,
  }));

  if (lineRows.length > 0) {
    const { error: liErr } = await supabase.from('quotation_items').insert(lineRows);
    if (liErr) return { data: null, error: formatSupabaseError(liErr), source: 'local' };
  }

  await logAuditEvent(companyName, {
    action: 'Created',
    entity_type: 'quotation',
    entity_id: quotationId,
    entity_ref: qData.quote_no as string,
    summary: `Saved Quotation ${qData.quote_no as string} for ${payload.customer_name} (OMR ${calc.grandTotal.toFixed(3)})`,
    after_data: {
      quote_no: qData.quote_no,
      customer_name: payload.customer_name,
      overall_discount: calc.overallDiscount,
      subtotal_net_taxable: calc.netTaxableSubtotal,
      vat_amount: calc.vatTotal,
      grand_total: calc.grandTotal,
    },
  });

  return {
    data: {
      id: quotationId,
      company_id: companyId,
      quote_no: qData.quote_no as string,
      quote_date: qData.quote_date as string,
      valid_until: qData.valid_until as string | null,
      customer_name: payload.customer_name,
      project_name: payload.project_name,
      overall_discount: calc.overallDiscount,
      subtotal: calc.netTaxableSubtotal,
      vat_amount: calc.vatTotal,
      grand_total: calc.grandTotal,
      status: (qData.status as QuotationRecord['status']) || 'approved',
      terms: payload.terms || null,
      items: calc.lines.map((l) => ({ ...l, line_total: l.lineTotal })),
    },
    error: null,
    source: 'supabase',
  };
}

export async function fetchDeliveryOrders(
  companyName: string
): Promise<ServiceResult<DeliveryOrderRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) return { data: null, error: cmpErr, source: 'local' };

  const { data, error } = await supabase
    .from('delivery_orders')
    .select(
      `
      id, company_id, do_no, dispatch_date, quotation_id,
      customer_name, project_name, vehicle_receiver, overall_discount, subtotal_ex_vat, status,
      delivery_order_items (
        id, quotation_item_id, item_id, description, ordered_qty, prev_delivered_qty, delivered_qty, uom, rate, discount_mode, discount_value, vat_rate
      )
    `
    )
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };

  const mapped: DeliveryOrderRecord[] = (data || []).map((d: Record<string, unknown>) => ({
    id: d.id as string,
    company_id: d.company_id as string,
    do_no: d.do_no as string,
    dispatch_date: d.dispatch_date as string,
    quotation_id: (d.quotation_id as string | null) ?? null,
    customer_name: (d.customer_name as string) || 'Oman Infrastructure Co. LLC',
    project_name: (d.project_name as string) || 'Al Khoudh Commercial Tower',
    vehicle_receiver: (d.vehicle_receiver as string) || '',
    overall_discount: Number(d.overall_discount) || 0,
    subtotal_ex_vat: Number(d.subtotal_ex_vat) || 0,
    status: (d.status as DeliveryOrderRecord['status']) || 'pending_invoice',
    items: ((d.delivery_order_items as Array<Record<string, unknown>>) || []).map((it) => ({
      id: it.id as string,
      quotation_item_id: (it.quotation_item_id as string | null) ?? null,
      item_id: (it.item_id as string | null) ?? null,
      description: it.description as string,
      ordered_qty: Number(it.ordered_qty) || 0,
      prev_delivered_qty: Number(it.prev_delivered_qty) || 0,
      delivered_qty: Number(it.delivered_qty) || 0,
      uom: (it.uom as string) || 'Unit',
      rate: Number(it.rate) || 0,
      discount_mode: ((it.discount_mode as DiscountMode) || 'pct') as DiscountMode,
      discount_value: Number(it.discount_value) || 0,
      vat_rate: Number(it.vat_rate ?? 5),
    })),
  }));

  return { data: mapped, error: null, source: 'supabase' };
}

export async function saveDeliveryOrder(
  companyName: string,
  payload: {
    do_no: string;
    dispatch_date: string;
    quotation_id?: string | null;
    customer_name: string;
    project_name: string;
    vehicle_receiver: string;
    overall_discount?: number;
    items: DeliveryOrderItemLine[];
  }
): Promise<ServiceResult<DeliveryOrderRecord>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) return { data: null, error: cmpErr, source: 'local' };

  const calc = calculateDiscountedDocument(
    payload.items.map((it) => ({
      ...it,
      qty: it.delivered_qty,
    })),
    payload.overall_discount || 0
  );

  const { data: dData, error: dErr } = await supabase
    .from('delivery_orders')
    .upsert(
      {
        company_id: companyId,
        do_no: payload.do_no.trim(),
        dispatch_date: payload.dispatch_date,
        quotation_id: payload.quotation_id || null,
        customer_name: payload.customer_name,
        project_name: payload.project_name,
        vehicle_receiver: payload.vehicle_receiver,
        overall_discount: calc.overallDiscount,
        subtotal_ex_vat: calc.netTaxableSubtotal,
        status: 'pending_invoice',
      },
      { onConflict: 'company_id,do_no' }
    )
    .select()
    .single();

  if (dErr || !dData) {
    return { data: null, error: formatSupabaseError(dErr), source: 'local' };
  }

  const doId = dData.id as string;
  await supabase.from('delivery_order_items').delete().eq('delivery_order_id', doId);

  const lineRows = payload.items
    .filter((it) => it.delivered_qty > 0)
    .map((it) => ({
      delivery_order_id: doId,
      quotation_item_id: it.quotation_item_id || null,
      item_id: it.item_id || null,
      description: it.description,
      ordered_qty: roundOMR(it.ordered_qty),
      prev_delivered_qty: roundOMR(it.prev_delivered_qty),
      delivered_qty: roundOMR(it.delivered_qty),
      uom: it.uom || 'Unit',
      rate: roundOMR(it.rate),
      discount_mode: it.discount_mode || 'pct',
      discount_value: roundOMR(it.discount_value || 0),
      vat_rate: it.vat_rate ?? 5,
    }));

  if (lineRows.length > 0) {
    const { error: liErr } = await supabase.from('delivery_order_items').insert(lineRows);
    if (liErr) return { data: null, error: formatSupabaseError(liErr), source: 'local' };
  }

  if (payload.quotation_id) {
    await supabase
      .from('quotations')
      .update({ status: 'converted' })
      .eq('id', payload.quotation_id);
  }

  await logAuditEvent(companyName, {
    action: 'Created',
    entity_type: 'delivery_order',
    entity_id: doId,
    entity_ref: dData.do_no as string,
    summary: `Dispatched Delivery Order ${dData.do_no as string} for ${payload.customer_name} (OMR ${calc.netTaxableSubtotal.toFixed(3)} net ex-VAT)`,
    after_data: {
      do_no: dData.do_no,
      customer_name: payload.customer_name,
      overall_discount: calc.overallDiscount,
      subtotal_ex_vat: calc.netTaxableSubtotal,
      items_count: lineRows.length,
    },
  });

  return {
    data: {
      id: doId,
      company_id: companyId,
      do_no: dData.do_no as string,
      dispatch_date: dData.dispatch_date as string,
      quotation_id: payload.quotation_id || null,
      customer_name: payload.customer_name,
      project_name: payload.project_name,
      vehicle_receiver: payload.vehicle_receiver,
      overall_discount: calc.overallDiscount,
      subtotal_ex_vat: calc.netTaxableSubtotal,
      status: 'pending_invoice',
      items: payload.items,
    },
    error: null,
    source: 'supabase',
  };
}

export async function fetchTaxInvoices(
  companyName: string
): Promise<ServiceResult<TaxInvoiceRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) return { data: null, error: cmpErr, source: 'local' };

  const { data, error } = await supabase
    .from('tax_invoices')
    .select(
      `
      id, company_id, invoice_no, invoice_date, customer_name, project_name,
      voucher_id, linked_do_ids, overall_discount, subtotal_ex_vat, vat_amount, grand_total, paid_amount, status,
      tax_invoice_items (
        id, source_do_id, item_id, description, qty, uom, rate, discount_mode, discount_value, vat_rate, ex_vat, vat_amount, line_total
      )
    `
    )
    .eq('company_id', companyId)
    .neq('status', 'cancelled')
    .order('invoice_date', { ascending: false });

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };

  const mapped: TaxInvoiceRecord[] = (data || []).map((inv: Record<string, unknown>) => ({
    id: inv.id as string,
    company_id: inv.company_id as string,
    invoice_no: inv.invoice_no as string,
    invoice_date: inv.invoice_date as string,
    customer_name: (inv.customer_name as string) || 'Customer',
    project_name: (inv.project_name as string) || 'Head Office',
    voucher_id: (inv.voucher_id as string | null) ?? null,
    linked_do_ids: ((inv.linked_do_ids as string[]) || []),
    overall_discount: Number(inv.overall_discount) || 0,
    subtotal_ex_vat: Number(inv.subtotal_ex_vat) || 0,
    vat_amount: Number(inv.vat_amount) || 0,
    grand_total: Number(inv.grand_total) || 0,
    paid_amount: Number(inv.paid_amount) || 0,
    status: (inv.status as TaxInvoiceRecord['status']) || 'posted',
    items: ((inv.tax_invoice_items as Array<Record<string, unknown>>) || []).map((it) => ({
      id: it.id as string,
      source_do_id: (it.source_do_id as string | null) ?? null,
      item_id: (it.item_id as string | null) ?? null,
      description: (it.description as string) || '',
      qty: Number(it.qty) || 0,
      uom: (it.uom as string) || 'Unit',
      rate: Number(it.rate) || 0,
      discount_mode: ((it.discount_mode as DiscountMode) || 'pct') as DiscountMode,
      discount_value: Number(it.discount_value) || 0,
      vat_rate: Number(it.vat_rate ?? 5),
      ex_vat: Number(it.ex_vat) || 0,
      vat_amount: Number(it.vat_amount) || 0,
      line_total: Number(it.line_total) || 0,
    })),
  }));

  return { data: mapped, error: null, source: 'supabase' };
}

export async function updateTaxInvoiceInPlace(
  companyName: string,
  voucherId: string,
  payload: {
    invoice_no: string;
    invoice_date: string;
    customer_name: string;
    project_name: string;
    linked_do_ids: string[];
    linked_do_nos: string[];
    overall_discount?: number;
    items: TaxInvoiceItemLine[];
  }
): Promise<ServiceResult<TaxInvoiceRecord>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) return { data: null, error: cmpErr, source: 'local' };

  if (payload.items.length === 0) {
    return {
      data: null,
      error: 'Add at least one billable line item before updating.',
      source: 'local',
    };
  }

  const subtotalExVat = roundOMR(payload.items.reduce((acc, it) => acc + it.ex_vat, 0));
  const vatAmount = roundOMR(payload.items.reduce((acc, it) => acc + it.vat_amount, 0));
  const grandTotal = roundOMR(subtotalExVat + vatAmount);

  const entries: VoucherEntryInput[] = [
    {
      ledger_name: payload.customer_name,
      group_name: 'Sundry Debtors',
      nature: 'assets' as const,
      debit: grandTotal,
      credit: 0,
      line_narration: `Tax Invoice ${payload.invoice_no}`,
    },
    {
      ledger_name: 'Construction Contract Sales',
      group_name: 'Sales Accounts',
      nature: 'income' as const,
      debit: 0,
      credit: subtotalExVat,
      line_narration: `Net Taxable Sales (${payload.linked_do_nos.join(', ')})`,
    },
  ];
  if (vatAmount > 0) {
    entries.push({
      ledger_name: 'Oman VAT Output (5%)',
      group_name: 'Duties & Taxes',
      nature: 'liabilities' as const,
      debit: 0,
      credit: vatAmount,
      line_narration: 'Oman 5% Output VAT',
    });
  }

  const voucherRes = await updateBalancedVoucher(voucherId, {
    voucher_no: payload.invoice_no,
    voucher_type: 'sales',
    voucher_date: payload.invoice_date,
    party_name: payload.customer_name,
    project_name: payload.project_name,
    reference_no: payload.linked_do_nos.join(', '),
    payment_mode: 'Credit',
    narration: `Tax Invoice ${payload.invoice_no} (${payload.linked_do_nos.join(', ')})`,
    taxable_amount: subtotalExVat,
    vat_amount: vatAmount,
    status: 'modified',
    entries,
  });

  if (voucherRes.error || !voucherRes.data) {
    return {
      data: null,
      error: voucherRes.error || 'Failed to update Sales Voucher for Tax Invoice.',
      source: 'local',
    };
  }

  const { data: invData, error: invErr } = await supabase
    .from('tax_invoices')
    .upsert(
      {
        company_id: companyId,
        invoice_no: payload.invoice_no.trim(),
        invoice_date: payload.invoice_date,
        customer_name: payload.customer_name,
        project_name: payload.project_name,
        voucher_id: voucherId,
        linked_do_ids: payload.linked_do_ids,
        overall_discount: roundOMR(payload.overall_discount || 0),
        subtotal_ex_vat: subtotalExVat,
        vat_amount: vatAmount,
        grand_total: grandTotal,
      },
      { onConflict: 'company_id,invoice_no' }
    )
    .select()
    .single();

  if (invErr || !invData) {
    return { data: null, error: formatSupabaseError(invErr), source: 'local' };
  }

  const invId = invData.id as string;
  await supabase.from('tax_invoice_items').delete().eq('tax_invoice_id', invId);

  const lineRows = payload.items.map((it) => ({
    tax_invoice_id: invId,
    source_do_id: it.source_do_id || null,
    item_id: it.item_id || null,
    description: it.description,
    qty: roundOMR(it.qty),
    uom: it.uom || 'Unit',
    rate: roundOMR(it.rate),
    discount_mode: it.discount_mode || 'pct',
    discount_value: roundOMR(it.discount_value || 0),
    vat_rate: it.vat_rate ?? 5,
    ex_vat: roundOMR(it.ex_vat),
    vat_amount: roundOMR(it.vat_amount),
    line_total: roundOMR(it.line_total),
  }));

  if (lineRows.length > 0) {
    await supabase.from('tax_invoice_items').insert(lineRows);
  }

  return {
    data: {
      id: invId,
      company_id: companyId,
      invoice_no: invData.invoice_no as string,
      invoice_date: invData.invoice_date as string,
      customer_name: payload.customer_name,
      project_name: payload.project_name,
      voucher_id: voucherId,
      linked_do_ids: payload.linked_do_ids,
      overall_discount: roundOMR(payload.overall_discount || 0),
      subtotal_ex_vat: subtotalExVat,
      vat_amount: vatAmount,
      grand_total: grandTotal,
      paid_amount: Number(invData.paid_amount) || 0,
      status: (invData.status as TaxInvoiceRecord['status']) || 'posted',
      items: payload.items,
    },
    error: null,
    source: 'supabase',
  };
}

export async function postTaxInvoice(
  companyName: string,
  payload: {
    invoice_no: string;
    invoice_date: string;
    customer_name: string;
    project_name: string;
    linked_do_ids: string[];
    linked_do_nos: string[];
    overall_discount?: number;
    items: TaxInvoiceItemLine[];
  }
): Promise<ServiceResult<TaxInvoiceRecord>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) return { data: null, error: cmpErr, source: 'local' };

  if (payload.items.length === 0) {
    return {
      data: null,
      error: 'Add at least one billable line item before posting.',
      source: 'local',
    };
  }

  const subtotalExVat = roundOMR(payload.items.reduce((acc, it) => acc + it.ex_vat, 0));
  const vatAmount = roundOMR(payload.items.reduce((acc, it) => acc + it.vat_amount, 0));
  const grandTotal = roundOMR(subtotalExVat + vatAmount);

  // 1. Post balanced F8 Sales Voucher (Dr Customer, Cr Sales Net Taxable, Cr Output VAT 5%)
  const entries: VoucherEntryInput[] = [
    {
      ledger_name: payload.customer_name,
      group_name: 'Sundry Debtors',
      nature: 'assets' as const,
      debit: grandTotal,
      credit: 0,
      line_narration: `Tax Invoice ${payload.invoice_no}`,
    },
    {
      ledger_name: 'Construction Contract Sales',
      group_name: 'Sales Accounts',
      nature: 'income' as const,
      debit: 0,
      credit: subtotalExVat,
      line_narration: `Net Taxable Sales (${payload.linked_do_nos.join(', ')})`,
    },
  ];
  if (vatAmount > 0) {
    entries.push({
      ledger_name: 'Oman VAT Output (5%)',
      group_name: 'Duties & Taxes',
      nature: 'liabilities' as const,
      debit: 0,
      credit: vatAmount,
      line_narration: 'Oman 5% Output VAT',
    });
  }

  const voucherRes = await postBalancedVoucher(companyName, {
    voucher_no: payload.invoice_no,
    voucher_type: 'sales',
    voucher_date: payload.invoice_date,
    party_name: payload.customer_name,
    project_name: payload.project_name,
    reference_no: payload.linked_do_nos.join(', '),
    payment_mode: 'Credit',
    narration: `Tax Invoice ${payload.invoice_no} (${payload.linked_do_nos.join(', ')})`,
    taxable_amount: subtotalExVat,
    vat_amount: vatAmount,
    status: 'posted',
    entries,
  });

  if (voucherRes.error || !voucherRes.data) {
    return {
      data: null,
      error: voucherRes.error || 'Failed to post Sales Voucher for Tax Invoice.',
      source: 'local',
    };
  }

  const voucherId = voucherRes.data.id;

  // 2. Persist Tax Invoice header & lines
  const { data: invData, error: invErr } = await supabase
    .from('tax_invoices')
    .upsert(
      {
        company_id: companyId,
        invoice_no: payload.invoice_no.trim(),
        invoice_date: payload.invoice_date,
        customer_name: payload.customer_name,
        project_name: payload.project_name,
        voucher_id: voucherId,
        linked_do_ids: payload.linked_do_ids,
        overall_discount: roundOMR(payload.overall_discount || 0),
        subtotal_ex_vat: subtotalExVat,
        vat_amount: vatAmount,
        grand_total: grandTotal,
        status: 'posted',
      },
      { onConflict: 'company_id,invoice_no' }
    )
    .select()
    .single();

  if (invErr || !invData) {
    return { data: null, error: formatSupabaseError(invErr), source: 'local' };
  }

  const invId = invData.id as string;
  await supabase.from('tax_invoice_items').delete().eq('tax_invoice_id', invId);

  const lineRows = payload.items.map((it) => ({
    tax_invoice_id: invId,
    source_do_id: it.source_do_id || null,
    item_id: it.item_id || null,
    description: it.description,
    qty: roundOMR(it.qty),
    uom: it.uom || 'Unit',
    rate: roundOMR(it.rate),
    discount_mode: it.discount_mode || 'pct',
    discount_value: roundOMR(it.discount_value || 0),
    vat_rate: it.vat_rate ?? 5,
    ex_vat: roundOMR(it.ex_vat),
    vat_amount: roundOMR(it.vat_amount),
    line_total: roundOMR(it.line_total),
  }));

  if (lineRows.length > 0) {
    await supabase.from('tax_invoice_items').insert(lineRows);
  }

  if (payload.linked_do_ids.length > 0) {
    await supabase
      .from('delivery_orders')
      .update({ status: 'invoiced' })
      .in('id', payload.linked_do_ids);
  }

  return {
    data: {
      id: invId,
      company_id: companyId,
      invoice_no: invData.invoice_no as string,
      invoice_date: invData.invoice_date as string,
      customer_name: payload.customer_name,
      project_name: payload.project_name,
      voucher_id: voucherId,
      linked_do_ids: payload.linked_do_ids,
      overall_discount: roundOMR(payload.overall_discount || 0),
      subtotal_ex_vat: subtotalExVat,
      vat_amount: vatAmount,
      grand_total: grandTotal,
      paid_amount: 0,
      status: 'posted',
      items: payload.items,
    },
    error: null,
    source: 'supabase',
  };
}
