import { createClient } from '@supabase/supabase-js';

const DIRECT_SUPABASE_URL = 'https://hwedfwjupohdkizpopib.supabase.co';
const DIRECT_SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_cwv-_et8PcNFFU22gg1u0A_AyX_Viu7';

function resolveValidUrl(...candidates: Array<string | undefined>): string {
  for (const candidate of candidates) {
    const trimmed = (candidate || '').trim();
    if (/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(trimmed)) {
      return trimmed;
    }
  }
  return DIRECT_SUPABASE_URL;
}

function resolveValidKey(...candidates: Array<string | undefined>): string {
  for (const candidate of candidates) {
    const trimmed = (candidate || '').trim();
    if (/^(sb_publishable_|eyJ)[A-Za-z0-9._-]+$/i.test(trimmed) && trimmed.length >= 20) {
      return trimmed;
    }
  }
  return DIRECT_SUPABASE_PUBLISHABLE_KEY;
}

const viteUrl = import.meta.env?.VITE_SUPABASE_URL as string | undefined;
const viteKey = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

const nextPublicUrl =
  typeof process !== 'undefined' && process.env
    ? process.env.NEXT_PUBLIC_SUPABASE_URL
    : undefined;
const nextPublicKey =
  typeof process !== 'undefined' && process.env
    ? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    : undefined;

export const SUPABASE_URL = resolveValidUrl(viteUrl, nextPublicUrl);
export const SUPABASE_PUBLISHABLE_KEY = resolveValidKey(viteKey, nextPublicKey);

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});

export type SupabaseRealtimeStatus = 'connecting' | 'connected' | 'error';
