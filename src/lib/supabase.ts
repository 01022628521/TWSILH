import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { resolveSupabaseConfig } from './supabaseConfig';

export { resolveSupabaseConfig } from './supabaseConfig';
export type { ResolvedSupabaseConfig, SupabaseEnvInput } from './supabaseConfig';

const resolvedConfig = resolveSupabaseConfig({
  VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL?.trim(),
  VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim(),
  VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY?.trim(),
  COMBINED_KEY: (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY
  )?.trim(),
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
