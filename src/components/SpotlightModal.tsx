import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SCREEN_ROUTES } from '../routes';

interface SpotlightModalProps {
  open: boolean;
  onClose: () => void;
}

export const SpotlightModal: React.FC<SpotlightModalProps> = ({ open, onClose }) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SCREEN_ROUTES;
    return SCREEN_ROUTES.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.shortTitle.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        (r.shortcut && r.shortcut.toLowerCase().includes(q))
    );
  }, [query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  const go = (path: string) => {
    onClose();
    navigate(path);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-light-scrim/30 backdrop-blur-sm flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-light-surface/95 backdrop-blur-2xl border border-hairline-border rounded-md shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-gutter-lg py-gutter-md border-b border-hairline-border flex items-center gap-gutter-sm">
          <span className="material-symbols-outlined text-[20px] text-light-primary">search</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(i - 1, 0));
              }
              if (e.key === 'Enter' && filtered[selectedIdx]) {
                e.preventDefault();
                go(filtered[selectedIdx].path);
              }
            }}
            placeholder="Go To screens, vouchers, reports (e.g. F8, BRS, Day Book, VAT)..."
            className="flex-1 bg-transparent border-none text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:ring-0 p-0"
          />
          <span className="font-mono text-mono-sm text-light-on-surface-variant bg-light-surface-container-low px-2 py-0.5 rounded-sm border border-hairline-border">
            ESC
          </span>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-hairline-border/60">
          {filtered.length === 0 ? (
            <div className="px-gutter-lg py-8 text-center font-body text-body-sm text-light-on-surface-variant">
              No matching screens found for &ldquo;{query}&rdquo;
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.path}
                type="button"
                onClick={() => go(item.path)}
                onMouseEnter={() => setSelectedIdx(idx)}
                className={`w-full px-gutter-lg py-2.5 flex items-center justify-between gap-gutter-md text-left transition-colors ${
                  idx === selectedIdx
                    ? 'bg-light-primary-container/70 text-light-on-primary-container'
                    : 'hover:bg-light-surface-container-low text-light-on-surface'
                }`}
              >
                <div className="flex items-center gap-gutter-md min-w-0">
                  <span className="material-symbols-outlined text-[18px] text-light-primary shrink-0">
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <p className="font-label text-label-md truncate">{item.title}</p>
                    <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                      {item.description}
                    </p>
                  </div>
                </div>
                {item.shortcut && (
                  <span className="font-mono text-mono-sm px-2 py-0.5 rounded-sm bg-light-surface border border-hairline-border text-light-on-surface-variant shrink-0">
                    {item.shortcut}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
