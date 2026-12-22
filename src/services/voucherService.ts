import {
  formatSupabaseError,
  getSupabaseConfigError,
  supabase,
} from '../lib/supabase';
import type { AccountNature, DrCrType, ServiceResult } from './mastersService';
import { logAuditEvent } from './auditService';

export type VoucherType =
  | 'sales'
  | 'purchase'
  | 'receipt'
  | 'payment'
  | 'contra'
  | 'journal'
  | 'credit_note'
  | 'debit_note';

export interface VoucherEntryInput {
  ledger_id?: string | null;
  ledger_name: string;
  group_name?: string;
  nature?: AccountNature;
  debit: number;
  credit: number;
  line_narration?: string;
}

export interface BillAllocationInput {
  ref_type: 'new_ref' | 'against_ref' | 'advance' | 'on_account';
  ref_no: string;
  amount: number;
  drcr: DrCrType;
}

export interface PostVoucherPayload {
  voucher_no: string;
  voucher_type: VoucherType;
  voucher_date: string;
  party_name: string;
  project_name: string;
  reference_no?: string;
  payment_mode?: string;
  narration?: string;
  taxable_amount?: number;
  vat_amount?: number;
  status?: 'draft' | 'posted' | 'modified';
  entries: VoucherEntryInput[];
  allocations?: BillAllocationInput[];
}

export interface VoucherRecord {
  id: string;
  company_id: string;
  voucher_no: string;
  voucher_type: VoucherType;
  voucher_date: string;
  party_name: string;
  project_name: string;
  reference_no: string | null;
  payment_mode: string | null;
  narration: string | null;
  taxable_amount: number;
  vat_amount: number;
  total_debit: number;
  total_credit: number;
  status: 'draft' | 'posted' | 'modified' | 'cancelled';
  entries: Array<{
    id: string;
    ledger_name: string;
    debit: number;
    credit: number;
    line_narration?: string | null;
  }>;
  allocations?: Array<{
    id: string;
    ref_type: string;
    ref_no: string;
    amount: number;
    drcr: DrCrType;
  }>;
}

export interface OpenBillRecord {
  id: string;
  doc_no: string;
  doc_date: string;
  party_name: string;
  project_name: string;
  total_amount: number;
  paid_amount: number;
  balance_due: number;
  overdue: boolean;
}

const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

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

export function validateDoubleEntry(entries: VoucherEntryInput[]): {
  valid: boolean;
  totalDebit: number;
  totalCredit: number;
  difference: number;
  error: string | null;
} {
  const validLines = entries.filter((e) => round3(e.debit) > 0 || round3(e.credit) > 0);
  const totalDebit = round3(validLines.reduce((acc, e) => acc + round3(e.debit), 0));
  const totalCredit = round3(validLines.reduce((acc, e) => acc + round3(e.credit), 0));
  const difference = round3(totalDebit - totalCredit);

  if (validLines.length < 2) {
    return {
      valid: false,
      totalDebit,
      totalCredit,
      difference,
      error: 'A double-entry voucher must have at least one Debit line and one Credit line.',
    };
  }
  if (totalDebit <= 0 || totalCredit <= 0) {
    return {
      valid: false,
      totalDebit,
      totalCredit,
      difference,
      error: 'Voucher total must be greater than OMR 0.000.',
    };
  }
  if (Math.abs(difference) > 0.0001) {
    return {
      valid: false,
      totalDebit,
      totalCredit,
      difference,
      error: `Unbalanced voucher rejected: Total Debit (OMR ${totalDebit.toFixed(
        3
      )}) ≠ Total Credit (OMR ${totalCredit.toFixed(3)}). Difference: OMR ${Math.abs(
        difference
      ).toFixed(3)}.`,
    };
  }

  return { valid: true, totalDebit, totalCredit, difference: 0, error: null };
}

export async function postBalancedVoucher(
  companyName: string,
  payload: PostVoucherPayload
): Promise<
  ServiceResult<{ id: string; voucher_no: string; total_debit: number; total_credit: number }>
> {
  const check = validateDoubleEntry(payload.entries);
  if (!check.valid) {
    return { data: null, error: check.error, source: 'local' };
  }

  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const cleanEntries = payload.entries
    .filter((e) => round3(e.debit) > 0 || round3(e.credit) > 0)
    .map((e) => ({
      ledger_id: e.ledger_id || null,
      ledger_name: e.ledger_name.trim(),
      group_name: e.group_name || 'Direct Expenses',
      nature: e.nature || 'expenses',
      debit: round3(e.debit),
      credit: round3(e.credit),
      line_narration: e.line_narration || null,
    }));

  const cleanAllocs = (payload.allocations || [])
    .filter((a) => round3(a.amount) > 0)
    .map((a) => ({
      ref_type: a.ref_type,
      ref_no: a.ref_no,
      amount: round3(a.amount),
      drcr: a.drcr,
    }));

  const { data: voucherId, error } = await supabase.rpc('post_balanced_voucher', {
    p_company_id: companyId,
    p_voucher_no: payload.voucher_no.trim(),
    p_voucher_type: payload.voucher_type,
    p_voucher_date: payload.voucher_date,
    p_party_name: payload.party_name.trim(),
    p_project_name: payload.project_name.trim() || 'Head Office',
    p_reference_no: payload.reference_no?.trim() || null,
    p_payment_mode: payload.payment_mode || 'Bank Transfer',
    p_narration: payload.narration?.trim() || null,
    p_taxable_amount: round3(payload.taxable_amount || 0),
    p_vat_amount: round3(payload.vat_amount || 0),
    p_status: payload.status || 'posted',
    p_entries: cleanEntries,
    p_allocations: cleanAllocs,
  });

  if (error) {
    return { data: null, error: formatSupabaseError(error), source: 'local' };
  }

  await logAuditEvent(companyName, {
    action: 'Created',
    entity_type: `voucher_${payload.voucher_type}`,
    entity_id: voucherId as string,
    entity_ref: payload.voucher_no.trim(),
    summary: `Posted ${payload.voucher_type.toUpperCase()} voucher ${payload.voucher_no.trim()} for ${payload.party_name.trim()} (OMR ${check.totalDebit.toFixed(3)})`,
    after_data: {
      voucher_no: payload.voucher_no.trim(),
      voucher_type: payload.voucher_type,
      party_name: payload.party_name.trim(),
      project_name: payload.project_name.trim() || 'Head Office',
      total_debit: check.totalDebit,
      total_credit: check.totalCredit,
      vat_amount: round3(payload.vat_amount || 0),
    },
  });

  return {
    data: {
      id: voucherId as string,
      voucher_no: payload.voucher_no.trim(),
      total_debit: check.totalDebit,
      total_credit: check.totalCredit,
    },
    error: null,
    source: 'supabase',
  };
}

/**
 * Atomically updates an existing voucher in-place in Supabase (reversing & re-applying
 * bill_allocations on tax_invoices, enforcing Debit === Credit, and logging before/after
 * snapshots in audit_logs via the Postgres RPC).
 */
export async function updateBalancedVoucher(
  voucherId: string,
  payload: PostVoucherPayload
): Promise<
  ServiceResult<{ id: string; voucher_no: string; total_debit: number; total_credit: number }>
> {
  const check = validateDoubleEntry(payload.entries);
  if (!check.valid) {
    return { data: null, error: check.error, source: 'local' };
  }

  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) {
    return { data: null, error: cfgErr, source: 'local' };
  }

  const cleanEntries = payload.entries
    .filter((e) => round3(e.debit) > 0 || round3(e.credit) > 0)
    .map((e) => ({
      ledger_id: e.ledger_id || null,
      ledger_name: e.ledger_name.trim(),
      group_name: e.group_name || 'Direct Expenses',
      nature: e.nature || 'expenses',
      debit: round3(e.debit),
      credit: round3(e.credit),
      line_narration: e.line_narration || null,
    }));

  const cleanAllocs = (payload.allocations || [])
    .filter((a) => round3(a.amount) > 0)
    .map((a) => ({
      ref_type: a.ref_type,
      ref_no: a.ref_no,
      amount: round3(a.amount),
      drcr: a.drcr,
    }));

  const { data: updatedId, error } = await supabase.rpc('update_balanced_voucher', {
    p_voucher_id: voucherId,
    p_voucher_no: payload.voucher_no.trim(),
    p_voucher_date: payload.voucher_date,
    p_party_name: payload.party_name.trim(),
    p_project_name: payload.project_name.trim() || 'Head Office',
    p_reference_no: payload.reference_no?.trim() || null,
    p_payment_mode: payload.payment_mode || 'Bank Transfer',
    p_narration: payload.narration?.trim() || null,
    p_taxable_amount: round3(payload.taxable_amount || 0),
    p_vat_amount: round3(payload.vat_amount || 0),
    p_status: payload.status || 'modified',
    p_entries: cleanEntries,
    p_allocations: cleanAllocs,
  });

  if (error) {
    return { data: null, error: formatSupabaseError(error), source: 'local' };
  }

  return {
    data: {
      id: (updatedId as string) || voucherId,
      voucher_no: payload.voucher_no.trim(),
      total_debit: check.totalDebit,
      total_credit: check.totalCredit,
    },
    error: null,
    source: 'supabase',
  };
}

/**
 * Admin-only atomic voucher deletion: reverses any linked bill_allocations / tax_invoices
 * and logs the full deleted voucher snapshot into audit_logs.
 */
export async function deleteVoucherAtomic(
  voucherId: string
): Promise<ServiceResult<boolean>> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { data: null, error: cfgErr, source: 'local' };

  const { data, error } = await supabase.rpc('delete_voucher_atomic', {
    p_voucher_id: voucherId,
  });

  if (error) {
    return { data: null, error: formatSupabaseError(error), source: 'local' };
  }

  return { data: Boolean(data ?? true), error: null, source: 'supabase' };
}

export async function fetchVouchers(
  companyName: string
): Promise<ServiceResult<VoucherRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data, error } = await supabase
    .from('vouchers')
    .select(
      `
      id, company_id, voucher_no, voucher_type, voucher_date,
      party_name, project_name, reference_no, payment_mode, narration,
      taxable_amount, vat_amount, total_debit, total_credit, status,
      voucher_entries (
        id, debit, credit, line_narration,
        ledgers (name)
      ),
      bill_allocations (
        id, ref_type, ref_no, amount, drcr
      )
    `
    )
    .eq('company_id', companyId)
    .order('voucher_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };

  const mapped: VoucherRecord[] = (data || []).map((v: Record<string, unknown>) => {
    const rawEntries = (v.voucher_entries as Array<Record<string, unknown>>) || [];
    const rawAllocs = (v.bill_allocations as Array<Record<string, unknown>>) || [];
    return {
      id: v.id as string,
      company_id: v.company_id as string,
      voucher_no: v.voucher_no as string,
      voucher_type: v.voucher_type as VoucherType,
      voucher_date: v.voucher_date as string,
      party_name: (v.party_name as string) || 'General Ledger Entry',
      project_name: (v.project_name as string) || 'Head Office',
      reference_no: (v.reference_no as string | null) ?? null,
      payment_mode: (v.payment_mode as string | null) ?? null,
      narration: (v.narration as string | null) ?? null,
      taxable_amount: Number(v.taxable_amount) || 0,
      vat_amount: Number(v.vat_amount) || 0,
      total_debit: Number(v.total_debit) || 0,
      total_credit: Number(v.total_credit) || 0,
      status: (v.status as VoucherRecord['status']) || 'posted',
      entries: rawEntries.map((e) => {
        const ledgerObj = e.ledgers as { name?: string } | null;
        return {
          id: e.id as string,
          ledger_name: ledgerObj?.name || 'Ledger',
          debit: Number(e.debit) || 0,
          credit: Number(e.credit) || 0,
          line_narration: (e.line_narration as string | null) ?? null,
        };
      }),
      allocations: rawAllocs.map((a) => ({
        id: a.id as string,
        ref_type: (a.ref_type as string) || 'against_ref',
        ref_no: (a.ref_no as string) || '',
        amount: Number(a.amount) || 0,
        drcr: ((a.drcr as DrCrType) || 'Cr') as DrCrType,
      })),
    };
  });

  return { data: mapped, error: null, source: 'supabase' };
}

export async function fetchOpenBillsForAllocation(
  companyName: string,
  kind: 'receivable' | 'payable'
): Promise<ServiceResult<OpenBillRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  if (kind === 'receivable') {
    const { data, error } = await supabase
      .from('tax_invoices')
      .select(
        'id, invoice_no, invoice_date, customer_name, project_name, grand_total, paid_amount, status'
      )
      .eq('company_id', companyId)
      .neq('status', 'cancelled')
      .order('invoice_date', { ascending: false });

    if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };

    const open: OpenBillRecord[] = (data || [])
      .map((inv: Record<string, unknown>) => {
        const total = Number(inv.grand_total) || 0;
        const paid = Number(inv.paid_amount) || 0;
        const due = round3(Math.max(0, total - paid));
        return {
          id: inv.id as string,
          doc_no: inv.invoice_no as string,
          doc_date: inv.invoice_date as string,
          party_name: (inv.customer_name as string) || 'Customer',
          project_name: (inv.project_name as string) || 'General',
          total_amount: total,
          paid_amount: paid,
          balance_due: due,
          overdue: due > 0 && String(inv.invoice_date) < '2026-12-10',
        };
      })
      .filter((b) => b.balance_due > 0);

    return { data: open, error: null, source: 'supabase' };
  }

  const { data, error } = await supabase
    .from('vouchers')
    .select('id, voucher_no, voucher_date, party_name, project_name, total_debit')
    .eq('company_id', companyId)
    .eq('voucher_type', 'purchase')
    .neq('status', 'cancelled')
    .order('voucher_date', { ascending: false });

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };

  const bills: OpenBillRecord[] = (data || []).map((v: Record<string, unknown>) => {
    const total = Number(v.total_debit) || 0;
    return {
      id: v.id as string,
      doc_no: v.voucher_no as string,
      doc_date: v.voucher_date as string,
      party_name: (v.party_name as string) || 'Supplier',
      project_name: (v.project_name as string) || 'General',
      total_amount: total,
      paid_amount: 0,
      balance_due: total,
      overdue: String(v.voucher_date) < '2026-12-12',
    };
  });

  return { data: bills, error: null, source: 'supabase' };
}
