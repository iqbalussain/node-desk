import React, { useEffect } from 'react';

export const TERMS_VERSION = '2026-12-30';
export const PRIVACY_POLICY_URL = 'https://amitynode.com/node-desk-privacy';

interface TermsPrivacyModalProps {
  open: boolean;
  onClose: () => void;
}

export const TermsPrivacyModal: React.FC<TermsPrivacyModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[88vh] bg-light-surface border border-hairline-border rounded-xl shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-6 py-4 bg-light-surface-container-low border-b border-hairline-border flex items-center justify-between gap-3">
          <div>
            <h2 id="terms-modal-title" className="font-headline text-headline-md text-light-on-surface">
              Privacy Policy &amp; Terms of Service
            </h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">
              Node Desk ERP · Effective Date: December 30, 2026 (Version {TERMS_VERSION})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close privacy policy"
            className="p-1.5 rounded hover:bg-light-surface-container text-light-on-surface-variant hover:text-light-on-surface"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </header>

        <div className="p-6 overflow-y-auto flex flex-col gap-4 font-body text-body-sm text-light-on-surface leading-relaxed">
          <div className="p-3.5 rounded-lg bg-light-primary-container/35 border border-hairline-border text-[13px]">
            <p>
              <strong>Publisher:</strong> Amity Node (
              <a
                href="https://amitynode.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-light-primary hover:underline"
              >
                amitynode.com
              </a>
              ), operated by <strong>Seyed Ussain Iqbal</strong>, Muscat, Sultanate of Oman.
            </p>
            <p className="mt-1">
              <strong>Support &amp; Privacy Contact:</strong>{' '}
              <a href="mailto:iqbalussain@gmail.com" className="text-light-primary hover:underline">
                iqbalussain@gmail.com
              </a>{' '}
              | WhatsApp:{' '}
              <a
                href="https://wa.me/96878301334"
                target="_blank"
                rel="noopener noreferrer"
                className="text-light-primary hover:underline font-mono"
              >
                +968 78301334
              </a>
            </p>
          </div>

          <section>
            <h3 className="font-title text-title-sm text-light-on-surface mb-1">1. Overview</h3>
            <p className="text-light-on-surface-variant">
              This Privacy Policy and End-User License Agreement (EULA) explains how Amity Node
              collects, stores, protects, and processes data when you download, install, or use Node
              Desk ERP (Windows Desktop, Microsoft Store, Web, or Mobile). By creating an account or
              checking &ldquo;I Agree&rdquo;, you consent to these terms.
            </p>
          </section>

          <section>
            <h3 className="font-title text-title-sm text-light-on-surface mb-1">
              2. Information We Collect
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-light-on-surface-variant">
              <li>
                <strong>Account &amp; Identity Data:</strong> Name, email address, encrypted login
                credentials, assigned role (Admin, Accountant, Viewer), and consent timestamps.
              </li>
              <li>
                <strong>Company Profile Data:</strong> Legal name, Commercial Registration (CR No.),
                VATIN/TRN, address, phone, email, and uploaded company logo.
              </li>
              <li>
                <strong>Financial &amp; Operational Records:</strong> Vouchers, tax invoices,
                delivery orders, quotations, credit/debit notes, ledger accounts, stock items, and
                party directories entered by authorized users.
              </li>
              <li>
                <strong>Subscription &amp; Audit Data:</strong> Subscription status, plan name,
                validity dates, grace period status, and activity audit logs for security and
                accountability.
              </li>
            </ul>
          </section>

          <section>
            <h3 className="font-title text-title-sm text-light-on-surface mb-1">
              3. How We Use Your Data
            </h3>
            <p className="text-light-on-surface-variant">
              Your data is used strictly to operate and sync your company workspace, generate A4/PDF
              invoices and Oman 5% VAT reports, enforce multi-tenant isolation, verify your 15-day
              free trial or active monthly subscription, and provide support and security auditing. We
              do not sell, rent, or share your personal or business data with advertisers or data
              brokers.
            </p>
          </section>

          <section>
            <h3 className="font-title text-title-sm text-light-on-surface mb-1">
              4. Data Storage, Sub-Processors &amp; Security
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-light-on-surface-variant">
              <li>
                <strong>Cloud Database &amp; Authentication:</strong> Hosted on{' '}
                <strong>Supabase</strong> in the <strong>AWS Europe (Ireland, eu-west-1)</strong>{' '}
                region. All traffic uses HTTPS/TLS encryption and each company workspace is isolated
                using database-level Row-Level Security (RLS).
              </li>
              <li>
                <strong>Transactional Email (SMTP):</strong> Account verification and password-reset
                emails are delivered via <strong>Supabase&apos;s built-in Auth email service</strong>.
              </li>
              <li>
                <strong>Typography &amp; Icons:</strong> The interface loads fonts and icons from{' '}
                <strong>Google Fonts</strong> (<code>fonts.googleapis.com</code> /{' '}
                <code>fonts.gstatic.com</code>), which receives standard HTTP request headers only
                (no accounting or business records).
              </li>
              <li>
                <strong>External Support &amp; Share Links:</strong> Links to{' '}
                <code>amitynode.com</code> and WhatsApp (<code>wa.me</code>) open in your browser
                only when you explicitly click them.
              </li>
              <li>
                <strong>Encrypted Local Backups:</strong> Local <code>.ndb</code> backup files are
                encrypted using AES-256-GCM with SHA-256 integrity verification and saved only to
                folders you choose.
              </li>
            </ul>
          </section>

          <section>
            <h3 className="font-title text-title-sm text-light-on-surface mb-1">
              5. Free Trial, Subscription &amp; Account Lock
            </h3>
            <p className="text-light-on-surface-variant">
              New company workspaces include a 15-day free trial with full access. After the trial
              or monthly billing period expires (plus any configured grace period), the account
              transitions to Read-Only / Locked status until renewed. Locking an account does not
              delete your historical data.
            </p>
          </section>

          <section>
            <h3 className="font-title text-title-sm text-light-on-surface mb-1">
              6. Your Rights &amp; Data Deletion (Oman PDPL)
            </h3>
            <p className="text-light-on-surface-variant">
              Under Oman&apos;s Personal Data Protection Law (Royal Decree No. 6/2022), you may access
              and export your data while active, correct profile details in-app, or request permanent
              account deletion by emailing{' '}
              <a href="mailto:iqbalussain@gmail.com" className="text-light-primary hover:underline">
                iqbalussain@gmail.com
              </a>{' '}
              from your registered email. Requests are typically processed within 30 days, subject
              to legal or tax record-retention obligations.
            </p>
          </section>

          <section>
            <h3 className="font-title text-title-sm text-light-on-surface mb-1">
              7. Updates to This Policy
            </h3>
            <p className="text-light-on-surface-variant">
              Material updates will be reflected by changing the Effective Date above and, where
              required, requesting renewed acceptance inside Node Desk ERP.
            </p>
          </section>
        </div>

        <footer className="px-6 py-3.5 bg-light-surface-container-low border-t border-hairline-border flex flex-wrap items-center justify-between gap-3">
          <a
            href={PRIVACY_POLICY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary hover:underline"
          >
            <span className="material-symbols-outlined text-[15px]">open_in_new</span>
            <span>Open Public Policy Page (amitynode.com)</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-95"
          >
            Close
          </button>
        </footer>
      </div>
    </div>
  );
};
