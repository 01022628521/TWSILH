import { getCenterById } from '../data/kfsLocations';
import {
  INITIAL_COMPLETED_TRIPS,
  INITIAL_DRIVERS,
  INITIAL_OPEN_REQUESTS,
  INITIAL_SETTINGS,
  INITIAL_TRANSACTIONS,
} from '../data/seedData';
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
  PenaltyReasonType,
  PlatformSettings,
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
  TripScope,
  TripStatus,
  UserAccountRole,
  VehicleType,
  WalletTransaction,
} from '../types';
import { normalizePhoneInput, verifyPasswordAgainstRecord } from './authSecurity';
import { sanitizeAvatarUrl } from './avatarUpload';
import { sanitizeBrandLogoUrl } from './gsheetsSync';
import { sanitizeSupportAttachmentUrl } from './supportAttachment';
import { supabase } from './supabase';

export type RowRecord = Record<string, unknown>;

export interface SupabaseSyncEvent {
  ok: boolean;
  operation: string;
  reason?: string;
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

function isTransientSupabaseError(err: unknown): boolean {
  if (!err) return false;
  const msg =
    typeof err === 'string'
      ? err
      : typeof (err as { message?: unknown })?.message === 'string'
      ? String((err as { message?: string }).message)
      : '';
  const name =
    typeof (err as { name?: unknown })?.name === 'string'
      ? String((err as { name?: string }).name)
      : '';
  return (
    name === 'AbortError' ||
    /AbortError|signal is aborted|timed out/i.test(msg)
  );
}

function formatSupabaseErrorReason(err: unknown): string {
  if (!err) return 'خطأ غير معروف';
  const rec = err as { code?: string; message?: string; status?: number };
  const code = rec.code ? String(rec.code) : '';
  const msg = rec.message ? String(rec.message) : String(err);
  if (code === '42501' || /permission denied/i.test(msg)) {
    return 'رفض صلاحيات الوصول (RLS 42501)';
  }
  if (rec.status === 401 || /invalid api key|jwt/i.test(msg)) {
    return 'مفتاح Supabase غير صالح أو منتهي الصلاحية';
  }
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return 'تعذر الاتصال بخادم Supabase (فشل الشبكة)';
  }
  return code ? `${msg} (${code})` : msg;
}

function notifySupabaseSyncSuccess(operation: string): void {
  syncListeners.forEach((listener) => listener({ ok: true, operation }));
}

function notifySupabaseSyncFailure(operation: string, err: unknown): void {
  if (isTransientSupabaseError(err)) return;
  const reason = formatSupabaseErrorReason(err);
  syncListeners.forEach((listener) =>
    listener({ ok: false, operation, reason })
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

export function mapRowToDriver(row: RowRecord): Driver {
  const vRaw = pickStr(row, ['vehicle_type', 'vehicleType'], 'toktok');
  const vehicleType: VehicleType =
    vRaw === 'toktok' || vRaw === 'motorcycle' || vRaw === 'car' ? vRaw : 'car';
  const statusRaw = pickStr(row, ['status'], 'active');
  const status: DriverAccountStatus = statusRaw === 'suspended' ? 'suspended' : 'active';

  return {
    id: pickStr(row, ['id'], `drv-${Date.now()}`),
    name: pickStr(row, ['name'], 'كابتن'),
    phone: pickStr(row, ['phone'], ''),
    centerName: pickStr(row, ['center_name', 'centerName'], 'مدينة كفر الشيخ (العاصمة)'),
    vehicleType,
    carModel: pickStr(row, ['car_model', 'carModel'], ''),
    plateNumber: pickStr(row, ['plate_number', 'plateNumber'], ''),
    carColor: pickStr(row, ['car_color', 'carColor'], 'أبيض'),
    rating: pickNum(row, ['rating'], 5.0),
    ratingCount: pickNum(row, ['rating_count', 'ratingCount'], 1),
    completedTrips: pickNum(row, ['completed_trips', 'completedTrips'], 0),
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
      return 'verified';
    })(),
    isVerified:
      row.is_verified != null || row.isVerified != null
        ? pickBool(row, ['is_verified', 'isVerified'], true)
        : pickStr(row, ['doc_status', 'docStatus'], 'verified') === 'verified',
    penaltyPoints:
      row.penalty_points != null || row.penaltyPoints != null
        ? pickNum(row, ['penalty_points', 'penaltyPoints'], 0)
        : 0,
    reliabilityScore:
      row.reliability_score != null || row.reliabilityScore != null
        ? pickNum(row, ['reliability_score', 'reliabilityScore'], 100)
        : 100,
    accountStatus: (() => {
      const a = pickStr(row, ['account_status', 'accountStatus'], 'active');
      if (a === 'warning' || a === 'suspended_review') return a as CaptainReliabilityStatus;
      return 'active';
    })(),
    complaintsCount:
      row.complaints_count != null || row.complaintsCount != null
        ? pickNum(row, ['complaints_count', 'complaintsCount'], 0)
        : 0,
    needsAdminReview: pickBool(row, ['needs_admin_review', 'needsAdminReview'], false),
    passwordSalt: pickStr(row, ['password_salt', 'passwordSalt'], '') || undefined,
    passwordHash: pickStr(row, ['password_hash', 'passwordHash'], '') || undefined,
    password: pickStr(row, ['password'], '') || undefined,
  };
}

export function mapDriverToRow(driver: Driver, camelCase = false, includeExtended = true): RowRecord {
  const resolvedLicenseUrl =
    sanitizeAvatarUrl(driver.licenseDocUrl || driver.licenseImageDataUrl || '') || null;
  const resolvedVerified =
    typeof driver.isVerified === 'boolean'
      ? driver.isVerified
      : (driver.docStatus ?? 'verified') === 'verified';

  if (camelCase) {
    if (includeExtended) {
      return {
        ...driver,
        licenseDocUrl: resolvedLicenseUrl ?? undefined,
        isVerified: resolvedVerified,
      };
    }
    const {
      current_zone_id: _z,
      currentZoneName: _zn,
      currentLat: _lat,
      currentLng: _lng,
      searchRadiusKm: _sr,
      avatarUrl: _av,
      licenseDocUrl: _ldu,
      licenseImageDataUrl: _lid,
      licenseFileName: _lfn,
      docStatus: _ds,
      isVerified: _iv,
      penaltyPoints: _pp,
      reliabilityScore: _rs,
      accountStatus: _as,
      complaintsCount: _cc,
      needsAdminReview: _nar,
      passwordSalt: _ps,
      passwordHash: _ph,
      password: _pw,
      ...base
    } = driver;
    return base;
  }
  const baseRow: RowRecord = {
    id: driver.id,
    name: driver.name,
    phone: driver.phone,
    center_name: driver.centerName,
    vehicle_type: driver.vehicleType,
    car_model: driver.carModel,
    plate_number: driver.plateNumber,
    car_color: driver.carColor,
    rating: driver.rating,
    rating_count: driver.ratingCount,
    completed_trips: driver.completedTrips,
    wallet_balance: driver.walletBalance,
    status: driver.status,
    is_online: driver.isOnline,
  };
  if (!includeExtended) return baseRow;
  return {
    ...baseRow,
    avatar_url: driver.avatarUrl ?? null,
    license_doc_url: resolvedLicenseUrl,
    is_verified: resolvedVerified,
    current_zone_id: driver.current_zone_id ?? null,
    current_zone_name: driver.currentZoneName ?? null,
    current_lat: driver.currentLat ?? null,
    current_lng: driver.currentLng ?? null,
    search_radius_km: driver.searchRadiusKm ?? null,
    penalty_points: driver.penaltyPoints ?? 0,
    reliability_score: driver.reliabilityScore ?? 100,
    account_status: driver.accountStatus ?? 'active',
    complaints_count: driver.complaintsCount ?? 0,
    needs_admin_review: driver.needsAdminReview ?? false,
    ...(driver.passwordSalt ? { password_salt: driver.passwordSalt } : {}),
    ...(driver.passwordHash ? { password_hash: driver.passwordHash } : {}),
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
    requestId: pickStr(row, ['request_id', 'ride_id', 'requestId'], ''),
    driverId: pickStr(row, ['driver_id', 'driverId'], ''),
    driverName: pickStr(row, ['driver_name', 'driverName'], 'كابتن'),
    avatarUrl:
      sanitizeAvatarUrl(pickStr(row, ['avatar_url', 'avatarUrl'], '')) || undefined,
    carModel: pickStr(row, ['car_model', 'carModel'], ''),
    plateNumber: pickStr(row, ['plate_number', 'plateNumber'], ''),
    carColor: pickStr(row, ['car_color', 'carColor'], ''),
    rating: pickNum(row, ['rating'], 4.9),
    totalTrips: pickNum(row, ['total_trips', 'totalTrips'], 0),
    etaMinutes: pickNum(row, ['eta_minutes', 'etaMinutes'], 3),
    proposedFare: pickNum(row, ['proposed_fare', 'proposedFare'], 15),
    isPassengerPrice: pickBool(row, ['is_passenger_price', 'isPassengerPrice'], false),
    status,
    createdAt: pickStr(row, ['created_at', 'createdAt'], 'الآن'),
    source,
  };
}

export function mapOfferToRow(
  offer: DriverOffer,
  camelCase = false,
  includeExtended = true
): RowRecord {
  if (camelCase) {
    if (includeExtended) return { ...offer };
    const { avatarUrl: _av, ...core } = offer;
    return core;
  }
  const base: RowRecord = {
    id: offer.id,
    request_id: offer.requestId,
    driver_id: offer.driverId,
    driver_name: offer.driverName,
    car_model: offer.carModel,
    plate_number: offer.plateNumber,
    car_color: offer.carColor,
    rating: offer.rating,
    total_trips: offer.totalTrips,
    eta_minutes: offer.etaMinutes,
    proposed_fare: offer.proposedFare,
    is_passenger_price: offer.isPassengerPrice,
    status: offer.status,
    created_at: offer.createdAt,
    source: offer.source,
  };
  if (!includeExtended) return base;
  return {
    ...base,
    avatar_url: offer.avatarUrl ?? null,
  };
}

export function mapRowToRide(row: RowRecord): {
  ride: RideRequest;
  completedTrip?: CompletedTrip;
} {
  const scopeRaw = pickStr(row, ['trip_scope', 'tripScope'], 'internal');
  const tripScope: TripScope = scopeRaw === 'intercity' ? 'intercity' : 'internal';
  const serviceRaw = pickStr(row, ['service_type', 'serviceType'], 'ride');
  const serviceType: ServiceType = serviceRaw === 'delivery' ? 'delivery' : 'ride';
  const vRaw = pickStr(row, ['vehicle_type', 'vehicleType'], 'toktok');
  const vehicleType: VehicleType =
    vRaw === 'toktok' || vRaw === 'motorcycle' || vRaw === 'car' ? vRaw : 'toktok';
  const statusRaw = pickStr(row, ['status'], 'bidding');
  const validStatuses: TripStatus[] = [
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
  const status: TripStatus = validStatuses.includes(statusRaw as TripStatus)
    ? (statusRaw as TripStatus)
    : 'bidding';

  const assignedOfferRaw = parseJsonField<RowRecord>(row.assigned_offer ?? row.assignedOffer);
  const assignedOffer = assignedOfferRaw ? mapRowToOffer(assignedOfferRaw) : undefined;
  const chatMessages =
    parseJsonField<ChatMessage[]>(row.chat_messages ?? row.chatMessages) ?? [];

  const finalFareRaw = row.final_fare ?? row.finalFare;
  const finalFare =
    finalFareRaw != null ? pickNum(row, ['final_fare', 'finalFare'], 0) : undefined;

  const feePayerRaw = pickStr(row, ['fee_payer', 'feePayer'], 'sender');
  const feePayer: FeePayer = feePayerRaw === 'recipient' ? 'recipient' : 'sender';
  const codEnabled = pickBool(row, ['cod_enabled', 'codEnabled'], false);
  const codAmount =
    row.cod_amount != null || row.codAmount != null
      ? pickNum(row, ['cod_amount', 'codAmount'], 0)
      : undefined;

  const ride: RideRequest = {
    id: pickStr(row, ['id'], `REQ-${Date.now()}`),
    serviceType,
    stateVersion:
      row.state_version != null || row.stateVersion != null
        ? pickNum(row, ['state_version', 'stateVersion'], 1)
        : 1,
    passengerName: pickStr(row, ['passenger_name', 'passengerName'], 'راكب'),
    passengerPhone: pickStr(row, ['passenger_phone', 'passengerPhone'], '') || undefined,
    hidePhoneNumber:
      row.hide_phone_number != null || row.hidePhoneNumber != null
        ? pickBool(row, ['hide_phone_number', 'hidePhoneNumber'], true)
        : undefined,
    passengerRating: pickNum(row, ['passenger_rating', 'passengerRating'], 4.9),
    tripScope,
    pickupCenterId: pickStr(row, ['pickup_center_id', 'pickupCenterId'], 'kfs_city'),
    pickupDistrict: pickStr(row, ['pickup_district', 'pickupDistrict'], ''),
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
    dropoffCenterId: pickStr(row, ['dropoff_center_id', 'dropoffCenterId'], 'kfs_city'),
    dropoffDistrict: pickStr(row, ['dropoff_district', 'dropoffDistrict'], ''),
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
    distanceKm: pickNum(row, ['distance_km', 'distanceKm'], 2.5),
    estimatedMinutes: pickNum(row, ['estimated_minutes', 'estimatedMinutes'], 8),
    fairPrice: pickNum(row, ['fair_price', 'fairPrice'], 15),
    offeredFare: pickNum(row, ['offered_fare', 'offeredFare'], 15),
    notes: pickStr(row, ['notes'], ''),
    status,
    createdAt: pickStr(row, ['created_at', 'createdAt'], 'الآن'),
    isFromPassengerMode: pickBool(
      row,
      ['is_from_passenger_mode', 'isFromPassengerMode'],
      false
    ),
    assignedDriverId: pickStr(row, ['assigned_driver_id', 'assignedDriverId'], '') || undefined,
    assignedOffer,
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
      return pm === 'instapay_vodafone' ? ('instapay_vodafone' as OrderPaymentMethod) : ('cash' as OrderPaymentMethod);
    })(),
    cashChangePreference: (() => {
      const cp = pickStr(row, ['cash_change_preference', 'cashChangePreference'], '');
      if (cp === 'exact_change' || cp === 'needs_change') return cp as CashChangePreference;
      return undefined;
    })(),
    tripPin: pickStr(row, ['trip_pin', 'tripPin'], '') || undefined,
    assignedAt: pickStr(row, ['assigned_at', 'assignedAt'], '') || undefined,
    autoReopenedReason: pickStr(row, ['auto_reopened_reason', 'autoReopenedReason'], '') || undefined,
  };

  let completedTrip: CompletedTrip | undefined;
  if (ride.status === 'completed' || ride.status === 'delivered' || ride.status === 'returned') {
    const pickupC = getCenterById(ride.pickupCenterId);
    const dropoffC = getCenterById(ride.dropoffCenterId);
    const revRaw = pickStr(row, ['revenue_model', 'revenueModel'], 'percentage');
    const revenueModel: RevenueModel = revRaw === 'subscription' ? 'subscription' : 'percentage';
    const fare = finalFare ?? ride.offeredFare;
    const rate = pickNum(row, ['commission_rate', 'commissionRate'], revenueModel === 'percentage' ? 10 : 0);
    const profit =
      row.platform_profit != null || row.platformProfit != null
        ? pickNum(row, ['platform_profit', 'platformProfit'], 0)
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
      dateTime: pickStr(row, ['completed_at', 'date_time', 'dateTime', 'created_at'], 'الآن'),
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
      driverId: ride.assignedDriverId || ride.assignedOffer?.driverId || 'sim-driver',
      driverName:
        pickStr(row, ['driver_name', 'driverName'], '') ||
        ride.assignedOffer?.driverName ||
        'كابتن الشريك',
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
  includeExtended = true
): RowRecord {
  if (camelCase) {
    const base = {
      ...ride,
      ...(extraCompleted
        ? {
            tripCode: extraCompleted.id,
            dateTime: extraCompleted.dateTime,
            pickupLabel: extraCompleted.pickupLabel,
            dropoffLabel: extraCompleted.dropoffLabel,
            driverName: extraCompleted.driverName,
            revenueModel: extraCompleted.revenueModel,
            commissionRate: extraCompleted.commissionRate,
            platformProfit: extraCompleted.platformProfit,
            driverNetProfit: extraCompleted.driverNetProfit,
          }
        : {}),
    };
    if (includeExtended) return base;
    const {
      pickupZoneId: _pz,
      pickupLat: _plat,
      pickupLng: _plng,
      dropoffZoneId: _dz,
      dropoffLat: _dlat,
      dropoffLng: _dlng,
      serviceType: _st,
      stateVersion: _sv,
      hidePhoneNumber: _hp,
      tripPreferences: _tp,
      paymentMethod: _pm,
      cashChangePreference: _cp,
      tripPin: _tpin,
      assignedAt: _aa,
      assignedCaptainLat: _acl,
      assignedCaptainLng: _acln,
      captainEnRouteConfirmed: _cec,
      noMovementWarned: _nmw,
      noMovementWarningAt: _nmwa,
      autoReopenedReason: _arr,
      ...core
    } = base;
    return core;
  }

  const baseRow: RowRecord = {
    id: ride.id,
    passenger_name: ride.passengerName,
    passenger_rating: ride.passengerRating,
    trip_scope: ride.tripScope,
    pickup_center_id: ride.pickupCenterId,
    pickup_district: ride.pickupDistrict,
    pickup_landmark: ride.pickupLandmark,
    dropoff_center_id: ride.dropoffCenterId,
    dropoff_district: ride.dropoffDistrict,
    dropoff_landmark: ride.dropoffLandmark,
    vehicle_type: ride.vehicleType,
    distance_km: ride.distanceKm,
    estimated_minutes: ride.estimatedMinutes,
    fair_price: ride.fairPrice,
    offered_fare: ride.offeredFare,
    notes: ride.notes,
    status: ride.status,
    created_at: ride.createdAt,
    is_from_passenger_mode: ride.isFromPassengerMode,
    assigned_driver_id: ride.assignedDriverId ?? null,
    assigned_offer: ride.assignedOffer ?? null,
    final_fare: ride.finalFare ?? null,
    chat_messages: ride.chatMessages,
    rating_submitted: ride.ratingSubmitted ?? null,
    rating_comment: ride.ratingComment ?? null,
    ...(extraCompleted
      ? {
          trip_code: extraCompleted.id,
          completed_at: extraCompleted.dateTime,
          driver_name: extraCompleted.driverName,
          revenue_model: extraCompleted.revenueModel,
          commission_rate: extraCompleted.commissionRate,
          platform_profit: extraCompleted.platformProfit,
          driver_net_profit: extraCompleted.driverNetProfit,
        }
      : {}),
  };
  if (!includeExtended) return baseRow;
  return {
    ...baseRow,
    service_type: ride.serviceType ?? 'ride',
    state_version: ride.stateVersion ?? 1,
    hide_phone_number: ride.hidePhoneNumber ?? true,
    pickup_zone_id: ride.pickupZoneId ?? null,
    pickup_lat: ride.pickupLat ?? null,
    pickup_lng: ride.pickupLng ?? null,
    dropoff_zone_id: ride.dropoffZoneId ?? null,
    dropoff_lat: ride.dropoffLat ?? null,
    dropoff_lng: ride.dropoffLng ?? null,
    trip_preferences: ride.tripPreferences ?? [],
    payment_method: ride.paymentMethod ?? 'cash',
    cash_change_preference: ride.cashChangePreference ?? null,
    trip_pin: ride.tripPin ?? null,
    assigned_at: ride.assignedAt ?? null,
    auto_reopened_reason: ride.autoReopenedReason ?? null,
  };
}

export function mapRowToTx(row: RowRecord): WalletTransaction {
  const tRaw = pickStr(row, ['type'], 'wallet_topup');
  const validTypes: WalletTransaction['type'][] = [
    'commission_deduction',
    'wallet_topup',
    'subscription_fee',
    'welcome_bonus',
  ];
  const type: WalletTransaction['type'] = validTypes.includes(tRaw as WalletTransaction['type'])
    ? (tRaw as WalletTransaction['type'])
    : 'wallet_topup';

  return {
    id: pickStr(row, ['id'], `TX-${Date.now()}`),
    dateTime: pickStr(row, ['date_time', 'dateTime', 'created_at'], 'الآن'),
    driverId: pickStr(row, ['driver_id', 'driverId'], ''),
    driverName: pickStr(row, ['driver_name', 'driverName'], 'كابتن'),
    type,
    label: pickStr(row, ['label'], 'حركة مالية'),
    amount: pickNum(row, ['amount'], 0),
    balanceAfter: pickNum(row, ['balance_after', 'balanceAfter'], 0),
    methodOrRef: pickStr(row, ['method_or_ref', 'methodOrRef'], ''),
    note: pickStr(row, ['note'], '') || undefined,
  };
}

export function mapTxToRow(tx: WalletTransaction, camelCase = false): RowRecord {
  if (camelCase) {
    return { ...tx };
  }
  return {
    id: tx.id,
    date_time: tx.dateTime,
    driver_id: tx.driverId,
    driver_name: tx.driverName,
    type: tx.type,
    label: tx.label,
    amount: tx.amount,
    balance_after: tx.balanceAfter,
    method_or_ref: tx.methodOrRef,
    note: tx.note ?? null,
  };
}

export function mapRowToSettings(row: RowRecord): PlatformSettings {
  const revRaw = pickStr(row, ['revenue_model', 'revenueModel'], 'percentage');
  const revenueModel: RevenueModel = revRaw === 'subscription' ? 'subscription' : 'percentage';
  const cadRaw = pickStr(row, ['subscription_cadence', 'subscriptionCadence'], 'daily');
  const subscriptionCadence: SubscriptionCadence = cadRaw === 'monthly' ? 'monthly' : 'daily';

  return {
    revenueModel,
    commissionRate: pickNum(row, ['commission_rate', 'commissionRate'], INITIAL_SETTINGS.commissionRate),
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
      ['vodafone_cash_number', 'vodafoneCashNumber'],
      INITIAL_SETTINGS.vodafoneCashNumber || '01022628521'
    ),
    instapayNumber: pickStr(
      row,
      ['instapay_number', 'instapayNumber'],
      INITIAL_SETTINGS.instapayNumber || '01022628521'
    ),
  };
}

export function mapSettingsToRow(
  settings: PlatformSettings,
  id: string | number = 'platform_config',
  camelCase = false,
  includeExtended = true
): RowRecord {
  const safeLogoUrl = sanitizeBrandLogoUrl(settings.brandLogoUrl) || null;
  if (camelCase) {
    if (includeExtended) return { id, ...settings, logoUrl: safeLogoUrl ?? undefined };
    const {
      unjustifiedCancelPenaltyPoints: _u,
      complaintPenaltyPoints: _c,
      penaltySuspendThreshold: _p,
      complaintSuspendCountThreshold: _cs,
      brandLogoUrl: _bl,
      vodafoneCashNumber: _vc,
      instapayNumber: _ip,
      ...base
    } = settings;
    return { id, ...base };
  }
  const baseRow: RowRecord = {
    id,
    revenue_model: settings.revenueModel,
    commission_rate: settings.commissionRate,
    min_wallet_limit: settings.minWalletLimit,
    welcome_bonus: settings.welcomeBonus,
    subscription_cadence: settings.subscriptionCadence,
    subscription_daily_fee: settings.subscriptionDailyFee,
    subscription_monthly_fee: settings.subscriptionMonthlyFee,
  };
  if (!includeExtended) return baseRow;
  return {
    ...baseRow,
    logo_url: safeLogoUrl,
    unjustified_cancel_penalty_points: settings.unjustifiedCancelPenaltyPoints ?? 10,
    complaint_penalty_points: settings.complaintPenaltyPoints ?? 15,
    penalty_suspend_threshold: settings.penaltySuspendThreshold ?? 50,
    complaint_suspend_count_threshold: settings.complaintSuspendCountThreshold ?? 3,
    vodafone_cash_number: settings.vodafoneCashNumber || '01022628521',
    instapay_number: settings.instapayNumber || '01022628521',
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
        ? 'إدارة توصيلة'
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
  const roleRaw = pickStr(row, ['role'], 'rider');
  const role: UserAccountRole =
    roleRaw === 'owner' || roleRaw === 'admin' || roleRaw === 'captain'
      ? roleRaw
      : 'rider';
  const statusRaw = pickStr(row, ['status'], 'pending_approval');
  const status: AccountStatus =
    statusRaw === 'approved' || statusRaw === 'suspended' || statusRaw === 'rejected'
      ? statusRaw
      : 'pending_approval';
  const permRaw = pickStr(row, ['permission'], '');
  const permission: StaffPermission | undefined =
    permRaw === 'review_drivers' || permRaw === 'orders_and_wallets' || permRaw === 'full_admin'
      ? permRaw
      : undefined;

  return {
    id: pickStr(row, ['id'], `ACC-${Date.now()}`),
    role,
    status,
    fullName: pickStr(row, ['full_name', 'fullName'], 'مستخدم توصيلة'),
    phone: normalizePhoneInput(pickStr(row, ['phone'], '')),
    centerName: pickStr(row, ['center_name', 'centerName'], '') || undefined,
    permission,
    passwordSalt: pickStr(row, ['password_salt', 'passwordSalt'], ''),
    passwordHash: pickStr(row, ['password_hash', 'passwordHash'], ''),
    driverId: pickStr(row, ['driver_id', 'driverId'], '') || undefined,
    approvalRequestId: pickStr(row, ['approval_request_id', 'approvalRequestId'], '') || undefined,
    rejectionReason: pickStr(row, ['rejection_reason', 'rejectionReason'], '') || undefined,
    suspensionReason: pickStr(row, ['suspension_reason', 'suspensionReason'], '') || undefined,
    createdAt: pickStr(row, ['created_at', 'createdAt'], new Date().toISOString()),
    updatedAt: pickStr(row, ['updated_at', 'updatedAt'], new Date().toISOString()),
  };
}

export function mapUserAccountToRow(acc: RegisteredAccount): RowRecord {
  return {
    id: acc.id,
    full_name: acc.fullName,
    phone: normalizePhoneInput(acc.phone),
    role: acc.role,
    status: acc.status,
    permission: acc.permission ?? (acc.role === 'owner' ? 'full_admin' : null),
    center_name: acc.centerName ?? null,
    password_salt: acc.passwordSalt,
    password_hash: acc.passwordHash,
    driver_id: acc.driverId ?? null,
    approval_request_id: acc.approvalRequestId ?? null,
    rejection_reason: acc.rejectionReason ?? null,
    suspension_reason: acc.suspensionReason ?? null,
    created_at: acc.createdAt,
    updated_at: acc.updatedAt,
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
      .from('user_accounts')
      .select('*')
      .eq('phone', normalized)
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return mapRowToUserAccount(data as RowRecord);
  } catch {
    return null;
  }
}

export async function syncUpsertUserAccount(
  acc: RegisteredAccount
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured' };
  try {
    const { error } = await supabase
      .from('user_accounts')
      .upsert(mapUserAccountToRow(acc), { onConflict: 'phone' });
    if (error) {
      notifySupabaseSyncFailure('حفظ بيانات الحساب', error);
      return { ok: false, error: error.message };
    }
    notifySupabaseSyncSuccess('حفظ بيانات الحساب');
    return { ok: true };
  } catch (err) {
    notifySupabaseSyncFailure('حفظ بيانات الحساب', err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Sync failed',
    };
  }
}

export async function syncDeleteUserAccount(
  accountId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || !accountId) return { ok: false };
  try {
    const { error } = await supabase.from('user_accounts').delete().eq('id', accountId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export function mapRowToRider(row: RowRecord): RiderRecord {
  return {
    id: pickStr(row, ['id'], `RDR-${Date.now()}`),
    name: pickStr(row, ['name', 'full_name', 'fullName'], 'راكب'),
    phone: normalizePhoneInput(pickStr(row, ['phone'], '')),
    centerName: pickStr(row, ['center_name', 'centerName'], '') || undefined,
    rating: row.rating != null ? pickNum(row, ['rating'], 5.0) : 5.0,
    passwordSalt: pickStr(row, ['password_salt', 'passwordSalt'], '') || undefined,
    passwordHash: pickStr(row, ['password_hash', 'passwordHash'], '') || undefined,
    password: pickStr(row, ['password'], '') || undefined,
    createdAt: pickStr(row, ['created_at', 'createdAt'], new Date().toISOString()),
    updatedAt: pickStr(row, ['updated_at', 'updatedAt'], '') || undefined,
  };
}

export function mapRiderToRow(rider: RiderRecord, includeAuth = true): RowRecord {
  const base: RowRecord = {
    id: rider.id,
    name: rider.name,
    phone: normalizePhoneInput(rider.phone),
    center_name: rider.centerName ?? null,
    rating: rider.rating ?? 5.0,
    created_at: rider.createdAt,
    updated_at: rider.updatedAt ?? new Date().toISOString(),
  };
  if (!includeAuth) return base;
  return {
    ...base,
    ...(rider.passwordSalt ? { password_salt: rider.passwordSalt } : {}),
    ...(rider.passwordHash ? { password_hash: rider.passwordHash } : {}),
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
    if (error || !data) return null;
    return mapRowToRider(data as RowRecord);
  } catch {
    return null;
  }
}

export async function syncUpsertRider(
  rider: RiderRecord
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured' };
  try {
    const { error } = await supabase
      .from('riders')
      .upsert(mapRiderToRow(rider, true), { onConflict: 'phone' });
    if (error) {
      const { error: fallbackErr } = await supabase
        .from('riders')
        .upsert(mapRiderToRow(rider, false), { onConflict: 'phone' });
      if (fallbackErr) {
        notifySupabaseSyncFailure('حفظ بيانات الراكب', fallbackErr);
        return { ok: false, error: fallbackErr.message };
      }
    }
    notifySupabaseSyncSuccess('حفظ بيانات الراكب');
    return { ok: true };
  } catch (err) {
    notifySupabaseSyncFailure('حفظ بيانات الراكب', err);
    return { ok: false, error: err instanceof Error ? err.message : 'Sync failed' };
  }
}

export function mapRowToStaff(row: RowRecord): StaffRecord {
  const permRaw = pickStr(row, ['permission'], '');
  const roleRaw = pickStr(row, ['role'], '').toLowerCase();
  const role: StaffRole =
    roleRaw === 'admin' || roleRaw === 'owner'
      ? 'admin'
      : roleRaw === 'operator'
      ? 'operator'
      : permRaw === 'full_admin'
      ? 'admin'
      : 'operator';
  const permission: StaffPermission =
    permRaw === 'review_drivers' || permRaw === 'orders_and_wallets' || permRaw === 'full_admin'
      ? permRaw
      : role === 'admin'
      ? 'full_admin'
      : 'review_drivers';
  return {
    id: pickStr(row, ['id'], `STF-${Date.now()}`),
    staffCode: pickStr(row, ['staff_code', 'staffCode', 'code'], '').trim(),
    phone: normalizePhoneInput(pickStr(row, ['phone'], '')) || undefined,
    name: pickStr(row, ['name', 'full_name'], 'موظف'),
    role,
    permission,
    password: pickStr(row, ['password'], '') || undefined,
    passwordSalt: pickStr(row, ['password_salt', 'passwordSalt'], '') || undefined,
    passwordHash: pickStr(row, ['password_hash', 'passwordHash'], '') || undefined,
    isActive: pickBool(row, ['is_active', 'isActive'], true),
    createdAt: pickStr(row, ['created_at', 'createdAt'], new Date().toISOString()),
  };
}

export function mapStaffToRow(staff: StaffRecord, includeExtended = true): RowRecord {
  const base: RowRecord = {
    id: staff.id,
    staff_code: staff.staffCode.trim() || staff.phone || staff.id,
    name: staff.name.trim(),
    permission: staff.permission,
    is_active: staff.isActive,
    created_at: staff.createdAt,
  };
  if (!includeExtended) return base;
  return {
    ...base,
    phone: staff.phone ? normalizePhoneInput(staff.phone) : null,
    role: staff.role,
    ...(staff.passwordSalt && staff.passwordHash
      ? {
          password: `pbkdf2$${staff.passwordSalt}$${staff.passwordHash}`,
          password_salt: staff.passwordSalt,
          password_hash: staff.passwordHash,
        }
      : staff.password
      ? { password: staff.password }
      : {}),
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
    const { data, error } = await supabase
      .from('staff')
      .select('*')
      .eq('staff_code', cleanCode)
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
): Promise<{ ok: true; staff: StaffRecord } | { ok: false; notFoundOrColumnMissing?: boolean; error?: string }> {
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
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();
    if (error) {
      return { ok: false, notFoundOrColumnMissing: true };
    }
    if (!data) {
      return { ok: false, notFoundOrColumnMissing: true };
    }
    const record = mapRowToStaff(data as RowRecord);
    if (!record.isActive) {
      return { ok: false, error: 'حساب الموظف موقوف حالياً من الإدارة.' };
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
  } catch {
    return { ok: false, notFoundOrColumnMissing: true };
  }
}

export async function syncUpsertStaff(
  staff: StaffRecord
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured' };
  try {
    const { error } = await supabase
      .from('staff')
      .upsert(mapStaffToRow(staff, true), { onConflict: 'id' });
    if (error) {
      const { error: fallbackErr } = await supabase
        .from('staff')
        .upsert(mapStaffToRow(staff, false), { onConflict: 'staff_code' });
      if (fallbackErr) {
        notifySupabaseSyncFailure('حفظ بيانات الموظف', fallbackErr);
        return { ok: false, error: fallbackErr.message };
      }
    }
    notifySupabaseSyncSuccess('حفظ بيانات الموظف');
    return { ok: true };
  } catch (err) {
    notifySupabaseSyncFailure('حفظ بيانات الموظف', err);
    return { ok: false, error: err instanceof Error ? err.message : 'Sync failed' };
  }
}

export async function syncDeleteStaff(staffId: string): Promise<void> {
  if (!supabase || !staffId) return;
  try {
    await supabase.from('staff').delete().eq('id', staffId);
  } catch {
    // ignore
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
    if (error || !data) return null;
    return mapRowToDriver(data as RowRecord);
  } catch {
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
  offers: DriverOffer[];
  orderMessages: OrderMessage[];
  transactions: WalletTransaction[];
  penaltyLogs: CaptainPenaltyLog[];
  riderComplaints: RiderComplaint[];
  supportThreads: SupportThread[];
  supportMessages: SupportMessage[];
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
    settingsRowId: 'platform_config',
  };

  if (!supabase) {
    return {
      ok: false,
      permissionDenied: false,
      riders: [],
      staffList: [],
      userAccounts: [],
      drivers: [],
      openRequests: [],
      passengerActiveRequest: null,
      completedTrips: [],
      offers: [],
      orderMessages: [],
      transactions: [],
      penaltyLogs: [],
      riderComplaints: [],
      supportThreads: [],
      supportMessages: [],
      settings: null,
      schemaHints: hints,
    };
  }

  try {
    const [
      driversRes,
      ridesRes,
      offersRes,
      txRes,
      settingsRes,
      orderMsgsRes,
      penaltyRes,
      complaintsRes,
      supportThreadsRes,
      supportMessagesRes,
      userAccountsRes,
      ridersRes,
      staffRes,
    ] = await Promise.all([
      supabase.from('drivers').select('*'),
      supabase.from('rides').select('*'),
      supabase.from('ride_offers').select('*'),
      supabase.from('wallet_transactions').select('*'),
      supabase.from('platform_settings').select('*').limit(1),
      supabase.from('order_messages').select('*').order('created_at', { ascending: true }),
      supabase.from('captain_penalty_logs').select('*').order('created_at', { ascending: false }),
      supabase.from('rider_complaints').select('*').order('created_at', { ascending: false }),
      supabase.from('support_threads').select('*').order('last_message_at', { ascending: false }),
      supabase.from('support_messages').select('*').order('created_at', { ascending: true }),
      supabase.from('user_accounts').select('*'),
      supabase.from('riders').select('*'),
      supabase.from('staff').select('*'),
    ]);

    const errors = [
      driversRes.error,
      ridesRes.error,
      offersRes.error,
      txRes.error,
      settingsRes.error,
    ].filter(Boolean);

    const permissionDenied = errors.some(
      (err) => err?.code === '42501' || err?.message?.includes('permission denied')
    );

    if (permissionDenied || errors.length === 5) {
      const firstErr = errors[0];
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
        offers: [],
        orderMessages: [],
        transactions: [],
        penaltyLogs: [],
        riderComplaints: [],
        supportThreads: [],
        supportMessages: [],
        settings: null,
        schemaHints: hints,
      };
    }

    const ridersRows = (!ridersRes.error && ridersRes.data ? ridersRes.data : []) as RowRecord[];
    const riders = ridersRows.map(mapRowToRider);

    const staffRows = (!staffRes.error && staffRes.data ? staffRes.data : []) as RowRecord[];
    const staffList = staffRows.map(mapRowToStaff);

    const userAccountRows = (!userAccountsRes.error && userAccountsRes.data
      ? userAccountsRes.data
      : []) as RowRecord[];
    const userAccounts = userAccountRows.map(mapRowToUserAccount);

    const driverRows = (driversRes.data || []) as RowRecord[];
    if (driverRows[0] && 'walletBalance' in driverRows[0]) hints.driversCamel = true;
    const drivers = driverRows.map(mapRowToDriver);

    const rideRows = (ridesRes.data || []) as RowRecord[];
    if (rideRows[0] && 'offeredFare' in rideRows[0]) hints.ridesCamel = true;

    const openRequests: RideRequest[] = [];
    const completedTrips: CompletedTrip[] = [];
    let passengerActiveRequest: RideRequest | null = null;

    for (const r of rideRows) {
      const { ride, completedTrip } = mapRowToRide(r);
      if (
        ride.status === 'completed' ||
        ride.status === 'delivered' ||
        ride.status === 'returned'
      ) {
        if (completedTrip) completedTrips.push(completedTrip);
      } else if (ride.status !== 'cancelled') {
        if (ride.isFromPassengerMode && !passengerActiveRequest) {
          passengerActiveRequest = ride;
        } else {
          openRequests.push(ride);
        }
      }
    }

    const offerRows = (offersRes.data || []) as RowRecord[];
    if (offerRows[0] && 'proposedFare' in offerRows[0]) hints.offersCamel = true;
    const offers = offerRows.map(mapRowToOffer);

    const msgRows = (!orderMsgsRes.error && orderMsgsRes.data ? orderMsgsRes.data : []) as RowRecord[];
    if (msgRows[0] && 'messageText' in msgRows[0]) hints.orderMessagesCamel = true;
    const orderMessages = msgRows.map(mapRowToOrderMessage);

    const txRows = (txRes.data || []) as RowRecord[];
    if (txRows[0] && 'balanceAfter' in txRows[0]) hints.txCamel = true;
    const transactions = txRows.map(mapRowToTx);

    const penaltyRows = (!penaltyRes.error && penaltyRes.data ? penaltyRes.data : []) as RowRecord[];
    const penaltyLogs = penaltyRows.map(mapRowToPenaltyLog);

    const complaintRows = (!complaintsRes.error && complaintsRes.data ? complaintsRes.data : []) as RowRecord[];
    const riderComplaints = complaintRows.map(mapRowToComplaint);

    const supportThreadRows = (!supportThreadsRes.error && supportThreadsRes.data
      ? supportThreadsRes.data
      : []) as RowRecord[];
    const supportThreads = supportThreadRows.map(mapRowToSupportThread);

    const supportMessageRows = (!supportMessagesRes.error && supportMessagesRes.data
      ? supportMessagesRes.data
      : []) as RowRecord[];
    const supportMessages = supportMessageRows.map(mapRowToSupportMessage);

    const settingsRows = (settingsRes.data || []) as RowRecord[];
    if (settingsRows[0]) {
      if ('commissionRate' in settingsRows[0]) hints.settingsCamel = true;
      if (settingsRows[0].id !== undefined && settingsRows[0].id !== null) {
        hints.settingsRowId = settingsRows[0].id as string | number;
      }
    }
    const settings = settingsRows[0] ? mapRowToSettings(settingsRows[0]) : null;

    notifySupabaseSyncSuccess('قراءة البيانات');

    return {
      ok: true,
      permissionDenied: false,
      riders,
      staffList,
      userAccounts,
      drivers,
      openRequests,
      passengerActiveRequest,
      completedTrips,
      offers,
      orderMessages,
      transactions,
      penaltyLogs,
      riderComplaints,
      supportThreads,
      supportMessages,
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
      offers: [],
      orderMessages: [],
      transactions: [],
      penaltyLogs: [],
      riderComplaints: [],
      supportThreads: [],
      supportMessages: [],
      settings: null,
      schemaHints: hints,
    };
  }
}

export async function seedEmptySupabaseTables(hints: SupabaseSchemaHints): Promise<void> {
  if (!supabase) return;
  try {
    await supabase
      .from('platform_settings')
      .upsert(mapSettingsToRow(INITIAL_SETTINGS, hints.settingsRowId, hints.settingsCamel));

    await supabase
      .from('drivers')
      .upsert(INITIAL_DRIVERS.map((d) => mapDriverToRow(d, hints.driversCamel)));

    const completedRidesPayload = INITIAL_COMPLETED_TRIPS.map((ct) => {
      const syntheticRide: RideRequest = {
        id: ct.id,
        passengerName: ct.passengerName,
        passengerRating: ct.passengerRating ?? 5,
        tripScope: ct.tripScope,
        pickupCenterId: 'kfs_city',
        pickupDistrict: ct.pickupLabel,
        pickupLandmark: ct.pickupLandmark,
        dropoffCenterId: 'desouk',
        dropoffDistrict: ct.dropoffLabel,
        dropoffLandmark: ct.dropoffLandmark,
        vehicleType: ct.vehicleType,
        distanceKm: ct.distanceKm,
        estimatedMinutes: 15,
        fairPrice: ct.finalFare,
        offeredFare: ct.finalFare,
        notes: '',
        status: 'completed',
        createdAt: ct.dateTime,
        isFromPassengerMode: false,
        assignedDriverId: ct.driverId,
        finalFare: ct.finalFare,
        chatMessages: [],
        ratingSubmitted: ct.passengerRating,
        ratingComment: ct.passengerComment,
      };
      return mapRideToRow(syntheticRide, ct, hints.ridesCamel);
    });

    await supabase.from('rides').upsert([
      ...INITIAL_OPEN_REQUESTS.map((r) => mapRideToRow(r, undefined, hints.ridesCamel)),
      ...completedRidesPayload,
    ]);

    await supabase
      .from('wallet_transactions')
      .upsert(INITIAL_TRANSACTIONS.map((tx) => mapTxToRow(tx, hints.txCamel)));
  } catch {
    // non-fatal background sync guard
  }
}

export async function syncUpsertDriver(driver: Driver, camel = false): Promise<void> {
  if (!supabase) return;
  try {
    const { error } = await supabase
      .from('drivers')
      .upsert(mapDriverToRow(driver, camel, true));
    if (error) {
      const { error: fallbackErr } = await supabase
        .from('drivers')
        .upsert(mapDriverToRow(driver, camel, false));
      if (fallbackErr) {
        notifySupabaseSyncFailure('حفظ بيانات الكابتن', fallbackErr);
        return;
      }
    }
    notifySupabaseSyncSuccess('حفظ بيانات الكابتن');
  } catch (err) {
    notifySupabaseSyncFailure('حفظ بيانات الكابتن', err);
  }
}

export async function syncUpsertRide(
  ride: RideRequest,
  completed?: CompletedTrip,
  camel = false
): Promise<void> {
  if (!supabase) return;
  try {
    const { error } = await supabase
      .from('rides')
      .upsert(mapRideToRow(ride, completed, camel, true));
    if (error) {
      const { error: fallbackErr } = await supabase
        .from('rides')
        .upsert(mapRideToRow(ride, completed, camel, false));
      if (fallbackErr) {
        notifySupabaseSyncFailure('حفظ بيانات الرحلة', fallbackErr);
        return;
      }
    }
    notifySupabaseSyncSuccess('حفظ بيانات الرحلة');
  } catch (err) {
    notifySupabaseSyncFailure('حفظ بيانات الرحلة', err);
  }
}

export async function syncUpsertOffers(offers: DriverOffer[], camel = false): Promise<void> {
  if (!supabase || offers.length === 0) return;
  try {
    const { error } = await supabase
      .from('ride_offers')
      .upsert(offers.map((o) => mapOfferToRow(o, camel, true)));
    if (error) {
      const { error: fallbackErr } = await supabase
        .from('ride_offers')
        .upsert(offers.map((o) => mapOfferToRow(o, camel, false)));
      if (fallbackErr) {
        notifySupabaseSyncFailure('حفظ عروض الأسعار', fallbackErr);
        return;
      }
    }
    notifySupabaseSyncSuccess('حفظ عروض الأسعار');
  } catch (err) {
    notifySupabaseSyncFailure('حفظ عروض الأسعار', err);
  }
}

export async function syncUpsertRegistrationRequest(
  req: RegistrationApprovalRequest
): Promise<void> {
  if (!supabase) return;
  try {
    const resolvedAvatar =
      sanitizeAvatarUrl(
        req.avatar_url || req.submitted_documents_or_details.avatarUrl || ''
      ) || null;
    await supabase.from('registration_requests').upsert({
      approval_request_id: req.approval_request_id,
      applicant_id: req.applicant_id,
      requested_role: req.requested_role,
      full_name: req.full_name,
      phone_or_email: req.phone_or_email,
      avatar_url: resolvedAvatar,
      submitted_details: req.submitted_documents_or_details,
      device_info: req.device_info,
      ip_address: req.ip_address,
      status: req.status,
      is_active: req.is_active,
      privileges: req.privileges,
      submitted_at: req.submitted_at,
      reviewed_at: req.reviewed_at ?? null,
      reviewed_by: req.reviewed_by ?? null,
      rejection_reason: req.rejection_reason ?? null,
    });
  } catch {
    // non-fatal if registration_requests table is not provisioned yet
  }
}

export async function syncUpsertTransaction(tx: WalletTransaction, camel = false): Promise<void> {
  if (!supabase) return;
  try {
    const { error } = await supabase
      .from('wallet_transactions')
      .upsert(mapTxToRow(tx, camel));
    if (error) {
      notifySupabaseSyncFailure('حفظ حركة المحفظة', error);
      return;
    }
    notifySupabaseSyncSuccess('حفظ حركة المحفظة');
  } catch (err) {
    notifySupabaseSyncFailure('حفظ حركة المحفظة', err);
  }
}

export async function syncUpsertSettings(
  settings: PlatformSettings,
  rowId: string | number = 'platform_config',
  camel = false
): Promise<void> {
  if (!supabase) return;
  try {
    const { error } = await supabase
      .from('platform_settings')
      .upsert(mapSettingsToRow(settings, rowId, camel, true));
    if (error) {
      const { error: fallbackErr } = await supabase
        .from('platform_settings')
        .upsert(mapSettingsToRow(settings, rowId, camel, false));
      if (fallbackErr) {
        notifySupabaseSyncFailure('حفظ إعدادات المنصة', fallbackErr);
        return;
      }
    }
    notifySupabaseSyncSuccess('حفظ إعدادات المنصة');
  } catch (err) {
    notifySupabaseSyncFailure('حفظ إعدادات المنصة', err);
  }
}

export async function syncInsertPenaltyLog(log: CaptainPenaltyLog): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('captain_penalty_logs').upsert(mapPenaltyLogToRow(log));
  } catch {
    // non-fatal if captain_penalty_logs table is not provisioned yet
  }
}

export async function syncUpsertRiderComplaint(complaint: RiderComplaint): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('rider_complaints').upsert(mapComplaintToRow(complaint));
  } catch {
    // non-fatal if rider_complaints table is not provisioned yet
  }
}

export async function syncInsertOrderMessage(
  msg: OrderMessage,
  camel = false
): Promise<void> {
  if (!supabase) return;
  try {
    await supabase
      .from('order_messages')
      .upsert(mapOrderMessageToRow(msg, camel));
  } catch {
    // non-fatal when offline or order_messages table not provisioned yet
  }
}

export async function syncMarkOrderMessagesRead(
  orderId: string,
  readerRole: 'rider' | 'captain',
  camel = false
): Promise<void> {
  if (!supabase || !orderId) return;
  const senderRoleToMark = readerRole === 'rider' ? 'captain' : 'rider';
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
    // ignore when offline / table missing
  }
}

export async function syncUpsertSupportThread(thread: SupportThread): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('support_threads').upsert(mapSupportThreadToRow(thread));
  } catch {
    // non-fatal if support_threads table is not provisioned yet
  }
}

export async function syncInsertSupportMessage(msg: SupportMessage): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('support_messages').upsert(mapSupportMessageToRow(msg));
  } catch {
    // non-fatal if support_messages table is not provisioned yet
  }
}

export async function syncMarkSupportMessagesRead(
  threadId: string,
  readerRole: 'user' | 'admin'
): Promise<void> {
  if (!supabase || !threadId) return;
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
    // non-fatal when offline / table missing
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
