import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchVouchers, type VoucherRecord, type VoucherType } from '../services/voucherService';

/**
 * Plays a short, subtle system boundary beep using the Web Audio API
 * when the user hits the first or last saved voucher while scrolling.
 */
export function playBoundaryBeep(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(420, ctx.currentTime + 0.11);

    gain.gain.setValueAtTime(0.11, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    osc.onended = () => {
      ctx.close().catch(() => {});
    };
  } catch {
    // Ignore audio context restrictions if browser blocks audio
  }
}

interface UseVoucherNavigationOptions {
  companyName: string;
  voucherType: VoucherType;
  initialVoucherId?: string | null;
  onLoadVoucher: (voucher: VoucherRecord) => void;
  onResetNew?: () => void;
  onBoundary?: (edge: 'first' | 'last' | 'empty') => void;
}

export function useVoucherNavigation({
  companyName,
  voucherType,
  initialVoucherId = null,
  onLoadVoucher,
  onResetNew,
  onBoundary,
}: UseVoucherNavigationOptions) {
  const [vouchers, setVouchers] = useState<VoucherRecord[]>([]);
  // cursor === null means creating a new voucher; 0..(len-1) means editing that saved voucher
  const [cursor, setCursor] = useState<number | null>(null);

  const onLoadRef = useRef(onLoadVoucher);
  const onResetRef = useRef(onResetNew);
  const onBoundaryRef = useRef(onBoundary);
  const consumedInitialRef = useRef<string | null>(null);
  useEffect(() => {
    onLoadRef.current = onLoadVoucher;
    onResetRef.current = onResetNew;
    onBoundaryRef.current = onBoundary;
  }, [onLoadVoucher, onResetNew, onBoundary]);

  const reloadVouchers = useCallback(async () => {
    const res = await fetchVouchers(companyName);
    if (res.data) {
      // Chronological order: index 0 = oldest, index len-1 = most recent
      const filtered = res.data
        .filter((v) => v.voucher_type === voucherType)
        .reverse();
      setVouchers(filtered);
      return filtered;
    }
    return [];
  }, [companyName, voucherType]);

  useEffect(() => {
    setCursor(null);
    reloadVouchers().then((filtered) => {
      if (initialVoucherId && consumedInitialRef.current !== initialVoucherId) {
        const idx = filtered.findIndex((v) => v.id === initialVoucherId);
        if (idx >= 0) {
          consumedInitialRef.current = initialVoucherId;
          setCursor(idx);
          onLoadRef.current(filtered[idx]);
        }
      }
    });
  }, [reloadVouchers, initialVoucherId]);

  const loadById = useCallback(
    (voucherId: string) => {
      const idx = vouchers.findIndex((v) => v.id === voucherId);
      if (idx >= 0) {
        setCursor(idx);
        onLoadRef.current(vouchers[idx]);
      }
    },
    [vouchers]
  );

  const goPrevious = useCallback(() => {
    if (vouchers.length === 0) {
      playBoundaryBeep();
      onBoundaryRef.current?.('empty');
      return;
    }
    if (cursor === null) {
      const targetIdx = vouchers.length - 1;
      setCursor(targetIdx);
      onLoadRef.current(vouchers[targetIdx]);
      return;
    }
    if (cursor <= 0) {
      playBoundaryBeep();
      onBoundaryRef.current?.('first');
      return;
    }
    const nextIdx = cursor - 1;
    setCursor(nextIdx);
    onLoadRef.current(vouchers[nextIdx]);
  }, [vouchers, cursor]);

  const goNext = useCallback(() => {
    if (vouchers.length === 0 || cursor === null) {
      playBoundaryBeep();
      onBoundaryRef.current?.(vouchers.length === 0 ? 'empty' : 'last');
      return;
    }
    if (cursor >= vouchers.length - 1) {
      playBoundaryBeep();
      onBoundaryRef.current?.('last');
      return;
    }
    const nextIdx = cursor + 1;
    setCursor(nextIdx);
    onLoadRef.current(vouchers[nextIdx]);
  }, [vouchers, cursor]);

  const startNew = useCallback(() => {
    setCursor(null);
    onResetRef.current?.();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        goPrevious();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPrevious, goNext]);

  return {
    vouchers,
    cursor,
    activeVoucher: cursor !== null ? vouchers[cursor] ?? null : null,
    totalCount: vouchers.length,
    isViewingSaved: cursor !== null,
    goPrevious,
    goNext,
    loadById,
    startNew,
    reloadVouchers,
  };
}
