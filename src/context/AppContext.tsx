import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  checkCompanySubscriptionStatus,
  fetchCompanies,
  type CompanyProfile,
  type CompanySubscriptionState,
} from '../services/companyService';

export type AmbientTheme = 'aurora' | 'ocean' | 'emerald' | 'sunset' | 'neutral';
export type AccentColor = 'blue' | 'purple' | 'emerald' | 'orange';
export type SurfaceMode = 'liquid' | 'crisp';

export interface CompanyRecord {
  id?: string;
  name: string;
  legalName?: string | null;
  trn: string;
  crNo?: string | null;
  countryTax: string;
  fy: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  logoUrl?: string | null;
  lastSynced: string;
  status: 'Online' | 'Local Only';
}

export const AMBIENT_BG_MAP: Record<AmbientTheme, string> = {
  aurora: 'bg-gradient-to-br from-purple-50 via-light-background to-emerald-50',
  ocean: 'bg-gradient-to-br from-sky-50 via-light-background to-blue-50',
  emerald: 'bg-gradient-to-br from-emerald-50 via-light-background to-teal-50',
  sunset: 'bg-gradient-to-br from-amber-50 via-light-background to-rose-50',
  neutral: 'bg-light-background',
};

const FALLBACK_COMPANIES: CompanyRecord[] = [
  {
    name: 'Al Amana Construction LLC',
    trn: 'TRN: OM1100482910',
    countryTax: 'Oman · 5% VAT',
    fy: 'FY 2026-27',
    lastSynced: 'Live',
    status: 'Online',
  },
];

function profileToRecord(p: CompanyProfile): CompanyRecord {
  return {
    id: p.id,
    name: p.name,
    legalName: p.legal_name,
    trn: p.trn ? `TRN: ${p.trn}` : 'Exempt · Non-VAT',
    crNo: p.cr_no,
    countryTax: p.vat_enabled
      ? `${p.currency_code} · ${p.default_vat_rate}% VAT`
      : `${p.currency_code} · Exempt`,
    fy: p.fy_label || 'FY 2026-27',
    address: p.address,
    phone: p.phone,
    email: p.email,
    logoUrl: p.logo_url,
    lastSynced: 'Cloud Live',
    status: 'Online',
  };
}

// Global event bridge so any API error containing SUBSCRIPTION_EXPIRED locks the UI immediately
const SUBSCRIPTION_LOCK_EVENT = 'nd:subscription-expired';
export function notifySubscriptionExpired(): void {
  window.dispatchEvent(new CustomEvent(SUBSCRIPTION_LOCK_EVENT));
}

interface AppContextValue {
  companies: CompanyRecord[];
  companyProfiles: CompanyProfile[];
  activeCompany: string;
  activeCompanyProfile: CompanyProfile | null;
  setActiveCompany: (name: string) => void;
  addCompany: (company: CompanyRecord) => void;
  refreshCompanies: () => Promise<CompanyProfile[]>;
  syncProfileUpdate: (updated: CompanyProfile, previousName?: string) => void;
  subscriptionState: CompanySubscriptionState | null;
  isSubscriptionActive: boolean;
  inGracePeriod: boolean;
  daysUntilLock: number;
  checkingSubscription: boolean;
  recheckSubscription: () => Promise<boolean>;
  forceSubscriptionLock: () => void;
  activeFY: string;
  toggleFY: () => void;
  ambient: AmbientTheme;
  setAmbient: (t: AmbientTheme) => void;
  accent: AccentColor;
  setAccent: (a: AccentColor) => void;
  surface: SurfaceMode;
  setSurface: (s: SurfaceMode) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [companyProfiles, setCompanyProfiles] = useState<CompanyProfile[]>([]);
  const [companies, setCompanies] = useState<CompanyRecord[]>(FALLBACK_COMPANIES);
  const [activeCompany, setActiveCompany] = useState<string>(
    () => localStorage.getItem('nd_company') || FALLBACK_COMPANIES[0].name
  );
  const [subscriptionState, setSubscriptionState] = useState<CompanySubscriptionState | null>(null);
  const [isSubscriptionActive, setIsSubscriptionActive] = useState<boolean>(true);
  const [checkingSubscription, setCheckingSubscription] = useState<boolean>(false);

  const [activeFY, setActiveFY] = useState<string>(
    () => localStorage.getItem('nd_fy') || 'FY 2026-27'
  );
  const [ambient, setAmbient] = useState<AmbientTheme>(
    () => (localStorage.getItem('nd_ambient') as AmbientTheme) || 'aurora'
  );
  const [accent, setAccent] = useState<AccentColor>(
    () => (localStorage.getItem('nd_accent') as AccentColor) || 'blue'
  );
  const [surface, setSurface] = useState<SurfaceMode>(
    () => (localStorage.getItem('nd_surface') as SurfaceMode) || 'liquid'
  );

  const activeCompanyProfile = useMemo(() => {
    return (
      companyProfiles.find((c) => c.name === activeCompany) ??
      companyProfiles[0] ??
      null
    );
  }, [companyProfiles, activeCompany]);

  const forceSubscriptionLock = useCallback(() => {
    setIsSubscriptionActive(false);
  }, []);

  const verifySubscriptionForId = useCallback(async (companyId: string): Promise<boolean> => {
    setCheckingSubscription(true);
    const res = await checkCompanySubscriptionStatus(companyId);
    setCheckingSubscription(false);
    if (res.data) {
      setSubscriptionState(res.data);
      setIsSubscriptionActive(Boolean(res.data.is_active));
      return Boolean(res.data.is_active);
    }
    return true;
  }, []);

  const recheckSubscription = useCallback(async (): Promise<boolean> => {
    if (!activeCompanyProfile?.id) return true;
    return verifySubscriptionForId(activeCompanyProfile.id);
  }, [activeCompanyProfile?.id, verifySubscriptionForId]);

  const refreshCompanies = useCallback(async (): Promise<CompanyProfile[]> => {
    const res = await fetchCompanies();
    if (res.source === 'supabase' && res.data && res.data.length > 0) {
      setCompanyProfiles(res.data);
      setCompanies(res.data.map(profileToRecord));
      setActiveCompany((curr) => {
        const exists = res.data!.some((c) => c.name === curr);
        return exists ? curr : res.data![0].name;
      });
      return res.data;
    }
    return [];
  }, []);

  useEffect(() => {
    refreshCompanies();
    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      refreshCompanies();
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [refreshCompanies]);

  // Verify subscription on startup & whenever active company switches (strictly via server RPC)
  useEffect(() => {
    if (!activeCompanyProfile?.id) return;
    verifySubscriptionForId(activeCompanyProfile.id);
  }, [activeCompanyProfile?.id, verifySubscriptionForId]);

  // Re-check when window regains focus or every 10 minutes
  useEffect(() => {
    if (!activeCompanyProfile?.id) return;
    const companyId = activeCompanyProfile.id;

    const onFocus = () => {
      verifySubscriptionForId(companyId);
    };
    const interval = window.setInterval(() => {
      verifySubscriptionForId(companyId);
    }, 10 * 60 * 1000);

    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [activeCompanyProfile?.id, verifySubscriptionForId]);

  // Listen for any API call reporting SUBSCRIPTION_EXPIRED
  useEffect(() => {
    const onExpired = () => {
      setIsSubscriptionActive(false);
    };
    window.addEventListener(SUBSCRIPTION_LOCK_EVENT, onExpired);
    return () => window.removeEventListener(SUBSCRIPTION_LOCK_EVENT, onExpired);
  }, []);

  useEffect(() => {
    localStorage.setItem('nd_company', activeCompany);
  }, [activeCompany]);

  useEffect(() => {
    localStorage.setItem('nd_fy', activeFY);
  }, [activeFY]);

  useEffect(() => {
    localStorage.setItem('nd_ambient', ambient);
  }, [ambient]);

  useEffect(() => {
    localStorage.setItem('nd_accent', accent);
  }, [accent]);

  useEffect(() => {
    localStorage.setItem('nd_surface', surface);
  }, [surface]);

  const syncProfileUpdate = useCallback(
    (updated: CompanyProfile, previousName?: string) => {
      setCompanyProfiles((prev) => {
        const exists = prev.some((c) => c.id === updated.id);
        return exists
          ? prev.map((c) => (c.id === updated.id ? updated : c))
          : [...prev, updated];
      });
      setCompanies((prev) => {
        const rec = profileToRecord(updated);
        const exists = prev.some(
          (c) => c.id === updated.id || c.name === (previousName || updated.name)
        );
        return exists
          ? prev.map((c) =>
              c.id === updated.id || c.name === (previousName || updated.name) ? rec : c
            )
          : [...prev, rec];
      });
      setActiveCompany(updated.name);
      if (updated.fy_label) {
        setActiveFY(updated.fy_label);
      }
    },
    []
  );

  const addCompany = (company: CompanyRecord) => {
    setCompanies((prev) => {
      if (prev.some((c) => c.name === company.name)) return prev;
      return [company, ...prev];
    });
    setActiveCompany(company.name);
  };

  const toggleFY = () => {
    setActiveFY((fy) => (fy === 'FY 2026-27' ? 'FY 2025-26' : 'FY 2026-27'));
  };

  const inGracePeriod = Boolean(subscriptionState?.in_grace_period && isSubscriptionActive);
  const daysUntilLock = Number(subscriptionState?.days_until_lock ?? 0);

  return (
    <AppContext.Provider
      value={{
        companies,
        companyProfiles,
        activeCompany,
        activeCompanyProfile,
        setActiveCompany,
        addCompany,
        refreshCompanies,
        syncProfileUpdate,
        subscriptionState,
        isSubscriptionActive,
        inGracePeriod,
        daysUntilLock,
        checkingSubscription,
        recheckSubscription,
        forceSubscriptionLock,
        activeFY,
        toggleFY,
        ambient,
        setAmbient,
        accent,
        setAccent,
        surface,
        setSurface,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useAppState = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppState must be used inside AppProvider');
  return ctx;
};
