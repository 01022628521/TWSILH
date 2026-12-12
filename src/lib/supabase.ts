import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { resolveSupabaseConfig } from './supabaseConfig';

export { resolveSupabaseConfig } from './supabaseConfig';
export type { ResolvedSupabaseConfig, SupabaseEnvInput } from './supabaseConfig';

export const DEFAULT_SUPABASE_URL = 'https://hwedfwjupohdkizpopib.supabase.co';
export const DEFAULT_SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_cwv-_et8PcNFFU22gg1u0A_AyX_Viu7';

const hasMetaEnv = typeof import.meta !== 'undefined' && Boolean(import.meta.env);
const envUrl = hasMetaEnv ? import.meta.env.VITE_SUPABASE_URL?.trim() : undefined;
const envPublishableKey = hasMetaEnv
  ? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  : undefined;
const envAnonKey = hasMetaEnv ? import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() : undefined;
const hasEnvKey = Boolean(envPublishableKey || envAnonKey);
const effectiveUrl = envUrl || DEFAULT_SUPABASE_URL;
const canFallbackKey = !hasEnvKey && (!envUrl || envUrl === DEFAULT_SUPABASE_URL);

const resolvedConfig = resolveSupabaseConfig({
  VITE_SUPABASE_URL: effectiveUrl,
  VITE_SUPABASE_PUBLISHABLE_KEY: canFallbackKey
    ? DEFAULT_SUPABASE_PUBLISHABLE_KEY
    : envPublishableKey,
  VITE_SUPABASE_ANON_KEY: envAnonKey,
  COMBINED_KEY: canFallbackKey
    ? DEFAULT_SUPABASE_PUBLISHABLE_KEY
    : envPublishableKey || envAnonKey,
});

export const SUPABASE_URL = resolvedConfig.url;
export const SUPABASE_PUBLISHABLE_KEY = resolvedConfig.key;
export const SUPABASE_ANON_KEY = resolvedConfig.key;
export const isSupabaseConfigured = resolvedConfig.isConfigured;
export const SUPABASE_CONFIG_ERROR = resolvedConfig.configError;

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
