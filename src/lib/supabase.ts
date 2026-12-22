import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

export function getSupabaseConfigError(): string | null {
  if (!isSupabaseConfigured) {
    return 'Cloud database connection variables are not configured. Copy .env.example to .env and restart the dev server.';
  }
  return null;
}

export function formatSupabaseError(err: unknown): string {
  if (!err) return 'Unknown cloud server error.';
  if (typeof err === 'string') {
    if (err.includes('SUBSCRIPTION_EXPIRED') && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nd:subscription-expired'));
    }
    return err;
  }
  const e = err as { code?: string; message?: string; details?: string };
  if (e.message?.includes('SUBSCRIPTION_EXPIRED')) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nd:subscription-expired'));
    }
    return 'SUBSCRIPTION_EXPIRED: Account is locked. Please renew your Amity Node subscription.';
  }
  if (e.code === '42P01' || e.code === 'PGRST205' || e.message?.includes('Could not find the table')) {
    return 'Cloud database is connected, but ERP tables are not initialized yet. Please contact your administrator.';
  }
  return e.message || 'Failed to communicate with the cloud server.';
}
