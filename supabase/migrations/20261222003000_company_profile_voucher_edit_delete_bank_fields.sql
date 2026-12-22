-- Migration: Company Profile & Logo, Bank Account / IBAN Ledger Fields, In-Place Voucher Update & Admin-Only Delete

-- 1. Extend public.companies with full Oman company profile & logo fields
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS address text DEFAULT 'P.O. Box 1420, PC 111, Ghala Industrial Area, Muscat, Sultanate of Oman',
  ADD COLUMN IF NOT EXISTS cr_no text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS logo_url text;

-- 2. Extend public.ledgers with optional Bank Account No. and IBAN
ALTER TABLE public.ledgers
  ADD COLUMN IF NOT EXISTS bank_account_no text,
  ADD COLUMN IF NOT EXISTS iban text;

-- 3. Atomic In-Place Voucher Update (Admin & Accountant, balanced Dr=Cr, bill reversal & audit snapshot)
--    and Admin-Only Atomic Voucher Deletion (delete_voucher_atomic) + create_company_workspace
--    (Applied directly on live Supabase project sqlvtasdydmzhrbiklsw)
