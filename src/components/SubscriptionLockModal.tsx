import React, { useEffect, useState } from 'react';
import { useAppState } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';

export const SubscriptionLockModal: React.FC = () => {
  const {
    activeCompany,
    activeCompanyProfile,
    subscriptionState,
    isSubscriptionActive,
    inGracePeriod,
    daysUntilLock,
    checkingSubscription,
    recheckSubscription,
  } = useAppState();
  const { signOut } = useAuth();
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Block Escape key and background scrolling whenever the lock overlay is active
  useEffect(() => {
    if (isSubscriptionActive) return;
    const blockEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', blockEscape, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', blockEscape, true);
      document.body.style.overflow = prevOverflow;
    };
  }, [isSubscriptionActive]);

  const handleRecheck = async () => {
    setStatusNote(null);
    const active = await recheckSubscription();
    if (!active) {
      setStatusNote('Subscription is still expired or suspended. Please renew to restore access.');
    }
  };

  const validUntil =
    subscriptionState?.subscription_valid_until ||
    activeCompanyProfile?.subscription_valid_until ||
    'Expired';
  const planName =
    subscriptionState?.subscription_plan ||
    activeCompanyProfile?.subscription_plan ||
    'Standard Monthly';

  const whatsappText = encodeURIComponent(
    `Hello Amity Node, please renew the Node Desk ERP (${planName}) subscription for "${activeCompany}".`
  );
  const whatsappUrl = `https://wa.me/96878301334?text=${whatsappText}`;

  // Subtle top banner when inside the grace period (active, but payment is past due)
  if (isSubscriptionActive && inGracePeriod) {
    return (
      <div
        role="status"
        className="sticky top-0 z-40 w-full bg-amber-100 border-b border-amber-300 text-amber-950 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-body-sm no-print"
      >
        <div className="flex items-center gap-2 font-medium">
          <span className="material-symbols-outlined text-[18px] text-amber-700" aria-hidden="true">
            warning
          </span>
          <span>
            Your subscription payment is due. Account will lock in{' '}
            <strong>
              {daysUntilLock} day{daysUntilLock === 1 ? '' : 's'}
            </strong>
            .
          </span>
        </div>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 px-3 py-1 rounded bg-amber-900 text-white font-label text-label-sm hover:opacity-90"
        >
          Renew via WhatsApp
        </a>
      </div>
    );
  }

  if (isSubscriptionActive) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 no-print"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="sub-lock-title"
    >
      <div className="w-full max-w-lg bg-light-surface border border-hairline-border rounded-xl shadow-2xl overflow-hidden flex flex-col">
        {/* Top Accent Header */}
        <div className="bg-red-600 text-white px-6 py-5 flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
              lock
            </span>
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-red-100">
              Amity Node · Account Locked
            </p>
            <h1 id="sub-lock-title" className="text-[18px] font-bold leading-snug">
              Subscription Expired — Account Locked (Read-Only)
            </h1>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 flex flex-col gap-5 text-light-on-surface">
          <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
            Your company&apos;s monthly subscription for Node Desk ERP has expired. All your data is
            safe and preserved. To restore full access, please renew your plan.
          </p>

          {/* Company & Validity Summary */}
          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border text-[13px]">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-light-on-surface-variant block">
                Company
              </span>
              <span className="font-semibold text-light-on-surface">{activeCompany}</span>
            </div>
            <div className="text-right">
              <span className="text-[11px] uppercase tracking-wider text-light-on-surface-variant block">
                Valid Until
              </span>
              <span className="font-mono font-semibold text-light-error">{validUntil}</span>
            </div>
          </div>

          {/* Amity Node Support & Renewal Details */}
          <div className="p-4 rounded-lg border border-hairline-border bg-light-primary-container/35 flex flex-col gap-2 text-[13px]">
            <p className="font-title text-title-sm text-light-on-surface">
              Amity Node Support &amp; Renewal
            </p>
            <div className="flex items-center justify-between border-b border-hairline-border/60 pb-1.5">
              <span className="text-light-on-surface-variant">Brand</span>
              <span className="font-semibold text-light-on-surface">
                Amity Node (amitynode.com)
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-hairline-border/60 pb-1.5">
              <span className="text-light-on-surface-variant">WhatsApp</span>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-semibold text-light-primary hover:underline"
              >
                +968 78301334
              </a>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-light-on-surface-variant">Email</span>
              <a
                href="mailto:iqbalussain@gmail.com"
                className="font-mono text-light-primary hover:underline"
              >
                iqbalussain@gmail.com
              </a>
            </div>
          </div>

          {statusNote && (
            <div className="px-3.5 py-2 rounded bg-light-error-container text-light-on-error-container font-label text-label-sm">
              {statusNote}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md bg-emerald-600 text-white font-label text-label-md shadow-sm hover:bg-emerald-700 transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                chat
              </span>
              <span>Contact on WhatsApp</span>
            </a>
            <button
              type="button"
              disabled={checkingSubscription}
              onClick={handleRecheck}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md bg-light-primary text-light-on-primary font-label text-label-md shadow-sm hover:opacity-95 disabled:opacity-60 transition-opacity"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                refresh
              </span>
              <span>{checkingSubscription ? 'Checking...' : 'Check Renewal Status'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => signOut()}
            className="w-full py-2 rounded-md border border-hairline-border bg-light-surface text-light-on-surface-variant font-label text-label-sm hover:bg-light-surface-container-low transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
