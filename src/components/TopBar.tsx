import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { TermsPrivacyModal } from './TermsPrivacyModal';

interface TopBarProps {
  activeCompany: string;
  activeFY: string;
  onOpenSpotlight: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeCompany,
  activeFY,
  onOpenSpotlight,
}) => {
  const navigate = useNavigate();
  const { user, member, role, signOut } = useAuth();
  const [policyOpen, setPolicyOpen] = useState(false);

  const roleBadgeClass =
    role === 'Admin'
      ? 'bg-light-primary-container text-light-on-primary-container'
      : role === 'Accountant'
      ? 'bg-warning-container text-on-warning-container'
      : 'bg-light-surface-container text-light-on-surface-variant';

  return (
    <header className="h-12 bg-light-surface/85 backdrop-blur-xl border-b border-hairline-border/80 px-3 lg:px-gutter-lg flex items-center justify-between gap-2 lg:gap-gutter-md sticky top-0 z-30 no-print">
      <div className="flex items-center gap-2 lg:gap-gutter-md min-w-0 flex-1 lg:flex-none">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="hidden sm:inline-flex items-center gap-2 font-label text-label-sm font-semibold text-light-on-surface-variant tracking-tight hover:text-light-primary transition-colors shrink-0"
        >
          <img
            src="./logo.png"
            alt="Node Desk ERP"
            className="w-6 h-6 rounded-md object-contain shadow-sm"
          />
          <span className="hidden md:inline">Node Desk ERP</span>
        </button>
        <div className="flex items-center gap-1.5 lg:gap-gutter-sm min-w-0">
          <button
            type="button"
            onClick={() => navigate('/company-launcher')}
            className="inline-flex items-center gap-1.5 lg:gap-gutter-xs px-2.5 lg:px-3 py-1 rounded bg-light-surface-container-low border border-hairline-border hover:bg-light-surface-container transition-colors duration-state-change min-w-0 max-w-[190px] sm:max-w-[260px] lg:max-w-none"
          >
            <span
              className="material-symbols-outlined text-[15px] text-light-primary shrink-0"
              aria-hidden="true"
            >
              apartment
            </span>
            <span className="font-label text-label-md text-light-on-surface truncate">
              {activeCompany}
            </span>
            <span
              className="material-symbols-outlined text-[15px] text-light-on-surface-variant shrink-0"
              aria-hidden="true"
            >
              unfold_more
            </span>
          </button>
          <span className="hidden sm:inline-flex font-label text-label-sm px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container border border-hairline-border shrink-0">
            {activeFY}
          </span>
        </div>
      </div>

      <div className="flex-1 max-w-md hidden lg:block">
        <div className="relative flex items-center" onClick={onOpenSpotlight}>
          <span
            className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute left-3 pointer-events-none"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="text"
            readOnly
            value="Alt+G Go To ledgers, vouchers, reports..."
            aria-label="Spotlight command search"
            className="w-full pl-9 pr-12 py-1 rounded bg-light-surface-container-low border border-hairline-border text-body-sm text-light-on-surface-variant focus:outline-none focus:ring-2 focus:ring-apple-blue cursor-pointer"
          />
          <span className="font-mono text-mono-sm text-light-on-surface-variant bg-light-surface px-1.5 py-0.5 rounded-sm border border-hairline-border absolute right-2">
            Alt+G
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 lg:gap-gutter-xs shrink-0">
        <button
          type="button"
          onClick={onOpenSpotlight}
          title="Search (Alt+G)"
          aria-label="Search ledgers, vouchers, reports"
          className="inline-flex lg:hidden items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low border border-hairline-border text-light-on-surface hover:bg-light-surface-container transition-colors"
        >
          <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
            search
          </span>
        </button>
        <span
          className="inline-flex sm:hidden items-center justify-center w-6 h-6 rounded-full bg-success-container"
          title="Cloud Sync Live"
          aria-label="Sync status: Live"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-green inline-block" />
        </span>
        <button
          type="button"
          onClick={() => navigate('/users-audit')}
          title={`Signed in as ${member?.full_name || user?.email || 'User'} (${role})`}
          className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-hairline-border font-label text-label-sm hover:opacity-90 ${roleBadgeClass}`}
        >
          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
            {role === 'Admin' ? 'admin_panel_settings' : role === 'Accountant' ? 'badge' : 'visibility'}
          </span>
          <span>{role}</span>
        </button>
        <div className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-on-success-container">
          <span className="w-2 h-2 rounded-full bg-emerald-green inline-block" />
          <span className="font-label text-label-sm">Live</span>
        </div>
        <button
          type="button"
          onClick={() => setPolicyOpen(true)}
          title="Privacy Policy & Terms of Service"
          className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-full text-light-on-surface-variant hover:text-light-primary font-label text-[11px] transition-colors"
        >
          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
            policy
          </span>
          <span>Privacy &amp; Terms</span>
        </button>
        <button
          type="button"
          onClick={() => signOut()}
          title="Sign out"
          aria-label="Sign out"
          className="inline-flex items-center justify-center gap-1 px-2 lg:px-2.5 py-1 rounded-full bg-light-surface border border-hairline-border text-light-on-surface-variant hover:text-light-error hover:border-light-error/40 font-label text-label-sm transition-colors"
        >
          <span className="material-symbols-outlined text-[15px] lg:text-[14px]" aria-hidden="true">
            logout
          </span>
          <span className="hidden lg:inline">Sign Out</span>
        </button>
      </div>
      <TermsPrivacyModal open={policyOpen} onClose={() => setPolicyOpen(false)} />
    </header>
  );
};
