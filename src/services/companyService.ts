import {
  formatSupabaseError,
  getSupabaseConfigError,
  supabase,
} from '../lib/supabase';
import { logAuditEvent } from './auditService';
import type { ServiceResult } from './mastersService';

export type SubscriptionStatus = 'active' | 'past_due' | 'suspended';

export interface CompanySubscriptionState {
  company_id: string;
  company_name: string;
  subscription_status: SubscriptionStatus;
  subscription_valid_until: string;
  grace_period_days: number;
  subscription_plan: string;
  server_date: string;
  is_active: boolean;
  in_grace_period: boolean;
  days_until_lock: number;
}

export interface CompanyProfile {
  id: string;
  name: string;
  legal_name: string | null;
  trn: string | null;
  cr_no: string | null;
  country_code: string;
  currency_code: string;
  decimal_places: number;
  vat_enabled: boolean;
  default_vat_rate: number;
  fy_label: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  logo_url: string | null;
  feature_flags: Record<string, boolean>;
  subscription_status: SubscriptionStatus;
  subscription_valid_until: string | null;
  grace_period_days: number;
  subscription_plan: string;
  updated_at?: string;
}

function mapCompanyRow(row: Record<string, unknown>): CompanyProfile {
  return {
    id: row.id as string,
    name: (row.name as string) || 'Company',
    legal_name: (row.legal_name as string | null) ?? null,
    trn: (row.trn as string | null) ?? null,
    cr_no: (row.cr_no as string | null) ?? null,
    country_code: (row.country_code as string) || 'OM',
    currency_code: (row.currency_code as string) || 'OMR',
    decimal_places: Number(row.decimal_places ?? 3),
    vat_enabled: row.vat_enabled !== false,
    default_vat_rate: Number(row.default_vat_rate ?? 5),
    fy_label: (row.fy_label as string) || 'FY 2026-27',
    address: (row.address as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    logo_url: (row.logo_url as string | null) ?? null,
    feature_flags:
      row.feature_flags && typeof row.feature_flags === 'object'
        ? (row.feature_flags as Record<string, boolean>)
        : {},
    subscription_status:
      ((row.subscription_status as SubscriptionStatus) || 'active') as SubscriptionStatus,
    subscription_valid_until: (row.subscription_valid_until as string | null) ?? null,
    grace_period_days: Number(row.grace_period_days ?? 3),
    subscription_plan: (row.subscription_plan as string) || 'Standard Monthly',
    updated_at: (row.updated_at as string | undefined) ?? undefined,
  };
}

export async function checkCompanySubscriptionStatus(
  companyId: string
): Promise<ServiceResult<CompanySubscriptionState>> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { data: null, error: cfgErr, source: 'local' };

  const { data, error } = await supabase.rpc('get_company_subscription_status', {
    p_company_id: companyId,
  });

  if (error || !data) {
    return {
      data: null,
      error: formatSupabaseError(error) || 'Could not verify subscription status.',
      source: 'local',
    };
  }

  return {
    data: data as CompanySubscriptionState,
    error: null,
    source: 'supabase',
  };
}

export async function fetchCompanies(): Promise<ServiceResult<CompanyProfile[]>> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { data: null, error: cfgErr, source: 'local' };

  const { data, error } = await supabase
    .from('companies')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    return { data: null, error: formatSupabaseError(error), source: 'local' };
  }

  return {
    data: (data || []).map((r) => mapCompanyRow(r as Record<string, unknown>)),
    error: null,
    source: 'supabase',
  };
}

export async function updateCompanyProfile(
  companyId: string,
  updates: {
    name?: string;
    legal_name?: string | null;
    trn?: string | null;
    cr_no?: string | null;
    currency_code?: string;
    vat_enabled?: boolean;
    fy_label?: string;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    logo_url?: string | null;
    feature_flags?: Record<string, boolean>;
  }
): Promise<ServiceResult<CompanyProfile>> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { data: null, error: cfgErr, source: 'local' };

  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (updates.name !== undefined && updates.name.trim()) payload.name = updates.name.trim();
  if (updates.legal_name !== undefined) payload.legal_name = updates.legal_name?.trim() || null;
  if (updates.trn !== undefined) payload.trn = updates.trn?.trim() || null;
  if (updates.cr_no !== undefined) payload.cr_no = updates.cr_no?.trim() || null;
  if (updates.currency_code !== undefined) payload.currency_code = updates.currency_code;
  if (updates.vat_enabled !== undefined) payload.vat_enabled = updates.vat_enabled;
  if (updates.fy_label !== undefined && updates.fy_label.trim()) {
    payload.fy_label = updates.fy_label.trim();
  }
  if (updates.address !== undefined) payload.address = updates.address?.trim() || null;
  if (updates.phone !== undefined) payload.phone = updates.phone?.trim() || null;
  if (updates.email !== undefined) payload.email = updates.email?.trim() || null;
  if (updates.logo_url !== undefined) payload.logo_url = updates.logo_url || null;
  if (updates.feature_flags !== undefined) payload.feature_flags = updates.feature_flags;

  const { data, error } = await supabase
    .from('companies')
    .update(payload)
    .eq('id', companyId)
    .select('*')
    .single();

  if (error || !data) {
    return {
      data: null,
      error: formatSupabaseError(error) || 'Failed to update company profile.',
      source: 'local',
    };
  }

  const mapped = mapCompanyRow(data as Record<string, unknown>);
  await logAuditEvent(mapped.name, {
    action: 'Modified',
    entity_type: 'company_settings',
    entity_id: mapped.id,
    entity_ref: mapped.name,
    summary: `Updated company profile & F11 settings for ${mapped.name} (TRN: ${mapped.trn || 'Exempt'}, CR: ${mapped.cr_no || '—'})`,
    after_data: {
      name: mapped.name,
      legal_name: mapped.legal_name,
      trn: mapped.trn,
      cr_no: mapped.cr_no,
      address: mapped.address,
      phone: mapped.phone,
      email: mapped.email,
      has_logo: Boolean(mapped.logo_url),
    },
  });

  return { data: mapped, error: null, source: 'supabase' };
}

export async function createCompanyWorkspace(payload: {
  name: string;
  legal_name?: string;
  trn?: string;
  cr_no?: string;
  currency_code?: string;
  fy_label?: string;
  address?: string;
  phone?: string;
  email?: string;
  logo_url?: string | null;
}): Promise<ServiceResult<CompanyProfile>> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { data: null, error: cfgErr, source: 'local' };

  const { data, error } = await supabase.rpc('create_company_workspace', {
    p_name: payload.name.trim(),
    p_legal_name: payload.legal_name?.trim() || payload.name.trim(),
    p_trn: payload.trn?.trim() || null,
    p_cr_no: payload.cr_no?.trim() || null,
    p_currency_code: payload.currency_code || 'OMR',
    p_fy_label: payload.fy_label?.trim() || 'FY 2026-27',
    p_address: payload.address?.trim() || null,
    p_phone: payload.phone?.trim() || null,
    p_email: payload.email?.trim() || null,
    p_logo_url: payload.logo_url || null,
  });

  if (error || !data) {
    return {
      data: null,
      error: formatSupabaseError(error) || 'Failed to create company workspace.',
      source: 'local',
    };
  }

  return {
    data: mapCompanyRow(data as Record<string, unknown>),
    error: null,
    source: 'supabase',
  };
}

/**
 * Converts an uploaded logo image file (PNG, JPG, WebP, SVG) into a print-safe
 * compact base64 Data URL (resizing raster images to max 320px width) and optionally
 * uploads to Supabase Storage if a `company-logos` bucket exists.
 */
export async function uploadOrEncodeCompanyLogo(
  file: File,
  companyId?: string
): Promise<{ url: string | null; error: string | null }> {
  if (!file.type.startsWith('image/')) {
    return { url: null, error: 'Please choose a valid image file (PNG, JPG, SVG, or WebP).' };
  }
  if (file.size > 4 * 1024 * 1024) {
    return { url: null, error: 'Logo file must be under 4 MB.' };
  }

  // Try optional Supabase Storage bucket first if present, otherwise use print-safe base64 Data URL
  if (supabase && companyId) {
    try {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase();
      const path = `${companyId}/logo_${Date.now()}.${ext}`;
      const up = await supabase.storage
        .from('company-logos')
        .upload(path, file, { upsert: true, contentType: file.type });
      if (!up.error) {
        const pub = supabase.storage.from('company-logos').getPublicUrl(path);
        if (pub.data?.publicUrl) {
          return { url: pub.data.publicUrl, error: null };
        }
      }
    } catch {
      // Fall back cleanly to base64 Data URL below
    }
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve({ url: null, error: 'Could not read logo file.' });
    reader.onload = () => {
      const rawDataUrl = reader.result as string;
      if (file.type === 'image/svg+xml') {
        resolve({ url: rawDataUrl, error: null });
        return;
      }

      const img = new Image();
      img.onerror = () => resolve({ url: rawDataUrl, error: null });
      img.onload = () => {
        const maxW = 320;
        const maxH = 140;
        let { width, height } = img;
        if (width > maxW || height > maxH) {
          const ratio = Math.min(maxW / width, maxH / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ url: rawDataUrl, error: null });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve({ url: canvas.toDataURL('image/png', 0.92), error: null });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}
