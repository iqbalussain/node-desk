import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  PRIVACY_POLICY_URL,
  TERMS_VERSION,
  TermsPrivacyModal,
} from './TermsPrivacyModal';

export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, loading, signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-light-background to-emerald-50 flex items-center justify-center p-6">
        <div className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border rounded-xl px-8 py-6 shadow-lg flex items-center gap-3">
          <span className="w-3 h-3 rounded-full bg-apple-blue animate-pulse" />
          <span className="font-label text-label-lg text-light-on-surface">
            Connecting to Node Desk ERP workspace...
          </span>
        </div>
      </div>
    );
  }

  if (session) {
    return <>{children}</>;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    if (mode === 'login') {
      const res = await signIn(email, password);
      if (res.error) setError(res.error);
    } else {
      if (!acceptedTerms) {
        setError('Please read and accept the Privacy Policy and Terms of Service to continue.');
        setSubmitting(false);
        return;
      }
      const res = await signUp(email, password, fullName, {
        termsAcceptedAt: new Date().toISOString(),
        termsVersion: TERMS_VERSION,
        privacyPolicyAccepted: true,
      });
      if (res.error) {
        setError(res.error);
      } else if (res.needsConfirmation) {
        setInfo(
          'Account created! Please check your email to confirm your address, then sign in.'
        );
        setMode('login');
      }
    }

    setSubmitting(false);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-light-background to-emerald-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-light-surface/90 backdrop-blur-2xl border border-hairline-border/80 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.08)] overflow-hidden">
        {/* macOS-style Window Bar */}
        <div className="h-10 px-4 bg-light-surface-container-low/80 border-b border-hairline-border flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-soft-red" />
            <span className="w-3 h-3 rounded-full bg-warm-amber" />
            <span className="w-3 h-3 rounded-full bg-emerald-green" />
          </div>
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Node Desk ERP · Oman VAT 5%
          </span>
        </div>

        <div className="p-8 flex flex-col gap-6">
          <div className="flex items-center gap-3">
            <img
              src="./logo.png"
              alt="Node Desk ERP"
              className="w-11 h-11 rounded-xl object-contain shadow-sm"
            />
            <div className="flex flex-col">
              <span className="font-title text-title-sm text-light-on-surface">
                Node Desk ERP
              </span>
              <span className="font-body text-[12px] text-light-on-surface-variant">
                by Amity Node
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              {mode === 'login' ? 'Sign In to Workspace' : 'Create ERP Account'}
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {mode === 'login'
                ? 'Sign in with your cloud workspace credentials to access Al Amana Construction LLC.'
                : 'The first user registered automatically receives Workspace Admin privileges.'}
            </p>
          </div>

          <div
            role="tablist"
            className="grid grid-cols-2 p-1 rounded-lg bg-light-surface-container border border-hairline-border"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-1.5 rounded-md font-label text-label-md transition-colors ${
                mode === 'login'
                  ? 'bg-light-surface text-light-primary shadow-sm'
                  : 'text-light-on-surface-variant'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`py-1.5 rounded-md font-label text-label-md transition-colors ${
                mode === 'signup'
                  ? 'bg-light-surface text-light-primary shadow-sm'
                  : 'text-light-on-surface-variant'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-md bg-light-error-container text-light-on-error-container font-label text-label-sm border border-light-error/25">
              {error}
            </div>
          )}

          {info && (
            <div className="px-3.5 py-2.5 rounded-md bg-success-container text-on-success-container font-label text-label-sm border border-emerald-green/25">
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {mode === 'signup' && (
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Full Name
                </span>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Tariq Al-Harthy"
                  className="px-3.5 py-2.5 rounded-md border border-hairline-border bg-light-surface text-body-md focus:outline-none focus:ring-2 focus:ring-apple-blue"
                />
              </label>
            )}

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Work Email
              </span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.om"
                className="px-3.5 py-2.5 rounded-md border border-hairline-border bg-light-surface text-body-md focus:outline-none focus:ring-2 focus:ring-apple-blue"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Password
              </span>
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="px-3.5 py-2.5 rounded-md border border-hairline-border bg-light-surface text-body-md focus:outline-none focus:ring-2 focus:ring-apple-blue"
              />
            </label>

            {mode === 'signup' && (
              <label className="flex items-start gap-2.5 text-[12px] text-light-on-surface-variant leading-snug cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 rounded border-hairline-border text-apple-blue focus:ring-apple-blue"
                />
                <span>
                  I have read and agree to the{' '}
                  <button
                    type="button"
                    onClick={() => setPolicyOpen(true)}
                    className="font-semibold text-light-primary hover:underline"
                  >
                    Privacy Policy
                  </button>{' '}
                  and{' '}
                  <button
                    type="button"
                    onClick={() => setPolicyOpen(true)}
                    className="font-semibold text-light-primary hover:underline"
                  >
                    Terms of Service
                  </button>
                  .
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={submitting || (mode === 'signup' && !acceptedTerms)}
              className="mt-2 py-2.5 rounded-md bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:opacity-95 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Account & Enter ERP'}
            </button>
          </form>

          <p className="font-body text-[12px] text-center text-light-on-surface-variant">
            Protected by Cloud Auth &amp; Role-Based Access Control ·{' '}
            <button
              type="button"
              onClick={() => setPolicyOpen(true)}
              className="text-light-primary hover:underline"
            >
              Privacy Policy &amp; Terms
            </button>{' '}
            (
            <a
              href={PRIVACY_POLICY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-light-primary hover:underline"
            >
              Web
            </a>
            )
          </p>
        </div>
      </div>

      <TermsPrivacyModal open={policyOpen} onClose={() => setPolicyOpen(false)} />
    </div>
  );
};
