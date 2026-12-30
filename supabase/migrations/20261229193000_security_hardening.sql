-- Security Hardening Migration (2026-12-29)
-- 1. Lock search_path on all flagged functions to prevent search-path hijacking.
-- 2. Revoke anon EXECUTE on SECURITY DEFINER RPCs and trigger functions.

ALTER FUNCTION public.sync_voucher_totals() SET search_path = public, pg_temp;
ALTER FUNCTION public.protect_company_subscription_fields() SET search_path = public, pg_temp;
ALTER FUNCTION private.prevent_audit_log_mutation() SET search_path = private, public, pg_temp;
ALTER FUNCTION public.post_balanced_voucher(
  uuid, text, public.voucher_type, date, text, text, text, text, text, numeric, numeric, text, jsonb, jsonb
) SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION public.bootstrap_user_membership(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bootstrap_user_membership(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.enforce_subscription_active_on_write() FROM PUBLIC, anon, authenticated;
