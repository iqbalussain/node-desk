-- ============================================================================
-- Migration: Multi-Tenant Isolation Hardening + Monthly Period Lock (Asia/Muscat)
-- ============================================================================

-- 1. Fix bootstrap_user_membership:
--    - Claims ALL pending invitations across multiple companies for the user's
--      email (including for existing members) ONLY if email_confirmed_at IS NOT NULL.
--    - Logs each claimed invitation to audit_logs.
--    - Returns the user's earliest membership row, or NULL if they have none.
--    - Never auto-attaches a new signup to an existing company.
CREATE OR REPLACE FUNCTION public.bootstrap_user_membership(p_full_name text DEFAULT NULL::text)
RETURNS public.company_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed_at timestamptz;
  v_name text;
  v_claimed public.company_members;
  v_member public.company_members;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT email, email_confirmed_at INTO v_email, v_confirmed_at
    FROM auth.users
   WHERE id = v_uid;

  IF v_email IS NOT NULL AND v_confirmed_at IS NOT NULL THEN
    v_name := COALESCE(NULLIF(trim(p_full_name), ''), split_part(v_email, '@', 1));

    FOR v_claimed IN
      UPDATE public.company_members
         SET user_id = v_uid,
             full_name = COALESCE(NULLIF(full_name, ''), v_name)
       WHERE user_id IS NULL
         AND lower(email) = lower(v_email)
       RETURNING *
    LOOP
      INSERT INTO public.audit_logs (
        company_id, actor_id, actor_name, action, entity_type, entity_id, entity_ref, summary, after_data
      )
      VALUES (
        v_claimed.company_id, v_uid, COALESCE(v_claimed.full_name, v_name),
        'Modified', 'user_membership', v_claimed.id, v_email,
        format('Confirmed user %s claimed invited role %s', v_email, v_claimed.role),
        jsonb_build_object('email', v_email, 'role', v_claimed.role, 'claimed', true)
      );
    END LOOP;
  END IF;

  SELECT * INTO v_member
    FROM public.company_members
   WHERE user_id = v_uid
   ORDER BY created_at ASC
   LIMIT 1;

  RETURN v_member;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bootstrap_user_membership(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bootstrap_user_membership(text) TO authenticated;

-- 2. Fix get_company_subscription_status tenant leak:
CREATE OR REPLACE FUNCTION public.get_company_subscription_status(p_company_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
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
      AND current_date > c.subscription_valid_until
      AND current_date <= (c.subscription_valid_until + c.grace_period_days)
    ),
    'grace_days_remaining', GREATEST(0, (c.subscription_valid_until + c.grace_period_days) - current_date)
  )
  FROM public.companies c
  WHERE c.id = p_company_id
    AND (
      COALESCE(auth.role(), '') = 'service_role'
      OR private.has_role(c.id, ARRAY['Admin'::public.erp_role, 'Accountant'::public.erp_role, 'Viewer'::public.erp_role])
    );
$$;

REVOKE EXECUTE ON FUNCTION public.get_company_subscription_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_company_subscription_status(uuid) TO authenticated;

-- 3. Monthly Period Lock & Auto-Lock Columns on public.companies
--    Auto-lock defaults to OFF (false) for ALL companies, including new ones.
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS period_lock_before_date date,
  ADD COLUMN IF NOT EXISTS auto_lock_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_lock_day integer NOT NULL DEFAULT 10
    CHECK (auto_lock_day BETWEEN 1 AND 28);

-- 4. Private Schema Lock-Date Helpers (fixed search_path, no public/API execute)
CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.get_effective_period_lock_date(
  p_company_id uuid,
  p_as_of timestamptz DEFAULT now()
)
RETURNS date
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
DECLARE
  v_manual_lock date;
  v_auto_enabled boolean;
  v_auto_day integer;
  v_muscat_today date;
  v_month_start date;
  v_auto_cutoff date := NULL;
BEGIN
  SELECT period_lock_before_date, auto_lock_enabled, auto_lock_day
    INTO v_manual_lock, v_auto_enabled, v_auto_day
    FROM public.companies
   WHERE id = p_company_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_auto_enabled THEN
    v_muscat_today := (p_as_of AT TIME ZONE 'Asia/Muscat')::date;
    v_month_start := date_trunc('month', v_muscat_today)::date;
    IF EXTRACT(DAY FROM v_muscat_today) >= v_auto_day THEN
      v_auto_cutoff := (v_month_start - 1);
    ELSE
      v_auto_cutoff := ((v_month_start - interval '1 month')::date - 1);
    END IF;
  END IF;

  IF v_manual_lock IS NULL AND v_auto_cutoff IS NULL THEN
    RETURN NULL;
  ELSIF v_manual_lock IS NULL THEN
    RETURN v_auto_cutoff;
  ELSIF v_auto_cutoff IS NULL THEN
    RETURN v_manual_lock;
  ELSE
    RETURN GREATEST(v_manual_lock, v_auto_cutoff);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.is_date_period_locked(
  p_company_id uuid,
  p_date date,
  p_as_of timestamptz DEFAULT now()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
  SELECT COALESCE(p_date <= private.get_effective_period_lock_date(p_company_id, p_as_of), false);
$$;

REVOKE ALL ON FUNCTION private.get_effective_period_lock_date(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.is_date_period_locked(uuid, date, timestamptz) FROM PUBLIC, anon, authenticated;

-- 5. Controlled, Service-Only Force Company Delete (for companies with locked vouchers)
CREATE OR REPLACE FUNCTION private.delete_company_force(p_company_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'PERMISSION_DENIED: Only service_role may force-delete a company.';
  END IF;

  PERFORM set_config('nodedesk.force_company_delete_id', p_company_id::text, true);

  DELETE FROM public.companies WHERE id = p_company_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  PERFORM set_config('nodedesk.force_company_delete_id', '', true);
  RETURN v_deleted > 0;
END;
$$;

REVOKE ALL ON FUNCTION private.delete_company_force(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.delete_company_force(uuid) TO service_role;

-- 6. Admin-Only Guard + Audit Log for Period Lock Settings on public.companies
CREATE OR REPLACE FUNCTION public.guard_company_period_lock_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service_role boolean := (COALESCE(auth.role(), '') = 'service_role');
  v_actor_name text := 'Service Role';
BEGIN
  IF NEW.period_lock_before_date IS DISTINCT FROM OLD.period_lock_before_date
     OR NEW.auto_lock_enabled IS DISTINCT FROM OLD.auto_lock_enabled
     OR NEW.auto_lock_day IS DISTINCT FROM OLD.auto_lock_day THEN

    IF NOT v_is_service_role THEN
      IF v_uid IS NULL OR NOT private.has_role(NEW.id, ARRAY['Admin'::public.erp_role]) THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Only Admin users can change period lock settings.';
      END IF;
    END IF;

    IF v_uid IS NOT NULL THEN
      SELECT COALESCE(NULLIF(full_name, ''), email, 'Admin') INTO v_actor_name
        FROM public.company_members
       WHERE company_id = NEW.id AND user_id = v_uid
       LIMIT 1;
    END IF;

    INSERT INTO public.audit_logs (
      company_id, actor_id, actor_name, action, entity_type, entity_id, entity_ref, summary, before_data, after_data
    )
    VALUES (
      NEW.id, v_uid, COALESCE(v_actor_name, 'Service Role'),
      'Modified', 'period_lock_settings', NEW.id, NEW.name,
      format('Updated period lock settings (before=%s, auto=%s, day=%s)',
             COALESCE(NEW.period_lock_before_date::text, 'none'),
             NEW.auto_lock_enabled::text,
             NEW.auto_lock_day::text),
      jsonb_build_object(
        'period_lock_before_date', OLD.period_lock_before_date,
        'auto_lock_enabled', OLD.auto_lock_enabled,
        'auto_lock_day', OLD.auto_lock_day
      ),
      jsonb_build_object(
        'period_lock_before_date', NEW.period_lock_before_date,
        'auto_lock_enabled', NEW.auto_lock_enabled,
        'auto_lock_day', NEW.auto_lock_day
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_company_period_lock ON public.companies;
CREATE TRIGGER trg_guard_company_period_lock
  BEFORE UPDATE ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_company_period_lock_settings();

REVOKE ALL ON FUNCTION public.guard_company_period_lock_settings() FROM PUBLIC, anon, authenticated;

-- 7. Voucher Period Lock Enforcement + Admin-Only is_locked + Audit Log
CREATE OR REPLACE FUNCTION public.enforce_voucher_period_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service_role boolean := (COALESCE(auth.role(), '') = 'service_role');
  v_is_admin boolean := v_is_service_role OR (
    v_uid IS NOT NULL AND private.has_role(COALESCE(NEW.company_id, OLD.company_id), ARRAY['Admin'::public.erp_role])
  );
  v_actor_name text := 'Service Role';
  v_lock_only_change boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.is_locked, false) THEN
      RAISE EXCEPTION 'PERIOD_LOCKED: Create the voucher unlocked with its entries first, then lock it as Admin.';
    END IF;
    IF private.is_date_period_locked(NEW.company_id, NEW.voucher_date) THEN
      RAISE EXCEPTION 'PERIOD_LOCKED: Cannot post voucher on % because that accounting period is locked.', NEW.voucher_date;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF v_is_service_role
       AND COALESCE(current_setting('nodedesk.force_company_delete_id', true), '') = OLD.company_id::text THEN
      RETURN OLD;
    END IF;
    IF OLD.is_locked THEN
      RAISE EXCEPTION 'PERIOD_LOCKED: Voucher % is locked and cannot be deleted.', OLD.voucher_no;
    END IF;
    IF private.is_date_period_locked(OLD.company_id, OLD.voucher_date) THEN
      RAISE EXCEPTION 'PERIOD_LOCKED: Cannot delete voucher % dated % because that accounting period is locked.', OLD.voucher_no, OLD.voucher_date;
    END IF;
    RETURN OLD;
  END IF;

  -- TG_OP = 'UPDATE'
  IF NEW.is_locked IS DISTINCT FROM OLD.is_locked THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'PERMISSION_DENIED: Only Admin users can change voucher lock status.';
    END IF;

    IF v_uid IS NOT NULL THEN
      SELECT COALESCE(NULLIF(full_name, ''), email, 'Admin') INTO v_actor_name
        FROM public.company_members
       WHERE company_id = NEW.company_id AND user_id = v_uid
       LIMIT 1;
    END IF;

    INSERT INTO public.audit_logs (
      company_id, actor_id, actor_name, action, entity_type, entity_id, entity_ref, summary, before_data, after_data
    )
    VALUES (
      NEW.company_id, v_uid, COALESCE(v_actor_name, 'Service Role'),
      'Modified', 'voucher_lock', NEW.id, NEW.voucher_no,
      format('%s voucher %s', CASE WHEN NEW.is_locked THEN 'Locked' ELSE 'Unlocked' END, NEW.voucher_no),
      jsonb_build_object('is_locked', OLD.is_locked),
      jsonb_build_object('is_locked', NEW.is_locked)
    );

    v_lock_only_change := (
      (to_jsonb(NEW) - 'is_locked' - 'updated_at') = (to_jsonb(OLD) - 'is_locked' - 'updated_at')
    );
    IF v_lock_only_change THEN
      RETURN NEW;
    END IF;
  END IF;

  IF OLD.is_locked THEN
    RAISE EXCEPTION 'PERIOD_LOCKED: Voucher % is locked and cannot be modified.', OLD.voucher_no;
  END IF;
  IF private.is_date_period_locked(OLD.company_id, OLD.voucher_date) THEN
    RAISE EXCEPTION 'PERIOD_LOCKED: Original voucher date % is in a locked accounting period.', OLD.voucher_date;
  END IF;
  IF private.is_date_period_locked(NEW.company_id, NEW.voucher_date) THEN
    RAISE EXCEPTION 'PERIOD_LOCKED: New voucher date % is in a locked accounting period.', NEW.voucher_date;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_voucher_period_lock ON public.vouchers;
CREATE TRIGGER trg_enforce_voucher_period_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.vouchers
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_voucher_period_lock();

REVOKE ALL ON FUNCTION public.enforce_voucher_period_lock() FROM PUBLIC, anon, authenticated;

-- 8. Enforce Period Lock on ALL Voucher-Linked Child Tables:
--    voucher_entries, bill_allocations, tax_invoices, and tax_invoice_items.
CREATE OR REPLACE FUNCTION public.enforce_voucher_child_period_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
DECLARE
  v_parent public.vouchers;
  v_new_vid uuid := NULL;
  v_old_vid uuid := NULL;
  v_is_service_role boolean := (COALESCE(auth.role(), '') = 'service_role');
  v_force_co text := COALESCE(current_setting('nodedesk.force_company_delete_id', true), '');
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    v_new_vid := NEW.voucher_id;
  END IF;
  IF TG_OP IN ('DELETE', 'UPDATE') THEN
    v_old_vid := OLD.voucher_id;
  END IF;

  IF v_new_vid IS NOT NULL THEN
    SELECT * INTO v_parent FROM public.vouchers WHERE id = v_new_vid;
    IF v_parent.id IS NOT NULL THEN
      IF v_parent.is_locked OR private.is_date_period_locked(v_parent.company_id, v_parent.voucher_date) THEN
        RAISE EXCEPTION 'PERIOD_LOCKED: Cannot modify child record of locked voucher % (date %).', v_parent.voucher_no, v_parent.voucher_date;
      END IF;
    END IF;
  END IF;

  IF v_old_vid IS NOT NULL AND v_old_vid IS DISTINCT FROM v_new_vid THEN
    SELECT * INTO v_parent FROM public.vouchers WHERE id = v_old_vid;
    IF v_parent.id IS NOT NULL THEN
      IF TG_OP = 'DELETE' AND v_is_service_role AND v_force_co = v_parent.company_id::text THEN
        RETURN OLD;
      END IF;
      IF v_parent.is_locked OR private.is_date_period_locked(v_parent.company_id, v_parent.voucher_date) THEN
        RAISE EXCEPTION 'PERIOD_LOCKED: Cannot remove or move child record from locked voucher % (date %).', v_parent.voucher_no, v_parent.voucher_date;
      END IF;
    END IF;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_entries_period_lock ON public.voucher_entries;
CREATE TRIGGER trg_enforce_entries_period_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.voucher_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_voucher_child_period_lock();

DROP TRIGGER IF EXISTS trg_enforce_allocations_period_lock ON public.bill_allocations;
CREATE TRIGGER trg_enforce_allocations_period_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.bill_allocations
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_voucher_child_period_lock();

DROP TRIGGER IF EXISTS trg_enforce_tax_invoices_period_lock ON public.tax_invoices;
CREATE TRIGGER trg_enforce_tax_invoices_period_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.tax_invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_voucher_child_period_lock();

CREATE OR REPLACE FUNCTION public.enforce_tax_invoice_item_period_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
DECLARE
  v_parent public.vouchers;
  v_new_inv_id uuid := NULL;
  v_old_inv_id uuid := NULL;
  v_is_service_role boolean := (COALESCE(auth.role(), '') = 'service_role');
  v_force_co text := COALESCE(current_setting('nodedesk.force_company_delete_id', true), '');
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    v_new_inv_id := NEW.tax_invoice_id;
  END IF;
  IF TG_OP IN ('DELETE', 'UPDATE') THEN
    v_old_inv_id := OLD.tax_invoice_id;
  END IF;

  IF v_new_inv_id IS NOT NULL THEN
    SELECT v.* INTO v_parent
      FROM public.tax_invoices ti
      JOIN public.vouchers v ON v.id = ti.voucher_id
     WHERE ti.id = v_new_inv_id;
    IF v_parent.id IS NOT NULL THEN
      IF v_parent.is_locked OR private.is_date_period_locked(v_parent.company_id, v_parent.voucher_date) THEN
        RAISE EXCEPTION 'PERIOD_LOCKED: Cannot modify items of locked invoice voucher % (date %).', v_parent.voucher_no, v_parent.voucher_date;
      END IF;
    END IF;
  END IF;

  IF v_old_inv_id IS NOT NULL AND v_old_inv_id IS DISTINCT FROM v_new_inv_id THEN
    SELECT v.* INTO v_parent
      FROM public.tax_invoices ti
      JOIN public.vouchers v ON v.id = ti.voucher_id
     WHERE ti.id = v_old_inv_id;
    IF v_parent.id IS NOT NULL THEN
      IF TG_OP = 'DELETE' AND v_is_service_role AND v_force_co = v_parent.company_id::text THEN
        RETURN OLD;
      END IF;
      IF v_parent.is_locked OR private.is_date_period_locked(v_parent.company_id, v_parent.voucher_date) THEN
        RAISE EXCEPTION 'PERIOD_LOCKED: Cannot move items from locked invoice voucher % (date %).', v_parent.voucher_no, v_parent.voucher_date;
      END IF;
    END IF;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_tax_invoice_items_period_lock ON public.tax_invoice_items;
CREATE TRIGGER trg_enforce_tax_invoice_items_period_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.tax_invoice_items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_tax_invoice_item_period_lock();

REVOKE ALL ON FUNCTION public.enforce_voucher_child_period_lock() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_tax_invoice_item_period_lock() FROM PUBLIC, anon, authenticated;
