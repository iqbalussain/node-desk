import React from 'react';
import { Link, useLocation } from 'react-router-dom';

interface ShortcutRailProps {
  onOpenSpotlight: () => void;
  onTogglePeriod?: () => void;
}

const KEYCAP_BASE =
  'w-[72px] py-1.5 px-1.5 rounded-md border transition-all flex flex-col items-center justify-center text-center';
const KEYCAP_IDLE =
  'bg-light-surface border-hairline-border shadow-[0_2px_0_#D1D1D6,0_2px_5px_rgba(0,0,0,0.05)] hover:bg-light-surface-container-low active:translate-y-[1px] active:shadow-[0_1px_0_#D1D1D6]';
const KEYCAP_ACTIVE =
  'bg-light-primary-container border-apple-blue/50 shadow-[0_2px_0_#0058BC,0_2px_5px_rgba(0,88,188,0.12)]';

export const ShortcutRail: React.FC<ShortcutRailProps> = ({
  onOpenSpotlight,
  onTogglePeriod,
}) => {
  const { pathname, hash } = useLocation();

  const items: Array<{
    keyLabel: string;
    name: string;
    to?: string;
    active?: boolean;
    onClick?: () => void;
  }> = [
    { keyLabel: 'F2', name: 'Period', onClick: onTogglePeriod },
    {
      keyLabel: 'F3',
      name: 'Company',
      to: '/company-launcher',
      active: pathname === '/company-launcher',
    },
    {
      keyLabel: 'F4',
      name: 'Contra',
      to: '/voucher-entry#contra',
      active: pathname === '/voucher-entry' && hash === '#contra',
    },
    {
      keyLabel: 'F5',
      name: 'Payment',
      to: '/voucher-entry',
      active: pathname === '/voucher-entry' && (hash === '' || hash === '#payment'),
    },
    {
      keyLabel: 'F6',
      name: 'Receipt',
      to: '/receipt-voucher',
      active: pathname === '/receipt-voucher',
    },
    {
      keyLabel: 'F7',
      name: 'Journal',
      to: '/voucher-entry#journal',
      active: pathname === '/voucher-entry' && hash === '#journal',
    },
    {
      keyLabel: 'F8',
      name: 'Sales',
      to: '/document-chain',
      active: pathname === '/document-chain',
    },
    {
      keyLabel: 'F9',
      name: 'Purchase',
      to: '/purchase-bill',
      active: pathname === '/purchase-bill',
    },
    {
      keyLabel: 'F11',
      name: 'Features',
      to: '/company-features',
      active: pathname === '/company-features',
    },
  ];

  return (
    <aside
      aria-label="Keyboard shortcuts"
      className="w-24 shrink-0 py-gutter-md px-gutter-sm pb-28 hidden md:flex flex-col items-center gap-2"
    >
      <p
        data-design-text-token="label-sm"
        className="font-label text-label-sm text-light-on-surface-variant text-center"
      >
        Shortcuts
      </p>
      <div className="w-full flex flex-col items-center gap-1.5">
        {items.map((item) =>
          item.to ? (
            <Link
              key={item.keyLabel}
              to={item.to}
              className={`${KEYCAP_BASE} ${item.active ? KEYCAP_ACTIVE : KEYCAP_IDLE}`}
            >
              <span
                data-design-text-token="mono-sm"
                className={`font-mono text-mono-sm font-semibold ${
                  item.active ? 'text-light-primary' : 'text-light-on-surface'
                }`}
              >
                {item.keyLabel}
              </span>
              <span
                data-design-text-token="label-sm"
                className={`font-label text-label-sm mt-0.5 ${
                  item.active
                    ? 'text-light-on-primary-container'
                    : 'text-light-on-surface-variant'
                }`}
              >
                {item.name}
              </span>
            </Link>
          ) : (
            <button
              key={item.keyLabel}
              type="button"
              onClick={item.onClick}
              className={`${KEYCAP_BASE} ${KEYCAP_IDLE}`}
            >
              <span
                data-design-text-token="mono-sm"
                className="font-mono text-mono-sm font-semibold text-light-on-surface"
              >
                {item.keyLabel}
              </span>
              <span
                data-design-text-token="label-sm"
                className="font-label text-label-sm text-light-on-surface-variant mt-0.5"
              >
                {item.name}
              </span>
            </button>
          )
        )}
        <button
          type="button"
          onClick={onOpenSpotlight}
          className="w-[72px] py-1.5 px-1.5 rounded-md bg-light-primary border border-light-primary shadow-[0_2px_0_#003D82,0_3px_8px_rgba(0,88,188,0.2)] hover:opacity-95 active:translate-y-[1px] transition-all flex flex-col items-center justify-center text-center"
        >
          <span
            data-design-text-token="mono-sm"
            className="font-mono text-mono-sm font-semibold text-light-on-primary"
          >
            Alt+G
          </span>
          <span
            data-design-text-token="label-sm"
            className="font-label text-label-sm text-light-on-primary mt-0.5"
          >
            Go To
          </span>
        </button>
      </div>
    </aside>
  );
};
