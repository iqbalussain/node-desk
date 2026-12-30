import React, { useRef, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAppState } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  exportCompanyBackupCsv,
  exportCompanyBackupNdb,
  restoreCompanyBackupNdb,
} from '../services/backupService';

interface BackupEntry {
  file: string;
  created: string;
  size: string;
  records: number;
  kind: 'Encrypted .ndb' | 'Restored .ndb';
}

export const DataBackupCloudSyncCenter: React.FC = () => {
  const { activeCompany, isSubscriptionActive } = useAppState();
  const { isAdmin, role } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [lastSynced, setLastSynced] = useState('Cloud Sync Active');
  const [passphrase, setPassphrase] = useState('');
  const [exportingNdb, setExportingNdb] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [restoringNdb, setRestoringNdb] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  const handleNdbBackup = async () => {
    if (!isAdmin) {
      setToast({
        tone: 'error',
        text: `Role "${role}" cannot export encrypted database backups. Admin privileges required.`,
      });
      return;
    }
    setExportingNdb(true);
    const res = await exportCompanyBackupNdb(activeCompany, passphrase);
    setExportingNdb(false);

    if (res.error || !res.data) {
      setToast({ tone: 'error', text: res.error || 'Encrypted backup export failed.' });
      return;
    }

    const totalRecords = Object.values(res.data.counts).reduce((a, b) => a + b, 0);
    setBackups((prev) => [
      {
        file: res.data!.filename,
        created: res.data!.createdAt,
        size: `${(res.data!.sizeBytes / 1024).toFixed(1)} KB`,
        records: totalRecords,
        kind: 'Encrypted .ndb',
      },
      ...prev,
    ]);
    setLastSynced(`Backed up ${res.data.createdAt}`);
    setToast({
      tone: 'success',
      text: `Downloaded encrypted backup ${res.data.filename} (${totalRecords} records · AES-256-GCM + SHA-256).`,
    });
  };

  const handleRestorePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isAdmin) {
      setToast({
        tone: 'error',
        text: `Role "${role}" cannot restore database backups. Admin privileges required.`,
      });
      return;
    }

    if (!isSubscriptionActive) {
      setToast({
        tone: 'error',
        text: 'SUBSCRIPTION_EXPIRED: Account is locked. Please renew your Amity Node subscription to restore backups.',
      });
      return;
    }

    setRestoringNdb(true);
    const res = await restoreCompanyBackupNdb(
      file,
      activeCompany,
      isSubscriptionActive,
      passphrase
    );
    setRestoringNdb(false);

    if (res.error || !res.data) {
      setToast({
        tone: 'error',
        text: res.error || 'Invalid or corrupted Node Desk backup file.',
      });
      return;
    }

    setBackups((prev) => [
      {
        file: res.data!.filename,
        created: new Date().toLocaleString('en-US'),
        size: `${(file.size / 1024).toFixed(1)} KB`,
        records: res.data!.totalRestored,
        kind: 'Restored .ndb',
      },
      ...prev,
    ]);
    setLastSynced(`Restored ${new Date().toLocaleString('en-US')}`);
    setToast({
      tone: 'success',
      text: `Verified and restored ${res.data.totalRestored} records from "${res.data.filename}".`,
    });
  };

  const handleCsvBackup = async () => {
    if (!isAdmin) {
      setToast({
        tone: 'error',
        text: `Role "${role}" cannot export CSV backup bundles. Admin privileges required.`,
      });
      return;
    }
    setExportingCsv(true);
    const res = await exportCompanyBackupCsv(activeCompany);
    setExportingCsv(false);

    if (res.error) {
      setToast({ tone: 'error', text: res.error });
      return;
    }

    setToast({
      tone: 'success',
      text: `Downloaded 4 CSV files (Ledgers, Items, Vouchers, Tax Invoices — ${res.count} records).`,
    });
  };

  return (
    <AppShell activeCategory="system">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
        <div className="max-w-4xl mx-auto flex flex-col gap-gutter-lg">
          {/* Page Header */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Encrypted Backup (.NDB) &amp; Cloud Sync Center
                </h1>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container">
                  AES-256-GCM · SHA-256
                </span>
                <span
                  className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                    isAdmin
                      ? 'bg-light-primary-container text-light-on-primary-container'
                      : 'bg-warning-container text-on-warning-container'
                  }`}
                >
                  {isAdmin ? 'Admin Enabled' : `Read-Only (${role})`}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Tamper-proof Tally-style <strong>.ndb</strong> backups encrypted with AES-256-GCM
                and verified with a SHA-256 checksum header (<code>NDERP_BACKUP_V1</code>).
              </p>
            </div>
          </div>

          {!isAdmin && (
            <div className="px-gutter-lg py-gutter-sm rounded bg-warning-container/80 border border-hairline-border text-on-warning-container font-label text-label-md">
              Encrypted backup and restore actions are restricted to Workspace Admins. Your current
              role is <strong>{role}</strong>.
            </div>
          )}

          {toast && (
            <div
              className={`px-gutter-lg py-gutter-sm rounded border border-hairline-border flex items-center justify-between gap-3 ${
                toast.tone === 'success'
                  ? 'bg-success-container text-on-success-container'
                  : toast.tone === 'error'
                  ? 'bg-light-error-container text-light-on-error-container'
                  : 'bg-light-primary-container text-light-on-primary-container'
              }`}
            >
              <span className="font-label text-label-md">{toast.text}</span>
              <button type="button" onClick={() => setToast(null)}>
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* Card 1: Live Cloud Sync Status */}
          <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <span className="w-10 h-10 rounded bg-light-primary-container text-light-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                    cloud_done
                  </span>
                </span>
                <div>
                  <h2 className="font-title text-title-sm text-light-on-surface">
                    Cloud Database Status
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Workspace: {activeCompany} · Protected by TLS 1.3 &amp; Role-Based Access Control.
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                <span className="w-2 h-2 rounded-full bg-emerald-green inline-block" />
                {lastSynced}
              </span>
            </div>
          </section>

          {/* Card 2: Encrypted .ndb Backup & Restore */}
          <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_1px_3px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div>
                <h2 className="font-title text-title-sm text-light-on-surface">
                  Encrypted Company Backup &amp; Restore (.NDB)
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Saves a tamper-proof binary archive sealed with AES-256-GCM. Modifying even 1 byte
                  causes restore to reject the file automatically.
                </p>
              </div>
              <label className="flex items-center gap-2 text-body-sm">
                <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  Optional Passphrase:
                </span>
                <input
                  type="password"
                  placeholder="Leave blank for default key"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  className="w-52 rounded border border-hairline-border bg-light-surface px-3 py-1 text-body-sm font-mono"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              <button
                type="button"
                disabled={!isAdmin || exportingNdb}
                onClick={handleNdbBackup}
                className="p-gutter-lg rounded-md border border-hairline-border bg-light-surface-container-low hover:border-apple-blue hover:bg-light-primary-container/25 text-center flex flex-col items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-[30px] text-light-primary">
                  enhanced_encryption
                </span>
                <span className="font-title text-title-sm text-light-on-surface">
                  {exportingNdb ? 'Encrypting...' : 'Download Backup (.NDB)'}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  AES-256-GCM + SHA-256 checksum
                </span>
              </button>

              <button
                type="button"
                disabled={!isAdmin || !isSubscriptionActive || restoringNdb}
                onClick={() => fileInputRef.current?.click()}
                className="p-gutter-lg rounded-md border border-hairline-border bg-light-surface-container-low hover:border-warm-amber hover:bg-warning-container/25 text-center flex flex-col items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-[30px] text-on-warning-container">
                  restore_page
                </span>
                <span className="font-title text-title-sm text-light-on-surface">
                  {restoringNdb ? 'Verifying & Restoring...' : 'Restore Backup (.NDB)'}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Strictly verifies header &amp; checksum
                </span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".ndb"
                onChange={handleRestorePick}
                className="hidden"
              />

              <button
                type="button"
                disabled={!isAdmin || exportingCsv}
                onClick={handleCsvBackup}
                className="p-gutter-lg rounded-md border border-hairline-border bg-light-surface-container-low hover:border-emerald-green hover:bg-success-container/25 text-center flex flex-col items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-[30px] text-on-success-container">
                  table_view
                </span>
                <span className="font-title text-title-sm text-light-on-surface">
                  {exportingCsv ? 'Exporting CSV Files...' : 'Export CSV Bundle (.CSV)'}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Ledgers, Items, Vouchers &amp; Invoices
                </span>
              </button>
            </div>

            {backups.length > 0 && (
              <div className="border border-hairline-border rounded overflow-x-auto mt-2">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-hairline-border">
                    <tr>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        File
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        Action
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                        Timestamp
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Records
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                        Size
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    {backups.map((b) => (
                      <tr key={`${b.kind}-${b.file}-${b.created}`}>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-primary">
                          {b.file}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-label text-label-sm">
                          <span className="px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container">
                            {b.kind}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface-variant">
                          {b.created}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right">
                          {b.records}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums text-right">
                          {b.size}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>
    </AppShell>
  );
};
