import {
  formatSupabaseError,
  getSupabaseConfigError,
  supabase,
} from '../lib/supabase';
import { logAuditEvent } from './auditService';

export type AccountNature = 'assets' | 'liabilities' | 'income' | 'expenses';
export type DrCrType = 'Dr' | 'Cr';
export type ItemKind = 'goods' | 'service';
export type VatTreatment = 'standard' | 'zero' | 'exempt';

export interface LedgerRecord {
  id: string;
  company_id?: string;
  group_name: string;
  nature: AccountNature;
  name: string;
  opening_balance: number;
  opening_drcr: DrCrType;
  credit_limit: number;
  credit_days: number;
  default_tax_rate: number;
  bill_wise_enabled: boolean;
  cost_centre_enabled?: boolean;
  trn?: string | null;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  bank_account_no?: string | null;
  iban?: string | null;
}

export interface StockGroupRecord {
  id: string;
  company_id?: string;
  name: string;
  description?: string | null;
}

export interface GodownRecord {
  id: string;
  company_id?: string;
  name: string;
  location?: string | null;
  is_default?: boolean;
}

export interface UomRecord {
  id: string;
  company_id?: string;
  symbol: string;
  formal_name?: string | null;
  decimal_places: number;
}

export interface ItemMasterRecord {
  id?: string;
  company_id?: string;
  item_type: ItemKind;
  sku: string;
  name: string;
  stock_group: string;
  uom: string;
  default_godown_name: string;
  sales_rate: number;
  purchase_cost: number;
  sales_ledger_name: string;
  purchase_ledger_name: string;
  is_taxable: boolean;
  tax_treatment: VatTreatment;
  vat_rate: number;
  opening_qty: number;
  opening_rate: number;
  opening_value?: number;
  reorder_level?: number;
  transaction_count?: number;
}

export interface ServiceResult<T> {
  data: T | null;
  error: string | null;
  source: 'supabase' | 'local';
}

const GROUP_NATURE_MAP: Record<string, AccountNature> = {
  'Bank Accounts': 'assets',
  'Cash-in-Hand': 'assets',
  'Sundry Debtors': 'assets',
  'Sundry Creditors': 'liabilities',
  'Duties & Taxes': 'liabilities',
  'Sales Accounts': 'income',
  'Direct Expenses': 'expenses',
  'Indirect Expenses': 'expenses',
};

export function inferNatureFromGroup(groupName: string): AccountNature {
  return GROUP_NATURE_MAP[groupName] || 'assets';
}

async function resolveCompanyId(companyName: string): Promise<{ id: string | null; error: string | null }> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { id: null, error: cfgErr };

  const { data: existing, error: selErr } = await supabase
    .from('companies')
    .select('id')
    .eq('name', companyName)
    .maybeSingle();

  if (selErr) {
    return { id: null, error: formatSupabaseError(selErr) };
  }
  if (existing?.id) {
    return { id: existing.id as string, error: null };
  }

  const { data: firstAny, error: anyErr } = await supabase
    .from('companies')
    .select('id')
    .limit(1)
    .maybeSingle();

  if (anyErr) {
    return { id: null, error: formatSupabaseError(anyErr) };
  }
  if (firstAny?.id) {
    return { id: firstAny.id as string, error: null };
  }

  const { data: created, error: insErr } = await supabase
    .from('companies')
    .insert({ name: companyName, fy_label: 'FY 2026-27' })
    .select('id')
    .single();

  if (insErr) {
    return { id: null, error: formatSupabaseError(insErr) };
  }
  return { id: (created?.id as string) ?? null, error: null };
}

export async function fetchLedgers(companyName: string): Promise<ServiceResult<LedgerRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data, error } = await supabase
    .from('ledgers')
    .select(
      'id, company_id, group_name, nature, name, opening_balance, opening_drcr, credit_limit, credit_days, default_tax_rate, bill_wise_enabled, cost_centre_enabled, trn, contact_person, phone, email, address, bank_account_no, iban'
    )
    .eq('company_id', companyId)
    .order('created_at', { ascending: true });

  if (error) {
    return { data: null, error: formatSupabaseError(error), source: 'local' };
  }

  return { data: (data as LedgerRecord[]) || [], error: null, source: 'supabase' };
}

export async function saveLedger(
  companyName: string,
  payload: Omit<LedgerRecord, 'id' | 'company_id'> & { id?: string }
): Promise<ServiceResult<LedgerRecord>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const isUuid =
    typeof payload.id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.id);

  const row: Record<string, unknown> = {
    company_id: companyId,
    group_name: payload.group_name,
    nature: payload.nature,
    name: payload.name.trim(),
    opening_balance: Number(payload.opening_balance) || 0,
    opening_drcr: payload.opening_drcr,
    credit_limit: Number(payload.credit_limit) || 0,
    credit_days: Number(payload.credit_days ?? 30),
    default_tax_rate: Number(payload.default_tax_rate) || 0,
    bill_wise_enabled: Boolean(payload.bill_wise_enabled),
    cost_centre_enabled: Boolean(payload.cost_centre_enabled),
    updated_at: new Date().toISOString(),
  };

  if (payload.trn !== undefined) row.trn = payload.trn?.trim() || null;
  if (payload.contact_person !== undefined)
    row.contact_person = payload.contact_person?.trim() || null;
  if (payload.phone !== undefined) row.phone = payload.phone?.trim() || null;
  if (payload.email !== undefined) row.email = payload.email?.trim() || null;
  if (payload.address !== undefined) row.address = payload.address?.trim() || null;
  if (payload.bank_account_no !== undefined) {
    row.bank_account_no = payload.bank_account_no?.trim() || null;
  }
  if (payload.iban !== undefined) row.iban = payload.iban?.trim() || null;

  if (isUuid && payload.id) {
    const { data, error } = await supabase
      .from('ledgers')
      .update(row)
      .eq('id', payload.id)
      .select()
      .single();
    if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
    await logAuditEvent(companyName, {
      action: 'Modified',
      entity_type: 'ledger',
      entity_id: payload.id,
      entity_ref: String(row.name),
      summary: `Updated ledger ${String(row.name)} (${String(row.group_name)})`,
      after_data: {
        name: row.name,
        group_name: row.group_name,
        opening_balance: row.opening_balance,
        opening_drcr: row.opening_drcr,
      },
    });
    return { data: data as LedgerRecord, error: null, source: 'supabase' };
  }

  const { data, error } = await supabase
    .from('ledgers')
    .upsert(row, { onConflict: 'company_id,name' })
    .select()
    .single();

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
  await logAuditEvent(companyName, {
    action: 'Created',
    entity_type: 'ledger',
    entity_id: (data as LedgerRecord).id,
    entity_ref: String(row.name),
    summary: `Saved ledger ${String(row.name)} (${String(row.group_name)})`,
    after_data: {
      name: row.name,
      group_name: row.group_name,
      opening_balance: row.opening_balance,
      opening_drcr: row.opening_drcr,
    },
  });
  return { data: data as LedgerRecord, error: null, source: 'supabase' };
}

export async function fetchItemMasters(
  companyName: string
): Promise<ServiceResult<ItemMasterRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data, error } = await supabase
    .from('item_masters')
    .select(
      'id, company_id, item_type, sku, name, stock_group, uom, default_godown_name, sales_rate, purchase_cost, sales_ledger_name, purchase_ledger_name, is_taxable, tax_treatment, vat_rate, opening_qty, opening_rate, opening_value, reorder_level'
    )
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (error) {
    return { data: null, error: formatSupabaseError(error), source: 'local' };
  }

  return { data: (data as ItemMasterRecord[]) || [], error: null, source: 'supabase' };
}

export async function saveItemMaster(
  companyName: string,
  payload: Omit<ItemMasterRecord, 'company_id' | 'opening_value'>
): Promise<ServiceResult<ItemMasterRecord>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const row = {
    company_id: companyId,
    item_type: payload.item_type,
    sku: payload.sku.trim(),
    name: payload.name.trim(),
    stock_group: payload.stock_group,
    uom: payload.uom,
    default_godown_name: payload.default_godown_name,
    sales_rate: Number(payload.sales_rate) || 0,
    purchase_cost: Number(payload.purchase_cost) || 0,
    sales_ledger_name: payload.sales_ledger_name,
    purchase_ledger_name: payload.purchase_ledger_name,
    is_taxable: Boolean(payload.is_taxable),
    tax_treatment: payload.tax_treatment,
    vat_rate: payload.tax_treatment === 'standard' ? 5.0 : 0.0,
    opening_qty: payload.item_type === 'goods' ? Number(payload.opening_qty) || 0 : 0,
    opening_rate: payload.item_type === 'goods' ? Number(payload.opening_rate) || 0 : 0,
    reorder_level: Number(payload.reorder_level ?? 10),
    updated_at: new Date().toISOString(),
  };

  const isUuid =
    typeof payload.id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.id);

  if (isUuid && payload.id) {
    const { data, error } = await supabase
      .from('item_masters')
      .update(row)
      .eq('id', payload.id)
      .select()
      .single();

    if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
    await logAuditEvent(companyName, {
      action: 'Modified',
      entity_type: 'item_master',
      entity_id: payload.id,
      entity_ref: row.sku,
      summary: `Updated item master ${row.name} (${row.sku})`,
      after_data: {
        sku: row.sku,
        name: row.name,
        stock_group: row.stock_group,
        sales_rate: row.sales_rate,
        vat_rate: row.vat_rate,
      },
    });
    return { data: data as ItemMasterRecord, error: null, source: 'supabase' };
  }

  const { data, error } = await supabase
    .from('item_masters')
    .upsert(row, { onConflict: 'company_id,sku' })
    .select()
    .single();

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
  await logAuditEvent(companyName, {
    action: 'Created',
    entity_type: 'item_master',
    entity_id: (data as ItemMasterRecord).id,
    entity_ref: row.sku,
    summary: `Saved item master ${row.name} (${row.sku})`,
    after_data: {
      sku: row.sku,
      name: row.name,
      stock_group: row.stock_group,
      sales_rate: row.sales_rate,
      vat_rate: row.vat_rate,
    },
  });
  return { data: data as ItemMasterRecord, error: null, source: 'supabase' };
}

export async function countItemTransactions(
  itemId: string
): Promise<{ count: number; error: string | null }> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { count: 0, error: cfgErr };

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(itemId);
  if (!isUuid) return { count: 0, error: null };

  const [qRes, doRes, invRes] = await Promise.all([
    supabase.from('quotation_items').select('id', { count: 'exact' }).eq('item_id', itemId).limit(1),
    supabase.from('delivery_order_items').select('id', { count: 'exact' }).eq('item_id', itemId).limit(1),
    supabase.from('tax_invoice_items').select('id', { count: 'exact' }).eq('item_id', itemId).limit(1),
  ]);

  const firstErr = qRes.error || doRes.error || invRes.error;
  if (firstErr) {
    return { count: 0, error: formatSupabaseError(firstErr) };
  }

  const total = (qRes.count ?? 0) + (doRes.count ?? 0) + (invRes.count ?? 0);
  return { count: total, error: null };
}

export async function deleteItemMaster(
  itemId: string
): Promise<ServiceResult<{ deleted: boolean }>> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) {
    return { data: null, error: cfgErr, source: 'local' };
  }

  const { count, error: cntErr } = await countItemTransactions(itemId);
  if (cntErr) {
    return { data: null, error: cntErr, source: 'local' };
  }
  if (count > 0) {
    return {
      data: null,
      error: `Cannot delete this item: ${count} linked transaction${count === 1 ? '' : 's'} (Quotation, Delivery Order, or Tax Invoice) exist against it.`,
      source: 'supabase',
    };
  }

  const { error } = await supabase.from('item_masters').delete().eq('id', itemId);
  if (error) {
    if (error.code === '23503') {
      return {
        data: null,
        error: 'Cannot delete this item because one or more transactions reference it.',
        source: 'supabase',
      };
    }
    return { data: null, error: formatSupabaseError(error), source: 'local' };
  }

  return { data: { deleted: true }, error: null, source: 'supabase' };
}

export async function fetchStockGroups(
  companyName: string
): Promise<ServiceResult<StockGroupRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data, error } = await supabase
    .from('stock_groups')
    .select('id, company_id, name, description')
    .eq('company_id', companyId)
    .order('name', { ascending: true });

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
  return { data: (data as StockGroupRecord[]) || [], error: null, source: 'supabase' };
}

export async function createStockGroup(
  companyName: string,
  name: string,
  description?: string
): Promise<ServiceResult<StockGroupRecord>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data, error } = await supabase
    .from('stock_groups')
    .upsert(
      { company_id: companyId, name: name.trim(), description: description?.trim() || null },
      { onConflict: 'company_id,name' }
    )
    .select('id, company_id, name, description')
    .single();

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
  return { data: data as StockGroupRecord, error: null, source: 'supabase' };
}

export async function fetchGodowns(companyName: string): Promise<ServiceResult<GodownRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data, error } = await supabase
    .from('godowns')
    .select('id, company_id, name, location, is_default')
    .eq('company_id', companyId)
    .order('name', { ascending: true });

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
  return { data: (data as GodownRecord[]) || [], error: null, source: 'supabase' };
}

export async function createGodown(
  companyName: string,
  name: string,
  location?: string
): Promise<ServiceResult<GodownRecord>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data, error } = await supabase
    .from('godowns')
    .upsert(
      { company_id: companyId, name: name.trim(), location: location?.trim() || null },
      { onConflict: 'company_id,name' }
    )
    .select('id, company_id, name, location, is_default')
    .single();

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
  return { data: data as GodownRecord, error: null, source: 'supabase' };
}

export async function fetchUoms(companyName: string): Promise<ServiceResult<UomRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data, error } = await supabase
    .from('units_of_measure')
    .select('id, company_id, symbol, formal_name, decimal_places')
    .eq('company_id', companyId)
    .order('symbol', { ascending: true });

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
  return { data: (data as UomRecord[]) || [], error: null, source: 'supabase' };
}

export async function createUom(
  companyName: string,
  symbol: string,
  formalName?: string,
  decimalPlaces = 3
): Promise<ServiceResult<UomRecord>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data, error } = await supabase
    .from('units_of_measure')
    .upsert(
      {
        company_id: companyId,
        symbol: symbol.trim(),
        formal_name: formalName?.trim() || null,
        decimal_places: Number(decimalPlaces) || 0,
      },
      { onConflict: 'company_id,symbol' }
    )
    .select('id, company_id, symbol, formal_name, decimal_places')
    .single();

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
  return { data: data as UomRecord, error: null, source: 'supabase' };
}
