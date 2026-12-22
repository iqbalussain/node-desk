-- Migration: Terms of Service & Privacy Policy Acceptance (Microsoft Store Policy 10.5 & Oman PDPL)
-- Brand: Amity Node (amitynode.com)

ALTER TABLE public.company_members
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS terms_version text DEFAULT '2026-12-22',
  ADD COLUMN IF NOT EXISTS privacy_policy_accepted boolean NOT NULL DEFAULT false;
