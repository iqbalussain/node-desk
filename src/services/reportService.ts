import {
  formatSupabaseError,
  getSupabaseConfigError,
  supabase,
} from '../lib/supabase';
import type { AccountNature, DrCrType, ServiceResult } from './mastersService';
import type { VoucherType } from './voucherService';

export const roundOMR = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

export const fmtOMR = (n: number) =>
  Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export type PeriodPresetKey = 'fy' | 'q4' | 'dec' | 'custom';

export interface PeriodPreset {
  key: PeriodPresetKey;
  label: string;
  fromDate: string;
  toDate: string;
}

export const PERIOD_PRESETS: PeriodPreset[] = [
  { key: 'fy', label: 'FY 2026-27 (YTD)', fromDate: '2026-04-01', toDate: '2027-03-31' },
  { key: 'q4', label: 'Q4 2026 (01 Oct – 31 Dec)', fromDate: '2026-10-01', toDate: '2026-12-31' },
  { key: 'dec', label: 'December 2026', fromDate: '2026-12-01', toDate: '2026-12-31' },
];

export interface SourceVoucherRef {
  voucherId: string;
  voucherNo: string;
  voucherType: VoucherType;
  voucherDate: string;
  partyName: string;
  projectName: string;
  narration: string | null;
  referenceNo: string | null;
  debit: number;
  credit: number;
}

export interface TrialBalanceLedgerRow {
  ledgerId: string;
  ledgerName: string;
  groupName: string;
  nature: AccountNature;
  openingDr: number;
  openingCr: number;
  periodDebit: number;
  periodCredit: number;
  closingDr: number;
  closingCr: number;
  closingSigned: number; // +Dr, -Cr
  vouchers: SourceVoucherRef[];
}

export interface TrialBalanceGroupRow {
  groupName: string;
  nature: AccountNature;
  openingDr: number;
  openingCr: number;
  periodDebit: number;
  periodCredit: number;
  closingDr: number;
  closingCr: number;
  ledgers: TrialBalanceLedgerRow[];
}

export interface TrialBalanceReport {
  groups: TrialBalanceGroupRow[];
  ledgers: TrialBalanceLedgerRow[];
  totalOpeningDr: number;
  totalOpeningCr: number;
  totalPeriodDebit: number;
  totalPeriodCredit: number;
  totalClosingDr: number;
  totalClosingCr: number;
  difference: number;
  isBalanced: boolean;
}

export interface PlLineItem {
  ledgerId: string;
  ledgerName: string;
  groupName: string;
  amount: number;
  projectBreakdown: Array<{ project: string; amount: number }>;
  vouchers: SourceVoucherRef[];
}

export interface ProfitAndLossReport {
  incomeLines: PlLineItem[];
  directExpenseLines: PlLineItem[];
  indirectExpenseLines: PlLineItem[];
  grossRevenue: number;
  directExpenses: number;
  grossProfit: number;
  indirectExpenses: number;
  netProfit: number;
}

export interface BalanceSheetLine {
  id: string;
  label: string;
  groupName: string;
  amount: number;
  isSystemRow?: boolean;
  vouchers: SourceVoucherRef[];
}

export interface BalanceSheetReport {
  assets: BalanceSheetLine[];
  liabilitiesAndEquity: BalanceSheetLine[];
  totalAssets: number;
  totalLiabilitiesAndEquity: number;
  netProfitIncluded: number;
  difference: number;
  isBalanced: boolean;
}

export interface OmanVatReturnReport {
  box1aStandardSalesExVat: number;
  box1aOutputVat5: number;
  box1bZeroExemptSales: number;
  box2AdjustmentsVat: number;
  box3TotalOutputVat: number;
  box4StandardPurchasesExVat: number;
  box4InputVat5: number;
  box5NetVatPayable: number; // positive = payable to OTA, negative = refundable
  isRefundable: boolean;
  outputVouchers: SourceVoucherRef[];
  inputVouchers: SourceVoucherRef[];
}

export interface AgeingBuckets {
  days0to30: number;
  days31to60: number;
  days61to90: number;
  days90Plus: number;
  totalOutstanding: number;
}

export interface PartySummaryOption {
  ledgerId: string;
  name: string;
  groupName: string;
  nature: AccountNature;
  closingAmount: number;
  closingDrCr: DrCrType;
}

export interface PartyStatementLine {
  id: string;
  voucherId?: string;
  date: string;
  voucherNo: string;
  voucherType?: VoucherType;
  particulars: string;
  projectName: string;
  referenceInfo: string;
  debit: number;
  credit: number;
  runningBalance: number;
  runningDrCr: DrCrType;
}

export interface PartyStatementReport {
  ledgerId: string;
  partyName: string;
  groupName: string;
  openingAmount: number;
  openingDrCr: DrCrType;
  totalPeriodDebit: number;
  totalPeriodCredit: number;
  closingAmount: number;
  closingDrCr: DrCrType;
  ageing: AgeingBuckets;
  lines: PartyStatementLine[];
}

export interface FullFinancialBundle {
  companyName: string;
  trn: string;
  fromDate: string;
  toDate: string;
  projectFilter: string;
  availableProjects: string[];
  availableParties: PartySummaryOption[];
  trialBalance: TrialBalanceReport;
  profitAndLoss: ProfitAndLossReport;
  balanceSheet: BalanceSheetReport;
  vatReturn: OmanVatReturnReport;
  ageingSummary: {
    receivables: AgeingBuckets;
    payables: AgeingBuckets;
  };
}

interface RawLedger {
  id: string;
  name: string;
  group_name: string;
  nature: AccountNature;
  opening_balance: number;
  opening_drcr: DrCrType;
}

interface RawVoucherEntry {
  id: string;
  voucher_id: string;
  ledger_id: string;
  debit: number;
  credit: number;
  line_narration: string | null;
}

interface RawVoucher {
  id: string;
  voucher_no: string;
  voucher_type: VoucherType;
  voucher_date: string;
  party_name: string | null;
  project_name: string | null;
  reference_no: string | null;
  narration: string | null;
  taxable_amount: number;
  vat_amount: number;
  total_debit: number;
  total_credit: number;
  status: string;
  voucher_entries: RawVoucherEntry[];
}

interface RawBillAllocation {
  voucher_id: string;
  party_ledger_id: string;
  ref_type: string;
  ref_no: string;
  amount: number;
  drcr: DrCrType;
}

interface RawTaxInvoice {
  invoice_no: string;
  invoice_date: string;
  customer_name: string | null;
  grand_total: number;
  paid_amount: number;
  status: string;
}

async function resolveCompany(
  companyName: string
): Promise<{ id: string | null; trn: string; error: string | null }> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { id: null, trn: 'OM1100482910', error: cfgErr };

  const { data: existing, error: selErr } = await supabase
    .from('companies')
    .select('id, trn')
    .eq('name', companyName)
    .maybeSingle();

  if (selErr) return { id: null, trn: 'OM1100482910', error: formatSupabaseError(selErr) };
  if (existing?.id) {
    return {
      id: existing.id as string,
      trn: (existing.trn as string) || 'OM1100482910',
      error: null,
    };
  }

  const { data: firstAny, error: anyErr } = await supabase
    .from('companies')
    .select('id, trn')
    .limit(1)
    .maybeSingle();

  if (anyErr) return { id: null, trn: 'OM1100482910', error: formatSupabaseError(anyErr) };
  return {
    id: (firstAny?.id as string) ?? null,
    trn: (firstAny?.trn as string) || 'OM1100482910',
    error: null,
  };
}

function daysBetween(dateStr: string, refDateStr: string): number {
  const d1 = new Date(`${dateStr}T00:00:00Z`).getTime();
  const d2 = new Date(`${refDateStr}T00:00:00Z`).getTime();
  if (Number.isNaN(d1) || Number.isNaN(d2)) return 0;
  return Math.max(0, Math.floor((d2 - d1) / (1000 * 60 * 60 * 24)));
}

function addAgeing(buckets: AgeingBuckets, amount: number, ageDays: number) {
  const amt = roundOMR(Math.max(0, amount));
  if (amt <= 0) return;
  if (ageDays <= 30) buckets.days0to30 = roundOMR(buckets.days0to30 + amt);
  else if (ageDays <= 60) buckets.days31to60 = roundOMR(buckets.days31to60 + amt);
  else if (ageDays <= 90) buckets.days61to90 = roundOMR(buckets.days61to90 + amt);
  else buckets.days90Plus = roundOMR(buckets.days90Plus + amt);
  buckets.totalOutstanding = roundOMR(
    buckets.days0to30 + buckets.days31to60 + buckets.days61to90 + buckets.days90Plus
  );
}

function isDirectExpenseGroup(groupName: string, ledgerName: string): boolean {
  const g = groupName.toLowerCase();
  const l = ledgerName.toLowerCase();
  if (g.includes('indirect')) return false;
  return (
    g.includes('direct') ||
    g.includes('purchase') ||
    l.includes('material') ||
    l.includes('subcontract')
  );
}

export async function fetchFinancialReportsBundle(
  companyName: string,
  options: {
    fromDate?: string;
    toDate?: string;
    projectFilter?: string;
  } = {}
): Promise<ServiceResult<FullFinancialBundle>> {
  const fromDate = options.fromDate || '2026-04-01';
  const toDate = options.toDate || '2027-03-31';
  const projectFilter = options.projectFilter || 'ALL';

  const { id: companyId, trn, error: cmpErr } = await resolveCompany(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const [ledgersRes, vouchersRes, invoicesRes] = await Promise.all([
    supabase
      .from('ledgers')
      .select('id, name, group_name, nature, opening_balance, opening_drcr')
      .eq('company_id', companyId)
      .order('name', { ascending: true }),
    supabase
      .from('vouchers')
      .select(
        `
        id, voucher_no, voucher_type, voucher_date, party_name, project_name,
        reference_no, narration, taxable_amount, vat_amount, total_debit, total_credit, status,
        voucher_entries (id, voucher_id, ledger_id, debit, credit, line_narration)
      `
      )
      .eq('company_id', companyId)
      .in('status', ['posted', 'modified'])
      .order('voucher_date', { ascending: true }),
    supabase
      .from('tax_invoices')
      .select('invoice_no, invoice_date, customer_name, grand_total, paid_amount, status')
      .eq('company_id', companyId)
      .neq('status', 'cancelled'),
  ]);

  const firstErr = ledgersRes.error || vouchersRes.error || invoicesRes.error;
  if (firstErr) {
    return { data: null, error: formatSupabaseError(firstErr), source: 'local' };
  }

  const ledgers: RawLedger[] = (ledgersRes.data || []).map((l: Record<string, unknown>) => ({
    id: l.id as string,
    name: l.name as string,
    group_name: l.group_name as string,
    nature: l.nature as AccountNature,
    opening_balance: Number(l.opening_balance) || 0,
    opening_drcr: (l.opening_drcr as DrCrType) || 'Dr',
  }));

  const allVouchers: RawVoucher[] = (vouchersRes.data || []).map((v: Record<string, unknown>) => ({
    id: v.id as string,
    voucher_no: v.voucher_no as string,
    voucher_type: v.voucher_type as VoucherType,
    voucher_date: v.voucher_date as string,
    party_name: (v.party_name as string | null) ?? null,
    project_name: (v.project_name as string | null) ?? 'Head Office',
    reference_no: (v.reference_no as string | null) ?? null,
    narration: (v.narration as string | null) ?? null,
    taxable_amount: Number(v.taxable_amount) || 0,
    vat_amount: Number(v.vat_amount) || 0,
    total_debit: Number(v.total_debit) || 0,
    total_credit: Number(v.total_credit) || 0,
    status: (v.status as string) || 'posted',
    voucher_entries: ((v.voucher_entries as Array<Record<string, unknown>>) || []).map((e) => ({
      id: e.id as string,
      voucher_id: e.voucher_id as string,
      ledger_id: e.ledger_id as string,
      debit: Number(e.debit) || 0,
      credit: Number(e.credit) || 0,
      line_narration: (e.line_narration as string | null) ?? null,
    })),
  }));

  const taxInvoices: RawTaxInvoice[] = (invoicesRes.data || []).map(
    (inv: Record<string, unknown>) => ({
      invoice_no: inv.invoice_no as string,
      invoice_date: inv.invoice_date as string,
      customer_name: (inv.customer_name as string | null) ?? null,
      grand_total: Number(inv.grand_total) || 0,
      paid_amount: Number(inv.paid_amount) || 0,
      status: (inv.status as string) || 'posted',
    })
  );

  // Collect distinct project names
  const projectSet = new Set<string>();
  allVouchers.forEach((v) => {
    if (v.project_name && v.project_name.trim()) projectSet.add(v.project_name.trim());
  });
  const availableProjects = Array.from(projectSet).sort();

  // Filter vouchers by project when projectFilter !== 'ALL'
  const scopedVouchers =
    projectFilter === 'ALL'
      ? allVouchers
      : allVouchers.filter(
          (v) => (v.project_name || 'Head Office').toLowerCase() === projectFilter.toLowerCase()
        );

  // --------------------------------------------------------------------------
  // 1. TRIAL BALANCE COMPUTATION
  // --------------------------------------------------------------------------
  const tbLedgerRows: TrialBalanceLedgerRow[] = ledgers.map((l) => {
    // When filtering by a single project, show project-only movements (0 opening)
    const baseOpeningSigned =
      projectFilter === 'ALL'
        ? l.opening_drcr === 'Dr'
          ? roundOMR(l.opening_balance)
          : roundOMR(-l.opening_balance)
        : 0;

    let prePeriodDelta = 0;
    let periodDr = 0;
    let periodCr = 0;
    const sourceVouchers: SourceVoucherRef[] = [];

    scopedVouchers.forEach((v) => {
      if (v.voucher_date > toDate) return;
      v.voucher_entries.forEach((e) => {
        if (e.ledger_id !== l.id) return;
        if (v.voucher_date < fromDate) {
          prePeriodDelta = roundOMR(prePeriodDelta + e.debit - e.credit);
        } else {
          periodDr = roundOMR(periodDr + e.debit);
          periodCr = roundOMR(periodCr + e.credit);
          sourceVouchers.push({
            voucherId: v.id,
            voucherNo: v.voucher_no,
            voucherType: v.voucher_type,
            voucherDate: v.voucher_date,
            partyName: v.party_name || l.name,
            projectName: v.project_name || 'Head Office',
            narration: e.line_narration || v.narration,
            referenceNo: v.reference_no,
            debit: e.debit,
            credit: e.credit,
          });
        }
      });
    });

    const effOpeningSigned = roundOMR(baseOpeningSigned + prePeriodDelta);
    const openingDr = effOpeningSigned > 0 ? effOpeningSigned : 0;
    const openingCr = effOpeningSigned < 0 ? Math.abs(effOpeningSigned) : 0;

    const closingSigned = roundOMR(effOpeningSigned + periodDr - periodCr);
    const closingDr = closingSigned > 0 ? closingSigned : 0;
    const closingCr = closingSigned < 0 ? Math.abs(closingSigned) : 0;

    return {
      ledgerId: l.id,
      ledgerName: l.name,
      groupName: l.group_name,
      nature: l.nature,
      openingDr,
      openingCr,
      periodDebit: periodDr,
      periodCredit: periodCr,
      closingDr,
      closingCr,
      closingSigned,
      vouchers: sourceVouchers,
    };
  });

  // Check if manual ledger opening edits created an Opening Balance Difference
  const sumOpenDr = roundOMR(tbLedgerRows.reduce((a, r) => a + r.openingDr, 0));
  const sumOpenCr = roundOMR(tbLedgerRows.reduce((a, r) => a + r.openingCr, 0));
  const openDiff = roundOMR(sumOpenDr - sumOpenCr); // > 0 means extra Cr needed

  if (Math.abs(openDiff) >= 0.001) {
    tbLedgerRows.push({
      ledgerId: 'sys-opening-diff',
      ledgerName: 'Opening Balance Difference (Equity Adjustment)',
      groupName: 'Capital Account',
      nature: 'liabilities',
      openingDr: openDiff < 0 ? Math.abs(openDiff) : 0,
      openingCr: openDiff > 0 ? openDiff : 0,
      periodDebit: 0,
      periodCredit: 0,
      closingDr: openDiff < 0 ? Math.abs(openDiff) : 0,
      closingCr: openDiff > 0 ? openDiff : 0,
      closingSigned: -openDiff,
      vouchers: [],
    });
  }

  const groupMap = new Map<string, TrialBalanceGroupRow>();
  tbLedgerRows.forEach((row) => {
    if (
      row.openingDr === 0 &&
      row.openingCr === 0 &&
      row.periodDebit === 0 &&
      row.periodCredit === 0
    ) {
      return;
    }
    const existing = groupMap.get(row.groupName);
    if (existing) {
      existing.openingDr = roundOMR(existing.openingDr + row.openingDr);
      existing.openingCr = roundOMR(existing.openingCr + row.openingCr);
      existing.periodDebit = roundOMR(existing.periodDebit + row.periodDebit);
      existing.periodCredit = roundOMR(existing.periodCredit + row.periodCredit);
      existing.closingDr = roundOMR(existing.closingDr + row.closingDr);
      existing.closingCr = roundOMR(existing.closingCr + row.closingCr);
      existing.ledgers.push(row);
    } else {
      groupMap.set(row.groupName, {
        groupName: row.groupName,
        nature: row.nature,
        openingDr: row.openingDr,
        openingCr: row.openingCr,
        periodDebit: row.periodDebit,
        periodCredit: row.periodCredit,
        closingDr: row.closingDr,
        closingCr: row.closingCr,
        ledgers: [row],
      });
    }
  });

  const tbGroups = Array.from(groupMap.values());
  const totalOpeningDr = roundOMR(tbGroups.reduce((a, g) => a + g.openingDr, 0));
  const totalOpeningCr = roundOMR(tbGroups.reduce((a, g) => a + g.openingCr, 0));
  const totalPeriodDebit = roundOMR(tbGroups.reduce((a, g) => a + g.periodDebit, 0));
  const totalPeriodCredit = roundOMR(tbGroups.reduce((a, g) => a + g.periodCredit, 0));
  const totalClosingDr = roundOMR(tbGroups.reduce((a, g) => a + g.closingDr, 0));
  const totalClosingCr = roundOMR(tbGroups.reduce((a, g) => a + g.closingCr, 0));
  const tbDiff = roundOMR(totalClosingDr - totalClosingCr);

  const trialBalance: TrialBalanceReport = {
    groups: tbGroups,
    ledgers: tbLedgerRows.filter(
      (r) => r.openingDr > 0 || r.openingCr > 0 || r.periodDebit > 0 || r.periodCredit > 0
    ),
    totalOpeningDr,
    totalOpeningCr,
    totalPeriodDebit,
    totalPeriodCredit,
    totalClosingDr,
    totalClosingCr,
    difference: tbDiff,
    isBalanced: Math.abs(tbDiff) < 0.001,
  };

  // --------------------------------------------------------------------------
  // 2. PROFIT & LOSS (P&L) COMPUTATION
  // --------------------------------------------------------------------------
  const incomeLines: PlLineItem[] = [];
  const directExpenseLines: PlLineItem[] = [];
  const indirectExpenseLines: PlLineItem[] = [];

  tbLedgerRows.forEach((row) => {
    if (row.nature !== 'income' && row.nature !== 'expenses') return;

    // Build project breakdown from period vouchers
    const projTotals = new Map<string, number>();
    row.vouchers.forEach((v) => {
      const delta = row.nature === 'income' ? v.credit - v.debit : v.debit - v.credit;
      projTotals.set(v.projectName, roundOMR((projTotals.get(v.projectName) || 0) + delta));
    });

    const netAmount =
      row.nature === 'income'
        ? roundOMR(-row.closingSigned) // Cr positive for income
        : roundOMR(row.closingSigned); // Dr positive for expense

    if (Math.abs(netAmount) < 0.001) return;

    const item: PlLineItem = {
      ledgerId: row.ledgerId,
      ledgerName: row.ledgerName,
      groupName: row.groupName,
      amount: netAmount,
      projectBreakdown: Array.from(projTotals.entries())
        .filter(([, amt]) => Math.abs(amt) >= 0.001)
        .map(([project, amount]) => ({ project, amount })),
      vouchers: row.vouchers,
    };

    if (row.nature === 'income') {
      incomeLines.push(item);
    } else if (isDirectExpenseGroup(row.groupName, row.ledgerName)) {
      directExpenseLines.push(item);
    } else {
      indirectExpenseLines.push(item);
    }
  });

  const grossRevenue = roundOMR(incomeLines.reduce((a, x) => a + x.amount, 0));
  const directExpenses = roundOMR(directExpenseLines.reduce((a, x) => a + x.amount, 0));
  const grossProfit = roundOMR(grossRevenue - directExpenses);
  const indirectExpenses = roundOMR(indirectExpenseLines.reduce((a, x) => a + x.amount, 0));
  const netProfit = roundOMR(grossProfit - indirectExpenses);

  const profitAndLoss: ProfitAndLossReport = {
    incomeLines,
    directExpenseLines,
    indirectExpenseLines,
    grossRevenue,
    directExpenses,
    grossProfit,
    indirectExpenses,
    netProfit,
  };

  // --------------------------------------------------------------------------
  // 3. BALANCE SHEET COMPUTATION (Assets === Liabilities + Equity + Net Profit)
  // --------------------------------------------------------------------------
  const bsAssets: BalanceSheetLine[] = [];
  const bsLiabilitiesAndEquity: BalanceSheetLine[] = [];

  tbLedgerRows.forEach((row) => {
    if (row.nature !== 'assets' && row.nature !== 'liabilities') return;
    if (Math.abs(row.closingSigned) < 0.001) return;

    // Asset with net Dr (> 0) or Liability with net Dr (e.g. recoverable VAT / advance) -> Assets side
    // Liability/Equity with net Cr (< 0) or Asset overdraft (< 0) -> Liabilities & Equity side
    if (row.closingSigned > 0) {
      bsAssets.push({
        id: row.ledgerId,
        label: row.ledgerName,
        groupName: row.groupName,
        amount: row.closingDr,
        isSystemRow: row.ledgerId === 'sys-opening-diff',
        vouchers: row.vouchers,
      });
    } else {
      bsLiabilitiesAndEquity.push({
        id: row.ledgerId,
        label: row.ledgerName,
        groupName: row.groupName,
        amount: row.closingCr,
        isSystemRow: row.ledgerId === 'sys-opening-diff',
        vouchers: row.vouchers,
      });
    }
  });

  // Roll Net Profit / (Net Loss) into Equity so Assets === Liabilities + Equity
  if (netProfit >= 0) {
    bsLiabilitiesAndEquity.push({
      id: 'sys-net-profit',
      label: 'Current Period Net Profit (P&L)',
      groupName: 'Reserves & Surplus (Equity)',
      amount: netProfit,
      isSystemRow: true,
      vouchers: [],
    });
  } else {
    bsAssets.push({
      id: 'sys-net-loss',
      label: 'Current Period Net Loss (P&L)',
      groupName: 'Accumulated Deficit',
      amount: Math.abs(netProfit),
      isSystemRow: true,
      vouchers: [],
    });
  }

  const totalAssets = roundOMR(bsAssets.reduce((a, x) => a + x.amount, 0));
  const totalLiabilitiesAndEquity = roundOMR(
    bsLiabilitiesAndEquity.reduce((a, x) => a + x.amount, 0)
  );
  const bsDiff = roundOMR(totalAssets - totalLiabilitiesAndEquity);

  const balanceSheet: BalanceSheetReport = {
    assets: bsAssets,
    liabilitiesAndEquity: bsLiabilitiesAndEquity,
    totalAssets,
    totalLiabilitiesAndEquity,
    netProfitIncluded: netProfit,
    difference: bsDiff,
    isBalanced: Math.abs(bsDiff) < 0.001,
  };

  // --------------------------------------------------------------------------
  // 4. OMAN 5% VAT RETURN REPORT (OTA Format)
  // --------------------------------------------------------------------------
  let box1aStandardSalesExVat = 0;
  let box1aOutputVat5 = 0;
  let box1bZeroExemptSales = 0;
  let box2AdjustmentsVat = 0;
  let box4StandardPurchasesExVat = 0;
  let box4InputVat5 = 0;
  const outputVouchers: SourceVoucherRef[] = [];
  const inputVouchers: SourceVoucherRef[] = [];

  scopedVouchers.forEach((v) => {
    if (v.voucher_date < fromDate || v.voucher_date > toDate) return;

    const vRef: SourceVoucherRef = {
      voucherId: v.id,
      voucherNo: v.voucher_no,
      voucherType: v.voucher_type,
      voucherDate: v.voucher_date,
      partyName: v.party_name || 'Counterparty',
      projectName: v.project_name || 'Head Office',
      narration: v.narration,
      referenceNo: v.reference_no,
      debit: v.total_debit,
      credit: v.total_credit,
    };

    if (v.voucher_type === 'sales') {
      const vat = roundOMR(v.vat_amount);
      const exVat = roundOMR(v.total_debit - vat);
      if (vat > 0) {
        const taxableBase = v.taxable_amount > 0 ? roundOMR(v.taxable_amount) : exVat;
        const nonTaxPart = roundOMR(Math.max(0, exVat - taxableBase));
        box1aStandardSalesExVat = roundOMR(box1aStandardSalesExVat + taxableBase);
        box1aOutputVat5 = roundOMR(box1aOutputVat5 + vat);
        box1bZeroExemptSales = roundOMR(box1bZeroExemptSales + nonTaxPart);
      } else {
        box1bZeroExemptSales = roundOMR(box1bZeroExemptSales + exVat);
      }
      outputVouchers.push(vRef);
    } else if (v.voucher_type === 'credit_note') {
      box2AdjustmentsVat = roundOMR(box2AdjustmentsVat - v.vat_amount);
      outputVouchers.push(vRef);
    } else if (v.voucher_type === 'purchase') {
      const vat = roundOMR(v.vat_amount);
      const exVat = v.taxable_amount > 0 ? roundOMR(v.taxable_amount) : roundOMR(v.total_debit - vat);
      if (vat > 0) {
        box4StandardPurchasesExVat = roundOMR(box4StandardPurchasesExVat + exVat);
        box4InputVat5 = roundOMR(box4InputVat5 + vat);
      }
      inputVouchers.push(vRef);
    } else if (v.voucher_type === 'debit_note') {
      const vat = roundOMR(v.vat_amount);
      const exVat =
        v.taxable_amount > 0 ? roundOMR(v.taxable_amount) : roundOMR(v.total_debit - vat);
      if (vat > 0) {
        box4StandardPurchasesExVat = roundOMR(box4StandardPurchasesExVat - exVat);
      }
      box4InputVat5 = roundOMR(box4InputVat5 - vat);
      inputVouchers.push(vRef);
    }
  });

  const box3TotalOutputVat = roundOMR(box1aOutputVat5 + box2AdjustmentsVat);
  const box5NetVatPayable = roundOMR(box3TotalOutputVat - box4InputVat5);

  const vatReturn: OmanVatReturnReport = {
    box1aStandardSalesExVat,
    box1aOutputVat5,
    box1bZeroExemptSales,
    box2AdjustmentsVat,
    box3TotalOutputVat,
    box4StandardPurchasesExVat,
    box4InputVat5,
    box5NetVatPayable,
    isRefundable: box5NetVatPayable < 0,
    outputVouchers,
    inputVouchers,
  };

  // --------------------------------------------------------------------------
  // 5. AGEING SUMMARY & PARTY OPTIONS
  // --------------------------------------------------------------------------
  const receivableBuckets: AgeingBuckets = {
    days0to30: 0,
    days31to60: 0,
    days61to90: 0,
    days90Plus: 0,
    totalOutstanding: 0,
  };
  const payableBuckets: AgeingBuckets = {
    days0to30: 0,
    days31to60: 0,
    days61to90: 0,
    days90Plus: 0,
    totalOutstanding: 0,
  };

  const refToday = toDate < '2026-12-21' ? toDate : '2026-12-21';

  // Receivables ageing from open tax invoices + unbilled debtor opening balances
  let invoicedUnpaidTotal = 0;
  taxInvoices.forEach((inv) => {
    const unpaid = roundOMR(Math.max(0, inv.grand_total - inv.paid_amount));
    if (unpaid > 0) {
      invoicedUnpaidTotal = roundOMR(invoicedUnpaidTotal + unpaid);
      addAgeing(receivableBuckets, unpaid, daysBetween(inv.invoice_date, refToday));
    }
  });

  const totalDebtorClosing = roundOMR(
    tbLedgerRows
      .filter((r) => r.groupName === 'Sundry Debtors' && r.closingDr > 0)
      .reduce((a, r) => a + r.closingDr, 0)
  );
  if (totalDebtorClosing > invoicedUnpaidTotal) {
    // Prior brought-forward balance sits in 31-60 bucket
    addAgeing(receivableBuckets, totalDebtorClosing - invoicedUnpaidTotal, 45);
  }

  // Payables ageing from purchase vouchers + brought-forward creditor balances
  let billedPayableTotal = 0;
  allVouchers
    .filter((v) => v.voucher_type === 'purchase')
    .forEach((v) => {
      billedPayableTotal = roundOMR(billedPayableTotal + v.total_credit);
      addAgeing(payableBuckets, v.total_credit, daysBetween(v.voucher_date, refToday));
    });
  const totalCreditorClosing = roundOMR(
    tbLedgerRows
      .filter((r) => r.groupName === 'Sundry Creditors' && r.closingCr > 0)
      .reduce((a, r) => a + r.closingCr, 0)
  );
  if (totalCreditorClosing > billedPayableTotal) {
    addAgeing(payableBuckets, totalCreditorClosing - billedPayableTotal, 45);
  }

  // Party / Ledger options sorted with Sundry Debtors & Creditors first
  const availableParties: PartySummaryOption[] = tbLedgerRows
    .filter((r) => r.ledgerId !== 'sys-opening-diff')
    .sort((a, b) => {
      const aIsParty = a.groupName.includes('Sundry') ? 0 : 1;
      const bIsParty = b.groupName.includes('Sundry') ? 0 : 1;
      if (aIsParty !== bIsParty) return aIsParty - bIsParty;
      return a.ledgerName.localeCompare(b.ledgerName);
    })
    .map((r) => ({
      ledgerId: r.ledgerId,
      name: r.ledgerName,
      groupName: r.groupName,
      nature: r.nature,
      closingAmount: Math.abs(r.closingSigned),
      closingDrCr: r.closingSigned >= 0 ? 'Dr' : 'Cr',
    }));

  return {
    data: {
      companyName,
      trn,
      fromDate,
      toDate,
      projectFilter,
      availableProjects,
      availableParties,
      trialBalance,
      profitAndLoss,
      balanceSheet,
      vatReturn,
      ageingSummary: {
        receivables: receivableBuckets,
        payables: payableBuckets,
      },
    },
    error: null,
    source: 'supabase',
  };
}

export async function fetchPartyStatement(
  companyName: string,
  options: {
    ledgerId?: string;
    partyName?: string;
    fromDate: string;
    toDate: string;
  }
): Promise<ServiceResult<PartyStatementReport>> {
  const { id: companyId, error: cmpErr } = await resolveCompany(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data: ledgersData, error: lErr } = await supabase
    .from('ledgers')
    .select('id, name, group_name, nature, opening_balance, opening_drcr')
    .eq('company_id', companyId)
    .order('name', { ascending: true });

  if (lErr || !ledgersData || ledgersData.length === 0) {
    return {
      data: null,
      error: lErr ? formatSupabaseError(lErr) : 'No ledgers found.',
      source: 'local',
    };
  }

  const target =
    ledgersData.find((l) => options.ledgerId && l.id === options.ledgerId) ||
    ledgersData.find(
      (l) => options.partyName && String(l.name).toLowerCase() === options.partyName.toLowerCase()
    ) ||
    ledgersData.find((l) => String(l.group_name) === 'Sundry Debtors') ||
    ledgersData[0];

  const ledgerId = target.id as string;
  const partyName = target.name as string;
  const groupName = target.group_name as string;

  const [vouchersRes, allocsRes, invoicesRes] = await Promise.all([
    supabase
      .from('vouchers')
      .select(
        `
        id, voucher_no, voucher_type, voucher_date, party_name, project_name, reference_no, narration, status,
        voucher_entries!inner (id, ledger_id, debit, credit, line_narration)
      `
      )
      .eq('company_id', companyId)
      .eq('voucher_entries.ledger_id', ledgerId)
      .in('status', ['posted', 'modified'])
      .order('voucher_date', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('bill_allocations')
      .select('voucher_id, party_ledger_id, ref_type, ref_no, amount, drcr')
      .eq('company_id', companyId),
    supabase
      .from('tax_invoices')
      .select('invoice_no, invoice_date, customer_name, grand_total, paid_amount, status')
      .eq('company_id', companyId)
      .neq('status', 'cancelled'),
  ]);

  if (vouchersRes.error) {
    return { data: null, error: formatSupabaseError(vouchersRes.error), source: 'local' };
  }

  const allocByVoucher = new Map<string, RawBillAllocation[]>();
  ((allocsRes.data as RawBillAllocation[] | null) || []).forEach((a) => {
    const arr = allocByVoucher.get(a.voucher_id) || [];
    arr.push(a);
    allocByVoucher.set(a.voucher_id, arr);
  });

  const baseOpen =
    target.opening_drcr === 'Dr'
      ? roundOMR(Number(target.opening_balance) || 0)
      : roundOMR(-(Number(target.opening_balance) || 0));

  let runningSigned = baseOpen;
  let periodDebit = 0;
  let periodCredit = 0;
  const periodLines: PartyStatementLine[] = [];

  ((vouchersRes.data as Array<Record<string, unknown>>) || []).forEach((v) => {
    const vDate = v.voucher_date as string;
    if (vDate > options.toDate) return;

    const entries = (v.voucher_entries as Array<Record<string, unknown>>) || [];
    const dr = roundOMR(entries.reduce((acc, e) => acc + (Number(e.debit) || 0), 0));
    const cr = roundOMR(entries.reduce((acc, e) => acc + (Number(e.credit) || 0), 0));

    if (vDate < options.fromDate) {
      runningSigned = roundOMR(runningSigned + dr - cr);
      return;
    }

    runningSigned = roundOMR(runningSigned + dr - cr);
    periodDebit = roundOMR(periodDebit + dr);
    periodCredit = roundOMR(periodCredit + cr);

    const allocs = allocByVoucher.get(v.id as string) || [];
    const allocText =
      allocs.length > 0
        ? allocs.map((a) => `Settled ${a.ref_no} (OMR ${fmtOMR(Number(a.amount))})`).join(', ')
        : (v.reference_no as string) || '';

    periodLines.push({
      id: v.id as string,
      voucherId: v.id as string,
      date: vDate,
      voucherNo: v.voucher_no as string,
      voucherType: v.voucher_type as VoucherType,
      particulars:
        (v.narration as string) ||
        `${String(v.voucher_type).toUpperCase()} · ${(v.project_name as string) || 'Head Office'}`,
      projectName: (v.project_name as string) || 'Head Office',
      referenceInfo: allocText,
      debit: dr,
      credit: cr,
      runningBalance: Math.abs(runningSigned),
      runningDrCr: runningSigned >= 0 ? 'Dr' : 'Cr',
    });
  });

  // Recompute exact opening as of fromDate (before periodLines were added)
  const openingSignedAsOfFrom = roundOMR(runningSigned - periodDebit + periodCredit);
  const openingLine: PartyStatementLine = {
    id: 'opening-bf',
    date: options.fromDate,
    voucherNo: '—',
    particulars: 'Opening Balance Brought Forward',
    projectName: '—',
    referenceInfo: '',
    debit: openingSignedAsOfFrom > 0 ? openingSignedAsOfFrom : 0,
    credit: openingSignedAsOfFrom < 0 ? Math.abs(openingSignedAsOfFrom) : 0,
    runningBalance: Math.abs(openingSignedAsOfFrom),
    runningDrCr: openingSignedAsOfFrom >= 0 ? 'Dr' : 'Cr',
  };

  // Compute 4-bucket ageing (0-30, 31-60, 61-90, 90+ days)
  const ageing: AgeingBuckets = {
    days0to30: 0,
    days31to60: 0,
    days61to90: 0,
    days90Plus: 0,
    totalOutstanding: 0,
  };
  const refDate = options.toDate < '2026-12-21' ? options.toDate : '2026-12-21';
  const closingAbs = Math.abs(runningSigned);

  if (groupName === 'Sundry Debtors' && runningSigned > 0) {
    let matchedUnpaid = 0;
    ((invoicesRes.data as RawTaxInvoice[] | null) || [])
      .filter((inv) => (inv.customer_name || '').toLowerCase() === partyName.toLowerCase())
      .forEach((inv) => {
        const unpaid = roundOMR(Math.max(0, Number(inv.grand_total) - Number(inv.paid_amount)));
        if (unpaid > 0) {
          matchedUnpaid = roundOMR(matchedUnpaid + unpaid);
          addAgeing(ageing, unpaid, daysBetween(inv.invoice_date, refDate));
        }
      });
    if (closingAbs > matchedUnpaid) {
      addAgeing(ageing, closingAbs - matchedUnpaid, 45);
    }
  } else if (closingAbs > 0) {
    // Allocate across period bills or prior opening balance
    let remaining = closingAbs;
    const relevantLines = [...periodLines]
      .reverse()
      .filter((l) => (runningSigned >= 0 ? l.debit > 0 : l.credit > 0));
    relevantLines.forEach((l) => {
      if (remaining <= 0) return;
      const amt = Math.min(remaining, runningSigned >= 0 ? l.debit : l.credit);
      addAgeing(ageing, amt, daysBetween(l.date, refDate));
      remaining = roundOMR(remaining - amt);
    });
    if (remaining > 0) {
      addAgeing(ageing, remaining, 65);
    }
  }

  return {
    data: {
      ledgerId,
      partyName,
      groupName,
      openingAmount: Math.abs(openingSignedAsOfFrom),
      openingDrCr: openingSignedAsOfFrom >= 0 ? 'Dr' : 'Cr',
      totalPeriodDebit: roundOMR(periodDebit + openingLine.debit),
      totalPeriodCredit: roundOMR(periodCredit + openingLine.credit),
      closingAmount: closingAbs,
      closingDrCr: runningSigned >= 0 ? 'Dr' : 'Cr',
      ageing,
      lines: [openingLine, ...periodLines],
    },
    error: null,
    source: 'supabase',
  };
}

export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvBody = [headers.map(escapeCell).join(',')]
    .concat(rows.map((r) => r.map(escapeCell).join(',')))
    .join('\r\n');

  // UTF-8 BOM for clean Excel compatibility
  const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function triggerPrintPdf(reportTitle?: string): void {
  const prevTitle = document.title;
  if (reportTitle) {
    document.title = reportTitle;
  }
  window.print();
  if (reportTitle) {
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  }
}
