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

export function resolveSupabaseConfig(env: SupabaseEnvInput): ResolvedSupabaseConfig {
  const rawUrl = env.VITE_SUPABASE_URL?.trim() ?? '';
  const rawPublishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  const rawAnonKey = env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
  const rawKey = (
    rawPublishableKey ||
    rawAnonKey ||
    env.COMBINED_KEY?.trim() ||
    ''
  ).trim();

  const url = isValidSupabaseUrl(rawUrl) ? rawUrl : '';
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
