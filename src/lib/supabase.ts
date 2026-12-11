import { SupabaseClient, createClient } from '@supabase/supabase-js';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const rawKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

export const SUPABASE_URL = /^https?:\/\/[^/\s]+\.[^/\s]+/i.test(rawUrl) ? rawUrl : '';
export const SUPABASE_PUBLISHABLE_KEY = rawKey.length >= 20 ? rawKey : '';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;

export type SupabaseRealtimeStatus = 'connecting' | 'connected' | 'error';
