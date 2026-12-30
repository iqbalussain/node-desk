import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { CompanyMemberRecord, ErpRole } from '../services/auditService';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  member: CompanyMemberRecord | null;
  role: ErpRole;
  loading: boolean;
  isAdmin: boolean;
  canWrite: boolean;
  canDelete: boolean;
  canExportBackup: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    consent?: { termsAcceptedAt: string; termsVersion: string; privacyPolicyAccepted: boolean }
  ) => Promise<{ error: string | null; needsConfirmation?: boolean }>;
  signOut: () => Promise<void>;
  refreshMember: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [member, setMember] = useState<CompanyMemberRecord | null>(null);
  const [loading, setLoading] = useState(true);

  const bootstrapMember = async (fullName?: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.rpc('bootstrap_user_membership', {
      p_full_name: fullName || null,
    });
    if (!error && data && (data as CompanyMemberRecord).id) {
      setMember(data as CompanyMemberRecord);
    } else if (!error) {
      setMember(null);
    }
  };

  const refreshMember = async () => {
    if (!supabase || !user) return;
    await bootstrapMember(user.user_metadata?.full_name as string | undefined);
  };

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        await bootstrapMember(data.session.user.user_metadata?.full_name as string | undefined);
      }
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        await bootstrapMember(nextSession.user.user_metadata?.full_name as string | undefined);
      } else {
        setMember(null);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    if (!supabase) return { error: 'Cloud authentication service is not configured.' };
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { error: error.message };
    if (data.user) {
      await bootstrapMember(data.user.user_metadata?.full_name as string | undefined);
    }
    return { error: null };
  };

  const signUp = async (
    email: string,
    password: string,
    fullName: string,
    consent?: { termsAcceptedAt: string; termsVersion: string; privacyPolicyAccepted: boolean }
  ) => {
    if (!supabase) return { error: 'Cloud authentication service is not configured.' };
    const acceptedAt = consent?.termsAcceptedAt || new Date().toISOString();
    const termsVersion = consent?.termsVersion || '2026-12-22';
    const privacyAccepted = Boolean(consent?.privacyPolicyAccepted);

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: fullName.trim(),
          terms_accepted_at: acceptedAt,
          terms_version: termsVersion,
          privacy_policy_accepted: privacyAccepted,
        },
      },
    });
    if (error) return { error: error.message };
    if (data.session && data.user) {
      await bootstrapMember(fullName.trim());
      if (privacyAccepted) {
        await supabase
          .from('company_members')
          .update({
            terms_accepted_at: acceptedAt,
            terms_version: termsVersion,
            privacy_policy_accepted: true,
          })
          .eq('user_id', data.user.id);
      }
      return { error: null, needsConfirmation: false };
    }
    return { error: null, needsConfirmation: true };
  };

  const signOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setMember(null);
  };

  const role: ErpRole = member?.role ?? 'Viewer';
  const isAdmin = role === 'Admin';
  const canWrite = role === 'Admin' || role === 'Accountant';
  const canDelete = role === 'Admin';
  const canExportBackup = role === 'Admin';

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        member,
        role,
        loading,
        isAdmin,
        canWrite,
        canDelete,
        canExportBackup,
        signIn,
        signUp,
        signOut,
        refreshMember,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
