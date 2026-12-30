import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAppState } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  fetchAuditLogs,
  fetchCompanyMembers,
  inviteCompanyMember,
  updateMemberRole,
  type AuditLogRecord,
  type CompanyMemberRecord,
  type ErpRole,
} from '../services/auditService';

type SecTab = 'roles' | 'audit';

export const UsersRolesAuditLog: React.FC = () => {
  const { activeCompany } = useAppState();
  const { isAdmin, role: currentRole, member: currentMember } = useAuth();

  const [tab, setTab] = useState<SecTab>('roles');
  const [members, setMembers] = useState<CompanyMemberRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [selectedLog, setSelectedLog] = useState<AuditLogRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Invite modal state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<ErpRole>('Accountant');
  const [inviting, setInviting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    const [mRes, aRes] = await Promise.all([
      fetchCompanyMembers(activeCompany),
      fetchAuditLogs(activeCompany, 100),
    ]);
    if (mRes.data) setMembers(mRes.data);
    if (aRes.data) {
      setAuditLogs(aRes.data);
      if (!selectedLog && aRes.data.length > 0) {
        setSelectedLog(aRes.data[0]);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCompany]);

  const handleRoleChange = async (m: CompanyMemberRecord, nextRole: ErpRole) => {
    if (!isAdmin) {
      setToast({ tone: 'error', text: 'Only Admins can change user roles.' });
      return;
    }
    const res = await updateMemberRole(activeCompany, m, nextRole);
    if (res.error || !res.data) {
      setToast({ tone: 'error', text: res.error || 'Failed to update role.' });
      return;
    }
    setToast({
      tone: 'success',
      text: `Updated ${m.email} role to ${nextRole} (logged in immutable Audit Trail).`,
    });
    await loadData();
  };

  const handleTogglePerm = async (
    m: CompanyMemberRecord,
    field: 'can_create' | 'can_view' | 'can_alter' | 'can_delete' | 'can_lock_period'
  ) => {
    if (!isAdmin) {
      setToast({ tone: 'error', text: 'Only Admins can modify permissions.' });
      return;
    }
    const res = await updateMemberRole(activeCompany, m, m.role, {
      [field]: !m[field],
    });
    if (res.error) {
      setToast({ tone: 'error', text: res.error });
      return;
    }
    setToast({
      tone: 'success',
      text: `Updated permissions for ${m.email}.`,
    });
    await loadData();
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    const res = await inviteCompanyMember(activeCompany, inviteEmail, inviteName, inviteRole);
    setInviting(false);
    if (res.error) {
      setToast({ tone: 'error', text: res.error });
      return;
    }
    setInviteOpen(false);
    setInviteEmail('');
    setInviteName('');
    setToast({
      tone: 'success',
      text: `Pre-authorized ${inviteEmail} as ${inviteRole}. They will receive this role when they sign up.`,
    });
    await loadData();
  };

  return (
    <AppShell activeCategory="system">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-lg">
          {/* Page Header & Segmented Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Users, Roles (RBAC) &amp; Audit Log
                </h1>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container tabular-nums">
                  {members.length} Member{members.length === 1 ? '' : 's'}
                </span>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container">
                  Your Role: {currentRole}
                </span>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant">
                  Immutable Log ({auditLogs.length})
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Cloud Auth + Role-Based Access Control (Admin / Accountant / Viewer) and
                tamper-evident audit trail.
              </p>
            </div>
            <div
              role="tablist"
              aria-label="Security view"
              className="inline-flex p-1 rounded bg-light-surface-container border border-hairline-border gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'roles'}
                onClick={() => setTab('roles')}
                className={`px-gutter-md py-1 rounded-sm font-label text-label-md transition-colors ${
                  tab === 'roles'
                    ? 'bg-light-surface text-light-on-surface shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Users &amp; Roles
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'audit'}
                onClick={() => setTab('audit')}
                className={`px-gutter-md py-1 rounded-sm font-label text-label-md transition-colors ${
                  tab === 'audit'
                    ? 'bg-light-surface text-light-on-surface shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Audit Trail ({auditLogs.length})
              </button>
            </div>
          </div>

          {toast && (
            <div
              className={`px-gutter-lg py-gutter-sm rounded border border-hairline-border flex items-center justify-between ${
                toast.tone === 'success'
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-light-error-container text-light-on-error-container'
              }`}
            >
              <span className="font-label text-label-md">{toast.text}</span>
              <button type="button" onClick={() => setToast(null)}>
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* Panel 1: Users & Roles Matrix */}
          {tab === 'roles' && (
            <section className="flex flex-col gap-gutter-lg">
              <div className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                <div className="px-gutter-lg py-gutter-md border-b border-hairline-border flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-title text-title-sm text-light-on-surface">
                      Workspace Members &amp; Role Matrix (Cloud Live)
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {isAdmin
                        ? 'Admins can assign roles, pre-authorize emails, and adjust granular permissions.'
                        : 'Read-only view: only Workspace Admins can modify user roles or permissions.'}
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setInviteOpen(true)}
                      className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        person_add
                      </span>
                      <span className="font-label text-label-md">+ Pre-Authorize User</span>
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low border-b border-hairline-border">
                      <tr>
                        <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          User
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          Role (RBAC)
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-center">
                          Create
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-center">
                          View
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-center">
                          Alter
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-center">
                          Delete
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-center">
                          Lock Period
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-border">
                      {members.map((m) => (
                        <tr key={m.id}>
                          <td className="px-gutter-lg py-gutter-md">
                            <div className="flex items-center gap-2">
                              <span className="font-title text-title-sm text-light-on-surface">
                                {m.full_name || m.email}
                              </span>
                              {currentMember?.id === m.id && (
                                <span className="font-label text-[11px] px-1.5 py-0.2 rounded bg-light-primary-container text-light-on-primary-container">
                                  You
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[12px] text-light-on-surface-variant">
                              {m.email} {m.user_id ? '· Active' : '· Pending Sign-Up'}
                            </p>
                          </td>
                          <td className="px-gutter-md py-gutter-md">
                            <select
                              disabled={!isAdmin}
                              value={m.role}
                              onChange={(e) => handleRoleChange(m, e.target.value as ErpRole)}
                              className="rounded border border-hairline-border bg-light-surface px-2.5 py-1 font-label text-label-sm disabled:opacity-60"
                            >
                              <option value="Admin">Admin</option>
                              <option value="Accountant">Accountant</option>
                              <option value="Viewer">Viewer</option>
                            </select>
                          </td>
                          {(
                            [
                              'can_create',
                              'can_view',
                              'can_alter',
                              'can_delete',
                              'can_lock_period',
                            ] as const
                          ).map((field) => (
                            <td key={field} className="px-gutter-md py-gutter-md text-center">
                              <input
                                type="checkbox"
                                disabled={!isAdmin}
                                checked={m[field]}
                                onChange={() => handleTogglePerm(m, field)}
                                className="rounded border-hairline-border text-apple-blue disabled:opacity-50"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                      {!loading && members.length === 0 && (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-gutter-lg py-gutter-lg text-center text-body-sm text-light-on-surface-variant"
                          >
                            No members found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* Panel 2: Immutable Audit Trail */}
          {tab === 'audit' && (
            <section className="flex flex-col gap-gutter-lg">
              <div className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                <div className="px-gutter-lg py-gutter-md border-b border-hairline-border flex flex-wrap items-center justify-between gap-gutter-md">
                  <div>
                    <h2 className="font-title text-title-sm text-light-on-surface">
                      Immutable Audit Log (OTA / VAT Compliance)
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Protected by Postgres trigger (`trg_immutable_audit_logs`) — UPDATE and DELETE
                      are strictly blocked at the database level.
                    </p>
                  </div>
                  <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container">
                    Append-Only · Tamper-Evident
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low border-b border-hairline-border">
                      <tr>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          Timestamp
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          Actor
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          Action
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          Entity / Ref
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                          Summary
                        </th>
                        <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                          JSON Diff
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-border">
                      {auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-light-surface-container-low">
                          <td className="px-gutter-md py-gutter-sm font-mono text-[12px] text-light-on-surface-variant whitespace-nowrap">
                            {new Date(log.created_at).toLocaleString('en-US', {
                              year: 'numeric',
                              month: 'short',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-title text-title-sm">
                            {log.actor_name}
                          </td>
                          <td className="px-gutter-md py-gutter-sm">
                            <span
                              className={`font-label text-label-sm px-2 py-0.5 rounded-full ${
                                log.action === 'Created'
                                  ? 'bg-success-container text-on-success-container'
                                  : log.action === 'Modified'
                                  ? 'bg-warning-container text-on-warning-container'
                                  : 'bg-light-error-container text-light-on-error-container'
                              }`}
                            >
                              {log.action}
                            </span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-primary">
                            {log.entity_ref || log.entity_type}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface-variant">
                            {log.summary}
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedLog(log)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-surface-container-low border border-hairline-border hover:bg-light-surface-container font-label text-label-sm text-light-primary"
                            >
                              View Diff
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Live JSON Before/After Diff Inspector */}
              {selectedLog && (
                <article className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between border-b border-hairline-border pb-gutter-sm">
                    <div className="flex items-center gap-gutter-sm">
                      <span className="material-symbols-outlined text-[18px] text-light-primary">
                        compare
                      </span>
                      <h3 className="font-title text-title-sm text-light-on-surface">
                        Audit Snapshot Inspector · {selectedLog.entity_ref || selectedLog.entity_type}
                      </h3>
                    </div>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">
                      {selectedLog.entity_type} · {selectedLog.action}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                    <div className="rounded border border-hairline-border bg-light-error-container/25 p-gutter-md flex flex-col gap-1.5">
                      <span className="font-label text-label-sm text-light-error">
                        Before Snapshot (JSON)
                      </span>
                      <pre className="font-mono text-[12px] text-light-on-surface overflow-x-auto whitespace-pre-wrap">
                        {JSON.stringify(selectedLog.before_data || {}, null, 2)}
                      </pre>
                    </div>
                    <div className="rounded border border-hairline-border bg-success-container/30 p-gutter-md flex flex-col gap-1.5">
                      <span className="font-label text-label-sm text-on-success-container">
                        After Snapshot (JSON)
                      </span>
                      <pre className="font-mono text-[12px] text-light-on-surface overflow-x-auto whitespace-pre-wrap">
                        {JSON.stringify(selectedLog.after_data || {}, null, 2)}
                      </pre>
                    </div>
                  </div>
                </article>
              )}
            </section>
          )}
        </div>

        {/* Pre-Authorize / Invite User Modal */}
        {inviteOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <form
              onSubmit={handleInviteSubmit}
              className="w-full max-w-md bg-light-surface border border-hairline-border rounded-lg shadow-2xl p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between border-b border-hairline-border pb-gutter-sm">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Pre-Authorize User
                </h2>
                <button type="button" onClick={() => setInviteOpen(false)}>
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Full Name
                </span>
                <input
                  type="text"
                  required
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="e.g. Nadia Al-Balushi"
                  className="px-3 py-2 rounded border border-hairline-border bg-light-surface text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Email Address
                </span>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="nadia@alamana.om"
                  className="px-3 py-2 rounded border border-hairline-border bg-light-surface text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Assigned Role
                </span>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as ErpRole)}
                  className="px-3 py-2 rounded border border-hairline-border bg-light-surface text-body-md"
                >
                  <option value="Admin">Admin (Full Access)</option>
                  <option value="Accountant">Accountant (Vouchers &amp; Reports)</option>
                  <option value="Viewer">Viewer (Read-Only)</option>
                </select>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  className="px-4 py-2 rounded border border-hairline-border font-label text-label-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviting}
                  className="px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md disabled:opacity-60"
                >
                  {inviting ? 'Saving...' : 'Authorize User'}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </AppShell>
  );
};
