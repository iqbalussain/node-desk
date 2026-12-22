-- Migration: Update new-company default subscription to 15-Day Free Trial
-- Brand: Amity Node (amitynode.com)

ALTER TABLE public.companies
  ALTER COLUMN subscription_valid_until SET DEFAULT (current_date + interval '15 days')::date,
  ALTER COLUMN subscription_plan SET DEFAULT '15-Day Free Trial';

CREATE OR REPLACE FUNCTION public.create_company_workspace(
  p_name text,
  p_legal_name text DEFAULT NULL,
  p_trn text DEFAULT NULL,
  p_cr_no text DEFAULT NULL,
  p_currency_code text DEFAULT 'OMR',
  p_fy_label text DEFAULT 'FY 2026-27',
  p_address text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_logo_url text DEFAULT NULL
)
RETURNS public.companies
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_user_email text;
  v_user_name text;
  v_company public.companies;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a company workspace.';
  END IF;

  IF trim(coalesce(p_name, '')) = '' THEN
    RAISE EXCEPTION 'Company name is required.';
  END IF;

  SELECT email, COALESCE(raw_user_meta_data->>'full_name', split_part(email, '@', 1))
    INTO v_user_email, v_user_name
    FROM auth.users
   WHERE id = v_uid;

  INSERT INTO public.companies (
    name, legal_name, trn, cr_no, currency_code, fy_label, address, phone, email, logo_url,
    vat_enabled, default_vat_rate,
    subscription_status, subscription_plan, subscription_valid_until, grace_period_days
  )
  VALUES (
    trim(p_name),
    COALESCE(NULLIF(trim(p_legal_name), ''), trim(p_name)),
    NULLIF(trim(p_trn), ''),
    NULLIF(trim(p_cr_no), ''),
    COALESCE(NULLIF(trim(p_currency_code), ''), 'OMR'),
    COALESCE(NULLIF(trim(p_fy_label), ''), 'FY 2026-27'),
    NULLIF(trim(p_address), ''),
    NULLIF(trim(p_phone), ''),
    NULLIF(trim(p_email), ''),
    NULLIF(trim(p_logo_url), ''),
    COALESCE(NULLIF(trim(p_trn), ''), '') <> '',
    CASE WHEN COALESCE(NULLIF(trim(p_trn), ''), '') <> '' THEN 5.000 ELSE 0.000 END,
    'active',
    '15-Day Free Trial',
    (current_date + interval '15 days')::date,
    3
  )
  RETURNING * INTO v_company;

  INSERT INTO public.company_members (
    company_id, user_id, email, full_name, role,
    can_create, can_view, can_alter, can_delete, can_lock_period
  )
  VALUES (
    v_company.id, v_uid, COALESCE(v_user_email, 'admin@nodedesk.om'), COALESCE(v_user_name, 'Admin'), 'Admin'::public.erp_role,
    true, true, true, true, true
  )
  ON CONFLICT (company_id, email) DO UPDATE SET role = 'Admin'::public.erp_role, user_id = v_uid;

  INSERT INTO public.ledgers (company_id, group_name, nature, name, opening_balance, opening_drcr)
  VALUES
    (v_company.id, 'Cash-in-Hand', 'assets', 'Main Petty Cash', 0, 'Dr'),
    (v_company.id, 'Bank Accounts', 'assets', 'Bank Muscat — Corporate Current A/C', 0, 'Dr'),
    (v_company.id, 'Sales Accounts', 'income', 'Construction Contract Sales', 0, 'Cr'),
    (v_company.id, 'Direct Expenses', 'expenses', 'Site Materials & Subcontracting', 0, 'Dr'),
    (v_company.id, 'Duties & Taxes', 'liabilities', 'Oman VAT Output (5%)', 0, 'Cr'),
    (v_company.id, 'Duties & Taxes', 'assets', 'Oman VAT Input (5%)', 0, 'Dr')
  ON CONFLICT (company_id, name) DO NOTHING;

  INSERT INTO public.audit_logs (
    company_id, actor_id, actor_name, action, entity_type, entity_id, entity_ref, summary, after_data
  )
  VALUES (
    v_company.id, v_uid, COALESCE(v_user_name, 'Admin'), 'Created', 'company', v_company.id, v_company.name,
    format('Created company workspace %s (%s) with 15-Day Free Trial', v_company.name, COALESCE(v_company.trn, 'Non-VAT')),
    to_jsonb(v_company)
  );

  RETURN v_company;
END;
$function$;
