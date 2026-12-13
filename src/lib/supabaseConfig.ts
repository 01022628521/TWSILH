export interface SupabaseEnvInput {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  COMBINED_KEY?: string;
}

export interface ResolvedSupabaseConfig {
  url: string;
  key: string;
  isConfigured: boolean;
  configError: string | null;
}

function isValidSupabaseUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function isForbiddenSecretKey(value: string): boolean {
  return /^sb_secret_/i.test(value);
}

function isUsablePublicKey(value: string): boolean {
  return value.length >= 20 && !isForbiddenSecretKey(value);
}

function sanitizeEnvValue(value?: string): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') {
    return '';
  }
  return trimmed;
}

function normalizeSupabaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

export function resolveSupabaseConfig(env: SupabaseEnvInput): ResolvedSupabaseConfig {
  const rawUrl = sanitizeEnvValue(env.VITE_SUPABASE_URL);
  const rawPublishableKey = sanitizeEnvValue(env.VITE_SUPABASE_PUBLISHABLE_KEY);
  const rawAnonKey = sanitizeEnvValue(env.VITE_SUPABASE_ANON_KEY);
  const rawCombinedKey = sanitizeEnvValue(env.COMBINED_KEY);
  const rawKey = (rawPublishableKey || rawAnonKey || rawCombinedKey).trim();

  const url = isValidSupabaseUrl(rawUrl) ? normalizeSupabaseUrl(rawUrl) : '';
  const key = isUsablePublicKey(rawPublishableKey)
    ? rawPublishableKey
    : isUsablePublicKey(rawAnonKey)
    ? rawAnonKey
    : isUsablePublicKey(rawKey)
    ? rawKey
    : '';

  let configError: string | null = null;
  if (!rawUrl) {
    configError = 'بيانات ربط Supabase غير مكتملة: متغير VITE_SUPABASE_URL غير مضبوط.';
  } else if (!url) {
    configError = 'بيانات ربط Supabase غير صالحة: رابط VITE_SUPABASE_URL غير صحيح.';
  } else if (
    isForbiddenSecretKey(rawPublishableKey) ||
    isForbiddenSecretKey(rawAnonKey) ||
    isForbiddenSecretKey(rawKey)
  ) {
    configError =
      'ممنوع استخدام المفتاح السري (sb_secret_) في المتصفح — استخدم VITE_SUPABASE_PUBLISHABLE_KEY أو VITE_SUPABASE_ANON_KEY.';
  } else if (!key) {
    configError =
      'مفتاح Supabase العام (VITE_SUPABASE_PUBLISHABLE_KEY أو VITE_SUPABASE_ANON_KEY) غير متوفر أو غير صالح.';
  }

  return {
    url,
    key,
    isConfigured: Boolean(url && key),
    configError,
  };
}

export function resolveSupabaseEnvWithDefaults(
  env: SupabaseEnvInput,
  defaults: { url: string; publishableKey: string }
): ResolvedSupabaseConfig {
  const rawPublishableKey = sanitizeEnvValue(env.VITE_SUPABASE_PUBLISHABLE_KEY);
  const rawAnonKey = sanitizeEnvValue(env.VITE_SUPABASE_ANON_KEY);
  const rawCombinedKey = sanitizeEnvValue(env.COMBINED_KEY);

  if (
    isForbiddenSecretKey(rawPublishableKey) ||
    isForbiddenSecretKey(rawAnonKey) ||
    isForbiddenSecretKey(rawCombinedKey)
  ) {
    return resolveSupabaseConfig(env);
  }

  const rawUrl = sanitizeEnvValue(env.VITE_SUPABASE_URL);
  const effectiveUrl = isValidSupabaseUrl(rawUrl)
    ? normalizeSupabaseUrl(rawUrl)
    : normalizeSupabaseUrl(sanitizeEnvValue(defaults.url));

  const envKey = isUsablePublicKey(rawPublishableKey)
    ? rawPublishableKey
    : isUsablePublicKey(rawAnonKey)
    ? rawAnonKey
    : isUsablePublicKey(rawCombinedKey)
    ? rawCombinedKey
    : '';
  const effectiveKey = envKey || sanitizeEnvValue(defaults.publishableKey);

  return resolveSupabaseConfig({
    VITE_SUPABASE_URL: effectiveUrl,
    VITE_SUPABASE_PUBLISHABLE_KEY: effectiveKey,
    VITE_SUPABASE_ANON_KEY: rawAnonKey,
    COMBINED_KEY: effectiveKey,
  });
}
