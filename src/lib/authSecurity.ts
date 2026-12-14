import { AuthSession, RegisteredAccount } from '../types';
import { supabase } from './supabase';

const OWNER_CREDENTIAL_STORAGE_KEY = 'twsilh_owner_cred_v1';
export const AUTH_SESSION_STORAGE_KEY = 'twsilh_auth_session_v1';

export const OWNER_ACCOUNT_ID = 'OWNER-AHMED';
export const OWNER_PHONE = '01022628521';
export const OWNER_FULL_NAME = 'أحمد عبدالحميد';

export const INITIAL_OWNER_ACCOUNT: RegisteredAccount = {
  id: OWNER_ACCOUNT_ID,
  role: 'owner',
  status: 'approved',
  fullName: OWNER_FULL_NAME,
  phone: OWNER_PHONE,
  centerName: 'مدينة كفر الشيخ (العاصمة)',
  permission: 'full_admin',
  passwordSalt: '793fadc52f6fef526c0b771afd4293f4',
  passwordHash: '2426ddc1e730e29eebef3f4b5bad3653c137168e437237c7834e69b0b880c9aa',
  createdAt: '2026-01-01 00:00',
  updatedAt: '2026-01-01 00:00',
};

export function ensureOwnerAccountPresent(
  accounts: RegisteredAccount[]
): RegisteredAccount[] {
  const ownerIdx = accounts.findIndex(
    (a) =>
      a.id === OWNER_ACCOUNT_ID ||
      normalizePhoneInput(a.phone) === OWNER_PHONE ||
      a.role === 'owner'
  );
  if (ownerIdx === -1) {
    return [INITIAL_OWNER_ACCOUNT, ...accounts];
  }
  const existing = accounts[ownerIdx];
  const normalizedOwner: RegisteredAccount = {
    ...INITIAL_OWNER_ACCOUNT,
    ...existing,
    id: existing.id || OWNER_ACCOUNT_ID,
    role: 'owner',
    status: 'approved',
    permission: 'full_admin',
    phone: normalizePhoneInput(existing.phone || OWNER_PHONE),
    passwordSalt: existing.passwordSalt || INITIAL_OWNER_ACCOUNT.passwordSalt,
    passwordHash: existing.passwordHash || INITIAL_OWNER_ACCOUNT.passwordHash,
  };
  return accounts.map((a, idx) => (idx === ownerIdx ? normalizedOwner : a));
}

export interface StoredOwnerCredential {
  ownerId: string;
  ownerName: string;
  emailOrPhone: string;
  salt: string;
  hash: string;
  claimedAt: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

export function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function normalizePhoneInput(raw: string): string {
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  const ascii = raw
    .trim()
    .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)))
    .replace(/[\s\-()]/g, '');
  if (ascii.startsWith('+20')) return `0${ascii.slice(3)}`;
  if (ascii.startsWith('0020')) return `0${ascii.slice(4)}`;
  return ascii;
}

export function isValidEgyptPhone(raw: string): boolean {
  const normalized = normalizePhoneInput(raw);
  return /^01[0125][0-9]{8}$/.test(normalized);
}

export async function hashSecret(password: string, existingSalt?: string): Promise<{
  salt: string;
  hash: string;
}> {
  const saltBytes = existingSalt
    ? hexToBytes(existingSalt)
    : crypto.getRandomValues(new Uint8Array(16));
  const saltHex = bytesToHex(saltBytes);
  const enc = new TextEncoder().encode(password);

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const baseKey = await crypto.subtle.importKey('raw', enc, 'PBKDF2', false, ['deriveBits']);
    const derived = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: saltBytes as BufferSource,
        iterations: 100_000,
        hash: 'SHA-256',
      },
      baseKey,
      256
    );
    return {
      salt: saltHex,
      hash: bytesToHex(new Uint8Array(derived)),
    };
  }

  throw new Error('متصفحك لا يدعم التشفير الآمن لكلمات المرور (WebCrypto).');
}

export async function verifySecret(
  password: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!password || !salt || !expectedHash) return false;
  try {
    const computed = await hashSecret(password, salt);
    return constantTimeEquals(computed.hash, expectedHash);
  } catch {
    return false;
  }
}

export async function formatPbkdf2Record(password: string): Promise<{
  salt: string;
  hash: string;
  encoded: string;
}> {
  const { salt, hash } = await hashSecret(password);
  return { salt, hash, encoded: `pbkdf2$${salt}$${hash}` };
}

export async function verifyPasswordAgainstRecord(
  password: string,
  record: {
    passwordSalt?: string;
    passwordHash?: string;
    password?: string;
  }
): Promise<boolean> {
  if (!password) return false;
  if (record.passwordSalt && record.passwordHash) {
    return verifySecret(password, record.passwordSalt, record.passwordHash);
  }
  const rawPwd = typeof record.password === 'string' ? record.password : '';
  if (!rawPwd) return false;
  if (rawPwd.startsWith('pbkdf2$')) {
    const parts = rawPwd.split('$');
    if (parts.length === 3 && parts[1] && parts[2]) {
      return verifySecret(password, parts[1], parts[2]);
    }
    return false;
  }
  return constantTimeEquals(rawPwd, password);
}

export function saveAuthSessionToStorage(session: AuthSession): void {
  try {
    if (session.isAuthenticated) {
      localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadAuthSessionFromStorage(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (parsed && parsed.isAuthenticated && parsed.role) {
      return parsed as AuthSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearAuthSessionStorage(): void {
  try {
    localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getStoredOwnerCredential(): StoredOwnerCredential | null {
  try {
    const raw = localStorage.getItem(OWNER_CREDENTIAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredOwnerCredential>;
    if (
      parsed &&
      typeof parsed.hash === 'string' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.emailOrPhone === 'string'
    ) {
      return {
        ownerId: parsed.ownerId || OWNER_ACCOUNT_ID,
        ownerName: parsed.ownerName || OWNER_FULL_NAME,
        emailOrPhone: parsed.emailOrPhone,
        salt: parsed.salt,
        hash: parsed.hash,
        claimedAt: parsed.claimedAt || new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function syncStoredOwnerCredentialFromAccount(acc: RegisteredAccount): void {
  if (acc.role !== 'owner') return;
  const cred: StoredOwnerCredential = {
    ownerId: acc.id,
    ownerName: acc.fullName,
    emailOrPhone: acc.phone,
    salt: acc.passwordSalt,
    hash: acc.passwordHash,
    claimedAt: acc.updatedAt || new Date().toISOString(),
  };
  try {
    localStorage.setItem(OWNER_CREDENTIAL_STORAGE_KEY, JSON.stringify(cred));
  } catch {
    // ignore storage quota errors
  }
}

export async function claimInitialOwnerCredential(params: {
  ownerName: string;
  emailOrPhone: string;
  password: string;
}): Promise<{ ok: true; cred: StoredOwnerCredential } | { ok: false; error: string }> {
  const existing = getStoredOwnerCredential();
  if (existing) {
    return { ok: false, error: 'تم إعداد حساب المالك مسبقاً — يرجى تسجيل الدخول بكلمة المرور.' };
  }
  const cleanIdentifier = params.emailOrPhone.trim().toLowerCase();
  const cleanName = params.ownerName.trim() || OWNER_FULL_NAME;
  if (cleanIdentifier.length < 4) {
    return { ok: false, error: 'يرجى إدخال بريد إلكتروني أو رقم هاتف صحيح للمالك.' };
  }
  if (params.password.length < 6) {
    return { ok: false, error: 'يجب أن تتكون كلمة مرور المالك من 6 أحرف على الأقل.' };
  }

  const { salt, hash } = await hashSecret(params.password);
  const cred: StoredOwnerCredential = {
    ownerId: OWNER_ACCOUNT_ID,
    ownerName: cleanName,
    emailOrPhone: cleanIdentifier,
    salt,
    hash,
    claimedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(OWNER_CREDENTIAL_STORAGE_KEY, JSON.stringify(cred));
  } catch {
    return { ok: false, error: 'تعذر حفظ بيانات اعتماد المالك في المتصفح.' };
  }
  return { ok: true, cred };
}

export async function authenticateOwnerPortal(params: {
  emailOrPhone: string;
  password: string;
  accounts?: RegisteredAccount[];
}): Promise<
  | {
      ok: true;
      ownerId: string;
      ownerName: string;
      emailOrPhone: string;
      isOwner: boolean;
      permission: RegisteredAccount['permission'];
    }
  | { ok: false; error: string }
> {
  const cleanId = params.emailOrPhone.trim().toLowerCase();
  const normalizedPhone = normalizePhoneInput(params.emailOrPhone);
  const password = params.password;

  if (!cleanId || !password) {
    return { ok: false, error: 'يرجى إدخال رقم الهاتف أو البريد الإلكتروني وكلمة المرور.' };
  }

  // 1. Primary production check via Supabase Auth when configured with email
  if (supabase && cleanId.includes('@')) {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanId,
        password,
      });
      if (!error && data.user) {
        const metaRole = String(
          data.user.app_metadata?.role || data.user.user_metadata?.role || ''
        ).toLowerCase();
        if (metaRole === 'admin' || metaRole === 'owner') {
          return {
            ok: true,
            ownerId: data.user.id,
            ownerName: String(data.user.user_metadata?.full_name || OWNER_FULL_NAME),
            emailOrPhone: data.user.email || cleanId,
            isOwner: metaRole === 'owner',
            permission: 'full_admin',
          };
        }
        await supabase.auth.signOut();
        return { ok: false, error: 'غير مصرح لهذا الحساب بالوصول إلى بوابة الإدارة.' };
      }
    } catch {
      // Fall back to user_accounts verification below
    }
  }

  // 2. Check Supabase accounts & staff tables for Owner/Admin phone login
  if (supabase && normalizedPhone) {
    try {
      const { data: accData } = await supabase
        .from('accounts')
        .select('*')
        .eq('phone', normalizedPhone)
        .limit(1)
        .maybeSingle();

      if (accData && typeof accData === 'object') {
        const row = accData as Record<string, unknown>;
        const role = String(row.role || '').toLowerCase();
        if (role === 'owner' || role === 'admin') {
          const valid = await verifyPasswordAgainstRecord(password, {
            passwordSalt: typeof row.password_salt === 'string' ? row.password_salt : undefined,
            passwordHash: typeof row.password_hash === 'string' ? row.password_hash : undefined,
            password: typeof row.password === 'string' ? row.password : undefined,
          });
          if (valid) {
            return {
              ok: true,
              ownerId: String(row.id || OWNER_ACCOUNT_ID),
              ownerName: String(row.name || row.full_name || OWNER_FULL_NAME),
              emailOrPhone: String(row.phone || normalizedPhone),
              isOwner: role === 'owner',
              permission:
                role === 'owner'
                  ? 'full_admin'
                  : ((row.permission as RegisteredAccount['permission']) || 'full_admin'),
            };
          }
          return { ok: false, error: 'بيانات الدخول غير صحيحة.' };
        }
      }

      const { data: staffData } = await supabase
        .from('staff')
        .select('*')
        .eq('phone', normalizedPhone)
        .limit(1)
        .maybeSingle();

      if (staffData && typeof staffData === 'object') {
        const row = staffData as Record<string, unknown>;
        const role = String(row.role || '').toLowerCase();
        const isActive = row.is_active !== false;
        if (role === 'admin' || role === 'owner' || role === 'operator') {
          if (!isActive) {
            return { ok: false, error: 'هذا الحساب الإداري موقوف حالياً.' };
          }
          const valid = await verifyPasswordAgainstRecord(password, {
            passwordSalt: typeof row.password_salt === 'string' ? row.password_salt : undefined,
            passwordHash: typeof row.password_hash === 'string' ? row.password_hash : undefined,
            password: typeof row.password === 'string' ? row.password : undefined,
          });
          if (valid) {
            const pinPerm = String(row.permission || row.pin_code || '');
            const permission: RegisteredAccount['permission'] =
              pinPerm === 'review_drivers' ||
              pinPerm === 'orders_and_wallets' ||
              pinPerm === 'full_admin'
                ? pinPerm
                : role === 'admin' || role === 'owner'
                ? 'full_admin'
                : 'review_drivers';
            return {
              ok: true,
              ownerId: String(row.id || OWNER_ACCOUNT_ID),
              ownerName: String(row.name || OWNER_FULL_NAME),
              emailOrPhone: String(row.phone || normalizedPhone),
              isOwner: normalizedPhone === OWNER_PHONE,
              permission,
            };
          }
          return { ok: false, error: 'بيانات الدخول غير صحيحة.' };
        }
      }
    } catch {
      // Fall through to local account list
    }
  }

  // 3. Check local provisioned Owner + Admin accounts
  const candidateAccounts = ensureOwnerAccountPresent(params.accounts || []);
  const matchedAdmin = candidateAccounts.find(
    (a) =>
      (a.role === 'owner' || a.role === 'admin') &&
      normalizePhoneInput(a.phone) === normalizedPhone
  );
  if (matchedAdmin) {
    if (matchedAdmin.status !== 'approved') {
      return { ok: false, error: 'هذا الحساب الإداري موقوف أو قيد المراجعة.' };
    }
    const valid = await verifySecret(
      password,
      matchedAdmin.passwordSalt,
      matchedAdmin.passwordHash
    );
    if (valid) {
      return {
        ok: true,
        ownerId: matchedAdmin.id,
        ownerName: matchedAdmin.fullName,
        emailOrPhone: matchedAdmin.phone,
        isOwner: matchedAdmin.role === 'owner',
        permission: matchedAdmin.role === 'owner' ? 'full_admin' : matchedAdmin.permission || 'full_admin',
      };
    }
  }

  // 4. Legacy claimed salted PBKDF2 owner credential fallback
  const stored = getStoredOwnerCredential();
  if (stored) {
    const normalizedStored = stored.emailOrPhone.trim().toLowerCase();
    const identifierMatches =
      cleanId === normalizedStored ||
      normalizePhoneInput(cleanId) === normalizePhoneInput(normalizedStored);

    if (identifierMatches) {
      const valid = await verifySecret(password, stored.salt, stored.hash);
      if (valid) {
        return {
          ok: true,
          ownerId: stored.ownerId,
          ownerName: stored.ownerName,
          emailOrPhone: stored.emailOrPhone,
          isOwner: true,
          permission: 'full_admin',
        };
      }
    }
  }

  return { ok: false, error: 'بيانات الدخول غير صحيحة.' };
}

export function isAdminPortalPath(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.replace(/\/+$/, '').toLowerCase();
  return path.endsWith('/admin-portal') || hash === '#/admin-portal';
}

export function navigateToPublicRootSpa(): void {
  if (typeof window === 'undefined') return;
  try {
    const base = import.meta.env.BASE_URL || '/';
    window.history.replaceState(null, '', base);
  } catch {
    // ignore history errors in sandboxed iframes
  }
}
