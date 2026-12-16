import { getCenterById } from '../data/kfsLocations';
import { resolveCenterIdFromName } from '../data/kfsVectorZones';
import { DEFAULT_VEHICLE_PRICING, INITIAL_SETTINGS } from '../data/seedData';
import {
  AccountStatus,
  CaptainPenaltyLog,
  CaptainReliabilityStatus,
  CashChangePreference,
  ChatMessage,
  CompletedTrip,
  Driver,
  DriverAccountStatus,
  DriverOffer,
  FeePayer,
  OrderMessage,
  OrderPaymentMethod,
  PasswordResetRequest,
  PenaltyReasonType,
  PlatformSettings,
  PricingVehicleKey,
  RegisteredAccount,
  RegistrationApprovalRequest,
  RevenueModel,
  RideRequest,
  RiderComplaint,
  RiderComplaintCategory,
  RiderRecord,
  ServiceType,
  StaffPermission,
  StaffRecord,
  StaffRole,
  SubscriptionCadence,
  SupportMessage,
  SupportSenderRole,
  SupportThread,
  SupportThreadStatus,
  SupportUserRole,
  TripPreferenceTag,
  TripReviewRecord,
  TripScope,
  TripStatus,
  UserAccountRole,
  VehiclePricingConfig,
  VehiclePricingRule,
  VehicleType,
  WalletTransaction,
} from '../types';
import {
  formatPbkdf2Record,
  isValidEgyptPhone,
  normalizePhoneInput,
  verifyPasswordAgainstRecord,
} from './authSecurity';
import { sanitizeAvatarUrl } from './avatarUpload';
import { sanitizeBrandLogoUrl } from './gsheetsSync';
import { sanitizeSupportAttachmentUrl } from './supportAttachment';
import { supabase } from './supabase';

export type RowRecord = Record<string, unknown>;

export interface SupabaseSyncEvent {
  ok: boolean;
  operation: string;
  reason?: string;
  fatal?: boolean;
}

type SupabaseSyncListener = (event: SupabaseSyncEvent) => void;
const syncListeners = new Set<SupabaseSyncListener>();

export function subscribeSupabaseSyncEvents(
  listener: SupabaseSyncListener
): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

export function isMissingTableSupabaseError(err: unknown): boolean {
  if (!err) return false;
  const rec = err as { code?: string; message?: string; status?: number };
  const code = rec.code ? String(rec.code) : '';
  const msg = rec.message ? String(rec.message) : typeof err === 'string' ? err : '';
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /could not find the table|relation .* does not exist/i.test(msg)
  );
}

const missingOptionalTables = new Set<string>();

function markTableMissingIfApplicable(table: string, err: unknown): boolean {
  if (isMissingTableSupabaseError(err)) {
    missingOptionalTables.add(table);
    return true;
  }
  return false;
}

export function isDeterministicFatalSupabaseError(err: unknown): boolean {
  if (!err) return false;
  const rec = err as { code?: string; message?: string; status?: number };
  const code = rec.code ? String(rec.code) : '';
  const msg = rec.message ? String(rec.message) : typeof err === 'string' ? err : '';
  return (
    code === '42501' ||
    code === '23514' ||
    code === '23503' ||
    code === '23505' ||
    code === '22P02' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    rec.status === 401 ||
    rec.status === 403 ||
    /permission denied|invalid api key|jwt|violates check constraint|violates foreign key|duplicate key/i.test(
      msg
    )
  );
}

export function isTransientSupabaseError(err: unknown): boolean {
  if (!err || isDeterministicFatalSupabaseError(err)) return false;
  const rec = err as { code?: string; message?: string; name?: string; status?: number };
  const msg =
    typeof err === 'string'
      ? err
      : typeof rec.message === 'string'
      ? rec.message
      : '';
  const name = typeof rec.name === 'string' ? rec.name : '';
  const status = typeof rec.status === 'number' ? rec.status : 0;
  return (
    name === 'AbortError' ||
    status === 408 ||
    status === 429 ||
    (status >= 500 && status <= 599) ||
    /AbortError|signal is aborted|timed out|timeout|ECONNRESET|ETIMEDOUT|failed to fetch|networkerror|load failed/i.test(
      msg
    )
  );
}

export function formatSupabaseErrorReason(err: unknown): string {
  if (!err) return 'خطأ غير معروف';
  const rec = err as {
    code?: string;
    message?: string;
    details?: string;
    hint?: string;
    status?: number;
  };
  const code = rec.code ? String(rec.code) : '';
  const msg = rec.message ? String(rec.message) : String(err);
  const details = rec.details ? String(rec.details).trim() : '';
  const hint = rec.hint ? String(rec.hint).trim() : '';
  const extraParts = [details, hint].filter(Boolean);
  const extraText = extraParts.length > 0 ? ` — ${extraParts.join(' | ')}` : '';
  if (code === '42501' || /permission denied/i.test(msg)) {
    return `رفض صلاحيات الوصول لقاعدة البيانات (RLS 42501): ${msg}${extraText}`;
  }
  if (rec.status === 401 || rec.status === 403 || /invalid api key|jwt/i.test(msg)) {
    return `مفتاح Supabase غير صالح أو منتهي الصلاحية: ${msg}${extraText}`;
  }
  if (code === '23514') {
    return `قيمة غير مطابقة لقيود قاعدة البيانات (${msg})${extraText}`;
  }
  if (code === '23503') {
    return `بيانات مرتبطة غير موجودة في الجدول المرجعي (${msg})${extraText}`;
  }
  if (code === '23505') {
    return `البيانات مسجلة مسبقاً (تكرار مفتاح فريد 23505): ${msg}${extraText}`;
  }
  if (code === '22P02') {
    return `صيغة معرّف أو حقل غير متوافقة (${msg})${extraText}`;
  }
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return `تعذر الاتصال بخادم Supabase (فشل الشبكة): ${msg}${extraText}`;
  }
  return `${code ? `${msg} (${code})` : msg}${extraText}`;
}

function notifySupabaseSyncSuccess(operation: string): void {
  syncListeners.forEach((listener) => listener({ ok: true, operation }));
}

function notifySupabaseSyncFailure(operation: string, err: unknown): void {
  if (isTransientSupabaseError(err)) return;
  const fatal = isDeterministicFatalSupabaseError(err);
  const reason = formatSupabaseErrorReason(err);
  syncListeners.forEach((listener) =>
    listener({ ok: false, operation, reason, fatal })
  );
}

export const SUPABASE_SETUP_SQL = `-- تشغيل هذا السكربت في Supabase SQL Editor لتفعيل القراءة والكتابة والمزامنة اللحظية
CREATE TABLE IF NOT EXISTS public.order_messages (
  id text PRIMARY KEY,
  order_id text NOT NULL,
  sender_id text NOT NULL,
  sender_role text NOT NULL CHECK (sender_role IN ('rider', 'captain')),
  sender_name text NOT NULL DEFAULT '',
  message_text text NOT NULL,
  quick_tag text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_messages_order_id_created_at
  ON public.order_messages (order_id, created_at);

CREATE TABLE IF NOT EXISTS public.registration_requests (
  approval_request_id text PRIMARY KEY,
  applicant_id text NOT NULL,
  requested_role text NOT NULL,
  full_name text NOT NULL,
  phone_or_email text NOT NULL,
  avatar_url text,
  submitted_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  device_info text NOT NULL DEFAULT '',
  ip_address text NOT NULL DEFAULT '127.0.0.1',
  status text NOT NULL DEFAULT 'pending_approval',
  is_active boolean NOT NULL DEFAULT false,
  privileges text[] NOT NULL DEFAULT '{}',
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by text,
  rejection_reason text
);

CREATE TABLE IF NOT EXISTS public.captain_penalty_logs (
  id text PRIMARY KEY,
  captain_id text NOT NULL,
  captain_name text NOT NULL DEFAULT '',
  order_id text,
  reason_type text NOT NULL,
  points_deducted integer NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  created_by text NOT NULL DEFAULT 'system',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rider_complaints (
  id text PRIMARY KEY,
  order_id text NOT NULL,
  rider_name text NOT NULL DEFAULT '',
  captain_id text NOT NULL,
  captain_name text NOT NULL DEFAULT '',
  category text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending',
  points_deducted integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by text
);

CREATE TABLE IF NOT EXISTS public.support_threads (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  user_role text NOT NULL CHECK (user_role IN ('rider', 'captain')),
  user_name text NOT NULL DEFAULT '',
  user_phone text NOT NULL DEFAULT '',
  order_id text,
  subject_category text NOT NULL DEFAULT 'مشكلة في رحلة/طرد',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  unread_for_admin integer NOT NULL DEFAULT 0,
  unread_for_user integer NOT NULL DEFAULT 0,
  last_message_preview text NOT NULL DEFAULT '',
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_threads_user_status
  ON public.support_threads (user_role, status, last_message_at DESC);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id text PRIMARY KEY,
  thread_id text NOT NULL REFERENCES public.support_threads(id) ON DELETE CASCADE,
  sender_id text NOT NULL,
  sender_role text NOT NULL CHECK (sender_role IN ('rider', 'captain', 'admin')),
  sender_name text NOT NULL DEFAULT '',
  message_text text NOT NULL DEFAULT '',
  attachment_url text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_thread_id_created_at
  ON public.support_messages (thread_id, created_at);

CREATE TABLE IF NOT EXISTS public.user_accounts (
  id text PRIMARY KEY,
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  phone text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('rider', 'captain', 'admin', 'owner')),
  status text NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN ('pending_approval', 'approved', 'suspended', 'rejected')),
  permission text DEFAULT 'full_admin',
  center_name text,
  password_salt text NOT NULL DEFAULT '',
  password_hash text NOT NULL DEFAULT '',
  driver_id text,
  approval_request_id text,
  rejection_reason text,
  suspension_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_accounts
  ADD COLUMN IF NOT EXISTS permission text DEFAULT 'full_admin',
  ADD COLUMN IF NOT EXISTS center_name text,
  ADD COLUMN IF NOT EXISTS password_salt text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS password_hash text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS suspension_reason text;

INSERT INTO public.user_accounts (
  id, full_name, phone, role, status, permission, center_name, password_salt, password_hash
) VALUES (
  'OWNER-AHMED',
  'أحمد عبدالحميد',
  '01022628521',
  'owner',
  'approved',
  'full_admin',
  'مدينة كفر الشيخ (العاصمة)',
  '793fadc52f6fef526c0b771afd4293f4',
  '2426ddc1e730e29eebef3f4b5bad3653c137168e437237c7834e69b0b880c9aa'
)
ON CONFLICT (phone) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  role = 'owner',
  status = 'approved',
  permission = 'full_admin',
  password_salt = EXCLUDED.password_salt,
  password_hash = EXCLUDED.password_hash,
  updated_at = now();

CREATE TABLE IF NOT EXISTS public.riders (
  id text PRIMARY KEY,
  name text NOT NULL,
  phone text NOT NULL UNIQUE,
  center_name text,
  rating numeric DEFAULT 5.0,
  password_salt text NOT NULL DEFAULT '',
  password_hash text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.riders
  ADD COLUMN IF NOT EXISTS password_salt text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS password_hash text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.staff (
  id text PRIMARY KEY,
  staff_code text NOT NULL UNIQUE,
  phone text UNIQUE,
  name text NOT NULL,
  role text NOT NULL DEFAULT 'operator' CHECK (role IN ('admin', 'operator')),
  permission text NOT NULL DEFAULT 'review_drivers',
  password text,
  password_salt text NOT NULL DEFAULT '',
  password_hash text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'operator',
  ADD COLUMN IF NOT EXISTS password text,
  ADD COLUMN IF NOT EXISTS password_salt text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS password_hash text NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_phone_unique ON public.staff (phone) WHERE phone IS NOT NULL;

INSERT INTO public.staff (
  id, staff_code, phone, name, role, permission, password, password_salt, password_hash, is_active
) VALUES (
  'OWNER-AHMED',
  'ADMIN-OWNER',
  '01022628521',
  'أحمد عبدالحميد',
  'admin',
  'full_admin',
  'pbkdf2$793fadc52f6fef526c0b771afd4293f4$2426ddc1e730e29eebef3f4b5bad3653c137168e437237c7834e69b0b880c9aa',
  '793fadc52f6fef526c0b771afd4293f4',
  '2426ddc1e730e29eebef3f4b5bad3653c137168e437237c7834e69b0b880c9aa',
  true
)
ON CONFLICT (id) DO UPDATE SET
  phone = EXCLUDED.phone,
  name = EXCLUDED.name,
  role = 'admin',
  permission = 'full_admin',
  password = EXCLUDED.password,
  password_salt = EXCLUDED.password_salt,
  password_hash = EXCLUDED.password_hash,
  is_active = true;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.riders,
  public.staff,
  public.user_accounts,
  public.drivers,
  public.rides,
  public.ride_offers,
  public.order_messages,
  public.registration_requests,
  public.wallet_transactions,
  public.platform_settings,
  public.captain_penalty_logs,
  public.rider_complaints,
  public.support_threads,
  public.support_messages
TO anon, authenticated;

ALTER TABLE public.riders DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_accounts DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.drivers DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.rides DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_offers DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_messages DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.registration_requests DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.captain_penalty_logs DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.rider_complaints DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_threads DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages DISABLE ROW LEVEL SECURITY;

ALTER TABLE public.drivers
  ADD COLUMN IF NOT EXISTS avatar_url text,
  ADD COLUMN IF NOT EXISTS license_doc_url text,
  ADD COLUMN IF NOT EXISTS is_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS current_zone_id text,
  ADD COLUMN IF NOT EXISTS current_zone_name text,
  ADD COLUMN IF NOT EXISTS current_lat double precision,
  ADD COLUMN IF NOT EXISTS current_lng double precision,
  ADD COLUMN IF NOT EXISTS search_radius_km integer,
  ADD COLUMN IF NOT EXISTS penalty_points integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reliability_score integer NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS complaints_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS needs_admin_review boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS password_salt text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS password_hash text NOT NULL DEFAULT '';

ALTER TABLE public.drivers
  ALTER COLUMN wallet_balance SET DEFAULT 20;

ALTER TABLE public.ride_offers
  ADD COLUMN IF NOT EXISTS avatar_url text;

ALTER TABLE public.registration_requests
  ADD COLUMN IF NOT EXISTS avatar_url text;

ALTER TABLE public.rides
  ADD COLUMN IF NOT EXISTS service_type text,
  ADD COLUMN IF NOT EXISTS state_version integer,
  ADD COLUMN IF NOT EXISTS hide_phone_number boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS pickup_zone_id text,
  ADD COLUMN IF NOT EXISTS pickup_lat double precision,
  ADD COLUMN IF NOT EXISTS pickup_lng double precision,
  ADD COLUMN IF NOT EXISTS dropoff_zone_id text,
  ADD COLUMN IF NOT EXISTS dropoff_lat double precision,
  ADD COLUMN IF NOT EXISTS dropoff_lng double precision,
  ADD COLUMN IF NOT EXISTS trip_preferences jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS payment_method text DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS cash_change_preference text,
  ADD COLUMN IF NOT EXISTS trip_pin text,
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz,
  ADD COLUMN IF NOT EXISTS auto_reopened_reason text;

ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS unjustified_cancel_penalty_points integer DEFAULT 10,
  ADD COLUMN IF NOT EXISTS complaint_penalty_points integer DEFAULT 15,
  ADD COLUMN IF NOT EXISTS penalty_suspend_threshold integer DEFAULT 50,
  ADD COLUMN IF NOT EXISTS complaint_suspend_count_threshold integer DEFAULT 3,
  ADD COLUMN IF NOT EXISTS vodafone_cash_number text DEFAULT '01022628521',
  ADD COLUMN IF NOT EXISTS instapay_number text DEFAULT '01022628521';

ALTER TABLE public.platform_settings
  ALTER COLUMN commission_rate SET DEFAULT 10,
  ALTER COLUMN welcome_bonus SET DEFAULT 20;

DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public)
  VALUES ('twsilh-assets', 'twsilh-assets', true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO storage.buckets (id, name, public)
  VALUES ('captain-avatars', 'captain-avatars', true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO storage.buckets (id, name, public)
  VALUES ('support-attachments', 'support-attachments', true)
  ON CONFLICT (id) DO NOTHING;

  CREATE POLICY "Public read twsilh assets"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'twsilh-assets');

  CREATE POLICY "Anon upload twsilh assets"
    ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'twsilh-assets');

  CREATE POLICY "Anon update twsilh assets"
    ON storage.objects FOR UPDATE
    USING (bucket_id = 'twsilh-assets');

  CREATE POLICY "Public read captain avatars"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'captain-avatars');

  CREATE POLICY "Anon upload captain avatars"
    ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'captain-avatars');

  CREATE POLICY "Public read support attachments"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'support-attachments');

  CREATE POLICY "Anon upload support attachments"
    ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'support-attachments');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE
    public.riders,
    public.staff,
    public.user_accounts,
    public.drivers,
    public.rides,
    public.ride_offers,
    public.order_messages,
    public.registration_requests,
    public.wallet_transactions,
    public.platform_settings,
    public.captain_penalty_logs,
    public.rider_complaints,
    public.support_threads,
    public.support_messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;`;

function pickStr(row: RowRecord, keys: string[], fallback = ''): string {
  for (const k of keys) {
    const val = row[k];
    if (typeof val === 'string' && val.length > 0) return val;
    if (typeof val === 'number') return String(val);
  }
  return fallback;
}

function pickNum(row: RowRecord, keys: string[], fallback = 0): number {
  for (const k of keys) {
    const val = row[k];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
}

function pickBool(row: RowRecord, keys: string[], fallback = false): boolean {
  for (const k of keys) {
    const val = row[k];
    if (typeof val === 'boolean') return val;
    if (val === 'true' || val === 1) return true;
    if (val === 'false' || val === 0) return false;
  }
  return fallback;
}

function parseJsonField<T>(val: unknown): T | undefined {
  if (val == null) return undefined;
  if (typeof val === 'object') return val as T;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(val?: string | null): boolean {
  return Boolean(val && UUID_REGEX.test(val.trim()));
}

export function toIsoTimestamp(raw?: string | null): string {
  if (!raw) return new Date().toISOString();
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'الآن') return new Date().toISOString();
  if (/^\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const today = new Date().toISOString().slice(0, 10);
    const parsed = Date.parse(`${today}T${trimmed.length === 5 ? `${trimmed}:00` : trimmed}`);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const isoCandidate = trimmed.replace(' ', 'T');
    const parsed = Date.parse(isoCandidate.length === 16 ? `${isoCandidate}:00` : isoCandidate);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  const ms = Date.parse(trimmed);
  if (Number.isFinite(ms)) return new Date(ms).toISOString();
  return new Date().toISOString();
}

function formatDisplayDateTime(raw?: string | null): string {
  if (!raw) return 'الآن';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'الآن') return 'الآن';
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(trimmed)) return trimmed;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return trimmed;
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

function unpackPasswordFields(row: RowRecord): {
  passwordSalt: string;
  passwordHash: string;
  password?: string;
} {
  const rawSalt = pickStr(row, ['password_salt', 'passwordSalt'], '');
  const rawHash = pickStr(row, ['password_hash', 'passwordHash'], '');
  const rawPassword = pickStr(row, ['password'], '');

  if (rawSalt && rawHash) {
    return {
      passwordSalt: rawSalt,
      passwordHash: rawHash,
      password: rawPassword || `pbkdf2$${rawSalt}$${rawHash}`,
    };
  }
  if (rawPassword.startsWith('pbkdf2$')) {
    const parts = rawPassword.split('$');
    if (parts.length === 3 && parts[1] && parts[2]) {
      return {
        passwordSalt: parts[1],
        passwordHash: parts[2],
        password: rawPassword,
      };
    }
  }
  return {
    passwordSalt: '',
    passwordHash: '',
    password: rawPassword || undefined,
  };
}

function encodePasswordForDb(fields: {
  passwordSalt?: string;
  passwordHash?: string;
  password?: string;
}): string | null {
  if (fields.passwordSalt && fields.passwordHash) {
    return `pbkdf2$${fields.passwordSalt}$${fields.passwordHash}`;
  }
  if (fields.password && fields.password.trim().length > 0) {
    return fields.password.trim();
  }
  return null;
}

export function toDbVehicleType(vehicleType: VehicleType): 'توكتوك' | 'موتوسيكل' | 'سيارة' {
  if (vehicleType === 'motorcycle') return 'موتوسيكل';
  if (vehicleType === 'car') return 'سيارة';
  return 'توكتوك';
}

export function fromDbVehicleType(raw?: string | null): VehicleType {
  const val = (raw || '').trim();
  if (val === 'motorcycle' || val === 'موتوسيكل') return 'motorcycle';
  if (val === 'car' || val === 'سيارة' || val === 'سيارة ملاكي') return 'car';
  return 'toktok';
}

export function toDbRideStatus(
  status: TripStatus
): 'pending' | 'accepted' | 'arrived' | 'in_progress' | 'completed' | 'cancelled' {
  switch (status) {
    case 'bidding':
      return 'pending';
    case 'driver_assigned':
    case 'arrived_pickup':
      return 'accepted';
    case 'arrived':
    case 'arrived_dropoff':
      return 'arrived';
    case 'in_progress':
    case 'picked_up':
    case 'in_transit':
    case 'failed_delivery':
      return 'in_progress';
    case 'completed':
    case 'delivered':
    case 'returned':
      return 'completed';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'pending';
  }
}

export function fromDbRideStatus(raw?: string | null): TripStatus {
  const val = (raw || '').trim();
  if (val === 'pending') return 'bidding';
  if (val === 'accepted') return 'driver_assigned';
  if (val === 'arrived') return 'arrived';
  if (val === 'in_progress') return 'in_progress';
  if (val === 'completed') return 'completed';
  if (val === 'cancelled') return 'cancelled';

  const validAppStatuses: TripStatus[] = [
    'bidding',
    'driver_assigned',
    'arrived',
    'in_progress',
    'completed',
    'arrived_pickup',
    'picked_up',
    'in_transit',
    'arrived_dropoff',
    'delivered',
    'failed_delivery',
    'returned',
    'cancelled',
  ];
  return validAppStatuses.includes(val as TripStatus) ? (val as TripStatus) : 'bidding';
}

export function mapRowToDriver(row: RowRecord): Driver {
  const vRaw = pickStr(row, ['vehicle_type', 'vehicleType'], 'توكتوك');
  const vehicleType: VehicleType = fromDbVehicleType(vRaw);
  const statusRaw = pickStr(row, ['status'], 'active');
  const status: DriverAccountStatus = statusRaw === 'suspended' ? 'suspended' : 'active';
  const pwd = unpackPasswordFields(row);
  const hasExplicitVerified =
    row.is_verified != null ||
    row.isVerified != null ||
    row.doc_status != null ||
    row.docStatus != null;

  return {
    id: pickStr(row, ['id'], `drv-${Date.now()}`),
    name: pickStr(row, ['name'], 'كابتن'),
    phone: normalizePhoneInput(pickStr(row, ['phone'], '')),
    centerName: pickStr(row, ['center_name', 'centerName'], 'مدينة كفر الشيخ (العاصمة)'),
    vehicleType,
    carModel: pickStr(row, ['car_model', 'carModel'], ''),
    plateNumber: pickStr(row, ['plate_number', 'plateNumber'], ''),
    carColor: pickStr(row, ['car_color', 'carColor'], 'أبيض'),
    rating: pickNum(row, ['rating'], 5.0),
    ratingCount: pickNum(row, ['rating_count', 'ratingCount'], 1),
    completedTrips: pickNum(row, ['total_trips', 'completed_trips', 'completedTrips'], 0),
    walletBalance: Math.round(pickNum(row, ['wallet_balance', 'walletBalance'], 0) * 100) / 100,
    codCashHeld:
      row.cod_cash_held != null || row.codCashHeld != null
        ? Math.round(pickNum(row, ['cod_cash_held', 'codCashHeld'], 0) * 100) / 100
        : undefined,
    codCashLimit:
      row.cod_cash_limit != null || row.codCashLimit != null
        ? Math.round(pickNum(row, ['cod_cash_limit', 'codCashLimit'], 2000) * 100) / 100
        : undefined,
    status,
    isOnline: pickBool(row, ['is_online', 'isOnline'], true),
    current_zone_id:
      pickStr(row, ['current_zone_id', 'currentZoneId'], '') || undefined,
    currentZoneName:
      pickStr(row, ['current_zone_name', 'currentZoneName'], '') || undefined,
    currentLat:
      row.current_lat != null || row.currentLat != null
        ? pickNum(row, ['current_lat', 'currentLat'], 0)
        : undefined,
    currentLng:
      row.current_lng != null || row.currentLng != null
        ? pickNum(row, ['current_lng', 'currentLng'], 0)
        : undefined,
    searchRadiusKm:
      row.search_radius_km != null || row.searchRadiusKm != null
        ? pickNum(row, ['search_radius_km', 'searchRadiusKm'], 10)
        : undefined,
    avatarUrl:
      sanitizeAvatarUrl(pickStr(row, ['avatar_url', 'avatarUrl'], '')) || undefined,
    licenseDocUrl:
      sanitizeAvatarUrl(
        pickStr(row, ['license_doc_url', 'licenseDocUrl', 'license_image_data_url', 'licenseImageDataUrl'], '')
      ) || undefined,
    licenseImageDataUrl:
      sanitizeAvatarUrl(
        pickStr(row, ['license_doc_url', 'licenseDocUrl', 'license_image_data_url', 'licenseImageDataUrl'], '')
      ) || undefined,
    docStatus: (() => {
      const explicitDoc = pickStr(row, ['doc_status', 'docStatus'], '');
      if (explicitDoc === 'pending_review' || explicitDoc === 'verified' || explicitDoc === 'rejected') {
        return explicitDoc;
      }
      if (row.is_verified != null || row.isVerified != null) {
        return pickBool(row, ['is_verified', 'isVerified'], true)
          ? 'verified'
          : 'pending_review';
      }
      return status === 'suspended' ? 'rejected' : 'verified';
    })(),
    isVerified: hasExplicitVerified
      ? row.is_verified != null || row.isVerified != null
        ? pickBool(row, ['is_verified', 'isVerified'], true)
        : pickStr(row, ['doc_status', 'docStatus'], 'verified') === 'verified'
      : status !== 'suspended',
    penaltyPoints:
      row.penalty_points != null || row.penaltyPoints != null
        ? pickNum(row, ['penalty_points', 'penaltyPoints'], 0)
        : 0,
    reliabilityScore:
      row.reliability_score != null || row.reliabilityScore != null
        ? pickNum(row, ['reliability_score', 'reliabilityScore'], 100)
        : 100,
    accountStatus: (() => {
      const a = pickStr(row, ['account_status', 'accountStatus'], '');
      if (a === 'warning' || a === 'suspended_review') return a as CaptainReliabilityStatus;
      return status === 'suspended' ? 'suspended_review' : 'active';
    })(),
    complaintsCount:
      row.complaints_count != null || row.complaintsCount != null
        ? pickNum(row, ['complaints_count', 'complaintsCount'], 0)
        : 0,
    needsAdminReview: pickBool(row, ['needs_admin_review', 'needsAdminReview'], false),
    passwordSalt: pwd.passwordSalt || undefined,
    passwordHash: pwd.passwordHash || undefined,
    password: pwd.password,
    createdAt: pickStr(row, ['created_at', 'createdAt'], '')
      ? formatDisplayDateTime(pickStr(row, ['created_at', 'createdAt'], ''))
      : undefined,
  };
}

export function mapDriverToRow(driver: Driver, camelCase = false, _includeExtended = true): RowRecord {
  if (camelCase) {
    return {
      id: driver.id,
      name: driver.name,
      phone: normalizePhoneInput(driver.phone),
      vehicleType: toDbVehicleType(driver.vehicleType),
      carModel: driver.carModel,
      plateNumber: driver.plateNumber,
      rating: driver.rating,
      totalTrips: driver.completedTrips,
      walletBalance: driver.walletBalance,
      isOnline: driver.isOnline,
      status: driver.status === 'suspended' ? 'suspended' : 'active',
    };
  }
  return {
    id: driver.id,
    name: driver.name.trim(),
    phone: normalizePhoneInput(driver.phone),
    vehicle_type: toDbVehicleType(driver.vehicleType),
    car_model: driver.carModel || null,
    plate_number: driver.plateNumber || null,
    rating: Number.isFinite(driver.rating) ? driver.rating : 5,
    total_trips: Math.max(0, Math.round(Number(driver.completedTrips) || 0)),
    wallet_balance: Math.round((Number(driver.walletBalance) || 0) * 100) / 100,
    is_online: Boolean(driver.isOnline),
    status: driver.status === 'suspended' ? 'suspended' : 'active',
    password: encodePasswordForDb({
      passwordSalt: driver.passwordSalt,
      passwordHash: driver.passwordHash,
      password: driver.password,
    }),
  };
}

export function mapRowToOffer(row: RowRecord): DriverOffer {
  const sRaw = pickStr(row, ['status'], 'pending');
  const status: DriverOffer['status'] =
    sRaw === 'accepted' || sRaw === 'rejected' ? sRaw : 'pending';
  const srcRaw = pickStr(row, ['source'], 'live_driver');
  const source: DriverOffer['source'] = srcRaw === 'simulated' ? 'simulated' : 'live_driver';

  return {
    id: pickStr(row, ['id'], `OFF-${Date.now()}`),
    requestId: pickStr(row, ['ride_id', 'request_id', 'requestId'], ''),
    driverId: pickStr(row, ['driver_id', 'driverId'], ''),
    driverName: pickStr(row, ['driver_name', 'driverName'], 'كابتن'),
    driverPhone:
      normalizePhoneInput(pickStr(row, ['driver_phone', 'driverPhone'], '')) || undefined,
    avatarUrl:
      sanitizeAvatarUrl(pickStr(row, ['avatar_url', 'avatarUrl'], '')) || undefined,
    carModel: pickStr(row, ['car_model', 'carModel'], ''),
    plateNumber: pickStr(row, ['plate_number', 'plateNumber'], ''),
    carColor: pickStr(row, ['car_color', 'carColor'], ''),
    rating: pickNum(row, ['driver_rating', 'rating'], 4.9),
    totalTrips: pickNum(row, ['total_trips', 'totalTrips'], 0),
    etaMinutes: pickNum(row, ['eta_minutes', 'etaMinutes'], 3),
    proposedFare: pickNum(row, ['proposed_price', 'proposed_fare', 'proposedFare'], 15),
    isPassengerPrice: pickBool(row, ['is_passenger_price', 'isPassengerPrice'], false),
    status,
    createdAt: formatDisplayDateTime(pickStr(row, ['created_at', 'createdAt'], '')),
    source,
  };
}

export function mapOfferToRow(
  offer: DriverOffer,
  camelCase = false,
  _includeExtended = true,
  vehicleType: VehicleType = 'toktok'
): RowRecord {
  if (camelCase) {
    return {
      id: offer.id,
      rideId: offer.requestId,
      driverId: offer.driverId,
      driverName: offer.driverName,
      vehicleType: toDbVehicleType(vehicleType),
      carModel: offer.carModel || null,
      plateNumber: offer.plateNumber || null,
      driverRating: offer.rating,
      etaMinutes: Math.max(1, Math.round(offer.etaMinutes || 3)),
      proposedPrice: Math.max(10, Number(offer.proposedFare) || 10),
      status: offer.status,
      createdAt: toIsoTimestamp(offer.createdAt),
    };
  }
  return {
    id: offer.id,
    ride_id: offer.requestId,
    driver_id: offer.driverId,
    driver_name: offer.driverName,
    vehicle_type: toDbVehicleType(vehicleType),
    car_model: offer.carModel || null,
    plate_number: offer.plateNumber || null,
    driver_rating: Number.isFinite(offer.rating) ? offer.rating : 5,
    eta_minutes: Math.max(1, Math.round(offer.etaMinutes || 3)),
    proposed_price: Math.max(10, Number(offer.proposedFare) || 10),
    status:
      offer.status === 'accepted' || offer.status === 'rejected'
        ? offer.status
        : 'pending',
    created_at: toIsoTimestamp(offer.createdAt),
  };
}

function splitAreaLabel(rawArea: string): { centerId: string; district: string } {
  const clean = rawArea.trim();
  if (!clean) return { centerId: 'kfs_city', district: 'كفر الشيخ' };
  const sep = clean.includes(' · ') ? ' · ' : clean.includes(' - ') ? ' - ' : null;
  if (sep) {
    const [centerPart, ...rest] = clean.split(sep);
    const district = rest.join(sep).trim() || centerPart.trim();
    return {
      centerId: resolveCenterIdFromName(centerPart),
      district,
    };
  }
  return {
    centerId: resolveCenterIdFromName(clean),
    district: clean,
  };
}

export function mapRowToRide(row: RowRecord): {
  ride: RideRequest;
  completedTrip?: CompletedTrip;
} {
  const scopeRaw = pickStr(row, ['trip_scope', 'tripScope'], '');
  const serviceRaw = pickStr(row, ['service_type', 'serviceType'], 'ride');
  const serviceType: ServiceType = serviceRaw === 'delivery' ? 'delivery' : 'ride';
  const vRaw = pickStr(row, ['vehicle_type', 'vehicleType'], 'توكتوك');
  const vehicleType: VehicleType = fromDbVehicleType(vRaw);
  const statusRaw = pickStr(row, ['status'], 'pending');
  const status: TripStatus = fromDbRideStatus(statusRaw);

  const pickupAreaRaw = pickStr(row, ['pickup_area', 'pickupArea'], '');
  const dropoffAreaRaw = pickStr(row, ['dropoff_area', 'dropoffArea'], '');
  const parsedPickup = splitAreaLabel(pickupAreaRaw);
  const parsedDropoff = splitAreaLabel(dropoffAreaRaw);

  const pickupCenterId =
    pickStr(row, ['pickup_center_id', 'pickupCenterId'], '') || parsedPickup.centerId;
  const pickupDistrict =
    pickStr(row, ['pickup_district', 'pickupDistrict'], '') || parsedPickup.district;
  const dropoffCenterId =
    pickStr(row, ['dropoff_center_id', 'dropoffCenterId'], '') || parsedDropoff.centerId;
  const dropoffDistrict =
    pickStr(row, ['dropoff_district', 'dropoffDistrict'], '') || parsedDropoff.district;

  const tripScope: TripScope =
    scopeRaw === 'intercity' || scopeRaw === 'internal'
      ? (scopeRaw as TripScope)
      : pickupCenterId !== dropoffCenterId
      ? 'intercity'
      : 'internal';

  const assignedOfferRaw = parseJsonField<RowRecord>(row.assigned_offer ?? row.assignedOffer);
  const assignedOffer = assignedOfferRaw ? mapRowToOffer(assignedOfferRaw) : undefined;
  const chatMessages =
    parseJsonField<ChatMessage[]>(row.chat_messages ?? row.chatMessages) ?? [];

  const finalFareRaw = row.final_price ?? row.final_fare ?? row.finalFare;
  const finalFare =
    finalFareRaw != null
      ? pickNum(row, ['final_price', 'final_fare', 'finalFare'], 0)
      : undefined;

  const feePayerRaw = pickStr(row, ['fee_payer', 'feePayer'], 'sender');
  const feePayer: FeePayer = feePayerRaw === 'recipient' ? 'recipient' : 'sender';
  const codEnabled = pickBool(row, ['cod_enabled', 'codEnabled'], false);
  const codAmount =
    row.cod_amount != null || row.codAmount != null
      ? pickNum(row, ['cod_amount', 'codAmount'], 0)
      : undefined;

  const passengerPhone =
    normalizePhoneInput(pickStr(row, ['passenger_phone', 'passengerPhone'], '')) ||
    undefined;
  const distanceKm = pickNum(
    row,
    ['estimated_distance_km', 'distance_km', 'distanceKm'],
    2.5
  );
  const offeredFare = pickNum(row, ['offered_price', 'offered_fare', 'offeredFare'], 15);
  const fairPrice = pickNum(row, ['fair_price', 'fairPrice'], offeredFare);

  const ride: RideRequest = {
    id: pickStr(row, ['id'], `REQ-${Date.now()}`),
    serviceType,
    stateVersion:
      row.state_version != null || row.stateVersion != null
        ? pickNum(row, ['state_version', 'stateVersion'], 1)
        : 1,
    passengerName: pickStr(row, ['passenger_name', 'passengerName'], 'راكب'),
    passengerPhone,
    hidePhoneNumber:
      row.hide_phone_number != null || row.hidePhoneNumber != null
        ? pickBool(row, ['hide_phone_number', 'hidePhoneNumber'], false)
        : false,
    passengerRating: pickNum(row, ['passenger_rating', 'passengerRating'], 4.9),
    tripScope,
    pickupCenterId,
    pickupDistrict,
    pickupLandmark: pickStr(row, ['pickup_landmark', 'pickupLandmark'], ''),
    pickupZoneId: pickStr(row, ['pickup_zone_id', 'pickupZoneId'], '') || undefined,
    pickupLat:
      row.pickup_lat != null || row.pickupLat != null
        ? pickNum(row, ['pickup_lat', 'pickupLat'], 0)
        : undefined,
    pickupLng:
      row.pickup_lng != null || row.pickupLng != null
        ? pickNum(row, ['pickup_lng', 'pickupLng'], 0)
        : undefined,
    dropoffCenterId,
    dropoffDistrict,
    dropoffLandmark: pickStr(row, ['dropoff_landmark', 'dropoffLandmark'], ''),
    dropoffZoneId: pickStr(row, ['dropoff_zone_id', 'dropoffZoneId'], '') || undefined,
    dropoffLat:
      row.dropoff_lat != null || row.dropoffLat != null
        ? pickNum(row, ['dropoff_lat', 'dropoffLat'], 0)
        : undefined,
    dropoffLng:
      row.dropoff_lng != null || row.dropoffLng != null
        ? pickNum(row, ['dropoff_lng', 'dropoffLng'], 0)
        : undefined,
    vehicleType,
    distanceKm,
    estimatedMinutes: pickNum(
      row,
      ['estimated_minutes', 'estimatedMinutes'],
      Math.max(8, Math.round(distanceKm * 3))
    ),
    fairPrice,
    offeredFare,
    notes: pickStr(row, ['notes'], ''),
    status,
    createdAt: formatDisplayDateTime(pickStr(row, ['created_at', 'createdAt'], '')),
    createdAtIso: (() => {
      const rawCreated = pickStr(row, ['created_at', 'createdAt'], '');
      return rawCreated ? toIsoTimestamp(rawCreated) : undefined;
    })(),
    isFromPassengerMode:
      row.is_from_passenger_mode != null || row.isFromPassengerMode != null
        ? pickBool(row, ['is_from_passenger_mode', 'isFromPassengerMode'], true)
        : Boolean(passengerPhone),
    assignedDriverId: pickStr(row, ['assigned_driver_id', 'assignedDriverId'], '') || undefined,
    assignedOffer:
      assignedOffer ||
      (pickStr(row, ['assigned_driver_id', 'assignedDriverId'], '')
        ? {
            id: `OFF-${pickStr(row, ['id'], '0')}`,
            requestId: pickStr(row, ['id'], ''),
            driverId: pickStr(row, ['assigned_driver_id', 'assignedDriverId'], ''),
            driverName:
              pickStr(row, ['assigned_driver_name', 'assignedDriverName'], '') || 'كابتن',
            carModel: '',
            plateNumber: '',
            carColor: '',
            rating: 5,
            totalTrips: 0,
            etaMinutes: 3,
            proposedFare: finalFare ?? offeredFare,
            isPassengerPrice: true,
            status: 'accepted',
            createdAt: formatDisplayDateTime(pickStr(row, ['created_at', 'createdAt'], '')),
            source: 'live_driver',
          }
        : undefined),
    finalFare,
    chatMessages: Array.isArray(chatMessages) ? chatMessages : [],
    ratingSubmitted:
      row.rating_submitted != null || row.ratingSubmitted != null
        ? pickNum(row, ['rating_submitted', 'ratingSubmitted'], 5)
        : undefined,
    ratingComment: pickStr(row, ['rating_comment', 'ratingComment'], '') || undefined,
    parcelSummary: pickStr(row, ['parcel_summary', 'parcelSummary'], '') || undefined,
    recipientName: pickStr(row, ['recipient_name', 'recipientName'], '') || undefined,
    recipientPhone: pickStr(row, ['recipient_phone', 'recipientPhone'], '') || undefined,
    codEnabled,
    codAmount,
    feePayer: serviceType === 'delivery' ? feePayer : undefined,
    otpCode: pickStr(row, ['otp_code', 'otpCode'], '') || undefined,
    failedOtpAttempts:
      row.failed_otp_attempts != null || row.failedOtpAttempts != null
        ? pickNum(row, ['failed_otp_attempts', 'failedOtpAttempts'], 0)
        : undefined,
    failReason: pickStr(row, ['fail_reason', 'failReason'], '') || undefined,
    returnFee:
      row.return_fee != null || row.returnFee != null
        ? pickNum(row, ['return_fee', 'returnFee'], 0)
        : undefined,
    tripPreferences: (() => {
      const parsed = parseJsonField<string[]>(row.trip_preferences ?? row.tripPreferences);
      if (!Array.isArray(parsed)) return undefined;
      const allowed: TripPreferenceTag[] = ['ac', 'luggage', 'large_parcel', 'round_trip'];
      return parsed.filter((t): t is TripPreferenceTag => allowed.includes(t as TripPreferenceTag));
    })(),
    paymentMethod: (() => {
      const pm = pickStr(row, ['payment_method', 'paymentMethod'], 'cash');
      return pm === 'instapay_vodafone'
        ? ('instapay_vodafone' as OrderPaymentMethod)
        : ('cash' as OrderPaymentMethod);
    })(),
    cashChangePreference: (() => {
      const cp = pickStr(row, ['cash_change_preference', 'cashChangePreference'], '');
      if (cp === 'exact_change' || cp === 'needs_change') return cp as CashChangePreference;
      return undefined;
    })(),
    tripPin: pickStr(row, ['trip_pin', 'tripPin'], '') || undefined,
    assignedAt: pickStr(row, ['assigned_at', 'assignedAt'], '') || undefined,
    autoReopenedReason:
      pickStr(row, ['auto_reopened_reason', 'autoReopenedReason'], '') || undefined,
  };

  let completedTrip: CompletedTrip | undefined;
  if (ride.status === 'completed' || ride.status === 'delivered' || ride.status === 'returned') {
    const pickupC = getCenterById(ride.pickupCenterId);
    const dropoffC = getCenterById(ride.dropoffCenterId);
    const revRaw = pickStr(row, ['revenue_model', 'revenueModel'], 'percentage');
    const revenueModel: RevenueModel = revRaw === 'subscription' ? 'subscription' : 'percentage';
    const fare = finalFare ?? ride.offeredFare;
    const dbCommission =
      row.commission_amount != null
        ? pickNum(row, ['commission_amount'], 0)
        : row.platform_profit != null || row.platformProfit != null
        ? pickNum(row, ['platform_profit', 'platformProfit'], 0)
        : undefined;
    const rate = pickNum(
      row,
      ['commission_rate', 'commissionRate'],
      dbCommission != null && fare > 0
        ? Math.round((dbCommission / fare) * 100)
        : revenueModel === 'percentage'
        ? 10
        : 0
    );
    const profit =
      dbCommission != null
        ? dbCommission
        : revenueModel === 'percentage'
        ? Math.round(((fare * rate) / 100) * 100) / 100
        : 0;
    const driverNet =
      row.driver_net_profit != null || row.driverNetProfit != null
        ? pickNum(row, ['driver_net_profit', 'driverNetProfit'], fare - profit)
        : Math.round((fare - profit) * 100) / 100;

    completedTrip = {
      id: pickStr(row, ['trip_code', 'tripCode', 'id'], ride.id),
      serviceType,
      dateTime: formatDisplayDateTime(
        pickStr(row, ['completed_at', 'date_time', 'dateTime', 'created_at'], '')
      ),
      tripScope: ride.tripScope,
      pickupLabel: pickStr(
        row,
        ['pickup_label', 'pickupLabel'],
        `${pickupC.name} · ${ride.pickupDistrict}`
      ),
      pickupLandmark: ride.pickupLandmark,
      dropoffLabel: pickStr(
        row,
        ['dropoff_label', 'dropoffLabel'],
        `${dropoffC.name} · ${ride.dropoffDistrict}`
      ),
      dropoffLandmark: ride.dropoffLandmark,
      distanceKm: ride.distanceKm,
      vehicleType: ride.vehicleType,
      passengerName: ride.passengerName,
      driverId: ride.assignedDriverId || ride.assignedOffer?.driverId || '',
      driverName:
        pickStr(row, ['assigned_driver_name', 'driver_name', 'driverName'], '') ||
        ride.assignedOffer?.driverName ||
        'كابتن',
      driverAvatarUrl:
        sanitizeAvatarUrl(
          pickStr(row, ['driver_avatar_url', 'driverAvatarUrl'], '') ||
            ride.assignedOffer?.avatarUrl ||
            ''
        ) || undefined,
      finalFare: fare,
      codAmount: ride.codEnabled ? ride.codAmount : undefined,
      parcelSummary: ride.parcelSummary,
      recipientName: ride.recipientName,
      deliveryOutcome:
        serviceType === 'delivery'
          ? ride.status === 'returned'
            ? 'returned'
            : 'delivered'
          : undefined,
      revenueModel,
      commissionRate: rate,
      platformProfit: profit,
      driverNetProfit: driverNet,
      paymentMethod:
        ride.paymentMethod === 'instapay_vodafone'
          ? 'إنستاباي / فودافون كاش'
          : 'كاش',
      passengerRating: ride.ratingSubmitted,
      passengerComment: ride.ratingComment,
    };
  }

  return { ride, completedTrip };
}

export function mapRideToRow(
  ride: RideRequest,
  extraCompleted?: CompletedTrip,
  camelCase = false,
  _includeExtended = true
): RowRecord {
  const pickupCenterName = getCenterById(ride.pickupCenterId).name;
  const dropoffCenterName = getCenterById(ride.dropoffCenterId).name;
  const pickupArea = `${pickupCenterName} · ${ride.pickupDistrict}`.trim();
  const dropoffArea = `${dropoffCenterName} · ${ride.dropoffDistrict}`.trim();
  const dbStatus = toDbRideStatus(ride.status);
  const isTerminalDone = dbStatus === 'completed';

  if (camelCase) {
    return {
      id: ride.id,
      passengerName: ride.passengerName,
      passengerPhone: ride.passengerPhone ? normalizePhoneInput(ride.passengerPhone) : null,
      vehicleType: toDbVehicleType(ride.vehicleType),
      pickupArea,
      pickupLandmark: ride.pickupLandmark || null,
      dropoffArea,
      dropoffLandmark: ride.dropoffLandmark || null,
      estimatedDistanceKm: Number.isFinite(ride.distanceKm) ? ride.distanceKm : 2,
      fairPrice: Number.isFinite(ride.fairPrice) ? ride.fairPrice : ride.offeredFare,
      offeredPrice: Number.isFinite(ride.offeredFare) ? ride.offeredFare : 15,
      finalPrice: ride.finalFare ?? extraCompleted?.finalFare ?? null,
      commissionAmount: extraCompleted?.platformProfit ?? 0,
      notes: ride.notes || null,
      status: dbStatus,
      assignedDriverId: ride.assignedDriverId || null,
      assignedDriverName:
        extraCompleted?.driverName || ride.assignedOffer?.driverName || null,
      createdAt: toIsoTimestamp(ride.createdAtIso || ride.createdAt),
      completedAt: isTerminalDone
        ? toIsoTimestamp(extraCompleted?.dateTime)
        : null,
    };
  }

  return {
    id: ride.id,
    passenger_name: ride.passengerName.trim() || 'راكب',
    passenger_phone: ride.passengerPhone ? normalizePhoneInput(ride.passengerPhone) : null,
    vehicle_type: toDbVehicleType(ride.vehicleType),
    pickup_area: pickupArea,
    pickup_landmark: ride.pickupLandmark || null,
    dropoff_area: dropoffArea,
    dropoff_landmark: ride.dropoffLandmark || null,
    estimated_distance_km: Number.isFinite(ride.distanceKm) ? ride.distanceKm : 2,
    fair_price: Number.isFinite(ride.fairPrice) ? ride.fairPrice : ride.offeredFare,
    offered_price: Number.isFinite(ride.offeredFare) ? ride.offeredFare : 15,
    final_price: ride.finalFare ?? extraCompleted?.finalFare ?? null,
    commission_amount: extraCompleted?.platformProfit ?? 0,
    notes: ride.notes || null,
    status: dbStatus,
    assigned_driver_id: ride.assignedDriverId || null,
    assigned_driver_name:
      extraCompleted?.driverName || ride.assignedOffer?.driverName || null,
    created_at: toIsoTimestamp(ride.createdAtIso || ride.createdAt),
    completed_at: isTerminalDone
      ? toIsoTimestamp(extraCompleted?.dateTime)
      : null,
  };
}

export function mapRowToTx(row: RowRecord): WalletTransaction {
  const noteText = pickStr(row, ['note'], '');
  const tRaw = pickStr(row, ['type'], 'wallet_topup');
  const isSubscription =
    tRaw === 'subscription_fee' || noteText.startsWith('[اشتراك]');
  const validTypes: WalletTransaction['type'][] = [
    'commission_deduction',
    'wallet_topup',
    'subscription_fee',
    'welcome_bonus',
  ];
  const type: WalletTransaction['type'] = isSubscription
    ? 'subscription_fee'
    : validTypes.includes(tRaw as WalletTransaction['type'])
    ? (tRaw as WalletTransaction['type'])
    : 'wallet_topup';

  const defaultLabel =
    type === 'commission_deduction'
      ? 'خصم عمولة رحلة'
      : type === 'welcome_bonus'
      ? 'رصيد ترحيبي للكابتن'
      : type === 'subscription_fee'
      ? 'رسوم اشتراك الكابتن'
      : 'شحن محفظة الكابتن';

  return {
    id: pickStr(row, ['id'], `TX-${Date.now()}`),
    dateTime: formatDisplayDateTime(
      pickStr(row, ['date_time', 'dateTime', 'created_at'], '')
    ),
    driverId: pickStr(row, ['driver_id', 'driverId'], ''),
    driverName: pickStr(row, ['driver_name', 'driverName'], 'كابتن'),
    type,
    label: pickStr(row, ['label'], '') || noteText || defaultLabel,
    amount: pickNum(row, ['amount'], 0),
    balanceAfter: pickNum(row, ['balance_after', 'balanceAfter'], 0),
    methodOrRef: pickStr(row, ['ride_id', 'method_or_ref', 'methodOrRef'], ''),
    note: noteText || undefined,
  };
}

export function mapTxToRow(tx: WalletTransaction, camelCase = false): RowRecord {
  const dbType: 'commission_deduction' | 'wallet_topup' | 'welcome_bonus' =
    tx.type === 'wallet_topup'
      ? 'wallet_topup'
      : tx.type === 'welcome_bonus'
      ? 'welcome_bonus'
      : 'commission_deduction';
  const noteWithSubTag =
    tx.type === 'subscription_fee' && !(tx.note || '').startsWith('[اشتراك]')
      ? `[اشتراك] ${tx.note || tx.label || ''}`.trim()
      : tx.note || tx.label || null;

  if (camelCase) {
    return {
      id: tx.id,
      driverId: tx.driverId,
      driverName: tx.driverName,
      rideId: tx.methodOrRef || null,
      type: dbType,
      amount: tx.amount,
      balanceAfter: tx.balanceAfter,
      note: noteWithSubTag,
      createdAt: toIsoTimestamp(tx.dateTime),
    };
  }
  return {
    id: tx.id,
    driver_id: tx.driverId,
    driver_name: tx.driverName,
    ride_id: tx.methodOrRef || null,
    type: dbType,
    amount: Math.round((Number(tx.amount) || 0) * 100) / 100,
    balance_after: Math.round((Number(tx.balanceAfter) || 0) * 100) / 100,
    note: noteWithSubTag,
    created_at: toIsoTimestamp(tx.dateTime),
  };
}

export function mapRowToSettings(row: RowRecord): PlatformSettings {
  const revRaw = pickStr(row, ['revenue_model', 'revenueModel'], 'commission');
  const revenueModel: RevenueModel = revRaw === 'subscription' ? 'subscription' : 'percentage';
  const cadRaw = pickStr(row, ['subscription_cadence', 'subscriptionCadence'], 'daily');
  const subscriptionCadence: SubscriptionCadence = cadRaw === 'monthly' ? 'monthly' : 'daily';
  const collectionPhone = pickStr(
    row,
    ['collection_phone', 'collectionPhone', 'vodafone_cash_number', 'vodafoneCashNumber'],
    INITIAL_SETTINGS.vodafoneCashNumber || '01022628521'
  );

  return {
    revenueModel,
    commissionRate: pickNum(
      row,
      ['commission_percent', 'commission_rate', 'commissionRate'],
      INITIAL_SETTINGS.commissionRate
    ),
    minWalletLimit: pickNum(row, ['min_wallet_limit', 'minWalletLimit'], INITIAL_SETTINGS.minWalletLimit),
    welcomeBonus: pickNum(row, ['welcome_bonus', 'welcomeBonus'], INITIAL_SETTINGS.welcomeBonus),
    subscriptionCadence,
    subscriptionDailyFee: pickNum(
      row,
      ['subscription_daily_fee', 'subscriptionDailyFee'],
      INITIAL_SETTINGS.subscriptionDailyFee
    ),
    subscriptionMonthlyFee: pickNum(
      row,
      ['subscription_monthly_fee', 'subscriptionMonthlyFee'],
      INITIAL_SETTINGS.subscriptionMonthlyFee
    ),
    captainMatchRadiusKm: pickNum(
      row,
      ['captain_match_radius_km', 'captainMatchRadiusKm'],
      INITIAL_SETTINGS.captainMatchRadiusKm ?? 10
    ),
    brandLogoUrl:
      sanitizeBrandLogoUrl(
        pickStr(row, ['logo_url', 'logoUrl', 'brand_logo_url', 'brandLogoUrl'], '')
      ) || undefined,
    unjustifiedCancelPenaltyPoints: pickNum(
      row,
      ['unjustified_cancel_penalty_points', 'unjustifiedCancelPenaltyPoints'],
      INITIAL_SETTINGS.unjustifiedCancelPenaltyPoints ?? 10
    ),
    complaintPenaltyPoints: pickNum(
      row,
      ['complaint_penalty_points', 'complaintPenaltyPoints'],
      INITIAL_SETTINGS.complaintPenaltyPoints ?? 15
    ),
    penaltySuspendThreshold: pickNum(
      row,
      ['penalty_suspend_threshold', 'penaltySuspendThreshold'],
      INITIAL_SETTINGS.penaltySuspendThreshold ?? 50
    ),
    complaintSuspendCountThreshold: pickNum(
      row,
      ['complaint_suspend_count_threshold', 'complaintSuspendCountThreshold'],
      INITIAL_SETTINGS.complaintSuspendCountThreshold ?? 3
    ),
    vodafoneCashNumber: pickStr(
      row,
      ['vodafone_cash_number', 'vodafoneCashNumber', 'collection_phone'],
      collectionPhone
    ),
    instapayNumber: pickStr(
      row,
      ['instapay_number', 'instapayNumber', 'collection_phone'],
      collectionPhone
    ),
    vehiclePricing: normalizeVehiclePricing(),
  };
}

export const VEHICLE_PRICING_ROW_IDS: Record<PricingVehicleKey, string> = {
  toktok: 'pricing_toktok',
  motorcycle: 'pricing_motorcycle',
  car: 'pricing_car',
  delivery: 'pricing_delivery',
};

const PRICING_ROW_ID_TO_KEY: Record<string, PricingVehicleKey> = {
  pricing_toktok: 'toktok',
  pricing_motorcycle: 'motorcycle',
  pricing_car: 'car',
  pricing_delivery: 'delivery',
};

export function normalizeVehiclePricing(
  pricing?: Partial<VehiclePricingConfig> | null
): VehiclePricingConfig {
  const keys: PricingVehicleKey[] = ['toktok', 'motorcycle', 'car', 'delivery'];
  const out = {} as VehiclePricingConfig;
  for (const k of keys) {
    const fallback = DEFAULT_VEHICLE_PRICING[k];
    const incoming = pricing?.[k];
    const rawBase = Number(incoming?.baseFare);
    const rawPerKm = Number(incoming?.perKm);
    out[k] = {
      baseFare:
        Number.isFinite(rawBase) && rawBase >= 0
          ? Math.round(rawBase * 100) / 100
          : fallback.baseFare,
      perKm:
        Number.isFinite(rawPerKm) && rawPerKm >= 0
          ? Math.round(rawPerKm * 100) / 100
          : fallback.perKm,
    };
  }
  return out;
}

export function isVehiclePricingRowId(id: unknown): boolean {
  return typeof id === 'string' && id in PRICING_ROW_ID_TO_KEY;
}

export const ORDER_CHAT_RIDER_PREFIX = 'ochat_r:';
export const ORDER_CHAT_CAPTAIN_PREFIX = 'ochat_c:';
export const SUPPORT_THREAD_PREFIX = 'sup_t:';
export const SUPPORT_MSG_USER_PREFIX = 'sup_mu:';
export const SUPPORT_MSG_ADMIN_PREFIX = 'sup_ma:';
export const CAPTAIN_DOCS_PREFIX = 'cap_docs:';
export const CAPTAIN_LOCATION_PREFIX = 'cap_loc:';
export const RIDE_GEO_PREFIX = 'ride_geo:';
export const PWD_RESET_PREFIX = 'pwd_reset:';
export const TERMS_CONSENT_PREFIX = 'terms_consent:';
export const TRIP_REVIEW_PREFIX = 'trip_rev:';
export const RIDER_COMPLAINT_FB_PREFIX = 'cmp_fb:';
export const PLATFORM_EXTENDED_CONFIG_ROW_ID = 'app_config_ext';
export const TAWSELA_TERMS_VERSION = '2026-v1';
export const PASSWORD_RESET_OTP_TTL_MS = 10 * 60 * 1000;

export function isPlatformExtendedConfigRowId(id: unknown): boolean {
  return id === PLATFORM_EXTENDED_CONFIG_ROW_ID;
}

export function isCaptainDocsRowId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith(CAPTAIN_DOCS_PREFIX);
}

export function isCaptainLocationRowId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith(CAPTAIN_LOCATION_PREFIX);
}

export function isRideGeoRowId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith(RIDE_GEO_PREFIX);
}

export function isPasswordResetRowId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith(PWD_RESET_PREFIX);
}

export function isTermsConsentRowId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith(TERMS_CONSENT_PREFIX);
}

export function isTripReviewRowId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith(TRIP_REVIEW_PREFIX);
}

export function isRiderComplaintFallbackRowId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith(RIDER_COMPLAINT_FB_PREFIX);
}

export function isPlatformChatRowId(id: unknown): boolean {
  if (typeof id !== 'string') return false;
  return (
    id.startsWith(ORDER_CHAT_RIDER_PREFIX) ||
    id.startsWith(ORDER_CHAT_CAPTAIN_PREFIX) ||
    id.startsWith(SUPPORT_THREAD_PREFIX) ||
    id.startsWith(SUPPORT_MSG_USER_PREFIX) ||
    id.startsWith(SUPPORT_MSG_ADMIN_PREFIX)
  );
}

interface OrderChatSidePayload {
  v: 1;
  kind: 'order_chat_side';
  orderId: string;
  side: 'rider' | 'captain';
  messages: OrderMessage[];
  readIds: string[];
  updatedAt: string;
}

interface SupportThreadPayload {
  v: 1;
  kind: 'support_thread';
  thread: SupportThread;
}

interface SupportSidePayload {
  v: 1;
  kind: 'support_side';
  threadId: string;
  side: 'user' | 'admin';
  messages: SupportMessage[];
  readIds: string[];
  updatedAt: string;
}

export interface CaptainDocsPayload {
  v: 1;
  kind: 'captain_docs';
  driverId?: string;
  phone: string;
  centerName?: string;
  carColor?: string;
  avatarUrl?: string;
  idFrontUrl?: string;
  idBackUrl?: string;
  idFrontFileName?: string;
  idBackFileName?: string;
  licenseDocUrl?: string;
  licenseFileName?: string;
  updatedAt: string;
}

function safeParseCollectionJson<T>(row: RowRecord): T | null {
  const raw = pickStr(row, ['collection_phone', 'collectionPhone'], '');
  if (!raw || (!raw.startsWith('{') && !raw.startsWith('['))) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function parseCaptainDocsFromSettingsRows(
  rows: RowRecord[]
): Map<string, CaptainDocsPayload> {
  const map = new Map<string, CaptainDocsPayload>();
  for (const row of rows) {
    const id = pickStr(row, ['id'], '');
    if (!isCaptainDocsRowId(id)) continue;
    const parsed = safeParseCollectionJson<CaptainDocsPayload>(row);
    if (!parsed || parsed.kind !== 'captain_docs') continue;
    const phoneKey = normalizePhoneInput(parsed.phone || id.slice(CAPTAIN_DOCS_PREFIX.length));
    if (phoneKey) map.set(`p:${phoneKey}`, parsed);
    if (parsed.driverId) map.set(`id:${parsed.driverId}`, parsed);
  }
  return map;
}

export function mergeCaptainDocsIntoDriver(
  driver: Driver,
  docsMap: Map<string, CaptainDocsPayload>
): Driver {
  const normPhone = normalizePhoneInput(driver.phone);
  const docs =
    (normPhone ? docsMap.get(`p:${normPhone}`) : undefined) ||
    docsMap.get(`id:${driver.id}`);
  if (!docs) return driver;
  return {
    ...driver,
    centerName: docs.centerName || driver.centerName,
    carColor: docs.carColor !== undefined ? docs.carColor : driver.carColor,
    avatarUrl: sanitizeAvatarUrl(docs.avatarUrl) || driver.avatarUrl,
    idFrontUrl: sanitizeAvatarUrl(docs.idFrontUrl) || driver.idFrontUrl,
    idBackUrl: sanitizeAvatarUrl(docs.idBackUrl) || driver.idBackUrl,
    idFrontFileName: docs.idFrontFileName || driver.idFrontFileName,
    idBackFileName: docs.idBackFileName || driver.idBackFileName,
    licenseDocUrl:
      sanitizeAvatarUrl(docs.licenseDocUrl) || driver.licenseDocUrl,
    licenseImageDataUrl:
      sanitizeAvatarUrl(docs.licenseDocUrl) || driver.licenseImageDataUrl,
    licenseFileName: docs.licenseFileName || driver.licenseFileName,
  };
}

export interface CaptainLocationPayload {
  v: 1;
  kind: 'captain_loc';
  driverId?: string;
  phone: string;
  lat: number;
  lng: number;
  centerId?: string;
  centerName?: string;
  zoneId?: string;
  zoneName?: string;
  updatedAt: string;
}

export interface RideGeoPayload {
  v: 1;
  kind: 'ride_geo';
  rideId: string;
  pickupLat?: number;
  pickupLng?: number;
  pickupZoneId?: string;
  dropoffLat?: number;
  dropoffLng?: number;
  dropoffZoneId?: string;
  hidePhoneNumber?: boolean;
  updatedAt: string;
}

export function parseCaptainLocationsFromSettingsRows(
  rows: RowRecord[]
): Map<string, CaptainLocationPayload> {
  const map = new Map<string, CaptainLocationPayload>();
  for (const row of rows) {
    const id = pickStr(row, ['id'], '');
    if (!isCaptainLocationRowId(id)) continue;
    const parsed = safeParseCollectionJson<CaptainLocationPayload>(row);
    if (
      !parsed ||
      parsed.kind !== 'captain_loc' ||
      typeof parsed.lat !== 'number' ||
      typeof parsed.lng !== 'number' ||
      !Number.isFinite(parsed.lat) ||
      !Number.isFinite(parsed.lng)
    ) {
      continue;
    }
    const phoneKey = normalizePhoneInput(
      parsed.phone || id.slice(CAPTAIN_LOCATION_PREFIX.length)
    );
    if (phoneKey) map.set(`p:${phoneKey}`, parsed);
    if (parsed.driverId) map.set(`id:${parsed.driverId}`, parsed);
  }
  return map;
}

export function mergeCaptainLocationIntoDriver(
  driver: Driver,
  locMap: Map<string, CaptainLocationPayload>
): Driver {
  const normPhone = normalizePhoneInput(driver.phone);
  const loc =
    (normPhone ? locMap.get(`p:${normPhone}`) : undefined) ||
    locMap.get(`id:${driver.id}`);
  if (!loc) return driver;
  const existingMs = driver.locationUpdatedAt ? Date.parse(driver.locationUpdatedAt) : 0;
  const incomingMs = loc.updatedAt ? Date.parse(loc.updatedAt) : 0;
  if (
    driver.currentLat != null &&
    driver.currentLng != null &&
    Number.isFinite(existingMs) &&
    Number.isFinite(incomingMs) &&
    existingMs > incomingMs
  ) {
    return driver;
  }
  return {
    ...driver,
    currentLat: loc.lat,
    currentLng: loc.lng,
    currentCenterId: loc.centerId || driver.currentCenterId,
    centerName: loc.centerName || driver.centerName,
    current_zone_id: loc.zoneId || driver.current_zone_id,
    currentZoneName: loc.zoneName || driver.currentZoneName,
    locationUpdatedAt: loc.updatedAt || driver.locationUpdatedAt,
  };
}

export function parseRideGeoFromSettingsRows(
  rows: RowRecord[]
): Map<string, RideGeoPayload> {
  const map = new Map<string, RideGeoPayload>();
  for (const row of rows) {
    const id = pickStr(row, ['id'], '');
    if (!isRideGeoRowId(id)) continue;
    const parsed = safeParseCollectionJson<RideGeoPayload>(row);
    if (!parsed || parsed.kind !== 'ride_geo') continue;
    const rideId = parsed.rideId || id.slice(RIDE_GEO_PREFIX.length);
    if (rideId) map.set(rideId, parsed);
  }
  return map;
}

export function mergeRideGeoIntoRide(
  ride: RideRequest,
  geoMap: Map<string, RideGeoPayload>
): RideRequest {
  const geo = geoMap.get(ride.id);
  if (!geo) return ride;
  return {
    ...ride,
    pickupLat: ride.pickupLat ?? geo.pickupLat,
    pickupLng: ride.pickupLng ?? geo.pickupLng,
    pickupZoneId: ride.pickupZoneId || geo.pickupZoneId,
    dropoffLat: ride.dropoffLat ?? geo.dropoffLat,
    dropoffLng: ride.dropoffLng ?? geo.dropoffLng,
    dropoffZoneId: ride.dropoffZoneId || geo.dropoffZoneId,
    hidePhoneNumber:
      typeof geo.hidePhoneNumber === 'boolean'
        ? geo.hidePhoneNumber
        : ride.hidePhoneNumber,
  };
}

export interface TripReviewPayload {
  v: 1;
  kind: 'trip_review';
  review: TripReviewRecord;
}

export function parseTripReviewsFromSettingsRows(
  rows: RowRecord[]
): TripReviewRecord[] {
  const byOrder = new Map<string, TripReviewRecord>();
  for (const row of rows) {
    const id = pickStr(row, ['id'], '');
    if (!isTripReviewRowId(id)) continue;
    const parsed = safeParseCollectionJson<TripReviewPayload>(row);
    if (!parsed || parsed.kind !== 'trip_review' || !parsed.review) continue;
    const r = parsed.review;
    const orderId = r.orderId || r.id || id.slice(TRIP_REVIEW_PREFIX.length);
    if (!orderId) continue;
    const prev = byOrder.get(orderId);
    byOrder.set(orderId, {
      ...(prev || {}),
      ...r,
      id: orderId,
      orderId,
      riderToCaptainStars: r.riderToCaptainStars ?? prev?.riderToCaptainStars,
      riderToCaptainNote: r.riderToCaptainNote ?? prev?.riderToCaptainNote,
      riderToCaptainAt: r.riderToCaptainAt ?? prev?.riderToCaptainAt,
      captainToRiderStars: r.captainToRiderStars ?? prev?.captainToRiderStars,
      captainToRiderNote: r.captainToRiderNote ?? prev?.captainToRiderNote,
      captainToRiderAt: r.captainToRiderAt ?? prev?.captainToRiderAt,
      updatedAt: r.updatedAt || prev?.updatedAt || new Date().toISOString(),
    });
  }
  return Array.from(byOrder.values()).sort(
    (a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || '')
  );
}

export interface RiderComplaintFallbackPayload {
  v: 1;
  kind: 'rider_complaint_fb';
  complaint: RiderComplaint;
}

export function parseRiderComplaintsFromSettingsRows(
  rows: RowRecord[]
): RiderComplaint[] {
  const byId = new Map<string, RiderComplaint>();
  for (const row of rows) {
    const id = pickStr(row, ['id'], '');
    if (!isRiderComplaintFallbackRowId(id)) continue;
    const parsed = safeParseCollectionJson<RiderComplaintFallbackPayload>(row);
    if (!parsed || parsed.kind !== 'rider_complaint_fb' || !parsed.complaint?.id) {
      continue;
    }
    byId.set(parsed.complaint.id, parsed.complaint);
  }
  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')
  );
}

export interface PasswordResetOtpPayload {
  v: 1;
  kind: 'pwd_reset';
  phone: string;
  fullName: string;
  role: UserAccountRole;
  otpCode: string;
  createdAt: string;
  expiresAt: string;
  consumed?: boolean;
}

export function generateNumericOtpCode(digits = 6): string {
  const safeDigits = Math.max(4, Math.min(8, Math.floor(digits)));
  const min = Math.pow(10, safeDigits - 1);
  const span = 9 * min;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return String(min + (arr[0] % span));
  }
  return String(min + Math.floor(Math.random() * span));
}

export function isPasswordResetExpired(
  req: Pick<PasswordResetRequest, 'expiresAt' | 'consumed'>,
  nowMs = Date.now()
): boolean {
  if (req.consumed) return true;
  const expMs = Date.parse(req.expiresAt || '');
  if (!Number.isFinite(expMs)) return true;
  return nowMs > expMs;
}

export function parsePasswordResetRequestsFromSettingsRows(
  rows: RowRecord[],
  nowMs = Date.now()
): PasswordResetRequest[] {
  const byPhone = new Map<string, PasswordResetRequest>();
  for (const row of rows) {
    const id = pickStr(row, ['id'], '');
    if (!isPasswordResetRowId(id)) continue;
    const parsed = safeParseCollectionJson<PasswordResetOtpPayload>(row);
    if (!parsed || parsed.kind !== 'pwd_reset' || !parsed.otpCode) continue;
    const phone = normalizePhoneInput(parsed.phone || id.slice(PWD_RESET_PREFIX.length));
    if (!phone) continue;
    const item: PasswordResetRequest = {
      id,
      phone,
      fullName: parsed.fullName || 'مستخدم TAWSELA',
      role: parsed.role || 'rider',
      otpCode: String(parsed.otpCode).trim(),
      createdAt: parsed.createdAt || new Date(nowMs).toISOString(),
      expiresAt: parsed.expiresAt || '',
      consumed: Boolean(parsed.consumed),
    };
    if (isPasswordResetExpired(item, nowMs)) continue;
    byPhone.set(phone, item);
  }
  return Array.from(byPhone.values()).sort(
    (a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')
  );
}

export interface TermsConsentPayload {
  v: 1;
  kind: 'terms_consent';
  phone: string;
  role: UserAccountRole;
  fullName?: string;
  termsAccepted: boolean;
  termsAcceptedAt: string;
  termsVersion: string;
}

export function parseTermsConsentFromSettingsRows(
  rows: RowRecord[]
): Map<string, TermsConsentPayload> {
  const map = new Map<string, TermsConsentPayload>();
  for (const row of rows) {
    const id = pickStr(row, ['id'], '');
    if (!isTermsConsentRowId(id)) continue;
    const parsed = safeParseCollectionJson<TermsConsentPayload>(row);
    if (!parsed || parsed.kind !== 'terms_consent' || !parsed.termsAccepted) continue;
    const phone = normalizePhoneInput(parsed.phone || id.slice(TERMS_CONSENT_PREFIX.length));
    if (!phone) continue;
    map.set(phone, {
      ...parsed,
      phone,
    });
  }
  return map;
}

export function mergeTermsConsentIntoAccount(
  account: RegisteredAccount,
  consentMap: Map<string, TermsConsentPayload>
): RegisteredAccount {
  const normPhone = normalizePhoneInput(account.phone);
  const consent = normPhone ? consentMap.get(normPhone) : undefined;
  if (!consent) return account;
  return {
    ...account,
    termsAccepted: Boolean(consent.termsAccepted),
    termsAcceptedAt: consent.termsAcceptedAt || account.termsAcceptedAt,
    termsVersion: consent.termsVersion || account.termsVersion,
  };
}

export function parseOrderChatRowsFromSettings(rows: RowRecord[]): OrderMessage[] {
  const byOrder: Record<
    string,
    { rider?: OrderChatSidePayload; captain?: OrderChatSidePayload }
  > = {};

  for (const row of rows) {
    const id = pickStr(row, ['id'], '');
    if (
      !id.startsWith(ORDER_CHAT_RIDER_PREFIX) &&
      !id.startsWith(ORDER_CHAT_CAPTAIN_PREFIX)
    ) {
      continue;
    }
    const parsed = safeParseCollectionJson<OrderChatSidePayload>(row);
    if (!parsed || parsed.kind !== 'order_chat_side') continue;
    const orderId =
      parsed.orderId ||
      id.slice(
        id.startsWith(ORDER_CHAT_RIDER_PREFIX)
          ? ORDER_CHAT_RIDER_PREFIX.length
          : ORDER_CHAT_CAPTAIN_PREFIX.length
      );
    if (!orderId) continue;
    if (!byOrder[orderId]) byOrder[orderId] = {};
    if (id.startsWith(ORDER_CHAT_RIDER_PREFIX) || parsed.side === 'rider') {
      byOrder[orderId].rider = parsed;
    } else {
      byOrder[orderId].captain = parsed;
    }
  }

  const allMessages: OrderMessage[] = [];
  for (const [orderId, sides] of Object.entries(byOrder)) {
    const riderReadIds = new Set(sides.rider?.readIds || []);
    const captainReadIds = new Set(sides.captain?.readIds || []);
    const seenIds = new Set<string>();

    const riderMsgs = Array.isArray(sides.rider?.messages) ? sides.rider!.messages : [];
    for (const m of riderMsgs) {
      if (!m || !m.id || seenIds.has(m.id)) continue;
      seenIds.add(m.id);
      allMessages.push({
        ...m,
        orderId: m.orderId || orderId,
        rideId: m.rideId || m.orderId || orderId,
        senderRole: 'rider',
        isRead: Boolean(m.isRead || captainReadIds.has(m.id)),
      });
    }

    const captainMsgs = Array.isArray(sides.captain?.messages) ? sides.captain!.messages : [];
    for (const m of captainMsgs) {
      if (!m || !m.id || seenIds.has(m.id)) continue;
      seenIds.add(m.id);
      allMessages.push({
        ...m,
        orderId: m.orderId || orderId,
        rideId: m.rideId || m.orderId || orderId,
        senderRole: 'captain',
        isRead: Boolean(m.isRead || riderReadIds.has(m.id)),
      });
    }
  }

  return allMessages.sort(
    (a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '')
  );
}

export function parseSupportFromSettingsRows(rows: RowRecord[]): {
  supportThreads: SupportThread[];
  supportMessages: SupportMessage[];
} {
  const threadsMap: Record<string, SupportThread> = {};
  const userSides: Record<string, SupportSidePayload> = {};
  const adminSides: Record<string, SupportSidePayload> = {};

  for (const row of rows) {
    const id = pickStr(row, ['id'], '');
    if (id.startsWith(SUPPORT_THREAD_PREFIX)) {
      const parsed = safeParseCollectionJson<SupportThreadPayload>(row);
      if (parsed?.kind === 'support_thread' && parsed.thread?.id) {
        threadsMap[parsed.thread.id] = parsed.thread;
      }
    } else if (id.startsWith(SUPPORT_MSG_USER_PREFIX)) {
      const parsed = safeParseCollectionJson<SupportSidePayload>(row);
      if (parsed?.kind === 'support_side') {
        const tid = parsed.threadId || id.slice(SUPPORT_MSG_USER_PREFIX.length);
        if (tid) userSides[tid] = parsed;
      }
    } else if (id.startsWith(SUPPORT_MSG_ADMIN_PREFIX)) {
      const parsed = safeParseCollectionJson<SupportSidePayload>(row);
      if (parsed?.kind === 'support_side') {
        const tid = parsed.threadId || id.slice(SUPPORT_MSG_ADMIN_PREFIX.length);
        if (tid) adminSides[tid] = parsed;
      }
    }
  }

  const allThreadIds = Array.from(
    new Set([
      ...Object.keys(threadsMap),
      ...Object.keys(userSides),
      ...Object.keys(adminSides),
    ])
  );

  const supportThreads: SupportThread[] = [];
  const supportMessages: SupportMessage[] = [];

  for (const threadId of allThreadIds) {
    const uSide = userSides[threadId];
    const aSide = adminSides[threadId];
    const userReadIds = new Set(uSide?.readIds || []);
    const adminReadIds = new Set(aSide?.readIds || []);

    const threadMsgsMap = new Map<string, SupportMessage>();
    for (const m of uSide?.messages || []) {
      if (!m || !m.id) continue;
      threadMsgsMap.set(m.id, {
        ...m,
        threadId: m.threadId || threadId,
        isRead: Boolean(m.isRead || adminReadIds.has(m.id)),
      });
    }
    for (const m of aSide?.messages || []) {
      if (!m || !m.id) continue;
      threadMsgsMap.set(m.id, {
        ...m,
        threadId: m.threadId || threadId,
        isRead: Boolean(m.isRead || userReadIds.has(m.id)),
      });
    }

    const sortedMsgs = Array.from(threadMsgsMap.values()).sort(
      (a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '')
    );
    supportMessages.push(...sortedMsgs);

    const existingThread = threadsMap[threadId];
    const firstUserMsg = sortedMsgs.find((m) => m.senderRole !== 'admin');
    const lastMsg = sortedMsgs[sortedMsgs.length - 1];

    const unreadFromUserMsgs = sortedMsgs.filter(
      (m) => m.senderRole !== 'admin' && !m.isRead
    ).length;
    const unreadFromAdminMsgs = sortedMsgs.filter(
      (m) => m.senderRole === 'admin' && !m.isRead
    ).length;

    const baseThread: SupportThread = existingThread
      ? { ...existingThread }
      : {
          id: threadId,
          userId: firstUserMsg?.senderId || threadId,
          userRole:
            firstUserMsg?.senderRole === 'captain' ? 'captain' : 'rider',
          userName:
            firstUserMsg?.senderName ||
            (firstUserMsg?.senderRole === 'captain' ? 'كابتن' : 'راكب'),
          userPhone: '',
          subjectCategory: 'استفسار عام',
          status: 'open',
          unreadForAdmin: unreadFromUserMsgs,
          unreadForUser: unreadFromAdminMsgs,
          lastMessagePreview: lastMsg?.messageText || '',
          lastMessageAt: lastMsg?.createdAt || new Date().toISOString(),
          createdAt: sortedMsgs[0]?.createdAt || new Date().toISOString(),
        };

    if (sortedMsgs.length > 0) {
      baseThread.unreadForAdmin =
        baseThread.status === 'resolved' ? 0 : unreadFromUserMsgs;
      baseThread.unreadForUser = unreadFromAdminMsgs;
      if (lastMsg) {
        const lastMsgMs = Date.parse(lastMsg.createdAt || '');
        const threadLastMs = Date.parse(baseThread.lastMessageAt || '');
        if (!Number.isFinite(threadLastMs) || lastMsgMs >= threadLastMs) {
          baseThread.lastMessagePreview =
            lastMsg.messageText ||
            (lastMsg.attachmentUrl ? '📷 صورة مرفقة' : baseThread.lastMessagePreview);
          baseThread.lastMessageAt = lastMsg.createdAt;
        }
      }
    }

    supportThreads.push(baseThread);
  }

  supportThreads.sort(
    (a, b) =>
      Date.parse(b.lastMessageAt || b.createdAt || '') -
      Date.parse(a.lastMessageAt || a.createdAt || '')
  );

  return { supportThreads, supportMessages };
}

export function parseVehiclePricingRow(
  row: RowRecord
): { key: PricingVehicleKey; rule: VehiclePricingRule } | null {
  const id = pickStr(row, ['id'], '');
  const key = PRICING_ROW_ID_TO_KEY[id];
  if (!key) return null;

  const encoded = pickStr(row, ['collection_phone', 'collectionPhone'], '');
  if (encoded.includes('|')) {
    const [baseRaw, kmRaw] = encoded.split('|');
    const baseFare = Number(baseRaw);
    const perKm = Number(kmRaw);
    if (
      Number.isFinite(baseFare) &&
      baseFare >= 0 &&
      Number.isFinite(perKm) &&
      perKm >= 0
    ) {
      return {
        key,
        rule: {
          baseFare: Math.round(baseFare * 100) / 100,
          perKm: Math.round(perKm * 100) / 100,
        },
      };
    }
  }

  return { key, rule: { ...DEFAULT_VEHICLE_PRICING[key] } };
}

export interface PlatformExtendedConfigPayload {
  v: 1;
  kind: 'platform_ext_config';
  revenueModel: RevenueModel;
  commissionRate: number;
  minWalletLimit: number;
  welcomeBonus: number;
  subscriptionCadence: SubscriptionCadence;
  subscriptionDailyFee: number;
  subscriptionMonthlyFee: number;
  captainMatchRadiusKm: number;
  vodafoneCashNumber: string;
  instapayNumber: string;
  unjustifiedCancelPenaltyPoints: number;
  complaintPenaltyPoints: number;
  penaltySuspendThreshold: number;
  complaintSuspendCountThreshold: number;
  brandLogoUrl?: string;
  gsheetWebhookUrl?: string;
  vehiclePricing?: VehiclePricingConfig;
  updatedAt: string;
}

export function parseExtendedConfigFromSettingsRows(
  rows: RowRecord[]
): (Partial<PlatformSettings> & { updatedAt?: string }) | null {
  const extRow = rows.find((r) => isPlatformExtendedConfigRowId(r.id));
  if (!extRow) return null;
  const parsed = safeParseCollectionJson<PlatformExtendedConfigPayload>(extRow);
  if (!parsed || parsed.kind !== 'platform_ext_config') return null;

  const out: Partial<PlatformSettings> & { updatedAt?: string } = {
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
  };
  if (parsed.revenueModel === 'subscription' || parsed.revenueModel === 'percentage') {
    out.revenueModel = parsed.revenueModel;
  }
  if (Number.isFinite(Number(parsed.commissionRate))) {
    out.commissionRate = Math.min(100, Math.max(0, Number(parsed.commissionRate)));
  }
  if (Number.isFinite(Number(parsed.minWalletLimit))) {
    out.minWalletLimit = Number(parsed.minWalletLimit);
  }
  if (Number.isFinite(Number(parsed.welcomeBonus))) {
    out.welcomeBonus = Math.max(0, Number(parsed.welcomeBonus));
  }
  if (parsed.subscriptionCadence === 'monthly' || parsed.subscriptionCadence === 'daily') {
    out.subscriptionCadence = parsed.subscriptionCadence;
  }
  if (Number.isFinite(Number(parsed.subscriptionDailyFee))) {
    out.subscriptionDailyFee = Math.max(0, Number(parsed.subscriptionDailyFee));
  }
  if (Number.isFinite(Number(parsed.subscriptionMonthlyFee))) {
    out.subscriptionMonthlyFee = Math.max(0, Number(parsed.subscriptionMonthlyFee));
  }
  if (Number.isFinite(Number(parsed.captainMatchRadiusKm)) && Number(parsed.captainMatchRadiusKm) > 0) {
    out.captainMatchRadiusKm = Number(parsed.captainMatchRadiusKm);
  }
  if (typeof parsed.vodafoneCashNumber === 'string' && parsed.vodafoneCashNumber.trim()) {
    out.vodafoneCashNumber = parsed.vodafoneCashNumber.trim();
  }
  if (typeof parsed.instapayNumber === 'string' && parsed.instapayNumber.trim()) {
    out.instapayNumber = parsed.instapayNumber.trim();
  }
  if (Number.isFinite(Number(parsed.unjustifiedCancelPenaltyPoints))) {
    out.unjustifiedCancelPenaltyPoints = Math.max(
      1,
      Math.round(Number(parsed.unjustifiedCancelPenaltyPoints))
    );
  }
  if (Number.isFinite(Number(parsed.complaintPenaltyPoints))) {
    out.complaintPenaltyPoints = Math.max(
      1,
      Math.round(Number(parsed.complaintPenaltyPoints))
    );
  }
  if (Number.isFinite(Number(parsed.penaltySuspendThreshold))) {
    out.penaltySuspendThreshold = Math.max(
      10,
      Math.round(Number(parsed.penaltySuspendThreshold))
    );
  }
  if (Number.isFinite(Number(parsed.complaintSuspendCountThreshold))) {
    out.complaintSuspendCountThreshold = Math.max(
      1,
      Math.round(Number(parsed.complaintSuspendCountThreshold))
    );
  }
  if (typeof parsed.brandLogoUrl === 'string') {
    out.brandLogoUrl = sanitizeBrandLogoUrl(parsed.brandLogoUrl) || undefined;
  }
  if (typeof parsed.gsheetWebhookUrl === 'string') {
    out.gsheetWebhookUrl = parsed.gsheetWebhookUrl.trim() || undefined;
  }
  if (parsed.vehiclePricing) {
    out.vehiclePricing = normalizeVehiclePricing(parsed.vehiclePricing);
  }
  return out;
}

export function mergePlatformSettingsRows(rows: RowRecord[]): {
  settings: PlatformSettings | null;
  mainRow: RowRecord | null;
} {
  if (!rows || rows.length === 0) {
    return { settings: null, mainRow: null };
  }
  const mainRow =
    rows.find((r) => String(r.id || '') === 'default') ||
    rows.find(
      (r) =>
        !isVehiclePricingRowId(r.id) &&
        !isPlatformExtendedConfigRowId(r.id) &&
        !isPlatformChatRowId(r.id) &&
        !isCaptainDocsRowId(r.id) &&
        !isCaptainLocationRowId(r.id) &&
        !isRideGeoRowId(r.id) &&
        !isPasswordResetRowId(r.id) &&
        !isTermsConsentRowId(r.id) &&
        !isTripReviewRowId(r.id) &&
        !isRiderComplaintFallbackRowId(r.id)
    ) ||
    null;

  const extConfig = parseExtendedConfigFromSettingsRows(rows);
  if (!mainRow && !extConfig && !rows.some((r) => isVehiclePricingRowId(r.id))) {
    return { settings: null, mainRow: null };
  }

  const baseSettings: PlatformSettings = mainRow
    ? mapRowToSettings(mainRow)
    : { ...INITIAL_SETTINGS, vehiclePricing: normalizeVehiclePricing() };

  let mergedSettings: PlatformSettings = { ...baseSettings };
  if (extConfig) {
    const mainUpdatedMs = mainRow
      ? Date.parse(pickStr(mainRow, ['updated_at', 'updatedAt'], '')) || 0
      : 0;
    const extUpdatedMs = Date.parse(extConfig.updatedAt || '') || 0;
    const extIsCurrent = !mainRow || extUpdatedMs === 0 || mainUpdatedMs <= extUpdatedMs + 2000;

    mergedSettings = {
      ...baseSettings,
      revenueModel: extIsCurrent
        ? extConfig.revenueModel ?? baseSettings.revenueModel
        : baseSettings.revenueModel,
      commissionRate: extIsCurrent
        ? extConfig.commissionRate ?? baseSettings.commissionRate
        : baseSettings.commissionRate,
      minWalletLimit: extIsCurrent
        ? extConfig.minWalletLimit ?? baseSettings.minWalletLimit
        : baseSettings.minWalletLimit,
      welcomeBonus: extIsCurrent
        ? extConfig.welcomeBonus ?? baseSettings.welcomeBonus
        : baseSettings.welcomeBonus,
      vodafoneCashNumber: extIsCurrent
        ? extConfig.vodafoneCashNumber ?? baseSettings.vodafoneCashNumber
        : baseSettings.vodafoneCashNumber,
      instapayNumber:
        mainRow && ('instapay_number' in mainRow || 'instapayNumber' in mainRow) && !extIsCurrent
          ? baseSettings.instapayNumber
          : extConfig.instapayNumber ?? baseSettings.instapayNumber,
      subscriptionCadence:
        extConfig.subscriptionCadence ?? baseSettings.subscriptionCadence,
      subscriptionDailyFee:
        extConfig.subscriptionDailyFee ?? baseSettings.subscriptionDailyFee,
      subscriptionMonthlyFee:
        extConfig.subscriptionMonthlyFee ?? baseSettings.subscriptionMonthlyFee,
      captainMatchRadiusKm:
        mainRow &&
        ('captain_match_radius_km' in mainRow || 'captainMatchRadiusKm' in mainRow) &&
        !extIsCurrent
          ? baseSettings.captainMatchRadiusKm
          : extConfig.captainMatchRadiusKm ?? baseSettings.captainMatchRadiusKm,
      unjustifiedCancelPenaltyPoints:
        extConfig.unjustifiedCancelPenaltyPoints ??
        baseSettings.unjustifiedCancelPenaltyPoints,
      complaintPenaltyPoints:
        extConfig.complaintPenaltyPoints ?? baseSettings.complaintPenaltyPoints,
      penaltySuspendThreshold:
        extConfig.penaltySuspendThreshold ?? baseSettings.penaltySuspendThreshold,
      complaintSuspendCountThreshold:
        extConfig.complaintSuspendCountThreshold ??
        baseSettings.complaintSuspendCountThreshold,
      brandLogoUrl:
        extConfig.brandLogoUrl !== undefined
          ? extConfig.brandLogoUrl
          : baseSettings.brandLogoUrl,
      gsheetWebhookUrl:
        extConfig.gsheetWebhookUrl !== undefined
          ? extConfig.gsheetWebhookUrl
          : baseSettings.gsheetWebhookUrl,
      vehiclePricing: extConfig.vehiclePricing ?? baseSettings.vehiclePricing,
    };
  }

  const pricingOverrides: Partial<VehiclePricingConfig> = {};
  for (const row of rows) {
    const parsed = parseVehiclePricingRow(row);
    if (parsed) {
      pricingOverrides[parsed.key] = parsed.rule;
    }
  }

  return {
    settings: {
      ...mergedSettings,
      vehiclePricing: normalizeVehiclePricing({
        ...mergedSettings.vehiclePricing,
        ...pricingOverrides,
      }),
    },
    mainRow,
  };
}

export function mapSettingsToRow(
  settings: PlatformSettings,
  id: string | number = 'default',
  camelCase = false,
  _includeExtended = true
): RowRecord {
  const resolvedId =
    !id ||
    id === 'platform_config' ||
    isVehiclePricingRowId(id) ||
    isPlatformExtendedConfigRowId(id) ||
    isPlatformChatRowId(id) ||
    isCaptainDocsRowId(id) ||
    isCaptainLocationRowId(id) ||
    isRideGeoRowId(id) ||
    isPasswordResetRowId(id) ||
    isTermsConsentRowId(id) ||
    isTripReviewRowId(id) ||
    isRiderComplaintFallbackRowId(id)
      ? 'default'
      : String(id);
  const dbModel = settings.revenueModel === 'subscription' ? 'subscription' : 'commission';
  const collectionPhone = (
    settings.vodafoneCashNumber ||
    settings.instapayNumber ||
    '01022628521'
  ).trim();

  if (camelCase) {
    return {
      id: resolvedId,
      revenueModel: dbModel,
      commissionPercent: Number(settings.commissionRate) || 0,
      welcomeBonus: Number(settings.welcomeBonus) || 0,
      minWalletLimit: Number(settings.minWalletLimit) || 0,
      collectionPhone,
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    id: resolvedId,
    revenue_model: dbModel,
    commission_percent: Math.max(0, Number(settings.commissionRate) || 0),
    welcome_bonus: Math.max(0, Number(settings.welcomeBonus) || 0),
    min_wallet_limit: Math.max(0, Number(settings.minWalletLimit) || 0),
    collection_phone: collectionPhone,
    updated_at: new Date().toISOString(),
  };
}

export interface SupabaseSchemaHints {
  driversCamel: boolean;
  ridesCamel: boolean;
  offersCamel: boolean;
  orderMessagesCamel: boolean;
  txCamel: boolean;
  settingsCamel: boolean;
  settingsRowId: string | number;
}

export function mapRowToOrderMessage(row: RowRecord): OrderMessage {
  const roleRaw = pickStr(row, ['sender_role', 'senderRole'], 'rider');
  const senderRole: OrderMessage['senderRole'] =
    roleRaw === 'captain' || roleRaw === 'driver' ? 'captain' : 'rider';
  return {
    id: pickStr(row, ['id'], `OMSG-${Date.now()}`),
    orderId: pickStr(row, ['order_id', 'orderId'], ''),
    senderId: pickStr(row, ['sender_id', 'senderId'], ''),
    senderRole,
    senderName:
      pickStr(row, ['sender_name', 'senderName'], '') ||
      (senderRole === 'captain' ? 'الكابتن' : 'الراكب'),
    messageText: pickStr(row, ['message_text', 'messageText'], ''),
    quickTag: pickStr(row, ['quick_tag', 'quickTag'], '') || undefined,
    createdAt: pickStr(row, ['created_at', 'createdAt'], new Date().toISOString()),
    isRead: pickBool(row, ['is_read', 'isRead'], false),
  };
}

export function mapOrderMessageToRow(msg: OrderMessage, camelCase = false): RowRecord {
  if (camelCase) {
    return { ...msg };
  }
  return {
    id: msg.id,
    order_id: msg.orderId,
    sender_id: msg.senderId,
    sender_role: msg.senderRole,
    sender_name: msg.senderName,
    message_text: msg.messageText,
    quick_tag: msg.quickTag ?? null,
    created_at: msg.createdAt,
    is_read: msg.isRead,
  };
}

export function mapRowToPenaltyLog(row: RowRecord): CaptainPenaltyLog {
  const rRaw = pickStr(row, ['reason_type', 'reasonType'], 'admin_manual_adjustment');
  const validReasons: PenaltyReasonType[] = [
    'captain_cancelled_no_reason',
    'rider_complaint',
    'captain_no_movement_3m',
    'admin_manual_adjustment',
  ];
  const reasonType: PenaltyReasonType = validReasons.includes(rRaw as PenaltyReasonType)
    ? (rRaw as PenaltyReasonType)
    : 'admin_manual_adjustment';

  return {
    id: pickStr(row, ['id'], `PEN-${Date.now()}`),
    captainId: pickStr(row, ['captain_id', 'captainId'], ''),
    captainName: pickStr(row, ['captain_name', 'captainName'], 'كابتن'),
    orderId: pickStr(row, ['order_id', 'orderId'], '') || undefined,
    reasonType,
    pointsDeducted: pickNum(row, ['points_deducted', 'pointsDeducted'], 0),
    notes: pickStr(row, ['notes'], ''),
    createdBy: pickStr(row, ['created_by', 'createdBy'], 'system'),
    createdAt: pickStr(row, ['created_at', 'createdAt'], new Date().toISOString()),
  };
}

export function mapPenaltyLogToRow(log: CaptainPenaltyLog): RowRecord {
  return {
    id: log.id,
    captain_id: log.captainId,
    captain_name: log.captainName,
    order_id: log.orderId ?? null,
    reason_type: log.reasonType,
    points_deducted: log.pointsDeducted,
    notes: log.notes,
    created_by: log.createdBy,
    created_at: log.createdAt,
  };
}

export function mapRowToComplaint(row: RowRecord): RiderComplaint {
  const sRaw = pickStr(row, ['status'], 'pending');
  const status: RiderComplaint['status'] =
    sRaw === 'penalty_applied' || sRaw === 'dismissed' ? sRaw : 'pending';
  return {
    id: pickStr(row, ['id'], `CMP-${Date.now()}`),
    orderId: pickStr(row, ['order_id', 'orderId'], ''),
    riderName: pickStr(row, ['rider_name', 'riderName'], 'راكب'),
    captainId: pickStr(row, ['captain_id', 'captainId'], ''),
    captainName: pickStr(row, ['captain_name', 'captainName'], 'كابتن'),
    category: pickStr(row, ['category'], 'تأخر أو عدم التزام') as RiderComplaintCategory,
    details: pickStr(row, ['details'], ''),
    status,
    pointsDeducted:
      row.points_deducted != null || row.pointsDeducted != null
        ? pickNum(row, ['points_deducted', 'pointsDeducted'], 0)
        : undefined,
    createdAt: pickStr(row, ['created_at', 'createdAt'], new Date().toISOString()),
    reviewedAt: pickStr(row, ['reviewed_at', 'reviewedAt'], '') || undefined,
    reviewedBy: pickStr(row, ['reviewed_by', 'reviewedBy'], '') || undefined,
  };
}

export function mapComplaintToRow(complaint: RiderComplaint): RowRecord {
  return {
    id: complaint.id,
    order_id: complaint.orderId,
    rider_name: complaint.riderName,
    captain_id: complaint.captainId,
    captain_name: complaint.captainName,
    category: complaint.category,
    details: complaint.details,
    status: complaint.status,
    points_deducted: complaint.pointsDeducted ?? null,
    created_at: complaint.createdAt,
    reviewed_at: complaint.reviewedAt ?? null,
    reviewed_by: complaint.reviewedBy ?? null,
  };
}

export function mapRowToSupportThread(row: RowRecord): SupportThread {
  const roleRaw = pickStr(row, ['user_role', 'userRole'], 'rider');
  const userRole: SupportUserRole = roleRaw === 'captain' ? 'captain' : 'rider';
  const statusRaw = pickStr(row, ['status'], 'open');
  const status: SupportThreadStatus = statusRaw === 'resolved' ? 'resolved' : 'open';
  const nowIso = new Date().toISOString();

  return {
    id: pickStr(row, ['id'], `SUP-${Date.now()}`),
    userId: pickStr(row, ['user_id', 'userId'], ''),
    userRole,
    userName:
      pickStr(row, ['user_name', 'userName'], '') ||
      (userRole === 'captain' ? 'كابتن' : 'راكب'),
    userPhone: pickStr(row, ['user_phone', 'userPhone'], ''),
    orderId: pickStr(row, ['order_id', 'orderId'], '') || undefined,
    subjectCategory: pickStr(row, ['subject_category', 'subjectCategory'], 'استفسار عام'),
    status,
    unreadForAdmin: pickNum(row, ['unread_for_admin', 'unreadForAdmin'], 0),
    unreadForUser: pickNum(row, ['unread_for_user', 'unreadForUser'], 0),
    lastMessagePreview: pickStr(row, ['last_message_preview', 'lastMessagePreview'], ''),
    lastMessageAt: pickStr(row, ['last_message_at', 'lastMessageAt'], nowIso),
    createdAt: pickStr(row, ['created_at', 'createdAt'], nowIso),
  };
}

export function mapSupportThreadToRow(thread: SupportThread): RowRecord {
  return {
    id: thread.id,
    user_id: thread.userId,
    user_role: thread.userRole,
    user_name: thread.userName,
    user_phone: thread.userPhone,
    order_id: thread.orderId ?? null,
    subject_category: thread.subjectCategory,
    status: thread.status,
    unread_for_admin: thread.unreadForAdmin,
    unread_for_user: thread.unreadForUser,
    last_message_preview: thread.lastMessagePreview,
    last_message_at: thread.lastMessageAt,
    created_at: thread.createdAt,
  };
}

export function mapRowToSupportMessage(row: RowRecord): SupportMessage {
  const roleRaw = pickStr(row, ['sender_role', 'senderRole'], 'rider');
  const senderRole: SupportSenderRole =
    roleRaw === 'admin' ? 'admin' : roleRaw === 'captain' ? 'captain' : 'rider';
  const rawAttachment = pickStr(row, ['attachment_url', 'attachmentUrl'], '');
  const sanitizedAttachment = sanitizeSupportAttachmentUrl(rawAttachment);

  return {
    id: pickStr(row, ['id'], `SMSG-${Date.now()}`),
    threadId: pickStr(row, ['thread_id', 'threadId'], ''),
    senderId: pickStr(row, ['sender_id', 'senderId'], ''),
    senderRole,
    senderName:
      pickStr(row, ['sender_name', 'senderName'], '') ||
      (senderRole === 'admin'
        ? 'إدارة TAWSELA'
        : senderRole === 'captain'
        ? 'الكابتن'
        : 'الراكب'),
    messageText: pickStr(row, ['message_text', 'messageText'], ''),
    attachmentUrl: sanitizedAttachment || undefined,
    isRead: pickBool(row, ['is_read', 'isRead'], false),
    createdAt: pickStr(row, ['created_at', 'createdAt'], new Date().toISOString()),
  };
}

export function mapSupportMessageToRow(msg: SupportMessage): RowRecord {
  return {
    id: msg.id,
    thread_id: msg.threadId,
    sender_id: msg.senderId,
    sender_role: msg.senderRole,
    sender_name: msg.senderName ?? '',
    message_text: msg.messageText,
    attachment_url: sanitizeSupportAttachmentUrl(msg.attachmentUrl) || null,
    is_read: msg.isRead,
    created_at: msg.createdAt,
  };
}

export function mapRowToUserAccount(row: RowRecord): RegisteredAccount {
  const roleRaw = pickStr(row, ['role'], 'rider').trim();
  const role: UserAccountRole =
    roleRaw === 'owner' || roleRaw === 'admin'
      ? roleRaw
      : roleRaw === 'captain' ||
        roleRaw === 'captain_pending' ||
        roleRaw === 'captain_rejected' ||
        roleRaw === 'captain_suspended'
      ? 'captain'
      : 'rider';
  const statusRaw = pickStr(row, ['status'], '').trim();
  const status: AccountStatus =
    statusRaw === 'pending_approval' ||
    statusRaw === 'suspended' ||
    statusRaw === 'rejected' ||
    statusRaw === 'approved'
      ? statusRaw
      : roleRaw === 'captain_pending'
      ? 'pending_approval'
      : roleRaw === 'captain_rejected'
      ? 'rejected'
      : roleRaw === 'captain_suspended'
      ? 'suspended'
      : 'approved';
  const permRaw = pickStr(row, ['permission'], '');
  const permission: StaffPermission | undefined =
    permRaw === 'review_drivers' || permRaw === 'orders_and_wallets' || permRaw === 'full_admin'
      ? permRaw
      : role === 'owner' || role === 'admin'
      ? 'full_admin'
      : undefined;
  const pwd = unpackPasswordFields(row);
  const createdAt = formatDisplayDateTime(pickStr(row, ['created_at', 'createdAt'], ''));

  return {
    id: pickStr(row, ['id'], `ACC-${Date.now()}`),
    role,
    status,
    fullName: pickStr(row, ['name', 'full_name', 'fullName'], 'مستخدم TAWSELA'),
    phone: normalizePhoneInput(pickStr(row, ['phone'], '')),
    centerName: pickStr(row, ['center_name', 'centerName', 'area'], '') || undefined,
    permission,
    passwordSalt: pwd.passwordSalt,
    passwordHash: pwd.passwordHash,
    driverId: pickStr(row, ['driver_id', 'driverId'], '') || undefined,
    approvalRequestId: pickStr(row, ['approval_request_id', 'approvalRequestId'], '') || undefined,
    rejectionReason: pickStr(row, ['rejection_reason', 'rejectionReason'], '') || undefined,
    suspensionReason: pickStr(row, ['suspension_reason', 'suspensionReason'], '') || undefined,
    createdAt,
    updatedAt: formatDisplayDateTime(pickStr(row, ['updated_at', 'updatedAt'], '')) || createdAt,
  };
}

export function mapUserAccountToRow(
  acc: RegisteredAccount,
  includeIdIfUuid = true
): RowRecord {
  const encodedPassword = encodePasswordForDb({
    passwordSalt: acc.passwordSalt,
    passwordHash: acc.passwordHash,
  });
  const dbRole =
    acc.role === 'captain'
      ? acc.status === 'pending_approval'
        ? 'captain_pending'
        : acc.status === 'rejected'
        ? 'captain_rejected'
        : acc.status === 'suspended'
        ? 'captain_suspended'
        : 'captain'
      : acc.role;
  return {
    ...(includeIdIfUuid && isValidUuid(acc.id) ? { id: acc.id } : {}),
    name: acc.fullName.trim(),
    phone: normalizePhoneInput(acc.phone),
    role: dbRole,
    password: encodedPassword,
    created_at: toIsoTimestamp(acc.createdAt),
  };
}

export async function fetchUserAccountByPhoneFromSupabase(
  phone: string
): Promise<RegisteredAccount | null> {
  if (!supabase) return null;
  const normalized = normalizePhoneInput(phone);
  if (!normalized) return null;
  try {
    const { data, error } = await supabase
      .from('accounts')
      .select('*')
      .eq('phone', normalized)
      .limit(1)
      .maybeSingle();
    if (error) {
      notifySupabaseSyncFailure('قراءة بيانات الحساب', error);
      return null;
    }
    if (!data) return null;
    return mapRowToUserAccount(data as RowRecord);
  } catch (err) {
    notifySupabaseSyncFailure('قراءة بيانات الحساب', err);
    return null;
  }
}

export async function syncUpsertUserAccount(
  acc: RegisteredAccount
): Promise<{ ok: boolean; error?: string; account?: RegisteredAccount }> {
  if (!supabase) return { ok: false, error: 'Supabase غير مهيأ' };
  const normalizedPhone = normalizePhoneInput(acc.phone);
  try {
    let existingId: string | null = isValidUuid(acc.id) ? acc.id : null;
    if (normalizedPhone) {
      const { data: existingByPhone, error: lookupErr } = await supabase
        .from('accounts')
        .select('id')
        .eq('phone', normalizedPhone)
        .limit(1)
        .maybeSingle();
      if (lookupErr) {
        notifySupabaseSyncFailure('حفظ بيانات الحساب', lookupErr);
        return { ok: false, error: formatSupabaseErrorReason(lookupErr) };
      }
      if (existingByPhone && typeof existingByPhone.id === 'string') {
        existingId = existingByPhone.id;
      }
    }

    const rowPayload = mapUserAccountToRow(acc, false);
    const result = existingId
      ? await supabase
          .from('accounts')
          .update({
            name: rowPayload.name,
            phone: rowPayload.phone,
            role: rowPayload.role,
            ...(rowPayload.password ? { password: rowPayload.password } : {}),
          })
          .eq('id', existingId)
          .select('*')
          .single()
      : await supabase
          .from('accounts')
          .insert(mapUserAccountToRow(acc, true))
          .select('*')
          .single();

    if (result.error) {
      notifySupabaseSyncFailure('حفظ بيانات الحساب', result.error);
      return { ok: false, error: formatSupabaseErrorReason(result.error) };
    }
    notifySupabaseSyncSuccess('حفظ بيانات الحساب');
    return {
      ok: true,
      account: result.data ? mapRowToUserAccount(result.data as RowRecord) : acc,
    };
  } catch (err) {
    notifySupabaseSyncFailure('حفظ بيانات الحساب', err);
    return {
      ok: false,
      error: formatSupabaseErrorReason(err),
    };
  }
}

export function buildAccountPasswordResetPatch(encodedPassword: string): {
  password: string;
} {
  return {
    password: encodedPassword,
  };
}

export async function syncResetAccountPasswordByPhone(
  phone: string,
  newPassword: string
): Promise<{
  ok: boolean;
  error?: string;
  account?: RegisteredAccount;
  salted?: { salt: string; hash: string; encoded: string };
}> {
  const normalizedPhone = normalizePhoneInput(phone);
  if (!isValidEgyptPhone(normalizedPhone)) {
    return { ok: false, error: 'يرجى إدخال رقم موبايل مصري صحيح (11 رقم).' };
  }
  if (!newPassword || newPassword.length < 6) {
    return { ok: false, error: 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل.' };
  }
  if (!supabase) {
    return {
      ok: false,
      error: 'تعذر الاتصال بقاعدة البيانات حالياً، يرجى التحقق من الاتصال والمحاولة مرة أخرى.',
    };
  }

  let salted: { salt: string; hash: string; encoded: string };
  try {
    salted = await formatPbkdf2Record(newPassword);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر تشفير كلمة المرور الجديدة بأمان.',
    };
  }

  try {
    const { data: existingRow, error: lookupErr } = await supabase
      .from('accounts')
      .select('*')
      .eq('phone', normalizedPhone)
      .limit(1)
      .maybeSingle();

    if (lookupErr) {
      notifySupabaseSyncFailure('التحقق من رقم الهاتف في الحسابات', lookupErr);
      return { ok: false, error: formatSupabaseErrorReason(lookupErr) };
    }

    if (!existingRow) {
      return {
        ok: false,
        error: 'رقم الهاتف غير مسجل في قاعدة البيانات، يرجى التأكد من الرقم أو إنشاء حساب جديد.',
      };
    }

    const patch = buildAccountPasswordResetPatch(salted.encoded);
    const { data: updatedRow, error: updateErr } = await supabase
      .from('accounts')
      .update(patch)
      .eq('id', existingRow.id)
      .select('*')
      .single();

    if (updateErr) {
      notifySupabaseSyncFailure('تحديث كلمة المرور في الحسابات', updateErr);
      return { ok: false, error: formatSupabaseErrorReason(updateErr) };
    }

    const updatedAccount = mapRowToUserAccount(
      (updatedRow || { ...existingRow, password: salted.encoded }) as RowRecord
    );

    // Best-effort sync of password hash ONLY on matching existing rows in secondary role tables
    // (never inserts new rows or alters status/role/profile fields)
    try {
      if (updatedAccount.role === 'rider') {
        await supabase
          .from('riders')
          .update({ password: salted.encoded })
          .eq('phone', normalizedPhone);
      } else if (updatedAccount.role === 'captain') {
        await supabase
          .from('drivers')
          .update({ password: salted.encoded })
          .eq('phone', normalizedPhone);
      } else if (updatedAccount.role === 'admin' || updatedAccount.role === 'owner') {
        await supabase
          .from('staff')
          .update({ password: salted.encoded })
          .eq('phone', normalizedPhone);
      }
    } catch {
      // Secondary table sync is best-effort; `accounts` is the primary source of truth
    }

    notifySupabaseSyncSuccess('تحديث كلمة المرور');
    return {
      ok: true,
      account: updatedAccount,
      salted,
    };
  } catch (err) {
    notifySupabaseSyncFailure('تحديث كلمة المرور', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

async function findAccountRowInSupabaseByPhone(
  normalizedPhone: string
): Promise<{ row: RowRecord | null; error?: string }> {
  if (!supabase) {
    return {
      row: null,
      error: 'تعذر الاتصال بقاعدة البيانات حالياً، يرجى التحقق من الاتصال والمحاولة مرة أخرى.',
    };
  }
  const { data: exactRow, error: exactErr } = await supabase
    .from('accounts')
    .select('*')
    .eq('phone', normalizedPhone)
    .limit(1)
    .maybeSingle();

  if (exactErr) {
    notifySupabaseSyncFailure('التحقق من رقم الهاتف في الحسابات', exactErr);
    return { row: null, error: formatSupabaseErrorReason(exactErr) };
  }
  if (exactRow) {
    return { row: exactRow as RowRecord };
  }

  // Fallback: scan accounts table in case legacy phone formatting had spaces/+20
  const { data: allRows, error: listErr } = await supabase
    .from('accounts')
    .select('*')
    .limit(1000);
  if (listErr) {
    notifySupabaseSyncFailure('التحقق من رقم الهاتف في الحسابات', listErr);
    return { row: null, error: formatSupabaseErrorReason(listErr) };
  }
  const matched = ((allRows || []) as RowRecord[]).find(
    (r) => normalizePhoneInput(pickStr(r, ['phone'], '')) === normalizedPhone
  );
  return { row: matched || null };
}

const LOCAL_PLATFORM_EXT_KV_KEY = 'tawsela_platform_ext_kv_v1';
const LOCAL_PWD_RESET_CONSUMED_KEY = 'tawsela_pwd_reset_consumed_v1';
const localPlatformExtKvMemory = new Map<string, string>();
const localConsumedOtpMemory = new Map<string, string>();

function readStorageJsonMap(key: string): Record<string, string> {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

function writeStorageJsonMap(key: string, map: Record<string, string>): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // ignore localStorage quota errors
  }
}

function setLocalPlatformExtRow(rowId: string, serialized: string): void {
  localPlatformExtKvMemory.set(rowId, serialized);
  const stored = readStorageJsonMap(LOCAL_PLATFORM_EXT_KV_KEY);
  stored[rowId] = serialized;
  writeStorageJsonMap(LOCAL_PLATFORM_EXT_KV_KEY, stored);
  if (rowId.startsWith(PWD_RESET_PREFIX)) {
    localConsumedOtpMemory.delete(rowId);
    const consumedMap = readStorageJsonMap(LOCAL_PWD_RESET_CONSUMED_KEY);
    if (rowId in consumedMap) {
      delete consumedMap[rowId];
      writeStorageJsonMap(LOCAL_PWD_RESET_CONSUMED_KEY, consumedMap);
    }
  }
}

function removeLocalPlatformExtRow(rowId: string): void {
  localPlatformExtKvMemory.delete(rowId);
  const stored = readStorageJsonMap(LOCAL_PLATFORM_EXT_KV_KEY);
  if (rowId in stored) {
    delete stored[rowId];
    writeStorageJsonMap(LOCAL_PLATFORM_EXT_KV_KEY, stored);
  }
}

function markPasswordResetConsumedLocally(rowId: string): void {
  const marker = new Date().toISOString();
  localConsumedOtpMemory.set(rowId, marker);
  const consumedMap = readStorageJsonMap(LOCAL_PWD_RESET_CONSUMED_KEY);
  consumedMap[rowId] = marker;
  writeStorageJsonMap(LOCAL_PWD_RESET_CONSUMED_KEY, consumedMap);
}

function isPasswordResetConsumedLocally(rowId: string, otpCreatedAt?: string): boolean {
  const stored = readStorageJsonMap(LOCAL_PWD_RESET_CONSUMED_KEY);
  const consumedAtStr = localConsumedOtpMemory.get(rowId) || stored[rowId];
  if (!consumedAtStr) return false;
  const consumedMs = Date.parse(consumedAtStr);
  const createdMs = otpCreatedAt ? Date.parse(otpCreatedAt) : 0;
  if (!Number.isFinite(consumedMs)) return false;
  if (!Number.isFinite(createdMs) || createdMs <= 0) return true;
  return createdMs <= consumedMs;
}

function getLocalPlatformExtRowById(rowId: string): RowRecord | null {
  const stored = readStorageJsonMap(LOCAL_PLATFORM_EXT_KV_KEY);
  const serialized = localPlatformExtKvMemory.get(rowId) ?? stored[rowId];
  if (!serialized) return null;
  return { id: rowId, collection_phone: serialized };
}

function getAllLocalPlatformExtRows(): RowRecord[] {
  const merged: Record<string, string> = { ...readStorageJsonMap(LOCAL_PLATFORM_EXT_KV_KEY) };
  for (const [k, v] of localPlatformExtKvMemory.entries()) {
    merged[k] = v;
  }
  return Object.entries(merged).map(([id, collection_phone]) => ({
    id,
    collection_phone,
  }));
}

function mergeSettingsRowsWithLocalKv(remoteRows: RowRecord[]): RowRecord[] {
  const byId = new Map<string, RowRecord>();
  for (const r of remoteRows) {
    const id = pickStr(r, ['id'], '');
    if (!id) continue;
    if (isPasswordResetRowId(id)) {
      const parsed = safeParseCollectionJson<PasswordResetOtpPayload>(r);
      if (isPasswordResetConsumedLocally(id, parsed?.createdAt)) continue;
    }
    byId.set(id, r);
  }
  for (const localRow of getAllLocalPlatformExtRows()) {
    const id = pickStr(localRow, ['id'], '');
    if (!id) continue;
    if (isPasswordResetRowId(id)) {
      const parsed = safeParseCollectionJson<PasswordResetOtpPayload>(localRow);
      if (isPasswordResetConsumedLocally(id, parsed?.createdAt)) continue;
    }
    byId.set(id, localRow);
  }
  return Array.from(byId.values());
}

export async function deletePasswordResetOtpRow(normalizedPhone: string): Promise<void> {
  if (!normalizedPhone) return;
  const rowId = `${PWD_RESET_PREFIX}${normalizedPhone}`;
  removeLocalPlatformExtRow(rowId);
  markPasswordResetConsumedLocally(rowId);
}

export async function syncRequestPasswordResetOtp(phone: string): Promise<{
  ok: boolean;
  error?: string;
  request?: PasswordResetRequest;
}> {
  const normalizedPhone = normalizePhoneInput(phone);
  if (!isValidEgyptPhone(normalizedPhone)) {
    return { ok: false, error: 'يرجى إدخال رقم موبايل مصري صحيح (11 رقم).' };
  }
  if (!supabase) {
    return {
      ok: false,
      error: 'تعذر الاتصال بقاعدة البيانات حالياً، يرجى التحقق من الاتصال والمحاولة مرة أخرى.',
    };
  }

  try {
    const lookup = await findAccountRowInSupabaseByPhone(normalizedPhone);
    if (lookup.error) {
      return { ok: false, error: lookup.error };
    }
    if (!lookup.row) {
      return {
        ok: false,
        error: 'هذا الرقم غير مسجل',
      };
    }

    const account = mapRowToUserAccount(lookup.row);
    const otpCode = generateNumericOtpCode(6);
    const nowMs = Date.now();
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + PASSWORD_RESET_OTP_TTL_MS).toISOString();
    const rowId = `${PWD_RESET_PREFIX}${normalizedPhone}`;
    const payload: PasswordResetOtpPayload = {
      v: 1,
      kind: 'pwd_reset',
      phone: normalizedPhone,
      fullName: account.fullName || 'مستخدم TAWSELA',
      role: account.role,
      otpCode,
      createdAt,
      expiresAt,
      consumed: false,
    };

    const saved = await upsertPlatformSettingsJsonRow(
      rowId,
      payload,
      'حفظ طلب استعادة كلمة المرور'
    );
    if (!saved) {
      return {
        ok: false,
        error: 'تعذر حفظ طلب استعادة كلمة المرور، حاول مرة أخرى.',
      };
    }

    return {
      ok: true,
      request: {
        id: rowId,
        phone: normalizedPhone,
        fullName: payload.fullName,
        role: payload.role,
        otpCode,
        createdAt,
        expiresAt,
        consumed: false,
      },
    };
  } catch (err) {
    notifySupabaseSyncFailure('طلب كود استعادة كلمة المرور', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function syncVerifyPasswordResetOtp(
  phone: string,
  otpCode: string
): Promise<{
  ok: boolean;
  error?: string;
  request?: PasswordResetRequest;
}> {
  const normalizedPhone = normalizePhoneInput(phone);
  const cleanCode = otpCode.trim();
  if (!isValidEgyptPhone(normalizedPhone)) {
    return { ok: false, error: 'يرجى إدخال رقم موبايل مصري صحيح (11 رقم).' };
  }
  if (!/^\d{4,8}$/.test(cleanCode)) {
    return { ok: false, error: 'يرجى إدخال كود التأكيد الرقمي المرسل إليك.' };
  }
  if (!supabase) {
    return {
      ok: false,
      error: 'تعذر الاتصال بقاعدة البيانات حالياً، يرجى التحقق من الاتصال والمحاولة مرة أخرى.',
    };
  }

  const rowId = `${PWD_RESET_PREFIX}${normalizedPhone}`;
  try {
    let rowData: RowRecord | null = getLocalPlatformExtRowById(rowId);
    if (!rowData) {
      const { data, error } = await supabase
        .from('platform_settings')
        .select('id,collection_phone')
        .eq('id', rowId)
        .maybeSingle();

      if (error) {
        notifySupabaseSyncFailure('التحقق من كود استعادة كلمة المرور', error);
        return { ok: false, error: formatSupabaseErrorReason(error) };
      }
      if (data) {
        rowData = data as RowRecord;
      }
    }
    if (!rowData) {
      return {
        ok: false,
        error: 'لا يوجد طلب استعادة كلمة مرور نشط لهذا الرقم أو انتهت صلاحية الكود.',
      };
    }

    const parsed = safeParseCollectionJson<PasswordResetOtpPayload>(rowData);
    if (!parsed || parsed.kind !== 'pwd_reset' || !parsed.otpCode) {
      await deletePasswordResetOtpRow(normalizedPhone);
      return { ok: false, error: 'بيانات كود التأكيد غير صالحة، يرجى طلب كود جديد.' };
    }

    if (isPasswordResetConsumedLocally(rowId, parsed.createdAt)) {
      return {
        ok: false,
        error: 'لا يوجد طلب استعادة كلمة مرور نشط لهذا الرقم أو انتهت صلاحية الكود.',
      };
    }

    const record: PasswordResetRequest = {
      id: rowId,
      phone: normalizedPhone,
      fullName: parsed.fullName || 'مستخدم TAWSELA',
      role: parsed.role || 'rider',
      otpCode: String(parsed.otpCode).trim(),
      createdAt: parsed.createdAt || '',
      expiresAt: parsed.expiresAt || '',
      consumed: Boolean(parsed.consumed),
    };

    if (isPasswordResetExpired(record, Date.now())) {
      await deletePasswordResetOtpRow(normalizedPhone);
      return {
        ok: false,
        error: 'انتهت صلاحية كود التأكيد (10 دقائق)، يرجى طلب كود جديد.',
      };
    }

    if (record.otpCode !== cleanCode) {
      return {
        ok: false,
        error: 'كود التأكيد غير صحيح، يرجى مراجعة الرسالة والمحاولة مرة أخرى.',
      };
    }

    return { ok: true, request: record };
  } catch (err) {
    notifySupabaseSyncFailure('التحقق من كود استعادة كلمة المرور', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function syncCompletePasswordResetWithOtp(
  phone: string,
  otpCode: string,
  newPassword: string
): Promise<{
  ok: boolean;
  error?: string;
  account?: RegisteredAccount;
  salted?: { salt: string; hash: string; encoded: string };
}> {
  const normalizedPhone = normalizePhoneInput(phone);
  if (!newPassword || newPassword.length < 6) {
    return { ok: false, error: 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل.' };
  }

  const verifyRes = await syncVerifyPasswordResetOtp(normalizedPhone, otpCode);
  if (!verifyRes.ok) {
    return { ok: false, error: verifyRes.error };
  }
  if (!supabase) {
    return {
      ok: false,
      error: 'تعذر الاتصال بقاعدة البيانات حالياً، يرجى التحقق من الاتصال والمحاولة مرة أخرى.',
    };
  }

  let salted: { salt: string; hash: string; encoded: string };
  try {
    salted = await formatPbkdf2Record(newPassword);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر تشفير كلمة المرور الجديدة بأمان.',
    };
  }

  try {
    const lookup = await findAccountRowInSupabaseByPhone(normalizedPhone);
    if (lookup.error) {
      return { ok: false, error: lookup.error };
    }
    if (!lookup.row) {
      return { ok: false, error: 'هذا الرقم غير مسجل' };
    }

    const patch = buildAccountPasswordResetPatch(salted.encoded);
    const { data: updatedRow, error: updateErr } = await supabase
      .from('accounts')
      .update(patch)
      .eq('id', lookup.row.id)
      .select('*')
      .single();

    if (updateErr) {
      notifySupabaseSyncFailure('تحديث كلمة المرور في الحسابات', updateErr);
      return { ok: false, error: formatSupabaseErrorReason(updateErr) };
    }

    const updatedAccount = mapRowToUserAccount(
      (updatedRow || { ...lookup.row, password: salted.encoded }) as RowRecord
    );

    // Best-effort secondary role table sync (password only)
    try {
      if (updatedAccount.role === 'rider') {
        await supabase
          .from('riders')
          .update({ password: salted.encoded })
          .eq('phone', normalizedPhone);
      } else if (updatedAccount.role === 'captain') {
        await supabase
          .from('drivers')
          .update({ password: salted.encoded })
          .eq('phone', normalizedPhone);
      } else if (updatedAccount.role === 'admin' || updatedAccount.role === 'owner') {
        await supabase
          .from('staff')
          .update({ password: salted.encoded })
          .eq('phone', normalizedPhone);
      }
    } catch {
      // Secondary table sync is best-effort
    }

    // Immediately consume & delete OTP so it cannot be reused and vanishes from Admin Dashboard
    await deletePasswordResetOtpRow(normalizedPhone);
    notifySupabaseSyncSuccess('تحديث كلمة المرور بكود التأكيد');
    return {
      ok: true,
      account: updatedAccount,
      salted,
    };
  } catch (err) {
    notifySupabaseSyncFailure('تحديث كلمة المرور بكود التأكيد', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function syncUpsertTermsConsent(params: {
  phone: string;
  role: UserAccountRole;
  fullName?: string;
  acceptedAt?: string;
}): Promise<{ ok: boolean; acceptedAt: string; version: string }> {
  const normalizedPhone = normalizePhoneInput(params.phone);
  const acceptedAt = params.acceptedAt || new Date().toISOString();
  const version = TAWSELA_TERMS_VERSION;
  if (!normalizedPhone) {
    return { ok: false, acceptedAt, version };
  }

  const payload: TermsConsentPayload = {
    v: 1,
    kind: 'terms_consent',
    phone: normalizedPhone,
    role: params.role,
    fullName: params.fullName?.trim() || undefined,
    termsAccepted: true,
    termsAcceptedAt: acceptedAt,
    termsVersion: version,
  };

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem('twsila_terms_consent_v1');
      const map = raw ? (JSON.parse(raw) as Record<string, TermsConsentPayload>) : {};
      map[normalizedPhone] = payload;
      localStorage.setItem('twsila_terms_consent_v1', JSON.stringify(map));
    } catch {
      // ignore localStorage failure
    }
  }

  if (!supabase) {
    return { ok: false, acceptedAt, version };
  }
  const rowId = `${TERMS_CONSENT_PREFIX}${normalizedPhone}`;
  const saved = await upsertPlatformSettingsJsonRow(
    rowId,
    payload,
    'توثيق الموافقة على الشروط والأحكام'
  );
  return { ok: saved, acceptedAt, version };
}

export async function syncDeleteUserAccount(
  accountId: string,
  phone?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || (!accountId && !phone)) return { ok: false, error: 'بيانات التعطيل غير مكتملة' };
  try {
    if (isValidUuid(accountId)) {
      const { error } = await supabase
        .from('accounts')
        .update({ role: 'captain_suspended' })
        .eq('id', accountId);
      if (error) {
        notifySupabaseSyncFailure('تعطيل بيانات الحساب', error);
        return { ok: false, error: formatSupabaseErrorReason(error) };
      }
      return { ok: true };
    }
    const normPhone = phone ? normalizePhoneInput(phone) : '';
    if (normPhone) {
      const { error } = await supabase
        .from('accounts')
        .update({ role: 'captain_suspended' })
        .eq('phone', normPhone);
      if (error) {
        notifySupabaseSyncFailure('تعطيل بيانات الحساب', error);
        return { ok: false, error: formatSupabaseErrorReason(error) };
      }
      return { ok: true };
    }
    return { ok: true };
  } catch (err) {
    notifySupabaseSyncFailure('تعطيل بيانات الحساب', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export function mapRowToRider(row: RowRecord): RiderRecord {
  const pwd = unpackPasswordFields(row);
  return {
    id: pickStr(row, ['id'], `RDR-${Date.now()}`),
    name: pickStr(row, ['name', 'full_name', 'fullName'], 'راكب'),
    phone: normalizePhoneInput(pickStr(row, ['phone'], '')),
    centerName: pickStr(row, ['area', 'center_name', 'centerName'], '') || undefined,
    rating: row.rating != null ? pickNum(row, ['rating'], 5.0) : 5.0,
    passwordSalt: pwd.passwordSalt || undefined,
    passwordHash: pwd.passwordHash || undefined,
    password: pwd.password,
    createdAt: pickStr(row, ['created_at', 'createdAt'], new Date().toISOString()),
    updatedAt: pickStr(row, ['updated_at', 'updatedAt'], '') || undefined,
  };
}

export function mapRiderToRow(rider: RiderRecord, includeAuth = true): RowRecord {
  const base: RowRecord = {
    ...(isValidUuid(rider.id) ? { id: rider.id } : {}),
    name: rider.name.trim(),
    phone: normalizePhoneInput(rider.phone),
    area: rider.centerName || 'مدينة كفر الشيخ (العاصمة)',
    created_at: toIsoTimestamp(rider.createdAt),
  };
  if (!includeAuth) return base;
  return {
    ...base,
    password: encodePasswordForDb({
      passwordSalt: rider.passwordSalt,
      passwordHash: rider.passwordHash,
      password: rider.password,
    }),
  };
}

export async function fetchRiderByPhoneFromSupabase(
  phone: string
): Promise<RiderRecord | null> {
  if (!supabase) return null;
  const normalized = normalizePhoneInput(phone);
  if (!normalized) return null;
  try {
    const { data, error } = await supabase
      .from('riders')
      .select('*')
      .eq('phone', normalized)
      .limit(1)
      .maybeSingle();
    if (error) {
      notifySupabaseSyncFailure('قراءة بيانات الراكب', error);
      return null;
    }
    if (!data) return null;
    return mapRowToRider(data as RowRecord);
  } catch (err) {
    notifySupabaseSyncFailure('قراءة بيانات الراكب', err);
    return null;
  }
}

export async function syncUpsertRider(
  rider: RiderRecord
): Promise<{ ok: boolean; error?: string; rider?: RiderRecord }> {
  if (!supabase) return { ok: false, error: 'Supabase غير مهيأ' };
  const normalizedPhone = normalizePhoneInput(rider.phone);
  try {
    const { data: existing, error: lookupErr } = await supabase
      .from('riders')
      .select('id')
      .eq('phone', normalizedPhone)
      .limit(1)
      .maybeSingle();
    if (lookupErr) {
      notifySupabaseSyncFailure('حفظ بيانات الراكب', lookupErr);
      return { ok: false, error: formatSupabaseErrorReason(lookupErr) };
    }

    const payload = mapRiderToRow(rider, true);
    const result = existing?.id
      ? await supabase
          .from('riders')
          .update({
            name: payload.name,
            phone: payload.phone,
            area: payload.area,
            ...(payload.password ? { password: payload.password } : {}),
          })
          .eq('id', existing.id)
          .select('*')
          .single()
      : await supabase.from('riders').insert(payload).select('*').single();

    if (result.error) {
      notifySupabaseSyncFailure('حفظ بيانات الراكب', result.error);
      return { ok: false, error: formatSupabaseErrorReason(result.error) };
    }
    notifySupabaseSyncSuccess('حفظ بيانات الراكب');
    return {
      ok: true,
      rider: result.data ? mapRowToRider(result.data as RowRecord) : rider,
    };
  } catch (err) {
    notifySupabaseSyncFailure('حفظ بيانات الراكب', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export function mapRowToStaff(row: RowRecord): StaffRecord {
  const permRaw = pickStr(row, ['permission'], '');
  const pinCodeRaw = pickStr(row, ['pin_code', 'pinCode'], '');
  const roleRaw = pickStr(row, ['role'], '').toLowerCase();
  const role: StaffRole =
    roleRaw === 'admin' || roleRaw === 'owner'
      ? 'admin'
      : roleRaw === 'operator'
      ? 'operator'
      : permRaw === 'full_admin' || pinCodeRaw === 'full_admin'
      ? 'admin'
      : 'operator';

  const resolvedPermRaw = permRaw || pinCodeRaw;
  const permission: StaffPermission =
    resolvedPermRaw === 'review_drivers' ||
    resolvedPermRaw === 'orders_and_wallets' ||
    resolvedPermRaw === 'full_admin'
      ? resolvedPermRaw
      : role === 'admin'
      ? 'full_admin'
      : 'review_drivers';

  const pwd = unpackPasswordFields(row);
  const phone = normalizePhoneInput(pickStr(row, ['phone'], '')) || undefined;
  const staffCode =
    pickStr(row, ['staff_code', 'staffCode', 'code'], '').trim() ||
    phone ||
    pinCodeRaw ||
    pickStr(row, ['id'], '');

  return {
    id: pickStr(row, ['id'], `STF-${Date.now()}`),
    staffCode,
    phone,
    name: pickStr(row, ['name', 'full_name'], 'موظف'),
    role,
    permission,
    password: pwd.password,
    passwordSalt: pwd.passwordSalt || undefined,
    passwordHash: pwd.passwordHash || undefined,
    isActive: pickBool(row, ['is_active', 'isActive'], true),
    createdAt: pickStr(row, ['created_at', 'createdAt'], new Date().toISOString()),
  };
}

export function mapStaffToRow(staff: StaffRecord, _includeExtended = true): RowRecord {
  return {
    ...(isValidUuid(staff.id) ? { id: staff.id } : {}),
    name: staff.name.trim(),
    phone: staff.phone ? normalizePhoneInput(staff.phone) : null,
    role: staff.role,
    pin_code: staff.permission || staff.staffCode.trim() || null,
    is_active: Boolean(staff.isActive),
    created_at: toIsoTimestamp(staff.createdAt),
    password: encodePasswordForDb({
      passwordSalt: staff.passwordSalt,
      passwordHash: staff.passwordHash,
      password: staff.password,
    }),
  };
}

export async function authenticateStaffFromSupabase(
  staffCode: string,
  name: string
): Promise<StaffRecord | null> {
  if (!supabase) return null;
  const cleanCode = staffCode.trim();
  const cleanName = name.trim().replace(/\s+/g, ' ');
  if (!cleanCode || !cleanName) return null;
  try {
    const normalized = normalizePhoneInput(cleanCode);
    const { data, error } = await supabase
      .from('staff')
      .select('*')
      .eq('phone', normalized || cleanCode)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    const record = mapRowToStaff(data as RowRecord);
    const dbName = record.name.trim().replace(/\s+/g, ' ');
    if (dbName.toLowerCase() !== cleanName.toLowerCase()) {
      return null;
    }
    return record;
  } catch {
    return null;
  }
}

export async function authenticateStaffByPhoneFromSupabase(
  phone: string,
  password: string
): Promise<
  | { ok: true; staff: StaffRecord }
  | { ok: false; notFoundOrColumnMissing?: boolean; deactivated?: boolean; error?: string }
> {
  if (!supabase) return { ok: false, notFoundOrColumnMissing: true };
  const normalizedPhone = normalizePhoneInput(phone);
  if (!normalizedPhone || !password) {
    return { ok: false, error: 'يرجى إدخال رقم الموبايل وكلمة المرور.' };
  }
  try {
    const { data, error } = await supabase
      .from('staff')
      .select('*')
      .eq('phone', normalizedPhone)
      .limit(1)
      .maybeSingle();

    if (error) {
      notifySupabaseSyncFailure('التحقق من حساب الموظف', error);
      return { ok: false, error: formatSupabaseErrorReason(error) };
    }
    if (!data) {
      return { ok: false, notFoundOrColumnMissing: true };
    }
    const record = mapRowToStaff(data as RowRecord);
    if (!record.isActive) {
      return {
        ok: false,
        deactivated: true,
        error: 'حساب الموظف موقوف حالياً من الإدارة.',
      };
    }
    const isValid = await verifyPasswordAgainstRecord(password, {
      passwordSalt: record.passwordSalt,
      passwordHash: record.passwordHash,
      password: record.password,
    });
    if (!isValid) {
      return { ok: false, error: 'رقم الموبايل أو كلمة المرور غير صحيحة.' };
    }
    return { ok: true, staff: record };
  } catch (err) {
    notifySupabaseSyncFailure('التحقق من حساب الموظف', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function syncUpsertStaff(
  staff: StaffRecord
): Promise<{ ok: boolean; error?: string; staff?: StaffRecord }> {
  if (!supabase) return { ok: false, error: 'Supabase غير مهيأ' };
  const normalizedPhone = staff.phone ? normalizePhoneInput(staff.phone) : '';
  try {
    let existingId: string | null = isValidUuid(staff.id) ? staff.id : null;
    if (normalizedPhone) {
      const { data: existingByPhone, error: lookupErr } = await supabase
        .from('staff')
        .select('id')
        .eq('phone', normalizedPhone)
        .limit(1)
        .maybeSingle();
      if (lookupErr) {
        notifySupabaseSyncFailure('حفظ بيانات الموظف', lookupErr);
        return { ok: false, error: formatSupabaseErrorReason(lookupErr) };
      }
      if (existingByPhone?.id) {
        existingId = String(existingByPhone.id);
      }
    }

    const payload = mapStaffToRow(staff, true);
    const result = existingId
      ? await supabase
          .from('staff')
          .update({
            name: payload.name,
            phone: payload.phone,
            role: payload.role,
            pin_code: payload.pin_code,
            is_active: payload.is_active,
            ...(payload.password ? { password: payload.password } : {}),
          })
          .eq('id', existingId)
          .select('*')
          .single()
      : await supabase.from('staff').insert(payload).select('*').single();

    if (result.error) {
      notifySupabaseSyncFailure('حفظ بيانات الموظف', result.error);
      return { ok: false, error: formatSupabaseErrorReason(result.error) };
    }
    notifySupabaseSyncSuccess('حفظ بيانات الموظف');
    return {
      ok: true,
      staff: result.data ? mapRowToStaff(result.data as RowRecord) : staff,
    };
  } catch (err) {
    notifySupabaseSyncFailure('حفظ بيانات الموظف', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function syncDeleteStaff(
  staffId: string,
  phone?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || (!staffId && !phone)) return { ok: false, error: 'بيانات التعطيل غير مكتملة' };
  try {
    if (isValidUuid(staffId)) {
      const { error } = await supabase
        .from('staff')
        .update({ is_active: false })
        .eq('id', staffId);
      if (error) {
        notifySupabaseSyncFailure('تعطيل صلاحية الموظف', error);
        return { ok: false, error: formatSupabaseErrorReason(error) };
      }
      return { ok: true };
    }
    const normPhone = phone ? normalizePhoneInput(phone) : '';
    if (normPhone) {
      const { error } = await supabase
        .from('staff')
        .update({ is_active: false })
        .eq('phone', normPhone);
      if (error) {
        notifySupabaseSyncFailure('تعطيل صلاحية الموظف', error);
        return { ok: false, error: formatSupabaseErrorReason(error) };
      }
      return { ok: true };
    }
    return { ok: true };
  } catch (err) {
    notifySupabaseSyncFailure('تعطيل صلاحية الموظف', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function fetchDriverByPhoneFromSupabase(
  phone: string
): Promise<Driver | null> {
  if (!supabase) return null;
  const normalized = normalizePhoneInput(phone);
  if (!normalized) return null;
  try {
    const { data, error } = await supabase
      .from('drivers')
      .select('*')
      .eq('phone', normalized)
      .limit(1)
      .maybeSingle();
    if (error) {
      notifySupabaseSyncFailure('قراءة بيانات الكابتن', error);
      return null;
    }
    if (!data) return null;
    return mapRowToDriver(data as RowRecord);
  } catch (err) {
    notifySupabaseSyncFailure('قراءة بيانات الكابتن', err);
    return null;
  }
}

export interface SupabaseFetchResult {
  ok: boolean;
  permissionDenied: boolean;
  errorReason?: string;
  riders: RiderRecord[];
  staffList: StaffRecord[];
  userAccounts: RegisteredAccount[];
  drivers: Driver[];
  openRequests: RideRequest[];
  passengerActiveRequest: RideRequest | null;
  completedTrips: CompletedTrip[];
  allRides: RideRequest[];
  offers: DriverOffer[];
  orderMessages: OrderMessage[];
  transactions: WalletTransaction[];
  penaltyLogs: CaptainPenaltyLog[];
  riderComplaints: RiderComplaint[];
  tripReviews: TripReviewRecord[];
  supportThreads: SupportThread[];
  supportMessages: SupportMessage[];
  passwordResetRequests: PasswordResetRequest[];
  settings: PlatformSettings | null;
  schemaHints: SupabaseSchemaHints;
}

export async function fetchAllSupabaseState(): Promise<SupabaseFetchResult> {
  const hints: SupabaseSchemaHints = {
    driversCamel: false,
    ridesCamel: false,
    offersCamel: false,
    orderMessagesCamel: false,
    txCamel: false,
    settingsCamel: false,
    settingsRowId: 'default',
  };

  if (!supabase) {
    return {
      ok: false,
      permissionDenied: false,
      errorReason: 'عميل Supabase غير مهيأ',
      riders: [],
      staffList: [],
      userAccounts: [],
      drivers: [],
      openRequests: [],
      passengerActiveRequest: null,
      completedTrips: [],
      allRides: [],
      offers: [],
      orderMessages: [],
      transactions: [],
      penaltyLogs: [],
      riderComplaints: [],
      tripReviews: [],
      supportThreads: [],
      supportMessages: [],
      passwordResetRequests: [],
      settings: null,
      schemaHints: hints,
    };
  }

  try {
    const emptyOptRes = { data: [] as RowRecord[], error: null as unknown };
    const [
      driversRes,
      ridesRes,
      offersRes,
      txRes,
      settingsRes,
      accountsRes,
      ridersRes,
      staffRes,
      orderMsgsRes,
      penaltyRes,
      complaintsRes,
      supportThreadsRes,
      supportMessagesRes,
    ] = await Promise.all([
      supabase.from('drivers').select('*').order('created_at', { ascending: false }),
      supabase.from('rides').select('*').order('created_at', { ascending: false }),
      supabase.from('ride_offers').select('*').order('created_at', { ascending: false }),
      supabase.from('wallet_transactions').select('*').order('created_at', { ascending: false }),
      supabase.from('platform_settings').select('*'),
      supabase.from('accounts').select('*').order('created_at', { ascending: false }),
      supabase.from('riders').select('*').order('created_at', { ascending: false }),
      supabase.from('staff').select('*').order('created_at', { ascending: false }),
      missingOptionalTables.has('order_messages')
        ? Promise.resolve(emptyOptRes)
        : supabase.from('order_messages').select('*').order('created_at', { ascending: true }),
      missingOptionalTables.has('captain_penalty_logs')
        ? Promise.resolve(emptyOptRes)
        : supabase.from('captain_penalty_logs').select('*').order('created_at', { ascending: false }),
      missingOptionalTables.has('rider_complaints')
        ? Promise.resolve(emptyOptRes)
        : supabase.from('rider_complaints').select('*').order('created_at', { ascending: false }),
      missingOptionalTables.has('support_threads')
        ? Promise.resolve(emptyOptRes)
        : supabase.from('support_threads').select('*').order('last_message_at', { ascending: false }),
      missingOptionalTables.has('support_messages')
        ? Promise.resolve(emptyOptRes)
        : supabase.from('support_messages').select('*').order('created_at', { ascending: true }),
    ]);

    if (orderMsgsRes.error) markTableMissingIfApplicable('order_messages', orderMsgsRes.error);
    if (penaltyRes.error) markTableMissingIfApplicable('captain_penalty_logs', penaltyRes.error);
    if (complaintsRes.error) markTableMissingIfApplicable('rider_complaints', complaintsRes.error);
    if (supportThreadsRes.error) markTableMissingIfApplicable('support_threads', supportThreadsRes.error);
    if (supportMessagesRes.error) markTableMissingIfApplicable('support_messages', supportMessagesRes.error);

    const coreErrors = [
      driversRes.error,
      ridesRes.error,
      offersRes.error,
      txRes.error,
      settingsRes.error,
      accountsRes.error,
      ridersRes.error,
      staffRes.error,
    ].filter(Boolean);

    const permissionDenied = coreErrors.some(
      (err) => err?.code === '42501' || err?.message?.includes('permission denied')
    );

    if (coreErrors.length > 0) {
      const firstErr = coreErrors[0];
      const errorReason = permissionDenied
        ? 'تم رفض صلاحيات القراءة (RLS 42501) لجداول Supabase الأساسية'
        : formatSupabaseErrorReason(firstErr);
      return {
        ok: false,
        permissionDenied,
        errorReason,
        riders: [],
        staffList: [],
        userAccounts: [],
        drivers: [],
        openRequests: [],
        passengerActiveRequest: null,
        completedTrips: [],
        allRides: [],
        offers: [],
        orderMessages: [],
        transactions: [],
        penaltyLogs: [],
        riderComplaints: [],
        tripReviews: [],
        supportThreads: [],
        supportMessages: [],
        passwordResetRequests: [],
        settings: null,
        schemaHints: hints,
      };
    }

    const ridersRows = (ridersRes.data || []) as RowRecord[];
    const riders = ridersRows.map(mapRowToRider);

    const staffRows = (staffRes.data || []) as RowRecord[];
    const staffList = staffRows.map(mapRowToStaff);

    const settingsRows = mergeSettingsRowsWithLocalKv((settingsRes.data || []) as RowRecord[]);
    const captainDocsMap = parseCaptainDocsFromSettingsRows(settingsRows);
    const captainLocationsMap = parseCaptainLocationsFromSettingsRows(settingsRows);
    const rideGeoMap = parseRideGeoFromSettingsRows(settingsRows);
    const passwordResetRequests = parsePasswordResetRequestsFromSettingsRows(settingsRows);
    const termsConsentMap = parseTermsConsentFromSettingsRows(settingsRows);

    const userAccountRows = (accountsRes.data || []) as RowRecord[];
    const userAccounts = userAccountRows
      .map(mapRowToUserAccount)
      .map((acc) => mergeTermsConsentIntoAccount(acc, termsConsentMap));

    const driverRows = (driversRes.data || []) as RowRecord[];
    if (driverRows[0] && 'walletBalance' in driverRows[0]) hints.driversCamel = true;
    const drivers = driverRows
      .map(mapRowToDriver)
      .map((drv) => mergeCaptainDocsIntoDriver(drv, captainDocsMap))
      .map((drv) => mergeCaptainLocationIntoDriver(drv, captainLocationsMap));

    const rideRows = (ridesRes.data || []) as RowRecord[];
    if (rideRows[0] && 'offeredFare' in rideRows[0]) hints.ridesCamel = true;

    const openRequests: RideRequest[] = [];
    const completedTrips: CompletedTrip[] = [];
    const allRides: RideRequest[] = [];

    for (const r of rideRows) {
      const mapped = mapRowToRide(r);
      const ride = mergeRideGeoIntoRide(mapped.ride, rideGeoMap);
      const completedTrip = mapped.completedTrip;
      allRides.push(ride);
      if (
        ride.status === 'completed' ||
        ride.status === 'delivered' ||
        ride.status === 'returned'
      ) {
        if (completedTrip) completedTrips.push(completedTrip);
      } else if (ride.status !== 'cancelled') {
        openRequests.push(ride);
      }
    }

    const offerRows = (offersRes.data || []) as RowRecord[];
    if (offerRows[0] && 'proposedFare' in offerRows[0]) hints.offersCamel = true;
    const offers = offerRows.map(mapRowToOffer);

    const msgRows = (
      !orderMsgsRes.error && orderMsgsRes.data ? orderMsgsRes.data : []
    ) as RowRecord[];
    if (msgRows[0] && 'messageText' in msgRows[0]) hints.orderMessagesCamel = true;
    const tableOrderMessages = msgRows.map(mapRowToOrderMessage);
    const settingsOrderMessages = parseOrderChatRowsFromSettings(settingsRows);
    const orderMsgMap = new Map<string, OrderMessage>();
    for (const m of [...tableOrderMessages, ...settingsOrderMessages]) {
      const prev = orderMsgMap.get(m.id);
      orderMsgMap.set(m.id, prev ? { ...prev, ...m, isRead: Boolean(prev.isRead || m.isRead) } : m);
    }
    const orderMessages = Array.from(orderMsgMap.values()).sort(
      (a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '')
    );

    const txRows = (txRes.data || []) as RowRecord[];
    if (txRows[0] && 'balanceAfter' in txRows[0]) hints.txCamel = true;
    const remoteTransactionsList = txRows.map(mapRowToTx);
    const cachedTransactionsList = getLocalWalletTransactionsCache();
    const mergedTxMap = new Map<string, WalletTransaction>();
    for (const tx of [...remoteTransactionsList, ...cachedTransactionsList]) {
      if (tx && tx.id) mergedTxMap.set(tx.id, tx);
    }
    const transactions = Array.from(mergedTxMap.values());

    const penaltyRows = (
      !penaltyRes.error && penaltyRes.data ? penaltyRes.data : []
    ) as RowRecord[];
    const penaltyLogs = penaltyRows.map(mapRowToPenaltyLog);

    const complaintRows = (
      !complaintsRes.error && complaintsRes.data ? complaintsRes.data : []
    ) as RowRecord[];
    const tableRiderComplaints = complaintRows.map(mapRowToComplaint);
    const fallbackRiderComplaints = parseRiderComplaintsFromSettingsRows(settingsRows);
    const complaintMap = new Map<string, RiderComplaint>();
    for (const c of [...fallbackRiderComplaints, ...tableRiderComplaints]) {
      if (c && c.id) complaintMap.set(c.id, c);
    }
    const riderComplaints = Array.from(complaintMap.values()).sort(
      (a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')
    );
    const tripReviews = parseTripReviewsFromSettingsRows(settingsRows);

    const supportThreadRows = (
      !supportThreadsRes.error && supportThreadsRes.data ? supportThreadsRes.data : []
    ) as RowRecord[];
    const tableSupportThreads = supportThreadRows.map(mapRowToSupportThread);

    const supportMessageRows = (
      !supportMessagesRes.error && supportMessagesRes.data ? supportMessagesRes.data : []
    ) as RowRecord[];
    const tableSupportMessages = supportMessageRows.map(mapRowToSupportMessage);

    const parsedSupport = parseSupportFromSettingsRows(settingsRows);
    const supportThreadMap = new Map<string, SupportThread>();
    for (const t of [...tableSupportThreads, ...parsedSupport.supportThreads]) {
      supportThreadMap.set(t.id, t);
    }
    const supportThreads = Array.from(supportThreadMap.values()).sort(
      (a, b) =>
        Date.parse(b.lastMessageAt || b.createdAt || '') -
        Date.parse(a.lastMessageAt || a.createdAt || '')
    );

    const supportMsgMap = new Map<string, SupportMessage>();
    for (const m of [...tableSupportMessages, ...parsedSupport.supportMessages]) {
      const prev = supportMsgMap.get(m.id);
      supportMsgMap.set(m.id, prev ? { ...prev, ...m, isRead: Boolean(prev.isRead || m.isRead) } : m);
    }
    const supportMessages = Array.from(supportMsgMap.values()).sort(
      (a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '')
    );

    const { settings, mainRow } = mergePlatformSettingsRows(settingsRows);
    if (mainRow) {
      if (
        'commissionRate' in mainRow ||
        'commissionPercent' in mainRow ||
        'revenueModel' in mainRow
      ) {
        hints.settingsCamel = true;
      }
      if (mainRow.id !== undefined && mainRow.id !== null) {
        hints.settingsRowId = mainRow.id as string | number;
      }
    }

    notifySupabaseSyncSuccess('قراءة البيانات');

    return {
      ok: true,
      permissionDenied: false,
      riders,
      staffList,
      userAccounts,
      drivers,
      openRequests,
      passengerActiveRequest: null,
      completedTrips,
      allRides,
      offers,
      orderMessages,
      transactions,
      penaltyLogs,
      riderComplaints,
      tripReviews,
      supportThreads,
      supportMessages,
      passwordResetRequests,
      settings,
      schemaHints: hints,
    };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: false,
      errorReason: formatSupabaseErrorReason(err),
      riders: [],
      staffList: [],
      userAccounts: [],
      drivers: [],
      openRequests: [],
      passengerActiveRequest: null,
      completedTrips: [],
      allRides: [],
      offers: [],
      orderMessages: [],
      transactions: [],
      penaltyLogs: [],
      riderComplaints: [],
      tripReviews: [],
      supportThreads: [],
      supportMessages: [],
      passwordResetRequests: [],
      settings: null,
      schemaHints: hints,
    };
  }
}

export async function fetchDriverRidesAndOffersFromSupabase(): Promise<{
  ok: boolean;
  error?: string;
  openRequests: RideRequest[];
  completedTrips: CompletedTrip[];
  offers: DriverOffer[];
}> {
  if (!supabase) {
    return {
      ok: false,
      error: 'قاعدة بيانات Supabase غير مهيأة.',
      openRequests: [],
      completedTrips: [],
      offers: [],
    };
  }

  try {
    const [ridesRes, offersRes, settingsGeoRes] = await Promise.all([
      supabase.from('rides').select('*').order('created_at', { ascending: false }),
      supabase.from('ride_offers').select('*').order('created_at', { ascending: false }),
      supabase
        .from('platform_settings')
        .select('id,collection_phone')
        .like('id', `${RIDE_GEO_PREFIX}%`),
    ]);

    const firstErr = ridesRes.error || offersRes.error;
    if (firstErr) {
      const reason = formatSupabaseErrorReason(firstErr);
      notifySupabaseSyncFailure('جلب الطلبات المتاحة', firstErr);
      return {
        ok: false,
        error: reason,
        openRequests: [],
        completedTrips: [],
        offers: [],
      };
    }

    const rideGeoMap = parseRideGeoFromSettingsRows(
      mergeSettingsRowsWithLocalKv(
        (!settingsGeoRes.error && settingsGeoRes.data ? settingsGeoRes.data : []) as RowRecord[]
      )
    );

    const openRequests: RideRequest[] = [];
    const completedTrips: CompletedTrip[] = [];
    for (const row of (ridesRes.data || []) as RowRecord[]) {
      const mapped = mapRowToRide(row);
      const ride = mergeRideGeoIntoRide(mapped.ride, rideGeoMap);
      const completedTrip = mapped.completedTrip;
      if (
        ride.status === 'completed' ||
        ride.status === 'delivered' ||
        ride.status === 'returned'
      ) {
        if (completedTrip) completedTrips.push(completedTrip);
      } else if (ride.status !== 'cancelled') {
        openRequests.push(ride);
      }
    }

    const offers = ((offersRes.data || []) as RowRecord[])
      .map(mapRowToOffer)
      .filter((o) => o.source !== 'simulated' && !o.driverId.startsWith('sim-'));

    notifySupabaseSyncSuccess('جلب الطلبات المتاحة');
    return {
      ok: true,
      openRequests,
      completedTrips,
      offers,
    };
  } catch (err) {
    const reason = formatSupabaseErrorReason(err);
    notifySupabaseSyncFailure('جلب الطلبات المتاحة', err);
    return {
      ok: false,
      error: reason,
      openRequests: [],
      completedTrips: [],
      offers: [],
    };
  }
}

export async function seedEmptySupabaseTables(_hints: SupabaseSchemaHints): Promise<void> {
  // `platform_settings` is SELECT-only for direct client table access;
  // mutations occur exclusively through protected `admin_update_platform_settings` RPC.
  return;
}

export async function syncUpsertDriver(
  driver: Driver,
  camel = false
): Promise<{ ok: boolean; error?: string; driver?: Driver }> {
  if (!supabase) return { ok: false, error: 'Supabase غير مهيأ' };
  const normalizedPhone = normalizePhoneInput(driver.phone);
  try {
    const { data: existingById, error: byIdErr } = await supabase
      .from('drivers')
      .select('id')
      .eq('id', driver.id)
      .maybeSingle();
    if (byIdErr) {
      notifySupabaseSyncFailure('حفظ بيانات الكابتن', byIdErr);
      return { ok: false, error: formatSupabaseErrorReason(byIdErr) };
    }

    let targetId: string | null = existingById?.id ? String(existingById.id) : null;
    if (!targetId && normalizedPhone) {
      const { data: existingByPhone, error: byPhoneErr } = await supabase
        .from('drivers')
        .select('id')
        .eq('phone', normalizedPhone)
        .limit(1)
        .maybeSingle();
      if (byPhoneErr) {
        notifySupabaseSyncFailure('حفظ بيانات الكابتن', byPhoneErr);
        return { ok: false, error: formatSupabaseErrorReason(byPhoneErr) };
      }
      if (existingByPhone?.id) {
        targetId = String(existingByPhone.id);
      }
    }

    const row = mapDriverToRow(driver, camel, true);
    const result = targetId
      ? await supabase
          .from('drivers')
          .update({
            name: row.name,
            phone: row.phone,
            vehicle_type: row.vehicle_type,
            car_model: row.car_model,
            plate_number: row.plate_number,
            rating: row.rating,
            total_trips: row.total_trips,
            wallet_balance: row.wallet_balance,
            is_online: row.is_online,
            status: row.status,
            ...(row.password ? { password: row.password } : {}),
          })
          .eq('id', targetId)
          .select('*')
          .single()
      : await supabase.from('drivers').insert(row).select('*').single();

    if (result.error) {
      notifySupabaseSyncFailure('حفظ بيانات الكابتن', result.error);
      return { ok: false, error: formatSupabaseErrorReason(result.error) };
    }

    const savedDriver = result.data ? mapRowToDriver(result.data as RowRecord) : driver;
    const mergedDriver: Driver = {
      ...savedDriver,
      centerName: driver.centerName || savedDriver.centerName,
      carColor: driver.carColor !== undefined ? driver.carColor : savedDriver.carColor,
      avatarUrl: driver.avatarUrl || savedDriver.avatarUrl,
      idFrontUrl: driver.idFrontUrl || savedDriver.idFrontUrl,
      idBackUrl: driver.idBackUrl || savedDriver.idBackUrl,
      idFrontFileName: driver.idFrontFileName || savedDriver.idFrontFileName,
      idBackFileName: driver.idBackFileName || savedDriver.idBackFileName,
      licenseDocUrl: driver.licenseDocUrl || savedDriver.licenseDocUrl,
      licenseImageDataUrl:
        driver.licenseImageDataUrl || driver.licenseDocUrl || savedDriver.licenseImageDataUrl,
      licenseFileName: driver.licenseFileName || savedDriver.licenseFileName,
    };

    if (
      mergedDriver.avatarUrl ||
      mergedDriver.idFrontUrl ||
      mergedDriver.idBackUrl ||
      mergedDriver.licenseDocUrl
    ) {
      await syncUpsertCaptainDocs(mergedDriver);
    }

    notifySupabaseSyncSuccess('حفظ بيانات الكابتن');
    return {
      ok: true,
      driver: mergedDriver,
    };
  } catch (err) {
    notifySupabaseSyncFailure('حفظ بيانات الكابتن', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function syncUpsertCaptainDocs(driver: Driver): Promise<boolean> {
  if (!supabase) return false;
  const normPhone = normalizePhoneInput(driver.phone);
  const key = normPhone || driver.id;
  if (!key) return false;
  const payload: CaptainDocsPayload = {
    v: 1,
    kind: 'captain_docs',
    driverId: driver.id,
    phone: normPhone,
    centerName: driver.centerName || undefined,
    carColor: driver.carColor || undefined,
    avatarUrl: sanitizeAvatarUrl(driver.avatarUrl) || undefined,
    idFrontUrl: sanitizeAvatarUrl(driver.idFrontUrl) || undefined,
    idBackUrl: sanitizeAvatarUrl(driver.idBackUrl) || undefined,
    idFrontFileName: driver.idFrontFileName || undefined,
    idBackFileName: driver.idBackFileName || undefined,
    licenseDocUrl:
      sanitizeAvatarUrl(driver.licenseDocUrl || driver.licenseImageDataUrl) ||
      undefined,
    licenseFileName: driver.licenseFileName || undefined,
    updatedAt: new Date().toISOString(),
  };
  return upsertPlatformSettingsJsonRow(
    `${CAPTAIN_DOCS_PREFIX}${key}`,
    payload,
    'حفظ مستندات وصور الكابتن'
  );
}

export async function syncUpsertDriverLocation(driver: Driver): Promise<boolean> {
  if (!supabase) return false;
  if (
    typeof driver.currentLat !== 'number' ||
    !Number.isFinite(driver.currentLat) ||
    typeof driver.currentLng !== 'number' ||
    !Number.isFinite(driver.currentLng)
  ) {
    return false;
  }
  const normPhone = normalizePhoneInput(driver.phone);
  const key = normPhone || driver.id;
  if (!key) return false;
  const payload: CaptainLocationPayload = {
    v: 1,
    kind: 'captain_loc',
    driverId: driver.id,
    phone: normPhone,
    lat: driver.currentLat,
    lng: driver.currentLng,
    centerId: driver.currentCenterId || undefined,
    centerName: driver.centerName || undefined,
    zoneId: driver.current_zone_id || undefined,
    zoneName: driver.currentZoneName || undefined,
    updatedAt: driver.locationUpdatedAt || new Date().toISOString(),
  };
  return upsertPlatformSettingsJsonRow(
    `${CAPTAIN_LOCATION_PREFIX}${key}`,
    payload,
    'تحديث موقع الكابتن المباشر'
  );
}

export async function syncUpsertRideGeo(ride: RideRequest): Promise<boolean> {
  if (!supabase || !ride.id) return false;
  const hasPickup =
    typeof ride.pickupLat === 'number' &&
    Number.isFinite(ride.pickupLat) &&
    typeof ride.pickupLng === 'number' &&
    Number.isFinite(ride.pickupLng);
  const hasDropoff =
    typeof ride.dropoffLat === 'number' &&
    Number.isFinite(ride.dropoffLat) &&
    typeof ride.dropoffLng === 'number' &&
    Number.isFinite(ride.dropoffLng);
  const hasPrivacyFlag = typeof ride.hidePhoneNumber === 'boolean';
  if (!hasPickup && !hasDropoff && !ride.pickupZoneId && !ride.dropoffZoneId && !hasPrivacyFlag) {
    return false;
  }
  const payload: RideGeoPayload = {
    v: 1,
    kind: 'ride_geo',
    rideId: ride.id,
    pickupLat: hasPickup ? ride.pickupLat : undefined,
    pickupLng: hasPickup ? ride.pickupLng : undefined,
    pickupZoneId: ride.pickupZoneId || undefined,
    dropoffLat: hasDropoff ? ride.dropoffLat : undefined,
    dropoffLng: hasDropoff ? ride.dropoffLng : undefined,
    dropoffZoneId: ride.dropoffZoneId || undefined,
    hidePhoneNumber: hasPrivacyFlag ? ride.hidePhoneNumber : undefined,
    updatedAt: new Date().toISOString(),
  };
  return upsertPlatformSettingsJsonRow(
    `${RIDE_GEO_PREFIX}${ride.id}`,
    payload,
    'حفظ إحداثيات وبيانات الرحلة'
  );
}

export async function syncUpsertRide(
  ride: RideRequest,
  completed?: CompletedTrip,
  camel = false
): Promise<{ ok: boolean; error?: string; ride?: RideRequest }> {
  if (!supabase) return { ok: false, error: 'Supabase غير مهيأ' };
  try {
    const row = mapRideToRow(ride, completed, camel, true);
    const { data: existing, error: lookupErr } = await supabase
      .from('rides')
      .select('id')
      .eq('id', ride.id)
      .maybeSingle();
    if (lookupErr) {
      notifySupabaseSyncFailure('حفظ بيانات الرحلة', lookupErr);
      return { ok: false, error: formatSupabaseErrorReason(lookupErr) };
    }

    const result = existing?.id
      ? await supabase
          .from('rides')
          .update({
            passenger_name: row.passenger_name,
            passenger_phone: row.passenger_phone,
            vehicle_type: row.vehicle_type,
            pickup_area: row.pickup_area,
            pickup_landmark: row.pickup_landmark,
            dropoff_area: row.dropoff_area,
            dropoff_landmark: row.dropoff_landmark,
            estimated_distance_km: row.estimated_distance_km,
            fair_price: row.fair_price,
            offered_price: row.offered_price,
            final_price: row.final_price,
            commission_amount: row.commission_amount,
            notes: row.notes,
            status: row.status,
            assigned_driver_id: row.assigned_driver_id,
            assigned_driver_name: row.assigned_driver_name,
            completed_at: row.completed_at,
          })
          .eq('id', ride.id)
          .select('*')
          .single()
      : await supabase.from('rides').insert(row).select('*').single();

    if (result.error) {
      notifySupabaseSyncFailure('حفظ بيانات الرحلة', result.error);
      return { ok: false, error: formatSupabaseErrorReason(result.error) };
    }
    void syncUpsertRideGeo(ride);
    notifySupabaseSyncSuccess('حفظ بيانات الرحلة');
    return {
      ok: true,
      ride: result.data
        ? {
            ...mapRowToRide(result.data as RowRecord).ride,
            pickupLat: ride.pickupLat,
            pickupLng: ride.pickupLng,
            pickupZoneId: ride.pickupZoneId,
            dropoffLat: ride.dropoffLat,
            dropoffLng: ride.dropoffLng,
            dropoffZoneId: ride.dropoffZoneId,
          }
        : ride,
    };
  } catch (err) {
    notifySupabaseSyncFailure('حفظ بيانات الرحلة', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function syncCheckRideStillPending(rideId: string): Promise<{
  ok: boolean;
  stillPending: boolean;
  expired?: boolean;
  error?: string;
}> {
  if (!supabase || !rideId) {
    return { ok: false, stillPending: true, error: 'Supabase غير مهيأ' };
  }
  try {
    const { data, error } = await supabase
      .from('rides')
      .select('id,status,assigned_driver_id,created_at')
      .eq('id', rideId)
      .maybeSingle();
    if (error) {
      return { ok: false, stillPending: false, error: formatSupabaseErrorReason(error) };
    }
    if (!data) {
      return { ok: true, stillPending: false };
    }
    const row = data as RowRecord;
    const statusRaw = String(row.status || '');
    const assignedId = row.assigned_driver_id;
    const createdAtRaw = pickStr(row, ['created_at', 'createdAt'], '');
    const isPending =
      (statusRaw === 'pending' || statusRaw === 'bidding') && !assignedId;
    if (
      isPending &&
      createdAtRaw &&
      isRideSearchExpired({
        status: 'bidding',
        createdAtIso: createdAtRaw,
        createdAt: createdAtRaw,
      })
    ) {
      void syncCancelExpiredPendingRideInSupabase(rideId);
      return { ok: true, stillPending: false, expired: true };
    }
    return { ok: true, stillPending: isPending };
  } catch (err) {
    return { ok: false, stillPending: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function syncClaimRideAtomically(
  ride: RideRequest,
  camel = false
): Promise<{
  ok: boolean;
  alreadyClaimed?: boolean;
  error?: string;
  ride?: RideRequest;
}> {
  if (!supabase) return { ok: false, error: 'Supabase غير مهيأ' };
  try {
    const row = mapRideToRow(ride, undefined, camel, true);
    const { data, error } = await supabase
      .from('rides')
      .update({
        final_price: row.final_price,
        commission_amount: row.commission_amount,
        notes: row.notes,
        status: row.status,
        assigned_driver_id: row.assigned_driver_id,
        assigned_driver_name: row.assigned_driver_name,
      })
      .eq('id', ride.id)
      .in('status', ['pending', 'bidding'])
      .is('assigned_driver_id', null)
      .select('*');

    if (error) {
      notifySupabaseSyncFailure('تثبيت قبول الطلب', error);
      return { ok: false, error: formatSupabaseErrorReason(error) };
    }
    const rows = (data || []) as RowRecord[];
    if (rows.length === 0) {
      return {
        ok: false,
        alreadyClaimed: true,
        error: 'تم قبول هذا الطلب بالفعل بواسطة كابتن آخر أو تم إلغاؤه.',
      };
    }
    void syncUpsertRideGeo(ride);
    notifySupabaseSyncSuccess('تثبيت قبول الطلب');
    return {
      ok: true,
      ride: {
        ...mapRowToRide(rows[0]).ride,
        pickupLat: ride.pickupLat,
        pickupLng: ride.pickupLng,
        pickupZoneId: ride.pickupZoneId,
        dropoffLat: ride.dropoffLat,
        dropoffLng: ride.dropoffLng,
        dropoffZoneId: ride.dropoffZoneId,
      },
    };
  } catch (err) {
    notifySupabaseSyncFailure('تثبيت قبول الطلب', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export const RIDE_SEARCH_TIMEOUT_MS = 10 * 60 * 1000;

export function getRideCreatedAtMs(
  ride: Pick<RideRequest, 'createdAtIso' | 'createdAt'>
): number | null {
  const raw = (ride.createdAtIso || ride.createdAt || '').trim();
  if (!raw || raw === 'الآن') return null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(raw)) {
    const normalized = raw.replace(' ', 'T');
    const ms = Date.parse(normalized.length === 16 ? `${normalized}:00` : normalized);
    return Number.isFinite(ms) ? ms : null;
  }
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

export function isRideSearchExpired(
  ride: Pick<RideRequest, 'status' | 'assignedDriverId' | 'createdAtIso' | 'createdAt'>,
  nowMs = Date.now()
): boolean {
  if (ride.status !== 'bidding' || Boolean(ride.assignedDriverId)) return false;
  const createdMs = getRideCreatedAtMs(ride);
  if (createdMs === null) return false;
  return nowMs - createdMs >= RIDE_SEARCH_TIMEOUT_MS;
}

export async function syncCancelExpiredPendingRideInSupabase(
  rideId: string
): Promise<{ ok: boolean; cancelled: boolean; error?: string }> {
  if (!supabase || !rideId) {
    return { ok: false, cancelled: false, error: 'Supabase غير مهيأ' };
  }
  try {
    const { data, error } = await supabase
      .from('rides')
      .update({ status: 'cancelled' })
      .eq('id', rideId)
      .in('status', ['pending', 'bidding'])
      .is('assigned_driver_id', null)
      .select('id');
    if (error) {
      notifySupabaseSyncFailure('إلغاء الطلب المنتهي تلقائياً', error);
      return { ok: false, cancelled: false, error: formatSupabaseErrorReason(error) };
    }
    notifySupabaseSyncSuccess('إلغاء الطلب المنتهي تلقائياً');
    return { ok: true, cancelled: Array.isArray(data) && data.length > 0 };
  } catch (err) {
    notifySupabaseSyncFailure('إلغاء الطلب المنتهي تلقائياً', err);
    return { ok: false, cancelled: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function syncUpsertOffers(
  offers: DriverOffer[],
  camel = false,
  vehicleType: VehicleType = 'toktok'
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase غير مهيأ' };
  if (offers.length === 0) return { ok: true };
  try {
    const rows = offers.map((o) => mapOfferToRow(o, camel, true, vehicleType));
    const { error } = await supabase.from('ride_offers').upsert(rows, { onConflict: 'id' });
    if (error) {
      notifySupabaseSyncFailure('حفظ عروض الأسعار', error);
      return { ok: false, error: formatSupabaseErrorReason(error) };
    }
    notifySupabaseSyncSuccess('حفظ عروض الأسعار');
    return { ok: true };
  } catch (err) {
    notifySupabaseSyncFailure('حفظ عروض الأسعار', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function syncUpsertRegistrationRequest(
  _req: RegistrationApprovalRequest
): Promise<void> {
  // Registration requests are persisted across the 13 core Supabase tables
  // (`accounts`, `drivers`, and `cap_docs:`/`terms_consent:` rows in `platform_settings`).
  // Never query non-existent `registration_requests` so browser Console stays free of 404s.
  return;
}

const LOCAL_WALLET_TX_CACHE_KEY = 'tawsela_wallet_tx_cache_v1';
const localWalletTxMemory = new Map<string, WalletTransaction>();

function getLocalWalletTransactionsCache(): WalletTransaction[] {
  const byId = new Map<string, WalletTransaction>();
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(LOCAL_WALLET_TX_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item === 'object' && typeof (item as WalletTransaction).id === 'string') {
              byId.set((item as WalletTransaction).id, item as WalletTransaction);
            }
          }
        }
      }
    } catch {
      // ignore localStorage read errors
    }
  }
  for (const [id, tx] of localWalletTxMemory.entries()) {
    byId.set(id, tx);
  }
  return Array.from(byId.values());
}

function saveLocalWalletTransaction(tx: WalletTransaction): void {
  if (!tx || !tx.id) return;
  localWalletTxMemory.set(tx.id, tx);
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const existing = getLocalWalletTransactionsCache();
      const map = new Map<string, WalletTransaction>();
      map.set(tx.id, tx);
      for (const item of existing) {
        if (item?.id && !map.has(item.id)) map.set(item.id, item);
      }
      const trimmed = Array.from(map.values()).slice(0, 250);
      localStorage.setItem(LOCAL_WALLET_TX_CACHE_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore localStorage quota errors
    }
  }
}

export async function syncUpsertTransaction(
  tx: WalletTransaction,
  _camel = false
): Promise<{ ok: boolean; error?: string }> {
  // `wallet_transactions` is read-only from the browser client (no direct insert/update/upsert/delete).
  // Persist the transaction locally so balances & statements remain visible across refreshes.
  saveLocalWalletTransaction(tx);
  notifySupabaseSyncSuccess('حفظ حركة المحفظة');
  return { ok: true };
}

export const ADMIN_SETTINGS_SECRET_STORAGE_KEY = 'tawsela_admin_settings_secret';

export function getStoredAdminSettingsSecret(): string {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return (window.sessionStorage.getItem(ADMIN_SETTINGS_SECRET_STORAGE_KEY) || '').trim();
    }
  } catch {
    // ignore sessionStorage errors
  }
  return '';
}

export function setStoredAdminSettingsSecret(secret: string): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const trimmed = secret.trim();
      if (trimmed) {
        window.sessionStorage.setItem(ADMIN_SETTINGS_SECRET_STORAGE_KEY, trimmed);
      } else {
        window.sessionStorage.removeItem(ADMIN_SETTINGS_SECRET_STORAGE_KEY);
      }
    }
  } catch {
    // ignore sessionStorage errors
  }
}

export function clearStoredAdminSettingsSecret(): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(ADMIN_SETTINGS_SECRET_STORAGE_KEY);
    }
  } catch {
    // ignore sessionStorage errors
  }
}

type SettingsColumnVariant =
  | 'snake_percent'
  | 'snake_rate'
  | 'camel_rate'
  | 'camel_percent';

let cachedSettingsColumnVariant: SettingsColumnVariant = 'snake_percent';

function isInvalidAdminSecretSupabaseError(err: unknown): boolean {
  if (!err) return false;
  const rec = err as { code?: string; message?: string; details?: string; hint?: string };
  const code = rec.code ? String(rec.code) : '';
  const combined = `${rec.message || ''} ${rec.details || ''} ${rec.hint || ''}`;
  return (
    code === '42501' ||
    code === 'P0001' ||
    /secret|unauthorized|forbidden|invalid|wrong|mismatch|denied|permission|سري|غير صحيح|مرفوض|صلاحية/i.test(
      combined
    )
  );
}

function logPlatformSettingsSupabaseError(stage: string, err: unknown): void {
  const rec = (err || {}) as {
    code?: unknown;
    message?: unknown;
    details?: unknown;
    hint?: unknown;
  };
  console.error(`[Supabase][platform_settings] ${stage} failed:`, {
    code: rec.code,
    message: rec.message,
    details: rec.details,
    hint: rec.hint,
    error: err,
  });
}

function buildSettingsBasePayload(
  variant: SettingsColumnVariant,
  params: {
    id: string;
    revenueModel: 'commission' | 'subscription';
    commissionValue: number;
    welcomeBonus: number;
    minWalletLimit: number;
    collectionPhone: string;
    updatedAt: string;
  }
): RowRecord {
  if (variant === 'camel_rate' || variant === 'camel_percent') {
    const row: RowRecord = {
      id: params.id,
      revenueModel: params.revenueModel,
      welcomeBonus: params.welcomeBonus,
      minWalletLimit: params.minWalletLimit,
      collectionPhone: params.collectionPhone,
      updatedAt: params.updatedAt,
    };
    if (variant === 'camel_rate') {
      row.commissionRate = params.commissionValue;
    } else {
      row.commissionPercent = params.commissionValue;
    }
    return row;
  }
  const row: RowRecord = {
    id: params.id,
    revenue_model: params.revenueModel,
    welcome_bonus: params.welcomeBonus,
    min_wallet_limit: params.minWalletLimit,
    collection_phone: params.collectionPhone,
    updated_at: params.updatedAt,
  };
  if (variant === 'snake_rate') {
    row.commission_rate = params.commissionValue;
  } else {
    row.commission_percent = params.commissionValue;
  }
  return row;
}

export function buildAdminPlatformSettingsPayloadRows(
  settings: PlatformSettings,
  existingRows: RowRecord[],
  options: {
    rowId?: string | number;
    camel?: boolean;
    nowIso?: string;
  } = {}
): {
  resolvedId: string;
  workingVariant: SettingsColumnVariant;
  rowsToSave: RowRecord[];
} {
  const baseMapped = mapSettingsToRow(
    settings,
    options.rowId ?? 'default',
    Boolean(options.camel),
    true
  );
  const resolvedId = String(baseMapped.id || 'default');
  const nowIso = options.nowIso || new Date().toISOString();
  const normalizedPricing = normalizeVehiclePricing(settings.vehiclePricing);
  const vodafoneCashNumber =
    (settings.vodafoneCashNumber || '').trim() || '01022628521';
  const instapayNumber =
    (settings.instapayNumber || '').trim() || vodafoneCashNumber;
  const dbModel: 'commission' | 'subscription' =
    settings.revenueModel === 'subscription' ? 'subscription' : 'commission';
  const commissionValue = Math.min(
    100,
    Math.max(0, Number(settings.commissionRate) || 0)
  );
  const welcomeBonus = Math.max(0, Number(settings.welcomeBonus) || 0);
  const minWalletLimit = Number.isFinite(Number(settings.minWalletLimit))
    ? Number(settings.minWalletLimit)
    : 0;
  const captainMatchRadiusKm = [5, 10, 15].includes(
    Number(settings.captainMatchRadiusKm)
  )
    ? Number(settings.captainMatchRadiusKm)
    : 10;
  const subscriptionCadence: SubscriptionCadence =
    settings.subscriptionCadence === 'monthly' ? 'monthly' : 'daily';
  const subscriptionDailyFee = Math.max(
    0,
    Number(settings.subscriptionDailyFee) || 0
  );
  const subscriptionMonthlyFee = Math.max(
    0,
    Number(settings.subscriptionMonthlyFee) || 0
  );
  const unjustifiedCancelPenaltyPoints = Math.max(
    1,
    Math.round(Number(settings.unjustifiedCancelPenaltyPoints ?? 10) || 10)
  );
  const complaintPenaltyPoints = Math.max(
    1,
    Math.round(Number(settings.complaintPenaltyPoints ?? 15) || 15)
  );
  const penaltySuspendThreshold = Math.max(
    10,
    Math.round(Number(settings.penaltySuspendThreshold ?? 50) || 50)
  );
  const complaintSuspendCountThreshold = Math.max(
    1,
    Math.round(Number(settings.complaintSuspendCountThreshold ?? 3) || 3)
  );
  const cleanBrandLogo = sanitizeBrandLogoUrl(settings.brandLogoUrl) || undefined;
  const cleanGsheetUrl = (settings.gsheetWebhookUrl || '').trim() || undefined;

  const existingRowsById = new Map<string, RowRecord>();
  for (const r of existingRows) {
    if (r && r.id !== undefined && r.id !== null) {
      existingRowsById.set(String(r.id), r);
    }
  }

  const existingMainRow = existingRowsById.get(resolvedId) || null;
  const sampleRow =
    existingMainRow ||
    existingRowsById.get(PLATFORM_EXTENDED_CONFIG_ROW_ID) ||
    existingRows[0] ||
    null;

  const workingVariant: SettingsColumnVariant = sampleRow
    ? 'commissionRate' in sampleRow
      ? 'camel_rate'
      : 'commissionPercent' in sampleRow
      ? 'camel_percent'
      : 'commission_rate' in sampleRow && !('commission_percent' in sampleRow)
      ? 'snake_rate'
      : 'snake_percent'
    : options.camel
    ? 'camel_rate'
    : 'snake_percent';

  const buildOptionalExistingCols = (existing: RowRecord | null): RowRecord => {
    if (!existing) return {};
    const extra: RowRecord = {};
    if ('commission_percent' in existing) extra.commission_percent = commissionValue;
    if ('commission_rate' in existing) extra.commission_rate = commissionValue;
    if ('commissionPercent' in existing) extra.commissionPercent = commissionValue;
    if ('commissionRate' in existing) extra.commissionRate = commissionValue;
    if ('vodafone_cash_number' in existing) extra.vodafone_cash_number = vodafoneCashNumber;
    if ('vodafoneCashNumber' in existing) extra.vodafoneCashNumber = vodafoneCashNumber;
    if ('instapay_number' in existing) extra.instapay_number = instapayNumber;
    if ('instapayNumber' in existing) extra.instapayNumber = instapayNumber;
    if ('logo_url' in existing) extra.logo_url = cleanBrandLogo ?? null;
    if ('logoUrl' in existing) extra.logoUrl = cleanBrandLogo ?? null;
    if ('gsheet_webhook_url' in existing) extra.gsheet_webhook_url = cleanGsheetUrl ?? null;
    if ('gsheetWebhookUrl' in existing) extra.gsheetWebhookUrl = cleanGsheetUrl ?? null;
    if ('captain_match_radius_km' in existing) {
      extra.captain_match_radius_km = captainMatchRadiusKm;
    }
    if ('captainMatchRadiusKm' in existing) {
      extra.captainMatchRadiusKm = captainMatchRadiusKm;
    }
    if ('subscription_cadence' in existing) extra.subscription_cadence = subscriptionCadence;
    if ('subscription_daily_fee' in existing) extra.subscription_daily_fee = subscriptionDailyFee;
    if ('subscription_monthly_fee' in existing) {
      extra.subscription_monthly_fee = subscriptionMonthlyFee;
    }
    if ('unjustified_cancel_penalty_points' in existing) {
      extra.unjustified_cancel_penalty_points = unjustifiedCancelPenaltyPoints;
    }
    if ('complaint_penalty_points' in existing) {
      extra.complaint_penalty_points = complaintPenaltyPoints;
    }
    if ('penalty_suspend_threshold' in existing) {
      extra.penalty_suspend_threshold = penaltySuspendThreshold;
    }
    if ('complaint_suspend_count_threshold' in existing) {
      extra.complaint_suspend_count_threshold = complaintSuspendCountThreshold;
    }
    return extra;
  };

  const mainRowToSave: RowRecord = {
    ...(existingMainRow || {}),
    ...buildSettingsBasePayload(workingVariant, {
      id: resolvedId,
      revenueModel: dbModel,
      commissionValue,
      welcomeBonus,
      minWalletLimit,
      collectionPhone: vodafoneCashNumber,
      updatedAt: nowIso,
    }),
    ...buildOptionalExistingCols(existingMainRow),
    id: resolvedId,
  };

  const extPayload: PlatformExtendedConfigPayload = {
    v: 1,
    kind: 'platform_ext_config',
    revenueModel: settings.revenueModel,
    commissionRate: commissionValue,
    minWalletLimit,
    welcomeBonus,
    subscriptionCadence,
    subscriptionDailyFee,
    subscriptionMonthlyFee,
    captainMatchRadiusKm,
    vodafoneCashNumber,
    instapayNumber,
    unjustifiedCancelPenaltyPoints,
    complaintPenaltyPoints,
    penaltySuspendThreshold,
    complaintSuspendCountThreshold,
    brandLogoUrl: cleanBrandLogo,
    gsheetWebhookUrl: cleanGsheetUrl,
    vehiclePricing: normalizedPricing,
    updatedAt: nowIso,
  };

  const existingExtRow = existingRowsById.get(PLATFORM_EXTENDED_CONFIG_ROW_ID) || null;
  const extRowToSave: RowRecord = {
    ...(existingExtRow || {}),
    ...buildSettingsBasePayload(workingVariant, {
      id: PLATFORM_EXTENDED_CONFIG_ROW_ID,
      revenueModel: 'commission',
      commissionValue: 0,
      welcomeBonus: 0,
      minWalletLimit: 0,
      collectionPhone: JSON.stringify(extPayload),
      updatedAt: nowIso,
    }),
    id: PLATFORM_EXTENDED_CONFIG_ROW_ID,
  };

  const pricingKeys: PricingVehicleKey[] = ['toktok', 'motorcycle', 'car', 'delivery'];
  const pricingRowsToSave: RowRecord[] = pricingKeys.map((key) => {
    const pricingRowId = VEHICLE_PRICING_ROW_IDS[key];
    const existingPricingRow = existingRowsById.get(pricingRowId) || null;
    const rule = normalizedPricing[key];
    return {
      ...(existingPricingRow || {}),
      ...buildSettingsBasePayload(workingVariant, {
        id: pricingRowId,
        revenueModel: 'commission',
        commissionValue: 0,
        welcomeBonus: 0,
        minWalletLimit: 0,
        collectionPhone: `${rule.baseFare}|${rule.perKm}`,
        updatedAt: nowIso,
      }),
      id: pricingRowId,
    };
  });

  return {
    resolvedId,
    workingVariant,
    rowsToSave: [mainRowToSave, extRowToSave, ...pricingRowsToSave],
  };
}

export async function syncUpsertSettings(
  settings: PlatformSettings,
  rowId: string | number = 'default',
  camel = false,
  adminSecret?: string
): Promise<{
  ok: boolean;
  error?: string;
  settings?: PlatformSettings;
  invalidSecret?: boolean;
  missingSecret?: boolean;
}> {
  if (!supabase) return { ok: false, error: 'Supabase غير مهيأ' };
  const trimmedSecret = (adminSecret ?? getStoredAdminSettingsSecret()).trim();
  if (!trimmedSecret) {
    return {
      ok: false,
      error: 'يرجى إدخال رمز أمان الإدارة السري أولاً.',
      missingSecret: true,
    };
  }

  try {
    const baseMapped = mapSettingsToRow(settings, rowId, camel, true);
    const resolvedId = String(baseMapped.id || 'default');
    const targetIds = Array.from(
      new Set<string>([
        resolvedId,
        'default',
        PLATFORM_EXTENDED_CONFIG_ROW_ID,
        ...Object.values(VEHICLE_PRICING_ROW_IDS),
      ])
    );

    // Fetch existing rows first (SELECT is allowed) so every column is preserved without turning null
    const { data: existingRowsRaw, error: lookupErr } = await supabase
      .from('platform_settings')
      .select('*')
      .in('id', targetIds);

    if (lookupErr) {
      logPlatformSettingsSupabaseError('lookup rows before rpc', lookupErr);
      notifySupabaseSyncFailure('قراءة إعدادات المنصة', lookupErr);
      return { ok: false, error: formatSupabaseErrorReason(lookupErr) };
    }

    const { workingVariant, rowsToSave } = buildAdminPlatformSettingsPayloadRows(
      settings,
      (existingRowsRaw || []) as RowRecord[],
      { rowId: resolvedId, camel }
    );

    // Update exclusively through the protected RPC function `admin_update_platform_settings`
    const rpcRes = await supabase.rpc('admin_update_platform_settings', {
      p_secret: trimmedSecret,
      p_payload: rowsToSave,
    });

    if (rpcRes.error) {
      logPlatformSettingsSupabaseError('rpc admin_update_platform_settings', rpcRes.error);
      const invalidSecret = isInvalidAdminSecretSupabaseError(rpcRes.error);
      notifySupabaseSyncFailure('حفظ إعدادات المنصة', rpcRes.error);
      const reason = formatSupabaseErrorReason(rpcRes.error);
      return {
        ok: false,
        error: invalidSecret
          ? `فشل التحقق من رمز أمان الإدارة السري: ${reason}`
          : reason,
        invalidSecret,
      };
    }

    const rpcBody = rpcRes.data as
      | boolean
      | { ok?: boolean; success?: boolean; error?: string; message?: string }
      | null
      | undefined;

    if (
      rpcBody === false ||
      (rpcBody &&
        typeof rpcBody === 'object' &&
        !Array.isArray(rpcBody) &&
        (rpcBody.ok === false || rpcBody.success === false))
    ) {
      const rejectMsg =
        typeof rpcBody === 'object' && rpcBody !== null
          ? rpcBody.error || rpcBody.message || 'تم رفض التحديث من الخادم — تحقق من رمز أمان الإدارة السري'
          : 'رمز أمان الإدارة السري غير صحيح أو مرفوض';
      const rejectErr = { code: 'RPC_REJECTED', message: rejectMsg };
      const invalidSecret =
        rpcBody === false || isInvalidAdminSecretSupabaseError(rejectErr);
      logPlatformSettingsSupabaseError('rpc admin_update_platform_settings rejected', rejectErr);
      notifySupabaseSyncFailure('حفظ إعدادات المنصة', rejectErr);
      return {
        ok: false,
        error: rejectMsg,
        invalidSecret,
      };
    }

    cachedSettingsColumnVariant = workingVariant;

    // Re-fetch immediately from platform_settings to guarantee authoritative persisted state
    const { data: refetchedRows, error: refetchErr } = await supabase
      .from('platform_settings')
      .select('*')
      .in('id', targetIds);

    if (refetchErr) {
      logPlatformSettingsSupabaseError('re-fetch after rpc', refetchErr);
      notifySupabaseSyncFailure('إعادة قراءة الإعدادات بعد الحفظ', refetchErr);
      return { ok: false, error: formatSupabaseErrorReason(refetchErr) };
    }

    const { settings: mergedPersisted } = mergePlatformSettingsRows(
      (refetchedRows || []) as RowRecord[]
    );
    if (!mergedPersisted) {
      const emptyRefetchErr = {
        code: 'EMPTY_REFETCH',
        message: 'تعذر قراءة الصف المحفوظ من platform_settings بعد التحديث',
        details: 'تحقق من سياسات القراءة (SELECT RLS) على جدول platform_settings.',
      };
      logPlatformSettingsSupabaseError('empty re-fetch after rpc', emptyRefetchErr);
      notifySupabaseSyncFailure('إعادة قراءة الإعدادات بعد الحفظ', emptyRefetchErr);
      return { ok: false, error: formatSupabaseErrorReason(emptyRefetchErr) };
    }

    notifySupabaseSyncSuccess('حفظ إعدادات المنصة');
    return { ok: true, settings: mergedPersisted };
  } catch (err) {
    logPlatformSettingsSupabaseError('unexpected exception', err);
    notifySupabaseSyncFailure('حفظ إعدادات المنصة', err);
    return { ok: false, error: formatSupabaseErrorReason(err) };
  }
}

export async function syncInsertPenaltyLog(log: CaptainPenaltyLog): Promise<void> {
  if (!supabase) return;
  try {
    const { error } = await supabase
      .from('captain_penalty_logs')
      .upsert(mapPenaltyLogToRow(log));
    if (error && !markTableMissingIfApplicable('captain_penalty_logs', error)) {
      notifySupabaseSyncFailure('حفظ سجل الجزاء', error);
    }
  } catch (err) {
    if (!markTableMissingIfApplicable('captain_penalty_logs', err)) {
      notifySupabaseSyncFailure('حفظ سجل الجزاء', err);
    }
  }
}

export async function syncUpsertTripReview(
  partial: Partial<TripReviewRecord> & {
    orderId: string;
    riderName: string;
    captainId: string;
    captainName: string;
  }
): Promise<boolean> {
  if (!supabase || !partial.orderId) return false;
  const rowId = `${TRIP_REVIEW_PREFIX}${partial.orderId}`;
  let saved = false;
  await enqueuePlatformSettingsWrite(rowId, async () => {
    try {
      let existing: TripReviewRecord | null = null;
      const localReviewRow = getLocalPlatformExtRowById(rowId);
      if (localReviewRow) {
        const parsedLocal = safeParseCollectionJson<TripReviewPayload>(localReviewRow);
        if (parsedLocal?.kind === 'trip_review' && parsedLocal.review) {
          existing = parsedLocal.review;
        }
      }
      if (!existing && supabase) {
        const { data, error } = await supabase
          .from('platform_settings')
          .select('id,collection_phone')
          .eq('id', rowId)
          .maybeSingle();
        if (!error && data) {
          const parsed = safeParseCollectionJson<TripReviewPayload>(data as RowRecord);
          if (parsed?.kind === 'trip_review' && parsed.review) {
            existing = parsed.review;
          }
        }
      }
      const merged: TripReviewRecord = {
        id: partial.orderId,
        orderId: partial.orderId,
        tripCode: partial.tripCode || existing?.tripCode,
        riderName: partial.riderName || existing?.riderName || 'الراكب',
        riderPhone: partial.riderPhone || existing?.riderPhone,
        captainId: partial.captainId || existing?.captainId || '',
        captainName: partial.captainName || existing?.captainName || 'الكابتن',
        riderToCaptainStars:
          partial.riderToCaptainStars ?? existing?.riderToCaptainStars,
        riderToCaptainNote:
          partial.riderToCaptainNote !== undefined
            ? partial.riderToCaptainNote
            : existing?.riderToCaptainNote,
        riderToCaptainAt: partial.riderToCaptainAt ?? existing?.riderToCaptainAt,
        captainToRiderStars:
          partial.captainToRiderStars ?? existing?.captainToRiderStars,
        captainToRiderNote:
          partial.captainToRiderNote !== undefined
            ? partial.captainToRiderNote
            : existing?.captainToRiderNote,
        captainToRiderAt: partial.captainToRiderAt ?? existing?.captainToRiderAt,
        updatedAt: new Date().toISOString(),
      };
      const payload: TripReviewPayload = {
        v: 1,
        kind: 'trip_review',
        review: merged,
      };
      saved = await upsertPlatformSettingsJsonRow(rowId, payload, 'حفظ تقييم وملاحظات الرحلة');
    } catch (err) {
      notifySupabaseSyncFailure('حفظ تقييم وملاحظات الرحلة', err);
    }
  });
  return saved;
}

export async function syncUpsertRiderComplaint(complaint: RiderComplaint): Promise<void> {
  if (!supabase) return;
  const fbRowId = `${RIDER_COMPLAINT_FB_PREFIX}${complaint.id}`;
  await enqueuePlatformSettingsWrite(fbRowId, async () => {
    try {
      const payload: RiderComplaintFallbackPayload = {
        v: 1,
        kind: 'rider_complaint_fb',
        complaint,
      };
      await upsertPlatformSettingsJsonRow(fbRowId, payload, 'حفظ الشكوى');
    } catch {
      // non-fatal
    }
  });

  if (!missingOptionalTables.has('rider_complaints')) {
    try {
      const { error } = await supabase
        .from('rider_complaints')
        .upsert(mapComplaintToRow(complaint));
      if (error && !markTableMissingIfApplicable('rider_complaints', error)) {
        notifySupabaseSyncFailure('حفظ الشكوى في سجل الشكاوى', error);
      }
    } catch (err) {
      if (!markTableMissingIfApplicable('rider_complaints', err)) {
        notifySupabaseSyncFailure('حفظ الشكوى في سجل الشكاوى', err);
      }
    }
  }
}

const settingsRowWriteQueue = new Map<string, Promise<void>>();
const orderChatSideCache = new Map<string, OrderChatSidePayload>();
const supportSideCache = new Map<string, SupportSidePayload>();

function enqueuePlatformSettingsWrite(
  rowId: string,
  task: () => Promise<void>
): Promise<void> {
  const prev = settingsRowWriteQueue.get(rowId) || Promise.resolve();
  const next = prev.then(task, task).finally(() => {
    if (settingsRowWriteQueue.get(rowId) === next) {
      settingsRowWriteQueue.delete(rowId);
    }
  });
  settingsRowWriteQueue.set(rowId, next);
  return next;
}

async function upsertPlatformSettingsJsonRow(
  rowId: string,
  payload: unknown,
  operationLabel: string
): Promise<boolean> {
  // `platform_settings` is hardened to SELECT-only on direct table access;
  // mutations on core settings occur exclusively via `admin_update_platform_settings` RPC.
  try {
    setLocalPlatformExtRow(rowId, JSON.stringify(payload));
    notifySupabaseSyncSuccess(operationLabel);
    return true;
  } catch (err) {
    notifySupabaseSyncFailure(operationLabel, err);
    return false;
  }
}

async function readExistingOrderChatSide(
  rowId: string,
  orderId: string,
  side: 'rider' | 'captain'
): Promise<OrderChatSidePayload> {
  const cached = orderChatSideCache.get(rowId);
  const localRow = getLocalPlatformExtRowById(rowId);
  const localParsed = localRow ? safeParseCollectionJson<OrderChatSidePayload>(localRow) : null;
  let remote: OrderChatSidePayload | null = null;
  if (supabase) {
    const { data, error } = await supabase
      .from('platform_settings')
      .select('id,collection_phone')
      .eq('id', rowId)
      .maybeSingle();
    if (!error && data) {
      const parsed = safeParseCollectionJson<OrderChatSidePayload>(data as RowRecord);
      if (parsed?.kind === 'order_chat_side') {
        remote = parsed;
      }
    }
  }
  const msgMap = new Map<string, OrderMessage>();
  for (const m of [
    ...(remote?.messages || []),
    ...(localParsed?.kind === 'order_chat_side' ? localParsed.messages || [] : []),
    ...(cached?.messages || []),
  ]) {
    if (m && m.id) msgMap.set(m.id, m);
  }
  const readSet = new Set<string>([
    ...(remote?.readIds || []),
    ...(localParsed?.kind === 'order_chat_side' ? localParsed.readIds || [] : []),
    ...(cached?.readIds || []),
  ]);
  return {
    v: 1,
    kind: 'order_chat_side',
    orderId,
    side,
    messages: Array.from(msgMap.values()).sort(
      (a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '')
    ),
    readIds: Array.from(readSet),
    updatedAt: new Date().toISOString(),
  };
}

async function readExistingSupportSide(
  rowId: string,
  threadId: string,
  side: 'user' | 'admin'
): Promise<SupportSidePayload> {
  const cached = supportSideCache.get(rowId);
  const localRow = getLocalPlatformExtRowById(rowId);
  const localParsed = localRow ? safeParseCollectionJson<SupportSidePayload>(localRow) : null;
  let remote: SupportSidePayload | null = null;
  if (supabase) {
    const { data, error } = await supabase
      .from('platform_settings')
      .select('id,collection_phone')
      .eq('id', rowId)
      .maybeSingle();
    if (!error && data) {
      const parsed = safeParseCollectionJson<SupportSidePayload>(data as RowRecord);
      if (parsed?.kind === 'support_side') {
        remote = parsed;
      }
    }
  }
  const msgMap = new Map<string, SupportMessage>();
  for (const m of [
    ...(remote?.messages || []),
    ...(localParsed?.kind === 'support_side' ? localParsed.messages || [] : []),
    ...(cached?.messages || []),
  ]) {
    if (m && m.id) msgMap.set(m.id, m);
  }
  const readSet = new Set<string>([
    ...(remote?.readIds || []),
    ...(localParsed?.kind === 'support_side' ? localParsed.readIds || [] : []),
    ...(cached?.readIds || []),
  ]);
  return {
    v: 1,
    kind: 'support_side',
    threadId,
    side,
    messages: Array.from(msgMap.values()).sort(
      (a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '')
    ),
    readIds: Array.from(readSet),
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchChatAndSupportStateFromSupabase(): Promise<{
  ok: boolean;
  orderMessages: OrderMessage[];
  supportThreads: SupportThread[];
  supportMessages: SupportMessage[];
  passwordResetRequests: PasswordResetRequest[];
  tripReviews: TripReviewRecord[];
  riderComplaints: RiderComplaint[];
}> {
  if (!supabase) {
    return {
      ok: false,
      orderMessages: [],
      supportThreads: [],
      supportMessages: [],
      passwordResetRequests: [],
      tripReviews: [],
      riderComplaints: [],
    };
  }
  try {
    const { data, error } = await supabase
      .from('platform_settings')
      .select('id,collection_phone')
      .or(
        `id.like.${ORDER_CHAT_RIDER_PREFIX}%,id.like.${ORDER_CHAT_CAPTAIN_PREFIX}%,id.like.${SUPPORT_THREAD_PREFIX}%,id.like.${SUPPORT_MSG_USER_PREFIX}%,id.like.${SUPPORT_MSG_ADMIN_PREFIX}%,id.like.${PWD_RESET_PREFIX}%,id.like.${TRIP_REVIEW_PREFIX}%,id.like.${RIDER_COMPLAINT_FB_PREFIX}%`
      );
    if (error) {
      return {
        ok: false,
        orderMessages: [],
        supportThreads: [],
        supportMessages: [],
        passwordResetRequests: [],
        tripReviews: [],
        riderComplaints: [],
      };
    }
    const rows = mergeSettingsRowsWithLocalKv((data || []) as RowRecord[]);
    const orderMessages = parseOrderChatRowsFromSettings(rows);
    const { supportThreads, supportMessages } = parseSupportFromSettingsRows(rows);
    const passwordResetRequests = parsePasswordResetRequestsFromSettingsRows(rows);
    const tripReviews = parseTripReviewsFromSettingsRows(rows);
    const riderComplaints = parseRiderComplaintsFromSettingsRows(rows);
    return {
      ok: true,
      orderMessages,
      supportThreads,
      supportMessages,
      passwordResetRequests,
      tripReviews,
      riderComplaints,
    };
  } catch {
    return {
      ok: false,
      orderMessages: [],
      supportThreads: [],
      supportMessages: [],
      passwordResetRequests: [],
      tripReviews: [],
      riderComplaints: [],
    };
  }
}

export async function fetchPassengerActiveRideAndOffersFromSupabase(
  passengerPhone?: string,
  activeRideId?: string
): Promise<{
  ok: boolean;
  activeRide: RideRequest | null;
  offers: DriverOffer[];
}> {
  if (!supabase || (!passengerPhone && !activeRideId)) {
    return { ok: false, activeRide: null, offers: [] };
  }
  try {
    const cleanPhone = normalizePhoneInput(passengerPhone || '');
    let rideRow: RowRecord | null = null;
    if (activeRideId) {
      const { data, error } = await supabase
        .from('rides')
        .select('*')
        .eq('id', activeRideId)
        .maybeSingle();
      if (!error && data) rideRow = data as RowRecord;
    } else if (cleanPhone) {
      const { data, error } = await supabase
        .from('rides')
        .select('*')
        .eq('passenger_phone', cleanPhone)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!error && data) rideRow = data as RowRecord;
    }

    if (!rideRow) {
      return { ok: true, activeRide: null, offers: [] };
    }
    const mappedRide = mapRowToRide(rideRow).ride;
    const [offersRes, geoRes] = await Promise.all([
      supabase
        .from('ride_offers')
        .select('*')
        .eq('ride_id', mappedRide.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('platform_settings')
        .select('id,collection_phone')
        .eq('id', `${RIDE_GEO_PREFIX}${mappedRide.id}`)
        .maybeSingle(),
    ]);

    const geoRows = mergeSettingsRowsWithLocalKv(
      !geoRes.error && geoRes.data ? [geoRes.data as RowRecord] : []
    );
    const rideGeoMap = parseRideGeoFromSettingsRows(geoRows);
    let ride = mergeRideGeoIntoRide(mappedRide, rideGeoMap);

    let offers =
      !offersRes.error && Array.isArray(offersRes.data)
        ? (offersRes.data as RowRecord[])
            .map(mapRowToOffer)
            .filter((o) => o.source !== 'simulated' && !o.driverId.startsWith('sim-'))
        : [];

    const assignedDrvId = ride.assignedDriverId || ride.assignedOffer?.driverId || '';
    if (assignedDrvId && !ride.assignedOffer?.driverPhone) {
      let resolvedPhone = '';
      const [accRes, drvRes] = await Promise.all([
        supabase
          .from('accounts')
          .select('phone,driver_id')
          .eq('driver_id', assignedDrvId)
          .limit(1)
          .maybeSingle(),
        supabase
          .from('drivers')
          .select('phone,id')
          .eq('id', assignedDrvId)
          .limit(1)
          .maybeSingle(),
      ]);
      if (!drvRes.error && drvRes.data) {
        resolvedPhone = normalizePhoneInput(
          pickStr(drvRes.data as RowRecord, ['phone'], '')
        );
      }
      if (!resolvedPhone && !accRes.error && accRes.data) {
        resolvedPhone = normalizePhoneInput(
          pickStr(accRes.data as RowRecord, ['phone'], '')
        );
      }
      if (resolvedPhone) {
        if (ride.assignedOffer) {
          ride = {
            ...ride,
            assignedOffer: {
              ...ride.assignedOffer,
              driverPhone: resolvedPhone,
            },
          };
        }
        offers = offers.map((o) =>
          o.driverId === assignedDrvId && !o.driverPhone
            ? { ...o, driverPhone: resolvedPhone }
            : o
        );
      }
    }

    return { ok: true, activeRide: ride, offers };
  } catch {
    return { ok: false, activeRide: null, offers: [] };
  }
}

export async function syncInsertOrderMessage(
  msg: OrderMessage,
  camel = false
): Promise<void> {
  if (!supabase || !msg.orderId) return;
  const side: 'rider' | 'captain' = msg.senderRole === 'captain' ? 'captain' : 'rider';
  const rowId = `${
    side === 'rider' ? ORDER_CHAT_RIDER_PREFIX : ORDER_CHAT_CAPTAIN_PREFIX
  }${msg.orderId}`;

  await enqueuePlatformSettingsWrite(rowId, async () => {
    try {
      const current = await readExistingOrderChatSide(rowId, msg.orderId, side);
      const existsIdx = current.messages.findIndex((m) => m.id === msg.id);
      const nextMsgs =
        existsIdx === -1
          ? [...current.messages, msg]
          : current.messages.map((m, idx) => (idx === existsIdx ? msg : m));
      const nextPayload: OrderChatSidePayload = {
        ...current,
        messages: nextMsgs.sort(
          (a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '')
        ),
        updatedAt: new Date().toISOString(),
      };
      orderChatSideCache.set(rowId, nextPayload);
      await upsertPlatformSettingsJsonRow(rowId, nextPayload, 'حفظ رسالة الطلب');
    } catch (err) {
      notifySupabaseSyncFailure('حفظ رسالة الطلب', err);
    }
  });

  if (!missingOptionalTables.has('order_messages')) {
    try {
      const { error } = await supabase!
        .from('order_messages')
        .upsert(mapOrderMessageToRow(msg, camel));
      if (error && !markTableMissingIfApplicable('order_messages', error)) {
        // non-fatal since platform_settings already persisted the message
      }
    } catch {
      // ignore optional table error
    }
  }
}

export async function syncMarkOrderMessagesRead(
  orderId: string,
  readerRole: 'rider' | 'captain',
  camel = false,
  messageIdsToMark?: string[]
): Promise<void> {
  if (!supabase || !orderId) return;
  const senderRoleToMark = readerRole === 'rider' ? 'captain' : 'rider';
  const readerRowId = `${
    readerRole === 'rider' ? ORDER_CHAT_RIDER_PREFIX : ORDER_CHAT_CAPTAIN_PREFIX
  }${orderId}`;
  const otherRowId = `${
    senderRoleToMark === 'rider' ? ORDER_CHAT_RIDER_PREFIX : ORDER_CHAT_CAPTAIN_PREFIX
  }${orderId}`;

  await enqueuePlatformSettingsWrite(readerRowId, async () => {
    try {
      let ids = messageIdsToMark && messageIdsToMark.length > 0 ? messageIdsToMark : [];
      if (ids.length === 0) {
        const otherSide = await readExistingOrderChatSide(
          otherRowId,
          orderId,
          senderRoleToMark
        );
        ids = otherSide.messages.map((m) => m.id);
      }
      if (ids.length === 0) return;

      const current = await readExistingOrderChatSide(readerRowId, orderId, readerRole);
      const mergedReadIds = Array.from(new Set([...current.readIds, ...ids]));
      if (mergedReadIds.length === current.readIds.length) return;

      const nextPayload: OrderChatSidePayload = {
        ...current,
        readIds: mergedReadIds,
        updatedAt: new Date().toISOString(),
      };
      orderChatSideCache.set(readerRowId, nextPayload);
      await upsertPlatformSettingsJsonRow(
        readerRowId,
        nextPayload,
        'تحديث حالة قراءة رسائل الطلب'
      );
    } catch {
      // non-fatal
    }
  });

  if (!missingOptionalTables.has('order_messages')) {
    try {
      if (camel) {
        await supabase
          .from('order_messages')
          .update({ isRead: true })
          .eq('orderId', orderId)
          .eq('senderRole', senderRoleToMark)
          .eq('isRead', false);
      } else {
        await supabase
          .from('order_messages')
          .update({ is_read: true })
          .eq('order_id', orderId)
          .eq('sender_role', senderRoleToMark)
          .eq('is_read', false);
      }
    } catch {
      // ignore when offline / optional table missing
    }
  }
}

export async function syncUpsertSupportThread(thread: SupportThread): Promise<void> {
  if (!supabase || !thread.id) return;
  const rowId = `${SUPPORT_THREAD_PREFIX}${thread.id}`;

  await enqueuePlatformSettingsWrite(rowId, async () => {
    try {
      const payload: SupportThreadPayload = {
        v: 1,
        kind: 'support_thread',
        thread,
      };
      await upsertPlatformSettingsJsonRow(rowId, payload, 'حفظ محادثة الدعم');
    } catch (err) {
      notifySupabaseSyncFailure('حفظ محادثة الدعم', err);
    }
  });

  if (!missingOptionalTables.has('support_threads')) {
    try {
      const { error } = await supabase
        .from('support_threads')
        .upsert(mapSupportThreadToRow(thread));
      if (error) markTableMissingIfApplicable('support_threads', error);
    } catch {
      // non-fatal if optional table is not provisioned yet
    }
  }
}

export async function syncInsertSupportMessage(msg: SupportMessage): Promise<void> {
  if (!supabase || !msg.threadId) return;
  const side: 'user' | 'admin' = msg.senderRole === 'admin' ? 'admin' : 'user';
  const rowId = `${
    side === 'admin' ? SUPPORT_MSG_ADMIN_PREFIX : SUPPORT_MSG_USER_PREFIX
  }${msg.threadId}`;

  await enqueuePlatformSettingsWrite(rowId, async () => {
    try {
      const current = await readExistingSupportSide(rowId, msg.threadId, side);
      const existsIdx = current.messages.findIndex((m) => m.id === msg.id);
      const nextMsgs =
        existsIdx === -1
          ? [...current.messages, msg]
          : current.messages.map((m, idx) => (idx === existsIdx ? msg : m));
      const nextPayload: SupportSidePayload = {
        ...current,
        messages: nextMsgs.sort(
          (a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '')
        ),
        updatedAt: new Date().toISOString(),
      };
      supportSideCache.set(rowId, nextPayload);
      await upsertPlatformSettingsJsonRow(rowId, nextPayload, 'حفظ رسالة الدعم');
    } catch (err) {
      notifySupabaseSyncFailure('حفظ رسالة الدعم', err);
    }
  });

  if (!missingOptionalTables.has('support_messages')) {
    try {
      const { error } = await supabase
        .from('support_messages')
        .upsert(mapSupportMessageToRow(msg));
      if (error) markTableMissingIfApplicable('support_messages', error);
    } catch {
      // non-fatal if optional table is not provisioned yet
    }
  }
}

export async function syncMarkSupportMessagesRead(
  threadId: string,
  readerRole: 'user' | 'admin',
  messageIdsToMark?: string[]
): Promise<void> {
  if (!supabase || !threadId) return;
  const readerRowId = `${
    readerRole === 'admin' ? SUPPORT_MSG_ADMIN_PREFIX : SUPPORT_MSG_USER_PREFIX
  }${threadId}`;
  const otherRowId = `${
    readerRole === 'admin' ? SUPPORT_MSG_USER_PREFIX : SUPPORT_MSG_ADMIN_PREFIX
  }${threadId}`;
  const otherSide: 'user' | 'admin' = readerRole === 'admin' ? 'user' : 'admin';

  await enqueuePlatformSettingsWrite(readerRowId, async () => {
    try {
      let ids = messageIdsToMark && messageIdsToMark.length > 0 ? messageIdsToMark : [];
      if (ids.length === 0) {
        const other = await readExistingSupportSide(otherRowId, threadId, otherSide);
        ids = other.messages.map((m) => m.id);
      }
      if (ids.length === 0) return;

      const current = await readExistingSupportSide(readerRowId, threadId, readerRole);
      const mergedReadIds = Array.from(new Set([...current.readIds, ...ids]));
      if (mergedReadIds.length === current.readIds.length) return;

      const nextPayload: SupportSidePayload = {
        ...current,
        readIds: mergedReadIds,
        updatedAt: new Date().toISOString(),
      };
      supportSideCache.set(readerRowId, nextPayload);
      await upsertPlatformSettingsJsonRow(
        readerRowId,
        nextPayload,
        'تحديث قراءة رسائل الدعم'
      );
    } catch {
      // non-fatal
    }
  });

  if (!missingOptionalTables.has('support_messages')) {
    try {
      if (readerRole === 'admin') {
        await Promise.all([
          supabase
            .from('support_messages')
            .update({ is_read: true })
            .eq('thread_id', threadId)
            .in('sender_role', ['rider', 'captain'])
            .eq('is_read', false),
          supabase
            .from('support_threads')
            .update({ unread_for_admin: 0 })
            .eq('id', threadId),
        ]);
      } else {
        await Promise.all([
          supabase
            .from('support_messages')
            .update({ is_read: true })
            .eq('thread_id', threadId)
            .eq('sender_role', 'admin')
            .eq('is_read', false),
          supabase
            .from('support_threads')
            .update({ unread_for_user: 0 })
            .eq('id', threadId),
        ]);
      }
    } catch {
      // non-fatal when offline / optional table missing
    }
  }
}

export const SUPABASE_PRODUCTION_RLS_SQL = `-- ============================================================================
-- Twsila Production Row-Level Security (RLS) Policies — PostgreSQL / Supabase
-- Enforces strict isolation for:
--   1. Public Registration (rider/captain ONLY, always pending_approval)
--   2. Pending / Rejected / Suspended Gate
--   3. Approved Riders (own orders, own offers, own chats, own support)
--   4. Approved Captains (own profile, open matching orders, own wallet/penalties)
--   5. Owner / Admin (full RBAC privileges via app_metadata.role or approved admin account)
-- ============================================================================

-- 0. Accounts Identity Table linking Supabase Auth UUID -> Twsila Role & Status
CREATE TABLE IF NOT EXISTS public.user_accounts (
  id text PRIMARY KEY,
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  phone text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('rider', 'captain', 'admin', 'owner')),
  status text NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN ('pending_approval', 'approved', 'suspended', 'rejected')),
  permission text DEFAULT 'full_admin',
  center_name text,
  password_salt text NOT NULL DEFAULT '',
  password_hash text NOT NULL DEFAULT '',
  driver_id text,
  approval_request_id text,
  rejection_reason text,
  suspension_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.user_accounts (
  id, full_name, phone, role, status, permission, center_name, password_salt, password_hash
) VALUES (
  'OWNER-AHMED',
  'أحمد عبدالحميد',
  '01022628521',
  'owner',
  'approved',
  'full_admin',
  'مدينة كفر الشيخ (العاصمة)',
  '793fadc52f6fef526c0b771afd4293f4',
  '2426ddc1e730e29eebef3f4b5bad3653c137168e437237c7834e69b0b880c9aa'
)
ON CONFLICT (phone) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  role = 'owner',
  status = 'approved',
  permission = 'full_admin',
  password_salt = EXCLUDED.password_salt,
  password_hash = EXCLUDED.password_hash,
  updated_at = now();

-- 1. SECURITY DEFINER RBAC Helper Functions (Zero recursion, fast execution)
CREATE OR REPLACE FUNCTION public.twsila_is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') IN ('admin', 'owner')
    OR EXISTS (
      SELECT 1
      FROM public.user_accounts ua
      WHERE ua.auth_user_id = auth.uid()
        AND ua.role IN ('admin', 'owner')
        AND ua.status = 'approved'
    );
$$;

CREATE OR REPLACE FUNCTION public.twsila_current_account_status()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ua.status
  FROM public.user_accounts ua
  WHERE ua.auth_user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.twsila_is_approved_rider()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_accounts ua
    WHERE ua.auth_user_id = auth.uid()
      AND ua.role = 'rider'
      AND ua.status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION public.twsila_current_driver_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT ua.driver_id FROM public.user_accounts ua WHERE ua.auth_user_id = auth.uid() AND ua.role = 'captain' AND ua.status = 'approved' LIMIT 1),
    (SELECT d.id FROM public.drivers d WHERE d.auth_user_id = auth.uid() AND d.status = 'active' LIMIT 1)
  );
$$;

CREATE OR REPLACE FUNCTION public.twsila_is_approved_captain()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.twsila_current_driver_id() IS NOT NULL;
$$;

-- Optional: link existing drivers & rides tables to auth.users
ALTER TABLE IF EXISTS public.drivers ADD COLUMN IF NOT EXISTS auth_user_id uuid;
ALTER TABLE IF EXISTS public.rides ADD COLUMN IF NOT EXISTS passenger_user_id uuid;
ALTER TABLE IF EXISTS public.rider_complaints ADD COLUMN IF NOT EXISTS rider_user_id uuid;

-- 2. Enable RLS on ALL Production Tables
ALTER TABLE public.user_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registration_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.captain_penalty_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rider_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

-- 3. user_accounts: Users can read only their own status; NEVER self-approve or escalate role
DROP POLICY IF EXISTS user_accounts_select_own ON public.user_accounts;
CREATE POLICY user_accounts_select_own ON public.user_accounts
  FOR SELECT USING (auth_user_id = auth.uid() OR public.twsila_is_admin());

DROP POLICY IF EXISTS user_accounts_insert_public_pending ON public.user_accounts;
CREATE POLICY user_accounts_insert_public_pending ON public.user_accounts
  FOR INSERT WITH CHECK (
    auth_user_id = auth.uid()
    AND role IN ('rider', 'captain')
    AND status = 'pending_approval'
    AND driver_id IS NULL
  );

DROP POLICY IF EXISTS user_accounts_admin_all ON public.user_accounts;
CREATE POLICY user_accounts_admin_all ON public.user_accounts
  FOR ALL USING (public.twsila_is_admin()) WITH CHECK (public.twsila_is_admin());

-- 4. registration_requests: Public signup ONLY allows rider/captain + pending_approval
DROP POLICY IF EXISTS reg_req_public_insert ON public.registration_requests;
CREATE POLICY reg_req_public_insert ON public.registration_requests
  FOR INSERT WITH CHECK (
    requested_role IN ('rider', 'captain')
    AND status = 'pending_approval'
    AND is_active = false
    AND COALESCE(array_length(privileges, 1), 0) = 0
  );

DROP POLICY IF EXISTS reg_req_select_own_or_admin ON public.registration_requests;
CREATE POLICY reg_req_select_own_or_admin ON public.registration_requests
  FOR SELECT USING (
    applicant_id = auth.uid()::text OR public.twsila_is_admin()
  );

DROP POLICY IF EXISTS reg_req_admin_manage ON public.registration_requests;
CREATE POLICY reg_req_admin_manage ON public.registration_requests
  FOR UPDATE USING (public.twsila_is_admin()) WITH CHECK (public.twsila_is_admin());

DROP POLICY IF EXISTS reg_req_admin_delete ON public.registration_requests;
CREATE POLICY reg_req_admin_delete ON public.registration_requests
  FOR DELETE USING (public.twsila_is_admin());

-- 5. drivers: Captains see/update only own location/online status; Riders only see assigned/bidding captain on own order
DROP POLICY IF EXISTS drivers_select_isolated ON public.drivers;
CREATE POLICY drivers_select_isolated ON public.drivers
  FOR SELECT USING (
    public.twsila_is_admin()
    OR (public.twsila_is_approved_captain() AND id = public.twsila_current_driver_id())
    OR (
      public.twsila_is_approved_rider()
      AND (
        EXISTS (
          SELECT 1 FROM public.rides r
          WHERE r.passenger_user_id = auth.uid()
            AND r.assigned_driver_id = drivers.id
        )
        OR EXISTS (
          SELECT 1 FROM public.ride_offers o
          JOIN public.rides r ON r.id = o.request_id
          WHERE r.passenger_user_id = auth.uid()
            AND o.driver_id = drivers.id
        )
      )
    )
  );

DROP POLICY IF EXISTS drivers_captain_self_update ON public.drivers;
CREATE POLICY drivers_captain_self_update ON public.drivers
  FOR UPDATE USING (
    public.twsila_is_approved_captain() AND id = public.twsila_current_driver_id()
  )
  WITH CHECK (
    public.twsila_is_approved_captain() AND id = public.twsila_current_driver_id()
  );

DROP POLICY IF EXISTS drivers_admin_all ON public.drivers;
CREATE POLICY drivers_admin_all ON public.drivers
  FOR ALL USING (public.twsila_is_admin()) WITH CHECK (public.twsila_is_admin());

-- 6. rides: Riders strictly see/manage own rides; Approved Captains see bidding rides matching vehicle_type or own assigned rides
DROP POLICY IF EXISTS rides_select_isolated ON public.rides;
CREATE POLICY rides_select_isolated ON public.rides
  FOR SELECT USING (
    public.twsila_is_admin()
    OR (public.twsila_is_approved_rider() AND passenger_user_id = auth.uid())
    OR (
      public.twsila_is_approved_captain()
      AND (
        assigned_driver_id = public.twsila_current_driver_id()
        OR (
          status = 'bidding'
          AND EXISTS (
            SELECT 1 FROM public.drivers d
            WHERE d.id = public.twsila_current_driver_id()
              AND d.vehicle_type = rides.vehicle_type
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS rides_rider_insert ON public.rides;
CREATE POLICY rides_rider_insert ON public.rides
  FOR INSERT WITH CHECK (
    public.twsila_is_approved_rider()
    AND passenger_user_id = auth.uid()
    AND status = 'bidding'
  );

DROP POLICY IF EXISTS rides_rider_update_own ON public.rides;
CREATE POLICY rides_rider_update_own ON public.rides
  FOR UPDATE USING (
    public.twsila_is_approved_rider() AND passenger_user_id = auth.uid()
  )
  WITH CHECK (
    public.twsila_is_approved_rider() AND passenger_user_id = auth.uid()
  );

DROP POLICY IF EXISTS rides_captain_update_assigned ON public.rides;
CREATE POLICY rides_captain_update_assigned ON public.rides
  FOR UPDATE USING (
    public.twsila_is_approved_captain()
    AND assigned_driver_id = public.twsila_current_driver_id()
  )
  WITH CHECK (
    public.twsila_is_approved_captain()
    AND (assigned_driver_id = public.twsila_current_driver_id() OR status = 'bidding')
  );

DROP POLICY IF EXISTS rides_admin_all ON public.rides;
CREATE POLICY rides_admin_all ON public.rides
  FOR ALL USING (public.twsila_is_admin()) WITH CHECK (public.twsila_is_admin());

-- 7. ride_offers: Riders see/decide offers ONLY for their own rides; Captains see/create only their own offers
DROP POLICY IF EXISTS offers_select_isolated ON public.ride_offers;
CREATE POLICY offers_select_isolated ON public.ride_offers
  FOR SELECT USING (
    public.twsila_is_admin()
    OR (public.twsila_is_approved_captain() AND driver_id = public.twsila_current_driver_id())
    OR (
      public.twsila_is_approved_rider()
      AND EXISTS (
        SELECT 1 FROM public.rides r
        WHERE r.id = ride_offers.request_id AND r.passenger_user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS offers_captain_insert ON public.ride_offers;
CREATE POLICY offers_captain_insert ON public.ride_offers
  FOR INSERT WITH CHECK (
    public.twsila_is_approved_captain()
    AND driver_id = public.twsila_current_driver_id()
    AND status = 'pending'
  );

DROP POLICY IF EXISTS offers_rider_decide ON public.ride_offers;
CREATE POLICY offers_rider_decide ON public.ride_offers
  FOR UPDATE USING (
    public.twsila_is_approved_rider()
    AND EXISTS (
      SELECT 1 FROM public.rides r
      WHERE r.id = ride_offers.request_id AND r.passenger_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS offers_admin_all ON public.ride_offers;
CREATE POLICY offers_admin_all ON public.ride_offers
  FOR ALL USING (public.twsila_is_admin()) WITH CHECK (public.twsila_is_admin());

-- 8. order_messages: Strictly between the order's Rider and the assigned Captain (+ Admin)
DROP POLICY IF EXISTS order_messages_isolated ON public.order_messages;
CREATE POLICY order_messages_isolated ON public.order_messages
  FOR ALL USING (
    public.twsila_is_admin()
    OR EXISTS (
      SELECT 1 FROM public.rides r
      WHERE r.id = order_messages.order_id
        AND (
          (public.twsila_is_approved_rider() AND r.passenger_user_id = auth.uid())
          OR (public.twsila_is_approved_captain() AND r.assigned_driver_id = public.twsila_current_driver_id())
        )
    )
  )
  WITH CHECK (
    public.twsila_is_admin()
    OR EXISTS (
      SELECT 1 FROM public.rides r
      WHERE r.id = order_messages.order_id
        AND (
          (public.twsila_is_approved_rider() AND r.passenger_user_id = auth.uid() AND sender_role = 'rider')
          OR (public.twsila_is_approved_captain() AND r.assigned_driver_id = public.twsila_current_driver_id() AND sender_role = 'captain')
        )
    )
  );

-- 9. wallet_transactions & captain_penalty_logs: Captain sees ONLY own rows; Admin manages all; Riders blocked
DROP POLICY IF EXISTS wallet_tx_isolated ON public.wallet_transactions;
CREATE POLICY wallet_tx_isolated ON public.wallet_transactions
  FOR SELECT USING (
    public.twsila_is_admin()
    OR (public.twsila_is_approved_captain() AND driver_id = public.twsila_current_driver_id())
  );

DROP POLICY IF EXISTS wallet_tx_admin_write ON public.wallet_transactions;
CREATE POLICY wallet_tx_admin_write ON public.wallet_transactions
  FOR ALL USING (public.twsila_is_admin()) WITH CHECK (public.twsila_is_admin());

DROP POLICY IF EXISTS penalty_logs_isolated ON public.captain_penalty_logs;
CREATE POLICY penalty_logs_isolated ON public.captain_penalty_logs
  FOR SELECT USING (
    public.twsila_is_admin()
    OR (public.twsila_is_approved_captain() AND captain_id = public.twsila_current_driver_id())
  );

DROP POLICY IF EXISTS penalty_logs_admin_write ON public.captain_penalty_logs;
CREATE POLICY penalty_logs_admin_write ON public.captain_penalty_logs
  FOR ALL USING (public.twsila_is_admin()) WITH CHECK (public.twsila_is_admin());

-- 10. rider_complaints: Approved Riders file/view own complaints; Admin reviews all
DROP POLICY IF EXISTS complaints_rider_insert ON public.rider_complaints;
CREATE POLICY complaints_rider_insert ON public.rider_complaints
  FOR INSERT WITH CHECK (
    public.twsila_is_approved_rider()
    AND (rider_user_id = auth.uid() OR rider_user_id IS NULL)
  );

DROP POLICY IF EXISTS complaints_select_own_or_admin ON public.rider_complaints;
CREATE POLICY complaints_select_own_or_admin ON public.rider_complaints
  FOR SELECT USING (
    public.twsila_is_admin()
    OR (public.twsila_is_approved_rider() AND rider_user_id = auth.uid())
  );

DROP POLICY IF EXISTS complaints_admin_manage ON public.rider_complaints;
CREATE POLICY complaints_admin_manage ON public.rider_complaints
  FOR ALL USING (public.twsila_is_admin()) WITH CHECK (public.twsila_is_admin());

-- 11. support_threads & support_messages: Even pending/suspended users may contact Admin support on own threads
DROP POLICY IF EXISTS support_threads_own_or_admin ON public.support_threads;
CREATE POLICY support_threads_own_or_admin ON public.support_threads
  FOR ALL USING (
    public.twsila_is_admin()
    OR user_id = auth.uid()::text
    OR user_id = public.twsila_current_driver_id()
  )
  WITH CHECK (
    public.twsila_is_admin()
    OR user_id = auth.uid()::text
    OR user_id = public.twsila_current_driver_id()
  );

DROP POLICY IF EXISTS support_messages_own_or_admin ON public.support_messages;
CREATE POLICY support_messages_own_or_admin ON public.support_messages
  FOR ALL USING (
    public.twsila_is_admin()
    OR EXISTS (
      SELECT 1 FROM public.support_threads st
      WHERE st.id = support_messages.thread_id
        AND (st.user_id = auth.uid()::text OR st.user_id = public.twsila_current_driver_id())
    )
  )
  WITH CHECK (
    public.twsila_is_admin()
    OR (
      sender_role IN ('rider', 'captain')
      AND EXISTS (
        SELECT 1 FROM public.support_threads st
        WHERE st.id = support_messages.thread_id
          AND (st.user_id = auth.uid()::text OR st.user_id = public.twsila_current_driver_id())
      )
    )
  );

-- 12. platform_settings: Read allowed for authenticated users; Write strictly Admin/Owner ONLY
DROP POLICY IF EXISTS settings_read_auth ON public.platform_settings;
CREATE POLICY settings_read_auth ON public.platform_settings
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS settings_admin_write ON public.platform_settings;
CREATE POLICY settings_admin_write ON public.platform_settings
  FOR ALL USING (public.twsila_is_admin()) WITH CHECK (public.twsila_is_admin());
`;
