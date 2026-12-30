import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { DockCategory } from '../routes';
import { AMBIENT_BG_MAP, useAppState } from '../context/AppContext';
import { TopBar } from './TopBar';
import { ShortcutRail } from './ShortcutRail';
import { FloatingDock } from './FloatingDock';
import { SpotlightModal } from './SpotlightModal';

interface AppShellProps {
  activeCategory: DockCategory;
  showRail?: boolean;
  showDock?: boolean;
  bodyClassName?: string;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeCategory,
  showRail = true,
  showDock = true,
  bodyClassName,
  children,
}) => {
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const { activeCompany, activeFY, toggleFY, ambient } = useAppState();
  const navigate = useNavigate();
  const location = useLocation();

  const resolvedBg = bodyClassName || AMBIENT_BG_MAP[ambient];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (spotlightOpen) {
          e.preventDefault();
          setSpotlightOpen(false);
          return;
        }
        // If any modal dialog or open dock menu exists, let it close first
        if (
          document.querySelector('[role="dialog"]') ||
          document.querySelector('[data-dock-menu="open"]')
        ) {
          return;
        }
        if (location.pathname !== '/') {
          e.preventDefault();
          if (window.history.length > 1) {
            navigate(-1);
          } else {
            navigate('/');
          }
        }
        return;
      }
      if (e.altKey && (e.key === 'g' || e.key === 'G')) {
        e.preventDefault();
        setSpotlightOpen((v) => !v);
        return;
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      switch (e.key) {
        case 'F2':
          e.preventDefault();
          toggleFY();
          break;
        case 'F3':
          e.preventDefault();
          navigate('/company-launcher');
          break;
        case 'F4':
          e.preventDefault();
          navigate('/voucher-entry#contra');
          break;
        case 'F5':
          e.preventDefault();
          navigate('/voucher-entry');
          break;
        case 'F6':
          e.preventDefault();
          navigate('/receipt-voucher');
          break;
        case 'F7':
          e.preventDefault();
          navigate('/voucher-entry#journal');
          break;
        case 'F8':
          e.preventDefault();
          navigate('/document-chain');
          break;
        case 'F9':
          e.preventDefault();
          navigate('/purchase-bill');
          break;
        case 'F11':
          e.preventDefault();
          navigate('/company-features');
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, toggleFY, spotlightOpen, location.pathname]);

  return (
    <div
      className={`min-h-screen flex flex-col text-light-on-surface font-body antialiased relative bg-gradient-to-br from-lime-200/80 via-emerald-50/85 to-teal-200/80 lg:bg-none ${resolvedBg}`}
    >
      {/* Mobile Stitch Ambient Pastel Orbs (< 1024px only) */}
      <div aria-hidden="true" className="lg:hidden pointer-events-none fixed inset-0 overflow-hidden z-0 no-print">
        <div className="absolute -top-20 -left-20 w-72 h-72 rounded-full bg-lime-300/45 blur-3xl" />
        <div className="absolute top-1/3 -right-20 w-72 h-72 rounded-full bg-teal-300/40 blur-3xl" />
      </div>

      <TopBar
        activeCompany={activeCompany}
        activeFY={activeFY}
        onOpenSpotlight={() => setSpotlightOpen(true)}
      />

      <div className={`relative z-10 flex flex-1 min-w-0 overflow-x-hidden ${showDock ? 'pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-28' : ''}`}>
        {children}
        {showRail && (
          <ShortcutRail
            onOpenSpotlight={() => setSpotlightOpen(true)}
            onTogglePeriod={toggleFY}
          />
        )}
      </div>

      {showDock && <FloatingDock activeCategory={activeCategory} />}
      <SpotlightModal open={spotlightOpen} onClose={() => setSpotlightOpen(false)} />
    </div>
  );
};
