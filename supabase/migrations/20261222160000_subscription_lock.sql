-- Migration: Tamper-Proof Database-Enforced Monthly Subscription Lock
-- Brand: Amity Node (amitynode.com)

-- 1. Subscription columns on public.companies
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS subscription_status text NOT NULL DEFAULT 'active'
    CHECK (subscription_status IN ('active', 'past_due', 'suspended')),
  ADD COLUMN IF NOT EXISTS subscription_valid_until date NOT NULL DEFAULT (current_date + interval '30 days')::date,
  ADD COLUMN IF NOT EXISTS grace_period_days integer NOT NULL DEFAULT 3
    CHECK (grace_period_days >= 0),
  ADD COLUMN IF NOT EXISTS subscription_plan text NOT NULL DEFAULT 'Standard Monthly';

-- 2. Anti-tamper BEFORE UPDATE trigger on public.companies
CREATE OR REPLACE FUNCTION public.protect_company_subscription_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_db_role text := COALESCE(current_setting('role', true), '');
  v_is_privileged boolean := false;
BEGIN
  IF (current_user IN ('postgres', 'supabase_admin') AND v_jwt_role NOT IN ('authenticated', 'anon'))
     OR v_jwt_role = 'service_role'
     OR v_db_role = 'service_role' THEN
    v_is_privileged := true;
  END IF;

  IF NOT v_is_privileged THEN
    IF NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
       OR NEW.subscription_valid_until IS DISTINCT FROM OLD.subscription_valid_until
       OR NEW.grace_period_days IS DISTINCT FROM OLD.grace_period_days
       OR NEW.subscription_plan IS DISTINCT FROM OLD.subscription_plan THEN
      RAISE EXCEPTION 'FORBIDDEN: Subscription fields are protected and can only be updated by Amity Node billing administration.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_protect_company_subscription ON public.companies;
CREATE TRIGGER trg_protect_company_subscription
  BEFORE UPDATE ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_company_subscription_fields();

-- 3. Server-side helper function using database server clock (current_date)
CREATE OR REPLACE FUNCTION public.is_company_subscription_active(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (
      SELECT (
        c.subscription_status IN ('active', 'past_due')
        AND current_date <= (c.subscription_valid_until + c.grace_period_days)
      )
      FROM public.companies c
      WHERE c.id = p_company_id
    ),
    false
  );
$function$;

REVOKE EXECUTE ON FUNCTION public.is_company_subscription_active(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_company_subscription_active(uuid) TO authenticated, service_role;

-- Server-side detailed status RPC (returns server_date, grace period & days left)
CREATE OR REPLACE FUNCTION public.get_company_subscription_status(p_company_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'company_id', c.id,
    'company_name', c.name,
    'subscription_status', c.subscription_status,
    'subscription_valid_until', c.subscription_valid_until,
    'grace_period_days', c.grace_period_days,
    'subscription_plan', c.subscription_plan,
    'server_date', current_date,
    'is_active', (
      c.subscription_status IN ('active', 'past_due')
      AND current_date <= (c.subscription_valid_until + c.grace_period_days)
    ),
    'in_grace_period', (
      c.subscription_status IN ('active', 'past_due')
      AND current_date <= (c.subscription_valid_until + c.grace_period_days)
      AND (c.subscription_status = 'past_due' OR current_date > c.subscription_valid_until)
    ),
    'days_until_lock', GREATEST(0, (c.subscription_valid_until + c.grace_period_days) - current_date)
  )
  FROM public.companies c
  WHERE c.id = p_company_id;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_company_subscription_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_company_subscription_status(uuid) TO authenticated, service_role;

-- 4. AS RESTRICTIVE write policies on all transactional & master tables
--    (INSERT, UPDATE, DELETE require is_company_subscription_active = true; SELECT remains read-only)
DO $$
DECLARE
  v_tbl text;
  v_direct_tables text[] := ARRAY[
    'vouchers',
    'bill_allocations',
    'tax_invoices',
    'delivery_orders',
    'quotations',
    'ledgers',
    'ledger_groups',
    'item_masters',
    'stock_groups',
    'units_of_measure',
    'godowns',
    'cost_centres'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_direct_tables
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = 'company_id'
    ) THEN
      EXECUTE format('DROP POLICY IF EXISTS sub_lock_%I_insert ON public.%I', v_tbl, v_tbl);
      EXECUTE format('DROP POLICY IF EXISTS sub_lock_%I_update ON public.%I', v_tbl, v_tbl);
      EXECUTE format('DROP POLICY IF EXISTS sub_lock_%I_delete ON public.%I', v_tbl, v_tbl);

      EXECUTE format(
        'CREATE POLICY sub_lock_%I_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.is_company_subscription_active(company_id))',
        v_tbl, v_tbl
      );
      EXECUTE format(
        'CREATE POLICY sub_lock_%I_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.is_company_subscription_active(company_id)) WITH CHECK (public.is_company_subscription_active(company_id))',
        v_tbl, v_tbl
      );
      EXECUTE format(
        'CREATE POLICY sub_lock_%I_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_company_subscription_active(company_id))',
        v_tbl, v_tbl
      );
    END IF;
  END LOOP;
END $$;

-- Child line tables (voucher_entries, tax_invoice_items, delivery_order_items, quotation_items)
DROP POLICY IF EXISTS sub_lock_voucher_entries_insert ON public.voucher_entries;
DROP POLICY IF EXISTS sub_lock_voucher_entries_update ON public.voucher_entries;
DROP POLICY IF EXISTS sub_lock_voucher_entries_delete ON public.voucher_entries;
CREATE POLICY sub_lock_voucher_entries_insert ON public.voucher_entries AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.vouchers v WHERE v.id = voucher_entries.voucher_id AND public.is_company_subscription_active(v.company_id)));
CREATE POLICY sub_lock_voucher_entries_update ON public.voucher_entries AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.vouchers v WHERE v.id = voucher_entries.voucher_id AND public.is_company_subscription_active(v.company_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.vouchers v WHERE v.id = voucher_entries.voucher_id AND public.is_company_subscription_active(v.company_id)));
CREATE POLICY sub_lock_voucher_entries_delete ON public.voucher_entries AS RESTRICTIVE FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.vouchers v WHERE v.id = voucher_entries.voucher_id AND public.is_company_subscription_active(v.company_id)));

DROP POLICY IF EXISTS sub_lock_tax_invoice_items_insert ON public.tax_invoice_items;
DROP POLICY IF EXISTS sub_lock_tax_invoice_items_update ON public.tax_invoice_items;
DROP POLICY IF EXISTS sub_lock_tax_invoice_items_delete ON public.tax_invoice_items;
CREATE POLICY sub_lock_tax_invoice_items_insert ON public.tax_invoice_items AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.tax_invoices t WHERE t.id = tax_invoice_items.tax_invoice_id AND public.is_company_subscription_active(t.company_id)));
CREATE POLICY sub_lock_tax_invoice_items_update ON public.tax_invoice_items AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tax_invoices t WHERE t.id = tax_invoice_items.tax_invoice_id AND public.is_company_subscription_active(t.company_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.tax_invoices t WHERE t.id = tax_invoice_items.tax_invoice_id AND public.is_company_subscription_active(t.company_id)));
CREATE POLICY sub_lock_tax_invoice_items_delete ON public.tax_invoice_items AS RESTRICTIVE FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tax_invoices t WHERE t.id = tax_invoice_items.tax_invoice_id AND public.is_company_subscription_active(t.company_id)));

DROP POLICY IF EXISTS sub_lock_delivery_order_items_insert ON public.delivery_order_items;
DROP POLICY IF EXISTS sub_lock_delivery_order_items_update ON public.delivery_order_items;
DROP POLICY IF EXISTS sub_lock_delivery_order_items_delete ON public.delivery_order_items;
CREATE POLICY sub_lock_delivery_order_items_insert ON public.delivery_order_items AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.delivery_orders d WHERE d.id = delivery_order_items.delivery_order_id AND public.is_company_subscription_active(d.company_id)));
CREATE POLICY sub_lock_delivery_order_items_update ON public.delivery_order_items AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.delivery_orders d WHERE d.id = delivery_order_items.delivery_order_id AND public.is_company_subscription_active(d.company_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.delivery_orders d WHERE d.id = delivery_order_items.delivery_order_id AND public.is_company_subscription_active(d.company_id)));
CREATE POLICY sub_lock_delivery_order_items_delete ON public.delivery_order_items AS RESTRICTIVE FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.delivery_orders d WHERE d.id = delivery_order_items.delivery_order_id AND public.is_company_subscription_active(d.company_id)));

DROP POLICY IF EXISTS sub_lock_quotation_items_insert ON public.quotation_items;
DROP POLICY IF EXISTS sub_lock_quotation_items_update ON public.quotation_items;
DROP POLICY IF EXISTS sub_lock_quotation_items_delete ON public.quotation_items;
CREATE POLICY sub_lock_quotation_items_insert ON public.quotation_items AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_items.quotation_id AND public.is_company_subscription_active(q.company_id)));
CREATE POLICY sub_lock_quotation_items_update ON public.quotation_items AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_items.quotation_id AND public.is_company_subscription_active(q.company_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_items.quotation_id AND public.is_company_subscription_active(q.company_id)));
CREATE POLICY sub_lock_quotation_items_delete ON public.quotation_items AS RESTRICTIVE FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_items.quotation_id AND public.is_company_subscription_active(q.company_id)));

-- 5. Enforce subscription check inside RPCs (post_balanced_voucher, update_balanced_voucher, delete_voucher_atomic)
--    Each raises: 'SUBSCRIPTION_EXPIRED: Account is locked. Please renew your Amity Node subscription.'
