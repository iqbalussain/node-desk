import {
  formatSupabaseError,
  getSupabaseConfigError,
  supabase,
} from '../lib/supabase';
import type { ServiceResult } from './mastersService';

export type ErpRole = 'Admin' | 'Accountant' | 'Viewer';
export type AuditAction = 'Created' | 'Modified' | 'Cancelled' | 'Locked' | 'Deleted';

export interface CompanyMemberRecord {
  id: string;
  company_id: string;
  user_id: string | null;
  email: string;
  full_name: string | null;
  role: ErpRole;
  can_create: boolean;
  can_view: boolean;
  can_alter: boolean;
  can_delete: boolean;
  can_lock_period: boolean;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  company_id: string;
  actor_id: string | null;
  actor_name: string;
  action: AuditAction;
  entity_type: string;
  entity_id: string | null;
  entity_ref: string | null;
  summary: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  created_at: string;
}

async function resolveCompanyId(
  companyName: string
): Promise<{ id: string | null; error: string | null }> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { id: null, error: cfgErr };

  const { data: existing, error: selErr } = await supabase
    .from('companies')
    .select('id')
    .eq('name', companyName)
    .maybeSingle();

  if (selErr) return { id: null, error: formatSupabaseError(selErr) };
  if (existing?.id) return { id: existing.id as string, error: null };

  const { data: firstAny, error: anyErr } = await supabase
    .from('companies')
    .select('id')
    .limit(1)
    .maybeSingle();

  if (anyErr) return { id: null, error: formatSupabaseError(anyErr) };
  return { id: (firstAny?.id as string) ?? null, error: null };
}

export async function logAuditEvent(
  companyName: string,
  payload: {
    action: AuditAction;
    entity_type: string;
    entity_id?: string | null;
    entity_ref?: string | null;
    summary: string;
    before_data?: Record<string, unknown> | null;
    after_data?: Record<string, unknown> | null;
  }
): Promise<void> {
  try {
    if (!supabase) return;
    const { id: companyId } = await resolveCompanyId(companyName);
    if (!companyId) return;

    const { data: userData } = await supabase.auth.getUser();
    const user = userData?.user;
    const actorName =
      (user?.user_metadata?.full_name as string | undefined) ||
      user?.email ||
      'System';

    const validUuid =
      typeof payload.entity_id === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.entity_id)
        ? payload.entity_id
        : null;

    await supabase.from('audit_logs').insert({
      company_id: companyId,
      actor_id: user?.id ?? null,
      actor_name: actorName,
      action: payload.action,
      entity_type: payload.entity_type,
      entity_id: validUuid,
      entity_ref: payload.entity_ref ?? null,
      summary: payload.summary,
      before_data: payload.before_data ?? {},
      after_data: payload.after_data ?? {},
    });
  } catch {
    // Audit logging should never break the primary user action
  }
}

export async function fetchAuditLogs(
  companyName: string,
  limit = 100
): Promise<ServiceResult<AuditLogRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data, error } = await supabase
    .from('audit_logs')
    .select(
      'id, company_id, actor_id, actor_name, action, entity_type, entity_id, entity_ref, summary, before_data, after_data, created_at'
    )
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
  return { data: (data as AuditLogRecord[]) || [], error: null, source: 'supabase' };
}

export async function fetchCompanyMembers(
  companyName: string
): Promise<ServiceResult<CompanyMemberRecord[]>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const { data, error } = await supabase
    .from('company_members')
    .select(
      'id, company_id, user_id, email, full_name, role, can_create, can_view, can_alter, can_delete, can_lock_period, created_at'
    )
    .eq('company_id', companyId)
    .order('created_at', { ascending: true });

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };
  return { data: (data as CompanyMemberRecord[]) || [], error: null, source: 'supabase' };
}

export async function updateMemberRole(
  companyName: string,
  member: CompanyMemberRecord,
  newRole: ErpRole,
  overridePerms?: Partial<
    Pick<
      CompanyMemberRecord,
      'can_create' | 'can_view' | 'can_alter' | 'can_delete' | 'can_lock_period'
    >
  >
): Promise<ServiceResult<CompanyMemberRecord>> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { data: null, error: cfgErr, source: 'local' };

  const defaults = {
    can_create: newRole === 'Admin' || newRole === 'Accountant',
    can_view: true,
    can_alter: newRole === 'Admin' || newRole === 'Accountant',
    can_delete: newRole === 'Admin',
    can_lock_period: newRole === 'Admin' || newRole === 'Accountant',
  };

  const patch = {
    role: newRole,
    ...defaults,
    ...overridePerms,
  };

  const { data, error } = await supabase
    .from('company_members')
    .update(patch)
    .eq('id', member.id)
    .select()
    .single();

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };

  await logAuditEvent(companyName, {
    action: 'Modified',
    entity_type: 'user_role',
    entity_id: member.id,
    entity_ref: member.email,
    summary: `Updated role/permissions for ${member.email}: ${member.role} → ${newRole}`,
    before_data: {
      role: member.role,
      can_create: member.can_create,
      can_alter: member.can_alter,
      can_delete: member.can_delete,
      can_lock_period: member.can_lock_period,
    },
    after_data: patch,
  });

  return { data: data as CompanyMemberRecord, error: null, source: 'supabase' };
}

export async function inviteCompanyMember(
  companyName: string,
  email: string,
  fullName: string,
  role: ErpRole
): Promise<ServiceResult<CompanyMemberRecord>> {
  const { id: companyId, error: cmpErr } = await resolveCompanyId(companyName);
  if (cmpErr || !companyId || !supabase) {
    return { data: null, error: cmpErr, source: 'local' };
  }

  const row = {
    company_id: companyId,
    email: email.trim().toLowerCase(),
    full_name: fullName.trim() || email.split('@')[0],
    role,
    can_create: role === 'Admin' || role === 'Accountant',
    can_view: true,
    can_alter: role === 'Admin' || role === 'Accountant',
    can_delete: role === 'Admin',
    can_lock_period: role === 'Admin' || role === 'Accountant',
  };

  const { data, error } = await supabase
    .from('company_members')
    .upsert(row, { onConflict: 'company_id,email' })
    .select()
    .single();

  if (error) return { data: null, error: formatSupabaseError(error), source: 'local' };

  await logAuditEvent(companyName, {
    action: 'Created',
    entity_type: 'user_invite',
    entity_id: (data as CompanyMemberRecord).id,
    entity_ref: row.email,
    summary: `Pre-authorized ${row.email} as ${role}`,
    before_data: {},
    after_data: { email: row.email, full_name: row.full_name, role },
  });

  return { data: data as CompanyMemberRecord, error: null, source: 'supabase' };
}
