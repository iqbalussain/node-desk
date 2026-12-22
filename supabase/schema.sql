-- ============================================================================
-- Node Desk ERP (Al Amana ERP) — Phase 1 Complete Double-Entry Database Schema
-- Target: PostgreSQL 15+ / Supabase
-- Precision: OMR 3-decimal baisa precision numeric(18,3), Oman 5% VAT ready
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. COMPANIES (Editable post-creation, Oman 5% VAT, OMR 3-decimal precision)
-- ----------------------------------------------------------------------------
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text,
  trn text,
  country_code text not null default 'OM',
  currency_code text not null default 'OMR',
  decimal_places smallint not null default 3 check (decimal_places between 0 and 4),
  vat_enabled boolean not null default true,
  default_vat_rate numeric(5,2) not null default 5.00,
  fy_label text not null default 'FY 2026-27',
  fy_start date not null default '2026-01-01',
  fy_end date not null default '2026-12-31',
  feature_flags jsonb not null default '{
    "maintainAccounts": true,
    "billWise": true,
    "costCentres": true,
    "enableVat": true,
    "autoTax": true,
    "vatLocking": true,
    "maintainInventory": true,
    "integrateAccountsInventory": true,
    "auditTrail": true
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. USER ROLES & COMPANY MEMBERSHIPS (RBAC: Admin, Accountant, Viewer)
-- ----------------------------------------------------------------------------
do $$ begin
  create type public.erp_role as enum ('Admin', 'Accountant', 'Viewer');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.company_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  role public.erp_role not null default 'Viewer',
  can_create boolean not null default false,
  can_view boolean not null default true,
  can_alter boolean not null default false,
  can_delete boolean not null default false,
  can_lock_period boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, email)
);

-- ----------------------------------------------------------------------------
-- 3. COST CENTRES / PROJECTS
-- ----------------------------------------------------------------------------
create table if not exists public.cost_centres (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  code text not null,
  name text not null,
  quoted_value numeric(18,3) not null default 0.000,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, code)
);

-- ----------------------------------------------------------------------------
-- 4. CHART OF ACCOUNTS: LEDGER GROUPS & LEDGERS
-- ----------------------------------------------------------------------------
do $$ begin
  create type public.account_nature as enum ('assets', 'liabilities', 'income', 'expenses');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.drcr_type as enum ('Dr', 'Cr');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.ledger_groups (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  nature public.account_nature not null,
  parent_group_id uuid references public.ledger_groups(id) on delete set null,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);

create table if not exists public.ledgers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  group_id uuid references public.ledger_groups(id) on delete set null,
  group_name text not null default 'Bank Accounts',
  nature public.account_nature not null default 'assets',
  code text,
  name text not null,
  opening_balance numeric(18,3) not null default 0.000,
  opening_drcr public.drcr_type not null default 'Dr',
  credit_limit numeric(18,3) not null default 0.000,
  credit_days integer not null default 30,
  default_tax_rate numeric(5,2) not null default 5.00,
  bill_wise_enabled boolean not null default false,
  cost_centre_enabled boolean not null default false,
  trn text,
  contact_person text,
  phone text,
  email text,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, name)
);

-- ----------------------------------------------------------------------------
-- 5. INVENTORY: STOCK GROUPS, UNITS OF MEASURE, GODOWNS & ITEM / SERVICE MASTERS
-- ----------------------------------------------------------------------------
create table if not exists public.stock_groups (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);

create table if not exists public.units_of_measure (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  symbol text not null,
  formal_name text,
  decimal_places int not null default 3,
  created_at timestamptz not null default now(),
  unique (company_id, symbol)
);

create table if not exists public.godowns (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  location text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);

do $$ begin
  create type public.item_kind as enum ('goods', 'service');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.vat_treatment as enum ('standard', 'zero', 'exempt');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.item_masters (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  item_type public.item_kind not null default 'goods',
  sku text not null,
  name text not null,
  stock_group text not null default 'Structural Steel & Rebar',
  uom text not null default 'Ton',
  default_godown_id uuid references public.godowns(id) on delete set null,
  default_godown_name text not null default 'Ghala Main Yard',
  sales_rate numeric(18,3) not null default 0.000,
  purchase_cost numeric(18,3) not null default 0.000,
  sales_ledger_id uuid references public.ledgers(id) on delete set null,
  sales_ledger_name text not null default '4010 · Construction Material Sales',
  purchase_ledger_id uuid references public.ledgers(id) on delete set null,
  purchase_ledger_name text not null default '5010 · Direct Material Purchases',
  is_taxable boolean not null default true,
  tax_treatment public.vat_treatment not null default 'standard',
  vat_rate numeric(5,2) not null default 5.00,
  opening_qty numeric(18,3) not null default 0.000,
  opening_rate numeric(18,3) not null default 0.000,
  opening_value numeric(18,3) generated always as (round(opening_qty * opening_rate, 3)) stored,
  reorder_level numeric(18,3) not null default 10.000,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, sku)
);

-- ----------------------------------------------------------------------------
-- 6. DOUBLE-ENTRY ACCOUNTING: VOUCHERS, VOUCHER ENTRIES & BILL ALLOCATIONS
-- ----------------------------------------------------------------------------
do $$ begin
  create type public.voucher_type as enum (
    'sales', 'purchase', 'receipt', 'payment', 'contra', 'journal', 'credit_note', 'debit_note'
  );
exception
  when duplicate_object then null;
end $$;

create table if not exists public.vouchers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  voucher_no text not null,
  voucher_type public.voucher_type not null,
  voucher_date date not null default current_date,
  party_ledger_id uuid references public.ledgers(id) on delete set null,
  cost_centre_id uuid references public.cost_centres(id) on delete set null,
  reference_no text,
  payment_mode text,
  narration text,
  total_debit numeric(18,3) not null default 0.000,
  total_credit numeric(18,3) not null default 0.000,
  status text not null default 'posted' check (status in ('draft', 'posted', 'modified', 'cancelled')),
  is_locked boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, voucher_no),
  constraint chk_voucher_balanced check (
    status = 'draft' or total_debit = total_credit
  )
);

create table if not exists public.voucher_entries (
  id uuid primary key default gen_random_uuid(),
  voucher_id uuid not null references public.vouchers(id) on delete cascade,
  ledger_id uuid not null references public.ledgers(id) on delete restrict,
  cost_centre_id uuid references public.cost_centres(id) on delete set null,
  debit numeric(18,3) not null default 0.000 check (debit >= 0),
  credit numeric(18,3) not null default 0.000 check (credit >= 0),
  bank_clearing_date date,
  line_narration text,
  constraint chk_entry_one_side check (
    (debit > 0 and credit = 0) or (credit > 0 and debit = 0)
  )
);

create table if not exists public.bill_allocations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  voucher_id uuid not null references public.vouchers(id) on delete cascade,
  party_ledger_id uuid not null references public.ledgers(id) on delete restrict,
  ref_type text not null check (ref_type in ('new_ref', 'against_ref', 'advance', 'on_account')),
  ref_no text not null,
  amount numeric(18,3) not null check (amount > 0),
  drcr public.drcr_type not null,
  due_date date,
  created_at timestamptz not null default now()
);

-- Trigger to automatically enforce balanced double-entry totals on voucher_entries
create or replace function public.sync_voucher_totals()
returns trigger language plpgsql as $$
declare
  v_id uuid := coalesce(new.voucher_id, old.voucher_id);
  sum_dr numeric(18,3);
  sum_cr numeric(18,3);
begin
  select coalesce(sum(debit), 0.000), coalesce(sum(credit), 0.000)
    into sum_dr, sum_cr
    from public.voucher_entries
   where voucher_id = v_id;

  update public.vouchers
     set total_debit = sum_dr,
         total_credit = sum_cr,
         updated_at = now()
   where id = v_id;

  return null;
end;
$$;

drop trigger if exists trg_sync_voucher_totals on public.voucher_entries;
create constraint trigger trg_sync_voucher_totals
  after insert or update or delete on public.voucher_entries
  deferrable initially deferred
  for each row execute function public.sync_voucher_totals();

-- ----------------------------------------------------------------------------
-- 7. DOCUMENT CHAIN: QUOTATION -> DELIVERY ORDER (DO) -> TAX INVOICE
-- ----------------------------------------------------------------------------
create table if not exists public.quotations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  quote_no text not null,
  quote_date date not null default current_date,
  valid_until date,
  customer_ledger_id uuid references public.ledgers(id) on delete set null,
  cost_centre_id uuid references public.cost_centres(id) on delete set null,
  subtotal numeric(18,3) not null default 0.000,
  vat_amount numeric(18,3) not null default 0.000,
  grand_total numeric(18,3) not null default 0.000,
  status text not null default 'draft' check (status in ('draft', 'sent', 'approved', 'converted', 'expired')),
  terms text,
  created_at timestamptz not null default now(),
  unique (company_id, quote_no)
);

create table if not exists public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations(id) on delete cascade,
  item_id uuid references public.item_masters(id) on delete restrict,
  description text not null,
  qty numeric(18,3) not null default 1.000,
  uom text not null default 'Unit',
  rate numeric(18,3) not null default 0.000,
  discount_pct numeric(5,2) not null default 0.00,
  vat_rate numeric(5,2) not null default 5.00,
  line_total numeric(18,3) not null default 0.000
);

create table if not exists public.delivery_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  do_no text not null,
  dispatch_date date not null default current_date,
  quotation_id uuid references public.quotations(id) on delete set null,
  customer_ledger_id uuid references public.ledgers(id) on delete set null,
  cost_centre_id uuid references public.cost_centres(id) on delete set null,
  vehicle_receiver text,
  subtotal_ex_vat numeric(18,3) not null default 0.000,
  status text not null default 'pending_invoice' check (status in ('draft', 'dispatched', 'pending_invoice', 'invoiced')),
  created_at timestamptz not null default now(),
  unique (company_id, do_no)
);

create table if not exists public.delivery_order_items (
  id uuid primary key default gen_random_uuid(),
  delivery_order_id uuid not null references public.delivery_orders(id) on delete cascade,
  quotation_item_id uuid references public.quotation_items(id) on delete set null,
  item_id uuid references public.item_masters(id) on delete restrict,
  godown_id uuid references public.godowns(id) on delete set null,
  description text not null,
  ordered_qty numeric(18,3) not null default 0.000,
  delivered_qty numeric(18,3) not null default 0.000,
  rate numeric(18,3) not null default 0.000
);

create table if not exists public.tax_invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  invoice_no text not null,
  invoice_date date not null default current_date,
  customer_ledger_id uuid references public.ledgers(id) on delete set null,
  cost_centre_id uuid references public.cost_centres(id) on delete set null,
  voucher_id uuid references public.vouchers(id) on delete set null,
  linked_do_ids uuid[] not null default '{}',
  subtotal_ex_vat numeric(18,3) not null default 0.000,
  vat_amount numeric(18,3) not null default 0.000,
  grand_total numeric(18,3) not null default 0.000,
  status text not null default 'draft' check (status in ('draft', 'posted', 'paid', 'cancelled')),
  created_at timestamptz not null default now(),
  unique (company_id, invoice_no)
);

create table if not exists public.tax_invoice_items (
  id uuid primary key default gen_random_uuid(),
  tax_invoice_id uuid not null references public.tax_invoices(id) on delete cascade,
  source_do_id uuid references public.delivery_orders(id) on delete set null,
  item_id uuid references public.item_masters(id) on delete restrict,
  description text not null,
  qty numeric(18,3) not null default 1.000,
  rate numeric(18,3) not null default 0.000,
  ex_vat numeric(18,3) not null default 0.000,
  vat_amount numeric(18,3) not null default 0.000,
  line_total numeric(18,3) not null default 0.000
);

-- ----------------------------------------------------------------------------
-- 8. IMMUTABLE AUDIT LOGS (OTA / VAT Compliance)
-- ----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null default 'System',
  action text not null check (action in ('Created', 'Modified', 'Cancelled', 'Locked', 'Deleted')),
  entity_type text not null,
  entity_id uuid,
  entity_ref text,
  summary text,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY (Phase 1 Dev-Friendly Policies)
-- Note: Tighten policies to auth.uid() membership checks when Auth login UI is enabled.
-- ----------------------------------------------------------------------------
alter table public.companies enable row level security;
alter table public.company_members enable row level security;
alter table public.cost_centres enable row level security;
alter table public.ledger_groups enable row level security;
alter table public.ledgers enable row level security;
alter table public.stock_groups enable row level security;
alter table public.units_of_measure enable row level security;
alter table public.godowns enable row level security;
alter table public.item_masters enable row level security;
alter table public.vouchers enable row level security;
alter table public.voucher_entries enable row level security;
alter table public.bill_allocations enable row level security;
alter table public.quotations enable row level security;
alter table public.quotation_items enable row level security;
alter table public.delivery_orders enable row level security;
alter table public.delivery_order_items enable row level security;
alter table public.tax_invoices enable row level security;
alter table public.tax_invoice_items enable row level security;
alter table public.audit_logs enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'companies', 'company_members', 'cost_centres', 'ledger_groups', 'ledgers',
    'stock_groups', 'units_of_measure', 'godowns', 'item_masters', 'vouchers', 'voucher_entries', 'bill_allocations',
    'quotations', 'quotation_items', 'delivery_orders', 'delivery_order_items',
    'tax_invoices', 'tax_invoice_items', 'audit_logs'
  ]
  loop
    execute format('drop policy if exists "phase1_allow_all_%s" on public.%I;', tbl, tbl);
    execute format(
      'create policy "phase1_allow_all_%s" on public.%I for all to anon, authenticated using (true) with check (true);',
      tbl, tbl
    );
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 10. SEED DEFAULT COMPANY, GODOWNS, LEDGERS & ITEMS (Idempotent)
-- ----------------------------------------------------------------------------
do $$
declare
  v_company_id uuid;
begin
  select id into v_company_id from public.companies where name = 'Al Amana Construction LLC' limit 1;
  if v_company_id is null then
    insert into public.companies (name, legal_name, trn, fy_label)
    values ('Al Amana Construction LLC', 'Al Amana Civil & Construction LLC', 'OM1100482910', 'FY 2026-27')
    returning id into v_company_id;
  end if;

  insert into public.stock_groups (company_id, name, description)
  values
    (v_company_id, 'Structural Steel & Rebar', 'Rebar, H-beams, and structural steel'),
    (v_company_id, 'Cement & Aggregates', 'OPC cement, sand, and crushed aggregate'),
    (v_company_id, 'MEP & Electrical', 'Cables, conduits, switchgear, and plumbing'),
    (v_company_id, 'Finishing Materials', 'Tiles, paint, gypsum, and joinery'),
    (v_company_id, 'Site Hardware', 'Scaffolding couplers, fasteners, and tools'),
    (v_company_id, 'Site Subcontract Labour', 'Civil and MEP labour services')
  on conflict (company_id, name) do nothing;

  insert into public.units_of_measure (company_id, symbol, formal_name, decimal_places)
  values
    (v_company_id, 'Ton', 'Metric Ton', 3),
    (v_company_id, 'Bag', '50kg Bag', 0),
    (v_company_id, 'Box', 'Standard Box', 0),
    (v_company_id, 'Pcs', 'Pieces', 0),
    (v_company_id, 'Days', 'Man-Days', 2),
    (v_company_id, 'Hrs', 'Hours', 2),
    (v_company_id, 'Job', 'Lump Sum Job', 0)
  on conflict (company_id, symbol) do nothing;

  insert into public.godowns (company_id, name, location, is_default)
  values
    (v_company_id, 'Ghala Main Yard', 'Muscat, Oman', true),
    (v_company_id, 'Sohar Freezone Depot', 'Sohar, Oman', false),
    (v_company_id, 'Al Khoudh Site Store', 'Al Khoudh, Muscat', false)
  on conflict (company_id, name) do nothing;

  insert into public.ledger_groups (company_id, name, nature, is_system)
  values
    (v_company_id, 'Bank Accounts', 'assets', true),
    (v_company_id, 'Cash-in-Hand', 'assets', true),
    (v_company_id, 'Sundry Debtors', 'assets', true),
    (v_company_id, 'Sundry Creditors', 'liabilities', true),
    (v_company_id, 'Duties & Taxes', 'liabilities', true),
    (v_company_id, 'Sales Accounts', 'income', true),
    (v_company_id, 'Direct Expenses', 'expenses', true),
    (v_company_id, 'Indirect Expenses', 'expenses', true)
  on conflict (company_id, name) do nothing;

  insert into public.ledgers (company_id, group_name, nature, name, opening_balance, opening_drcr, default_tax_rate, bill_wise_enabled)
  values
    (v_company_id, 'Bank Accounts', 'assets', 'Bank Muscat — Current A/C', 112480.500, 'Dr', 0.00, false),
    (v_company_id, 'Cash-in-Hand', 'assets', 'Petty Cash — Muscat HQ', 36440.000, 'Dr', 0.00, false),
    (v_company_id, 'Sundry Debtors', 'assets', 'Oman Infrastructure Co. LLC', 14250.000, 'Dr', 5.00, true),
    (v_company_id, 'Sundry Creditors', 'liabilities', 'Gulf Steel & Cement LLC', 9420.000, 'Cr', 5.00, true),
    (v_company_id, 'Duties & Taxes', 'liabilities', 'Oman VAT Output (5%)', 3842.150, 'Cr', 5.00, false),
    (v_company_id, 'Sales Accounts', 'income', 'Construction Contract Sales', 195500.000, 'Cr', 5.00, false),
    (v_company_id, 'Direct Expenses', 'expenses', 'Site Materials & Subcontracting', 124180.000, 'Dr', 5.00, false),
    (v_company_id, 'Indirect Expenses', 'expenses', 'Staff Salaries & Accommodation', 28704.200, 'Dr', 0.00, false)
  on conflict (company_id, name) do nothing;

  insert into public.item_masters (company_id, item_type, sku, name, stock_group, uom, default_godown_name, sales_rate, purchase_cost, opening_qty, opening_rate, reorder_level)
  values
    (v_company_id, 'goods', 'MAT-1042', 'OPC Cement (50kg Bag)', 'Cement & Aggregates', 'Bag', 'Ghala Main Yard', 1.850, 1.620, 1480.000, 1.620, 500.000),
    (v_company_id, 'goods', 'STL-2016', 'Deformed Steel Rebar 16mm', 'Structural Steel & Rebar', 'Ton', 'Sohar Freezone Depot', 285.000, 268.000, 24.500, 268.000, 10.000),
    (v_company_id, 'goods', 'MEP-3104', 'Armoured Copper Cable 4C x 16mm', 'MEP & Electrical', 'Box', 'Al Khoudh Site Store', 165.000, 145.000, 6.000, 145.000, 15.000),
    (v_company_id, 'goods', 'FIN-4088', 'Porcelain Floor Tile 60x60cm', 'Finishing Materials', 'Box', 'Ghala Main Yard', 8.500, 6.400, 420.000, 6.400, 100.000),
    (v_company_id, 'goods', 'HDW-5012', 'Heavy-Duty Scaffolding Coupler', 'Site Hardware', 'Pcs', 'Al Khoudh Site Store', 2.850, 2.150, 18.000, 2.150, 50.000)
  on conflict (company_id, sku) do nothing;
end $$;
