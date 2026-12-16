import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Car, Eye, LayoutDashboard, User } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminPortalAuth } from './components/AdminPortalAuth';
import { AuthOnboarding } from './components/AuthOnboarding';
import { DriverMode } from './components/DriverMode';
import { NotificationCenter } from './components/NotificationCenter';
import { PassengerMode } from './components/PassengerMode';
import { SupportChatModal } from './components/SupportChatModal';
import { TopRoleBar } from './components/TopRoleBar';
import {
  KFS_CENTERS,
  calculateKfsFairPrice,
  estimateKfsRoute,
  getCenterById,
  getVehicleOption,
  isDriverWalletBlocked,
} from './data/kfsLocations';
import {
  evaluateCaptainProximity,
  resolveCenterIdFromName,
} from './data/kfsVectorZones';
import { INITIAL_SETTINGS } from './data/seedData';
import {
  OWNER_ACCOUNT_ID,
  OWNER_PHONE,
  clearAuthSessionStorage,
  ensureOwnerAccountPresent,
  formatPbkdf2Record,
  hashSecret,
  isAdminPortalPath,
  isValidEgyptPhone,
  loadAuthSessionFromStorage,
  navigateToPublicRootSpa,
  normalizePhoneInput,
  saveAuthSessionToStorage,
  syncStoredOwnerCredentialFromAccount,
  verifyPasswordAgainstRecord,
  verifySecret,
} from './lib/authSecurity';
import { resolveGsheetWebhookUrl, sendToGoogleSheets } from './lib/gsheetsSync';
import {
  flushGoogleSheetsQueue,
  setGoogleSheetsWebhookOverride,
  syncSheetAuditOrFinance,
  syncSheetBid,
  syncSheetDriverRecord,
  syncSheetOrder,
  syncSheetOrderChatMessage,
  syncSheetPenaltyLog,
  syncSheetRegistrationRequest,
  syncSheetSupportMessage,
  syncSheetUserOrCaptain,
} from './services/googleSheetsSync';
import { sanitizeSupportAttachmentUrl } from './lib/supportAttachment';
import {
  SUPABASE_CONFIG_ERROR,
  SupabaseRealtimeStatus,
  isSupabaseConfigured,
  supabase,
} from './lib/supabase';
import {
  ORDER_CHAT_CAPTAIN_PREFIX,
  ORDER_CHAT_RIDER_PREFIX,
  RowRecord,
  SUPPORT_MSG_ADMIN_PREFIX,
  SUPPORT_MSG_USER_PREFIX,
  SUPPORT_THREAD_PREFIX,
  SupabaseSchemaHints,
  TAWSELA_TERMS_VERSION,
  authenticateStaffByPhoneFromSupabase,
  fetchAllSupabaseState,
  fetchChatAndSupportStateFromSupabase,
  fetchDriverByPhoneFromSupabase,
  fetchDriverRidesAndOffersFromSupabase,
  fetchPassengerActiveRideAndOffersFromSupabase,
  fetchRiderByPhoneFromSupabase,
  fetchUserAccountByPhoneFromSupabase,
  getRideCreatedAtMs,
  isCaptainDocsRowId,
  isCaptainLocationRowId,
  isPasswordResetExpired,
  isPasswordResetRowId,
  isPlatformChatRowId,
  isPlatformExtendedConfigRowId,
  isRideGeoRowId,
  isRiderComplaintFallbackRowId,
  isRideSearchExpired,
  isTermsConsentRowId,
  isTripReviewRowId,
  isVehiclePricingRowId,
  mapRowToDriver,
  mapRowToComplaint,
  mapRowToOffer,
  mapRowToOrderMessage,
  mapRowToPenaltyLog,
  mapRowToRide,
  mapRowToRider,
  mapRowToSettings,
  mapRowToStaff,
  mapRowToSupportMessage,
  mapRowToSupportThread,
  mapRowToTx,
  mapRowToUserAccount,
  mergeCaptainDocsIntoDriver,
  mergeCaptainLocationIntoDriver,
  mergePlatformSettingsRows,
  mergeRideGeoIntoRide,
  mergeTermsConsentIntoAccount,
  normalizeVehiclePricing,
  parseCaptainDocsFromSettingsRows,
  parseCaptainLocationsFromSettingsRows,
  parseExtendedConfigFromSettingsRows,
  parseOrderChatRowsFromSettings,
  parsePasswordResetRequestsFromSettingsRows,
  parseRideGeoFromSettingsRows,
  parseRiderComplaintsFromSettingsRows,
  parseSupportFromSettingsRows,
  parseTermsConsentFromSettingsRows,
  parseTripReviewsFromSettingsRows,
  parseVehiclePricingRow,
  seedEmptySupabaseTables,
  subscribeSupabaseSyncEvents,
  syncCancelExpiredPendingRideInSupabase,
  syncCheckRideStillPending,
  syncClaimRideAtomically,
  syncCompletePasswordResetWithOtp,
  syncDeleteStaff,
  syncDeleteUserAccount,
  syncInsertOrderMessage,
  syncInsertPenaltyLog,
  syncInsertSupportMessage,
  syncMarkOrderMessagesRead,
  syncMarkSupportMessagesRead,
  syncRequestPasswordResetOtp,
  syncUpsertDriver,
  syncVerifyPasswordResetOtp,
  syncUpsertDriverLocation,
  syncUpsertOffers,
  syncUpsertRegistrationRequest,
  syncUpsertRider,
  syncUpsertRiderComplaint,
  syncUpsertRide,
  syncUpsertSettings,
  syncUpsertStaff,
  syncUpsertSupportThread,
  syncUpsertTermsConsent,
  syncUpsertTransaction,
  syncUpsertTripReview,
  syncUpsertUserAccount,
} from './lib/supabaseSync';
import { NotificationDispatcher } from './notifications/dispatcher';
import { RegistrationApprovalGate } from './notifications/registrationGate';
import {
  getBrowserPushPermission,
  playIncomingRideRingtone,
  playNotificationChime,
  requestBrowserPushPermission,
  triggerBrowserPushNotification,
  unlockNotificationAudio,
} from './notifications/sound';
import { TRIGGER_SPECS, getDefaultChannelsForPriority } from './notifications/templates';
import {
  AdminAlertItem,
  ClientPresence,
  FallbackLogEntry,
  InAppNotificationItem,
  NotificationMetadataValue,
  NotificationPayload,
  ServiceType as NotificationServiceType,
  TargetRole,
} from './notifications/types';
import {
  AppRole,
  AuthSession,
  CaptainPenaltyLog,
  CaptainReliabilityStatus,
  CashChangePreference,
  CompletedTrip,
  Driver,
  DriverDocStatus,
  DriverOffer,
  FeePayer,
  OrderMessage,
  OrderPaymentMethod,
  PasswordResetRequest,
  PenaltyReasonType,
  PlatformSettings,
  RegisteredAccount,
  RegistrationApprovalRequest,
  RegistrationAuditEntry,
  RideRequest,
  RiderComplaint,
  RiderComplaintCategory,
  RiderRecord,
  ServiceType,
  StaffPermission,
  StaffProfile,
  StaffRecord,
  StaffRole,
  SupportMessage,
  SupportThread,
  SupportUserRole,
  TopUpMethod,
  TripPreferenceTag,
  TripReceipt,
  TripReviewRecord,
  TripScope,
  TripStatus,
  UserAccountRole,
  VehicleType,
  WalletTransaction,
} from './types';

function createTxId(): string {
  return `TX-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
}

function mergeTripReviews(
  prev: TripReviewRecord[],
  incoming: TripReviewRecord[]
): TripReviewRecord[] {
  if (incoming.length === 0) return prev;
  const byOrder = new Map<string, TripReviewRecord>();
  for (const r of prev) {
    if (r?.orderId) byOrder.set(r.orderId, r);
  }
  for (const r of incoming) {
    if (!r?.orderId) continue;
    const existing = byOrder.get(r.orderId);
    byOrder.set(r.orderId, {
      ...(existing || {}),
      ...r,
      id: r.orderId,
      orderId: r.orderId,
      riderToCaptainStars: r.riderToCaptainStars ?? existing?.riderToCaptainStars,
      riderToCaptainNote: r.riderToCaptainNote ?? existing?.riderToCaptainNote,
      riderToCaptainAt: r.riderToCaptainAt ?? existing?.riderToCaptainAt,
      captainToRiderStars: r.captainToRiderStars ?? existing?.captainToRiderStars,
      captainToRiderNote: r.captainToRiderNote ?? existing?.captainToRiderNote,
      captainToRiderAt: r.captainToRiderAt ?? existing?.captainToRiderAt,
      updatedAt: r.updatedAt || existing?.updatedAt || new Date().toISOString(),
    });
  }
  return Array.from(byOrder.values()).sort(
    (a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || '')
  );
}

function calcDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function upsertById<T extends { id: string }>(list: T[], item: T, prepend = true): T[] {
  const exists = list.some((entry) => entry.id === item.id);
  if (exists) {
    return list.map((entry) => (entry.id === item.id ? item : entry));
  }
  return prepend ? [item, ...list] : [...list, item];
}

const STORAGE_KEY = 'twsilh_kfs_state_v3';
const LEGACY_STORAGE_KEY = 'tawseela_kfs_state_v2';
const SUPPORT_THREADS_KEY = 'twsilh_support_threads_v1';
const SUPPORT_MESSAGES_KEY = 'twsilh_support_messages_v1';
const EXPIRED_RIDE_STORAGE_KEY = 'twsilh_expired_ride_v1';
const LAST_RIDER_ORDER_ID_KEY = 'twsilh_last_rider_order_v1';

function isCaptainApproved(driver: Driver, accounts: RegisteredAccount[]): boolean {
  if (driver.status !== 'active') return false;
  if (driver.accountStatus === 'suspended_review') return false;
  if (driver.docStatus === 'pending_review' || driver.docStatus === 'rejected') return false;
  if (driver.isVerified === false) return false;
  const normPhone = normalizePhoneInput(driver.phone);
  const matchedAcc = accounts.find(
    (a) =>
      a.driverId === driver.id ||
      (normPhone && normalizePhoneInput(a.phone) === normPhone)
  );
  if (matchedAcc && matchedAcc.role === 'captain' && matchedAcc.status !== 'approved') {
    return false;
  }
  return true;
}

function applyAccountStatusToDriver(
  driver: Driver,
  matchedAcc?: RegisteredAccount,
  localMatch?: Driver,
  isLocalSelfDriver = false
): Driver {
  const remoteLocMs = driver.locationUpdatedAt ? Date.parse(driver.locationUpdatedAt) : 0;
  const localLocMs = localMatch?.locationUpdatedAt
    ? Date.parse(localMatch.locationUpdatedAt)
    : 0;
  const preferRemoteGps =
    driver.currentLat != null &&
    driver.currentLng != null &&
    (!isLocalSelfDriver ||
      localMatch?.currentLat == null ||
      localMatch?.currentLng == null ||
      (Number.isFinite(remoteLocMs) &&
        (!Number.isFinite(localLocMs) || remoteLocMs >= localLocMs)));

  let base: Driver = localMatch
    ? {
        ...driver,
        centerName: preferRemoteGps
          ? driver.centerName || localMatch.centerName
          : localMatch.centerName || driver.centerName,
        currentCenterId: preferRemoteGps
          ? driver.currentCenterId || localMatch.currentCenterId
          : localMatch.currentCenterId || driver.currentCenterId,
        current_zone_id: preferRemoteGps
          ? driver.current_zone_id || localMatch.current_zone_id
          : localMatch.current_zone_id || driver.current_zone_id,
        currentZoneName: preferRemoteGps
          ? driver.currentZoneName || localMatch.currentZoneName
          : localMatch.currentZoneName || driver.currentZoneName,
        currentLat: preferRemoteGps
          ? driver.currentLat ?? localMatch.currentLat
          : localMatch.currentLat ?? driver.currentLat,
        currentLng: preferRemoteGps
          ? driver.currentLng ?? localMatch.currentLng
          : localMatch.currentLng ?? driver.currentLng,
        locationUpdatedAt: preferRemoteGps
          ? driver.locationUpdatedAt || localMatch.locationUpdatedAt
          : localMatch.locationUpdatedAt || driver.locationUpdatedAt,
        searchRadiusKm: localMatch.searchRadiusKm ?? driver.searchRadiusKm,
        avatarUrl: localMatch.avatarUrl || driver.avatarUrl,
        idFrontUrl: localMatch.idFrontUrl || driver.idFrontUrl,
        idBackUrl: localMatch.idBackUrl || driver.idBackUrl,
        idFrontFileName: localMatch.idFrontFileName || driver.idFrontFileName,
        idBackFileName: localMatch.idBackFileName || driver.idBackFileName,
        licenseDocUrl: localMatch.licenseDocUrl || driver.licenseDocUrl,
        licenseImageDataUrl: localMatch.licenseImageDataUrl || driver.licenseImageDataUrl,
        licenseFileName: localMatch.licenseFileName || driver.licenseFileName,
        codCashHeld: localMatch.codCashHeld ?? driver.codCashHeld,
        codCashLimit: localMatch.codCashLimit ?? driver.codCashLimit,
        penaltyPoints: localMatch.penaltyPoints ?? driver.penaltyPoints,
        reliabilityScore: localMatch.reliabilityScore ?? driver.reliabilityScore,
        complaintsCount: localMatch.complaintsCount ?? driver.complaintsCount,
        needsAdminReview: localMatch.needsAdminReview ?? driver.needsAdminReview,
        passwordSalt: driver.passwordSalt || localMatch.passwordSalt,
        passwordHash: driver.passwordHash || localMatch.passwordHash,
        password: driver.password || localMatch.password,
        createdAt: driver.createdAt || localMatch.createdAt,
      }
    : { ...driver };

  if (matchedAcc?.role === 'captain') {
    if (matchedAcc.status === 'pending_approval') {
      base = {
        ...base,
        status: 'active',
        docStatus: 'pending_review',
        isVerified: false,
        isOnline: false,
        needsAdminReview: true,
        accountStatus: 'active',
        createdAt: base.createdAt || matchedAcc.createdAt,
      };
    } else if (matchedAcc.status === 'rejected') {
      base = {
        ...base,
        status: 'suspended',
        docStatus: 'rejected',
        isVerified: false,
        isOnline: false,
        accountStatus: 'suspended_review',
        createdAt: base.createdAt || matchedAcc.createdAt,
      };
    } else if (matchedAcc.status === 'suspended') {
      base = {
        ...base,
        status: 'suspended',
        isOnline: false,
        accountStatus: 'suspended_review',
        createdAt: base.createdAt || matchedAcc.createdAt,
      };
    } else if (matchedAcc.status === 'approved') {
      base = {
        ...base,
        docStatus: 'verified',
        isVerified: true,
        needsAdminReview: false,
        accountStatus: 'active',
        createdAt: base.createdAt || matchedAcc.createdAt,
      };
    }
  } else if (
    localMatch &&
    driver.status === 'active' &&
    (localMatch.docStatus === 'pending_review' || localMatch.isVerified === false)
  ) {
    base = {
      ...base,
      docStatus: 'pending_review',
      isVerified: false,
      isOnline: false,
    };
  }

  return base;
}

const LEGACY_DEMO_DRIVER_IDS = new Set(['drv-1', 'drv-2', 'drv-3', 'drv-4', 'drv-5']);
const LEGACY_DEMO_TRIP_IDS = new Set([
  'TR-2041',
  'TR-2040',
  'TR-2039',
  'TR-2038',
  'TR-2037',
  'DL-1088',
]);
const LEGACY_DEMO_TX_IDS = new Set(['TX-9001', 'TX-9002', 'TX-9003', 'TX-9004', 'TX-9005']);
const LEGACY_DEMO_REQUEST_IDS = new Set([
  'REQ-501',
  'REQ-502',
  'REQ-503',
  'REQ-504',
  'PKG-604',
]);

interface PersistedState {
  drivers: Driver[];
  completedTrips: CompletedTrip[];
  transactions: WalletTransaction[];
  settings: PlatformSettings;
  openRequests: RideRequest[];
  passengerActiveRequest: RideRequest | null;
  passengerOffers: DriverOffer[];
  selectedDriverId: string;
  riders: RiderRecord[];
  staffList: StaffRecord[];
  staffMembers: StaffProfile[];
  accounts: RegisteredAccount[];
  authSession: AuthSession;
  registrationRequests: RegistrationApprovalRequest[];
  registrationAuditLog: RegistrationAuditEntry[];
  penaltyLogs: CaptainPenaltyLog[];
  riderComplaints: RiderComplaint[];
  tripReviews: TripReviewRecord[];
}

function getFormattedNow(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function getShortTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function getSessionClientIp(): string {
  try {
    const key = 'twsilh_client_ip_v1';
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const octet = 20 + Math.floor(Math.random() * 200);
    const ip = `197.55.140.${octet}`;
    sessionStorage.setItem(key, ip);
    return ip;
  } catch {
    return '197.55.140.42';
  }
}

const DEFAULT_AUTH_SESSION: AuthSession = {
  isAuthenticated: false,
  role: 'passenger',
};

function loadInitialState(): PersistedState {
  const storedAuthSession = loadAuthSessionFromStorage();
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (parsed && Array.isArray(parsed.drivers) && parsed.settings) {
        const resolvedAuthSession = parsed.authSession?.isAuthenticated
          ? parsed.authSession
          : storedAuthSession || parsed.authSession || DEFAULT_AUTH_SESSION;
        const filteredDrivers = parsed.drivers.filter(
          (d) => !LEGACY_DEMO_DRIVER_IDS.has(d.id)
        );
        const filteredCompletedTrips = Array.isArray(parsed.completedTrips)
          ? parsed.completedTrips.filter((t) => !LEGACY_DEMO_TRIP_IDS.has(t.id))
          : [];
        const filteredTransactions = Array.isArray(parsed.transactions)
          ? parsed.transactions.filter((tx) => !LEGACY_DEMO_TX_IDS.has(tx.id))
          : [];
        const filteredOpenRequests = Array.isArray(parsed.openRequests)
          ? parsed.openRequests.filter((r) => !LEGACY_DEMO_REQUEST_IDS.has(r.id))
          : [];
        const filteredPassengerActiveRequest =
          parsed.passengerActiveRequest &&
          !LEGACY_DEMO_REQUEST_IDS.has(parsed.passengerActiveRequest.id)
            ? parsed.passengerActiveRequest
            : null;
        const filteredPassengerOffers = Array.isArray(parsed.passengerOffers)
          ? parsed.passengerOffers.filter(
              (o) => o.source !== 'simulated' && !o.driverId.startsWith('sim-')
            )
          : [];
        const nextSelectedDriverId =
          parsed.selectedDriverId &&
          !LEGACY_DEMO_DRIVER_IDS.has(parsed.selectedDriverId) &&
          filteredDrivers.some((d) => d.id === parsed.selectedDriverId)
            ? parsed.selectedDriverId
            : filteredDrivers[0]?.id || '';
        return {
          drivers: filteredDrivers,
          completedTrips: filteredCompletedTrips,
          transactions: filteredTransactions,
          openRequests: filteredOpenRequests,
          passengerActiveRequest: filteredPassengerActiveRequest,
          passengerOffers: filteredPassengerOffers,
          selectedDriverId: nextSelectedDriverId,
          riders: Array.isArray(parsed.riders) ? parsed.riders : [],
          staffList: Array.isArray(parsed.staffList) ? parsed.staffList : [],
          staffMembers: Array.isArray(parsed.staffMembers) ? parsed.staffMembers : [],
          accounts: ensureOwnerAccountPresent(
            Array.isArray(parsed.accounts) ? parsed.accounts : []
          ),
          authSession: resolvedAuthSession,
          registrationRequests: Array.isArray(parsed.registrationRequests)
            ? parsed.registrationRequests
            : [],
          registrationAuditLog: Array.isArray(parsed.registrationAuditLog)
            ? parsed.registrationAuditLog
            : [],
          penaltyLogs: Array.isArray(parsed.penaltyLogs) ? parsed.penaltyLogs : [],
          riderComplaints: Array.isArray(parsed.riderComplaints) ? parsed.riderComplaints : [],
          tripReviews: Array.isArray(parsed.tripReviews) ? parsed.tripReviews : [],
          settings: {
            ...INITIAL_SETTINGS,
            ...parsed.settings,
          },
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    drivers: [],
    completedTrips: [],
    transactions: [],
    settings: INITIAL_SETTINGS,
    openRequests: [],
    passengerActiveRequest: null,
    passengerOffers: [],
    selectedDriverId: '',
    riders: [],
    staffList: [],
    staffMembers: [],
    accounts: ensureOwnerAccountPresent([]),
    authSession: storedAuthSession || DEFAULT_AUTH_SESSION,
    registrationRequests: [],
    registrationAuditLog: [],
    penaltyLogs: [],
    riderComplaints: [],
    tripReviews: [],
  };
}

export default function App() {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [activeRole, setActiveRole] = useState<AppRole>(
    state.authSession?.role || 'passenger'
  );
  const [adminPreviewMode, setAdminPreviewMode] = useState<'admin' | 'passenger' | 'driver'>(
    'admin'
  );
  const [isAdminPortalRoute, setIsAdminPortalRoute] = useState<boolean>(() =>
    isAdminPortalPath()
  );
  const [blockedAccount, setBlockedAccount] = useState<RegisteredAccount | null>(null);
  const [pendingCaptainId, setPendingCaptainId] = useState<string | null>(null);
  const [expiredPassengerRequest, setExpiredPassengerRequest] = useState<RideRequest | null>(
    () => {
      try {
        const raw = localStorage.getItem(EXPIRED_RIDE_STORAGE_KEY);
        if (raw) return JSON.parse(raw) as RideRequest;
      } catch {
        // ignore storage errors
      }
      return null;
    }
  );
  const persistExpiredPassengerRequest = useCallback((req: RideRequest | null) => {
    setExpiredPassengerRequest(req);
    try {
      if (req) {
        localStorage.setItem(EXPIRED_RIDE_STORAGE_KEY, JSON.stringify(req));
      } else {
        localStorage.removeItem(EXPIRED_RIDE_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);
  const [blockedSupportUser, setBlockedSupportUser] = useState<{
    userId: string;
    userRole: 'rider' | 'captain';
    userName: string;
    userPhone: string;
  } | null>(null);
  const [lastReceipt, setLastReceipt] = useState<TripReceipt | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [adminTrackingRideId, setAdminTrackingRideId] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<SupabaseRealtimeStatus>(() => {
    if (!isSupabaseConfigured) return 'error';
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'error';
    return 'connecting';
  });
  const [supabaseFallbackReason, setSupabaseFallbackReason] = useState<string | null>(() => {
    if (!isSupabaseConfigured) return SUPABASE_CONFIG_ERROR;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return 'لا يوجد اتصال بالإنترنت';
    }
    return null;
  });
  const [supabasePermissionDenied, setSupabasePermissionDenied] = useState(false);
  const [isRefreshingDriverRides, setIsRefreshingDriverRides] = useState(false);
  const [driverRidesSyncError, setDriverRidesSyncError] = useState<string | null>(null);

  // Real-time Notification Engine State
  const [notifications, setNotifications] = useState<InAppNotificationItem[]>([]);
  const [adminAlerts, setAdminAlerts] = useState<AdminAlertItem[]>([]);
  const [fallbackLogs, setFallbackLogs] = useState<FallbackLogEntry[]>([]);
  const [showNotifCenter, setShowNotifCenter] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('twsilh_sound_enabled_v1') !== 'false';
    } catch {
      return true;
    }
  });
  const [incomingCaptainOrder, setIncomingCaptainOrder] = useState<{
    request: RideRequest;
    distanceKm: number;
    receivedAt: number;
  } | null>(null);
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | 'unsupported'
  >(getBrowserPushPermission);
  const [orderMessagesByOrderId, setOrderMessagesByOrderId] = useState<
    Record<string, OrderMessage[]>
  >({});
  const [passwordResetRequests, setPasswordResetRequests] = useState<PasswordResetRequest[]>([]);
  const [supportThreads, setSupportThreads] = useState<SupportThread[]>(() => {
    try {
      const raw = localStorage.getItem(SUPPORT_THREADS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as SupportThread[];
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [supportMessagesByThreadId, setSupportMessagesByThreadId] = useState<
    Record<string, SupportMessage[]>
  >(() => {
    try {
      const raw = localStorage.getItem(SUPPORT_MESSAGES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return parsed as Record<string, SupportMessage[]>;
        }
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });

  const completingIdsRef = useRef<Set<string>>(new Set());
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const orderMessagesByOrderIdRef =
    useRef<Record<string, OrderMessage[]>>(orderMessagesByOrderId);
  orderMessagesByOrderIdRef.current = orderMessagesByOrderId;
  const supportThreadsRef = useRef<SupportThread[]>(supportThreads);
  supportThreadsRef.current = supportThreads;
  const supportMessagesByThreadIdRef =
    useRef<Record<string, SupportMessage[]>>(supportMessagesByThreadId);
  supportMessagesByThreadIdRef.current = supportMessagesByThreadId;

  const presenceRef = useRef<ClientPresence>({
    user_id: 'guest',
    active_route: 'twsila://home',
    app_state: 'foreground',
    locale: 'ar',
  });

  const schemaHintsRef = useRef<SupabaseSchemaHints>({
    driversCamel: false,
    ridesCamel: false,
    offersCamel: false,
    orderMessagesCamel: false,
    txCamel: false,
    settingsCamel: false,
    settingsRowId: 'platform_config',
  });
  const captainProximityRef = useRef<{
    selectedDriver: Driver | null;
    radiusKm: number;
    minWalletLimit: number;
    activeRole: AppRole;
    accounts: RegisteredAccount[];
  }>({
    selectedDriver: null,
    radiusKm: 10,
    minWalletLimit: 0,
    activeRole: 'passenger',
    accounts: [],
  });
  const viewerChatContextRef = useRef<{
    role: AppRole;
    isAuthenticated: boolean;
    isPreview: boolean;
    passengerPhone: string;
    passengerActiveRideId: string;
    driverId: string;
    driverPhone: string;
    activeDriverTripId: string;
    blockedUserId: string;
    blockedUserRole: 'rider' | 'captain' | '';
    blockedUserPhone: string;
  }>({
    role: 'passenger',
    isAuthenticated: false,
    isPreview: false,
    passengerPhone: '',
    passengerActiveRideId: '',
    driverId: '',
    driverPhone: '',
    activeDriverTripId: '',
    blockedUserId: '',
    blockedUserRole: '',
    blockedUserPhone: '',
  });
  const alertedRealtimeRideIdsRef = useRef<Set<string>>(new Set());
  const hasSeededCaptainFeedRef = useRef<boolean>(false);
  const alertedChatMessageIdsRef = useRef<Set<string>>(new Set());
  const alertedSupportMessageIdsRef = useRef<Set<string>>(new Set());
  const cancellingExpiredRideIdsRef = useRef<Set<string>>(new Set());
  const manualCancelledRideIdsRef = useRef<Set<string>>(new Set());
  const consecutiveSyncFailuresRef = useRef<number>(0);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      saveAuthSessionToStorage(state.authSession);
    } catch {
      // ignore quota errors
    }
  }, [state]);

  useEffect(() => {
    setGoogleSheetsWebhookOverride(state.settings.gsheetWebhookUrl);
    void flushGoogleSheetsQueue(state.settings.gsheetWebhookUrl);
  }, [state.settings.gsheetWebhookUrl]);

  useEffect(() => {
    try {
      localStorage.setItem(SUPPORT_THREADS_KEY, JSON.stringify(supportThreads));
    } catch {
      // ignore quota errors
    }
  }, [supportThreads]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SUPPORT_MESSAGES_KEY,
        JSON.stringify(supportMessagesByThreadId)
      );
    } catch {
      // ignore quota errors
    }
  }, [supportMessagesByThreadId]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  // Track hidden /admin-portal route & prevent non-admin access
  useEffect(() => {
    const syncRoute = () => {
      setIsAdminPortalRoute(isAdminPortalPath());
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  // Strict RBAC Lock + Real-time Account Status Enforcement
  useEffect(() => {
    if (!state.authSession.isAuthenticated) return;

    // 1. Keep activeRole strictly locked to authenticated role
    if (activeRole !== state.authSession.role) {
      setActiveRole(state.authSession.role);
    }

    const hasFullAdmin =
      state.authSession.role === 'admin' &&
      (state.authSession.staff?.isOwner ||
        state.authSession.staff?.staffRole === 'admin' ||
        (!state.authSession.staff?.staffRole &&
          (state.authSession.staff?.permission || 'full_admin') === 'full_admin'));
    if (!hasFullAdmin && adminPreviewMode !== 'admin') {
      setAdminPreviewMode('admin');
    }

    // 2. Reject non-admin sessions attempting to open /admin-portal
    if (isAdminPortalRoute && state.authSession.role !== 'admin') {
      showToast('غير مصرح لك بالوصول إلى بوابة الإدارة');
      navigateToPublicRootSpa();
      setIsAdminPortalRoute(false);
    }

    // 3. Enforce account approval / suspension / revocation gate
    if (state.authSession.role === 'admin') {
      const accId = state.authSession.accountId;
      if (accId) {
        const matchedStaff = state.staffList.find((s) => s.id === accId);
        if (matchedStaff && !matchedStaff.isActive) {
          clearAuthSessionStorage();
          setState((prev) => ({
            ...prev,
            authSession: DEFAULT_AUTH_SESSION,
          }));
          showToast('تم إيقاف حساب الموظف من الإدارة');
          return;
        }
      }
      if (accId && accId !== OWNER_ACCOUNT_ID && !state.authSession.staff?.isOwner) {
        const matchedAdmin = state.accounts.find((a) => a.id === accId);
        if (
          matchedAdmin &&
          ((matchedAdmin.role !== 'admin' && matchedAdmin.role !== 'owner') ||
            matchedAdmin.status !== 'approved')
        ) {
          clearAuthSessionStorage();
          setState((prev) => ({
            ...prev,
            authSession: DEFAULT_AUTH_SESSION,
          }));
          showToast('تم تعديل أو سحب صلاحيات الإدارة من هذا الحساب');
          return;
        }
      }
    } else {
      const matchedAccount = state.authSession.accountId
        ? state.accounts.find((a) => a.id === state.authSession.accountId)
        : undefined;

      if (matchedAccount && matchedAccount.status !== 'approved') {
        setBlockedAccount(matchedAccount);
        setState((prev) => ({
          ...prev,
          authSession: {
            ...DEFAULT_AUTH_SESSION,
            pendingApprovalRequestId:
              matchedAccount.status === 'pending_approval'
                ? matchedAccount.approvalRequestId
                : undefined,
          },
        }));
        showToast(
          matchedAccount.status === 'suspended'
            ? 'تم إيقاف حسابك — يرجى التواصل مع دعم الإدارة'
            : 'حسابك غير مفعل حالياً'
        );
        return;
      }

      if (state.authSession.role === 'driver') {
        const drvId = state.authSession.driverId || state.selectedDriverId;
        const drv = state.drivers.find((d) => d.id === drvId);
        if (drv && !isCaptainApproved(drv, state.accounts)) {
          if (
            drv.status === 'suspended' ||
            drv.accountStatus === 'suspended_review' ||
            drv.docStatus === 'rejected'
          ) {
            const rejectedOrSuspendedStatus =
              drv.docStatus === 'rejected' ? 'rejected' : 'suspended';
            const snapshot: RegisteredAccount = matchedAccount
              ? {
                  ...matchedAccount,
                  status: rejectedOrSuspendedStatus,
                  updatedAt: getFormattedNow(),
                }
              : {
                  id: `ACC-${drv.id}`,
                  fullName: drv.name,
                  phone: drv.phone,
                  role: 'captain',
                  status: rejectedOrSuspendedStatus,
                  passwordSalt: '',
                  passwordHash: '',
                  driverId: drv.id,
                  createdAt: getFormattedNow(),
                  updatedAt: getFormattedNow(),
                };
            setPendingCaptainId(null);
            setBlockedAccount(snapshot);
            setState((prev) => ({
              ...prev,
              authSession: DEFAULT_AUTH_SESSION,
            }));
            showToast(
              rejectedOrSuspendedStatus === 'rejected'
                ? 'تم رفض طلب تفعيل الكابتن من الإدارة'
                : 'تم إيقاف حساب الكابتن للمراجعة من الإدارة'
            );
          } else {
            setBlockedAccount(null);
            setPendingCaptainId(drv.id);
            setState((prev) => ({
              ...prev,
              authSession: DEFAULT_AUTH_SESSION,
            }));
            showToast('حسابك قيد المراجعة لدى الإدارة — سيتم تفعيله فور الموافقة');
          }
        }
      }
    }
  }, [
    activeRole,
    isAdminPortalRoute,
    showToast,
    state.accounts,
    state.staffList,
    state.authSession.accountId,
    state.authSession.driverId,
    state.authSession.isAuthenticated,
    state.authSession.role,
    state.authSession.staff?.isOwner,
    state.drivers,
    state.selectedDriverId,
  ]);

  // Track current active route & visibility for foreground Push suppression
  useEffect(() => {
    const updatePresence = () => {
      let route = 'twsila://home';
      const activeReq = state.passengerActiveRequest;
      if (activeRole === 'passenger') {
        if (activeReq) {
          if (activeReq.serviceType === 'delivery') {
            route =
              activeReq.status === 'bidding'
                ? `twsila://delivery/${activeReq.id}/bidding`
                : activeReq.status === 'arrived_dropoff'
                ? `twsila://delivery/${activeReq.id}/verify`
                : activeReq.status === 'failed_delivery'
                ? `twsila://delivery/${activeReq.id}/issue`
                : activeReq.status === 'delivered' || activeReq.status === 'returned'
                ? `twsila://delivery/${activeReq.id}/receipt`
                : `twsila://delivery/${activeReq.id}/tracking`;
          } else {
            route =
              activeReq.status === 'bidding'
                ? `twsila://order/${activeReq.id}/offers`
                : activeReq.status === 'completed'
                ? `twsila://order/${activeReq.id}/receipt`
                : `twsila://order/${activeReq.id}/tracking`;
          }
        }
      } else if (activeRole === 'driver') {
        const currentDrvId =
          state.authSession.role === 'driver' && state.authSession.driverId
            ? state.authSession.driverId
            : state.selectedDriverId;
        const driverActive =
          (activeReq &&
            activeReq.assignedDriverId === currentDrvId &&
            activeReq.status !== 'bidding' &&
            activeReq.status !== 'completed' &&
            activeReq.status !== 'delivered' &&
            activeReq.status !== 'returned') ||
          state.openRequests.some(
            (r) =>
              r.assignedDriverId === currentDrvId &&
              r.status !== 'bidding' &&
              r.status !== 'completed' &&
              r.status !== 'delivered' &&
              r.status !== 'returned'
          );
        route = driverActive
          ? `twsila://driver/active-trip/${activeReq?.id || 'current'}`
          : 'twsila://driver/feed';
      } else if (activeRole === 'admin') {
        route = 'twsila://admin/approvals';
      }

      const isVisible =
        typeof document === 'undefined' || document.visibilityState === 'visible';
      const presenceDrvId =
        state.authSession.role === 'driver' && state.authSession.driverId
          ? state.authSession.driverId
          : state.selectedDriverId;
      presenceRef.current = {
        user_id:
          activeRole === 'driver'
            ? presenceDrvId
            : activeRole === 'admin'
            ? state.authSession.staff?.id || 'admin'
            : state.authSession.passenger?.phone || 'passenger',
        active_route: route,
        app_state: isVisible ? 'foreground' : 'background',
        locale: 'ar',
      };
    };

    updatePresence();
    document.addEventListener('visibilitychange', updatePresence);
    return () => document.removeEventListener('visibilitychange', updatePresence);
  }, [
    activeRole,
    state.passengerActiveRequest,
    state.openRequests,
    state.selectedDriverId,
    state.authSession,
  ]);

  const dispatcherRef = useRef<NotificationDispatcher | null>(null);

  if (!dispatcherRef.current) {
    dispatcherRef.current = new NotificationDispatcher({
      getPresence: (userId, targetRole) => {
        const current = presenceRef.current;
        const roleMatches =
          (activeRole === 'passenger' &&
            (targetRole === 'sender_rider' || targetRole === 'recipient')) ||
          (activeRole === 'driver' && targetRole === 'captain') ||
          (activeRole === 'admin' && targetRole === 'admin');
        if (roleMatches && (userId === current.user_id || targetRole === 'admin')) {
          return current;
        }
        return {
          user_id: userId,
          active_route: null,
          app_state: 'background',
          locale: 'ar',
        };
      },
      adapters: {
        sendInApp: (payload, rendered) => {
          const item: InAppNotificationItem = {
            id: payload.event_id,
            eventId: payload.event_id,
            trigger: payload.trigger,
            serviceType: payload.service_type,
            targetRole: payload.target_role,
            targetUserId: payload.target_user_id,
            priority: rendered.priority,
            title: rendered.title,
            body: rendered.body,
            deepLink: rendered.deep_link,
            createdAt: getShortTime(),
            read: false,
            acked: false,
            occurrenceCount: Number(payload.metadata?.occurrence_count) || 1,
            metadata: payload.metadata ?? {},
          };
          setNotifications((prev) => [item, ...prev.slice(0, 59)]);
          if (soundEnabledRef.current) {
            playNotificationChime(rendered.priority);
          }
        },
        sendPush: (payload, rendered) => {
          triggerBrowserPushNotification(
            rendered.title,
            rendered.body,
            rendered.collapse_key || payload.event_id
          );
        },
        sendAdminAlert: (payload, rendered) => {
          const count = Number(payload.metadata?.occurrence_count) || 1;
          setAdminAlerts((prev) => {
            if (count > 1) {
              const existingIdx = prev.findIndex(
                (a) => !a.resolved && a.trigger === payload.trigger
              );
              if (existingIdx !== -1) {
                const copy = [...prev];
                copy[existingIdx] = {
                  ...copy[existingIdx],
                  occurrenceCount: count,
                  body: rendered.body,
                  createdAt: getShortTime(),
                };
                return copy;
              }
            }
            const alertItem: AdminAlertItem = {
              id: `ALR-${payload.event_id}`,
              eventId: payload.event_id,
              trigger: payload.trigger,
              serviceType: payload.service_type,
              priority: rendered.priority,
              title: rendered.title,
              body: rendered.body,
              deepLink: rendered.deep_link,
              createdAt: getShortTime(),
              occurrenceCount: count,
              resolved: false,
              metadata: payload.metadata ?? {},
            };
            return [alertItem, ...prev.slice(0, 49)];
          });
        },
        sendSmsOrWhatsApp: () => {
          // Recorded via onEscalationLogged in-app for audit trail
        },
        onEscalationLogged: (entry) => {
          setFallbackLogs((prev) => [entry, ...prev.slice(0, 29)]);
          showToast(`تم تفعيل التصعيد التلقائي (${entry.channel.toUpperCase()}): ${entry.trigger}`);
        },
      },
    });
  }

  const gateRef = useRef<RegistrationApprovalGate | null>(null);
  if (!gateRef.current) {
    gateRef.current = new RegistrationApprovalGate({
      dispatcher: dispatcherRef.current,
      initialRequests: state.registrationRequests,
      initialAuditLog: state.registrationAuditLog,
    });
  }

  useEffect(() => {
    const d = dispatcherRef.current;
    return () => {
      d?.dispose();
    };
  }, []);

  const emitNotification = useCallback(
    (
      trigger: string,
      opts: {
        targetUserId: string;
        targetRole?: TargetRole;
        serviceType?: NotificationServiceType;
        stateVersion?: number;
        dedupeKey?: string;
        metadata?: NotificationPayload['metadata'];
        variables?: Record<string, NotificationMetadataValue>;
        explicitStatus?: TripStatus;
      }
    ) => {
      const spec = TRIGGER_SPECS[trigger];
      const priority = spec?.priority ?? 'P2';
      const targetRole = opts.targetRole ?? spec?.target_role ?? 'sender_rider';
      const serviceType = opts.serviceType ?? spec?.service_type ?? 'ride';
      const eventId = `EVT-${Date.now()}-${Math.floor(Math.random() * 9999)}`;

      const payload: NotificationPayload = {
        event_id: eventId,
        trigger,
        service_type: serviceType,
        target_role: targetRole,
        target_user_id: opts.targetUserId,
        state_version: opts.stateVersion ?? 1,
        priority,
        channels: getDefaultChannelsForPriority(priority, targetRole),
        title: '',
        body: '',
        deep_link: '',
        dedupe_key: opts.dedupeKey ?? `${trigger}:${opts.metadata?.order_id || opts.targetUserId}`,
        ttl_seconds: spec?.ttl_seconds ?? 600,
        created_at: new Date().toISOString(),
        variables: {
          ...(opts.metadata ?? {}),
          ...(opts.variables ?? {}),
        },
        metadata: opts.metadata ?? {},
      };

      void dispatcherRef.current?.dispatch(payload, opts.explicitStatus);
    },
    []
  );

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('twsilh_sound_enabled_v1', next ? 'true' : 'false');
      } catch {
        // ignore storage errors
      }
      if (next) {
        void unlockNotificationAudio().then(() => {
          playNotificationChime('P2');
        });
      }
      return next;
    });
  }, []);

  const triggerCaptainIncomingOrderAlert = useCallback(
    (ride: RideRequest) => {
      if (
        isRideSearchExpired(ride, Date.now()) ||
        ride.status !== 'bidding' ||
        alertedRealtimeRideIdsRef.current.has(ride.id)
      ) {
        return;
      }
      const ctx = captainProximityRef.current;
      const drv = ctx.selectedDriver;
      if (
        !drv ||
        !isCaptainApproved(drv, ctx.accounts) ||
        !drv.isOnline ||
        isDriverWalletBlocked(drv.walletBalance, ctx.minWalletLimit) ||
        drv.vehicleType !== ride.vehicleType
      ) {
        return;
      }
      const prox = evaluateCaptainProximity(drv, ride, ctx.radiusKm);
      alertedRealtimeRideIdsRef.current.add(ride.id);
      const isDeliveryOrder = ride.serviceType === 'delivery';
      const pickupSum = `${getCenterById(ride.pickupCenterId).name} - ${ride.pickupDistrict}`;
      const dropoffSum = `${getCenterById(ride.dropoffCenterId).name} - ${ride.dropoffDistrict}`;
      emitNotification(
        isDeliveryOrder ? 'captain.delivery.matched' : 'captain.request.matched',
        {
          targetUserId: drv.id,
          targetRole: 'captain',
          serviceType: isDeliveryOrder ? 'delivery' : 'ride',
          stateVersion: ride.stateVersion ?? 1,
          dedupeKey: `rt_match:${ride.id}:${drv.id}`,
          metadata: {
            order_id: ride.id,
            zone_name: getCenterById(ride.pickupCenterId).name,
            pickup_summary: pickupSum,
            dropoff_summary: dropoffSum,
            distance_km: ride.distanceKm,
            pickup_distance_km: prox.distanceKm,
            captain_zone: prox.driverZoneLabel,
            fare: ride.offeredFare,
            parcel_summary: ride.parcelSummary,
            cod_amount: ride.codAmount ?? 0,
            service_label: isDeliveryOrder ? 'توصيل طرد' : 'مشوار',
            cod_indicator: ride.codEnabled
              ? `COD ${ride.codAmount ?? 0} ج.م`
              : 'كاش مباشر',
          },
        }
      );
      if (ctx.activeRole === 'driver') {
        if (soundEnabledRef.current) {
          playIncomingRideRingtone();
        }
        setIncomingCaptainOrder({
          request: ride,
          distanceKm: prox.distanceKm,
          receivedAt: Date.now(),
        });
        showToast(
          `🔔 طلب جديد في نطاقك (${prox.distanceKm} كم): ${ride.pickupDistrict} (${ride.offeredFare} ج.م)`
        );
      }
    },
    [emitNotification, showToast]
  );

  const dispatchGsheetWithMonitoring = useCallback(
    async (
      webhookUrl: string | undefined,
      eventType: Parameters<typeof sendToGoogleSheets>[1],
      payload: Record<string, unknown>
    ) => {
      const configuredUrl = resolveGsheetWebhookUrl(webhookUrl);
      const res = await sendToGoogleSheets(webhookUrl, eventType, payload);
      if (configuredUrl && !res.ok) {
        emitNotification('admin.system.webhook_failed', {
          targetUserId: 'admin',
          targetRole: 'admin',
          stateVersion: Date.now(),
          dedupeKey: `webhook_failed:${eventType}`,
          metadata: {
            failed_event: eventType,
            order_id: String(payload.id || ''),
          },
        });
      }
      return res;
    },
    [emitNotification]
  );

  const mergeOrderMessagesState = useCallback(
    (incomingMessages: OrderMessage[], options?: { notifyNew?: boolean }) => {
      if (incomingMessages.length === 0) return;

      const prevSnapshot = orderMessagesByOrderIdRef.current;
      const existingIdsByOrder = new Map<string, Set<string>>();
      for (const [oid, list] of Object.entries(prevSnapshot)) {
        existingIdsByOrder.set(oid, new Set(list.map((m) => m.id)));
      }

      const brandNewIncoming: OrderMessage[] = [];
      for (const m of incomingMessages) {
        const oid = m.orderId || m.rideId || '';
        if (!oid) continue;
        const known = existingIdsByOrder.get(oid);
        const isNew = !known?.has(m.id);
        if (!options?.notifyNew) {
          alertedChatMessageIdsRef.current.add(m.id);
        } else if (isNew && !alertedChatMessageIdsRef.current.has(m.id)) {
          alertedChatMessageIdsRef.current.add(m.id);
          brandNewIncoming.push({ ...m, orderId: oid });
        }
      }

      setOrderMessagesByOrderId((prev) => {
        let changed = false;
        const next: Record<string, OrderMessage[]> = { ...prev };
        const grouped = new Map<string, OrderMessage[]>();
        for (const m of incomingMessages) {
          const oid = m.orderId || m.rideId || '';
          if (!oid) continue;
          const bucket = grouped.get(oid) || [];
          bucket.push({ ...m, orderId: oid, rideId: m.rideId || oid });
          grouped.set(oid, bucket);
        }

        for (const [oid, list] of grouped.entries()) {
          const prevList = prev[oid] || [];
          const msgMap = new Map<string, OrderMessage>();
          for (const ex of prevList) {
            msgMap.set(ex.id, ex);
          }
          let orderChanged = false;
          for (const inc of list) {
            const prevMsg = msgMap.get(inc.id);
            if (!prevMsg) {
              msgMap.set(inc.id, inc);
              orderChanged = true;
            } else {
              const mergedRead = Boolean(prevMsg.isRead || inc.isRead);
              if (
                mergedRead !== prevMsg.isRead ||
                inc.messageText !== prevMsg.messageText
              ) {
                msgMap.set(inc.id, { ...prevMsg, ...inc, isRead: mergedRead });
                orderChanged = true;
              }
            }
          }
          if (orderChanged) {
            changed = true;
            next[oid] = Array.from(msgMap.values()).sort(
              (a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '')
            );
          }
        }
        return changed ? next : prev;
      });

      if (options?.notifyNew && brandNewIncoming.length > 0) {
        const vctx = viewerChatContextRef.current;
        if (!vctx.isAuthenticated || vctx.isPreview) return;

        for (const incoming of brandNewIncoming) {
          if (incoming.isRead) continue;
          const matchesPassenger =
            vctx.role === 'passenger' &&
            incoming.senderRole === 'captain' &&
            Boolean(vctx.passengerActiveRideId) &&
            incoming.orderId === vctx.passengerActiveRideId;
          const matchesCaptain =
            vctx.role === 'driver' &&
            incoming.senderRole === 'rider' &&
            Boolean(vctx.activeDriverTripId) &&
            incoming.orderId === vctx.activeDriverTripId;

          if (!matchesPassenger && !matchesCaptain) continue;

          showToast(`رسالة جديدة من ${incoming.senderName}: ${incoming.messageText}`);
          if (soundEnabledRef.current) {
            playNotificationChime('P1');
          }
          emitNotification('trip.chat.message_received', {
            targetUserId:
              incoming.senderRole === 'captain'
                ? vctx.passengerPhone || 'passenger'
                : vctx.driverId || 'driver',
            targetRole: incoming.senderRole === 'captain' ? 'sender_rider' : 'captain',
            serviceType: 'ride',
            stateVersion: Date.now(),
            dedupeKey: `chat:${incoming.id}`,
            metadata: {
              order_id: incoming.orderId,
              sender_name: incoming.senderName,
              message_preview: incoming.messageText,
            },
          });
        }
      }
    },
    [emitNotification, showToast]
  );

  const mergeSupportState = useCallback(
    (
      incomingThreads: SupportThread[],
      incomingMessages: SupportMessage[],
      options?: { notifyNew?: boolean }
    ) => {
      if (incomingThreads.length === 0 && incomingMessages.length === 0) return;

      const prevMsgsSnapshot = supportMessagesByThreadIdRef.current;
      const brandNewSupportMsgs: SupportMessage[] = [];

      for (const m of incomingMessages) {
        if (!m.threadId) continue;
        const known = (prevMsgsSnapshot[m.threadId] || []).some((x) => x.id === m.id);
        if (!options?.notifyNew) {
          alertedSupportMessageIdsRef.current.add(m.id);
        } else if (!known && !alertedSupportMessageIdsRef.current.has(m.id)) {
          alertedSupportMessageIdsRef.current.add(m.id);
          brandNewSupportMsgs.push(m);
        }
      }

      if (incomingThreads.length > 0) {
        setSupportThreads((prev) => {
          const map = new Map<string, SupportThread>();
          for (const t of prev) {
            map.set(t.id, t);
          }
          let changed = false;
          for (const remote of incomingThreads) {
            const existing = map.get(remote.id);
            if (!existing) {
              map.set(remote.id, remote);
              changed = true;
            } else {
              const localMs = Date.parse(existing.lastMessageAt || existing.createdAt || '');
              const remoteMs = Date.parse(remote.lastMessageAt || remote.createdAt || '');
              const preferLocalPreview =
                Number.isFinite(localMs) && Number.isFinite(remoteMs) && localMs > remoteMs;
              const mergedThread: SupportThread = {
                ...existing,
                ...remote,
                userName: remote.userName || existing.userName,
                userPhone: remote.userPhone || existing.userPhone,
                orderId: remote.orderId || existing.orderId,
                lastMessagePreview: preferLocalPreview
                  ? existing.lastMessagePreview
                  : remote.lastMessagePreview,
                lastMessageAt: preferLocalPreview
                  ? existing.lastMessageAt
                  : remote.lastMessageAt,
              };
              if (
                mergedThread.status !== existing.status ||
                mergedThread.unreadForAdmin !== existing.unreadForAdmin ||
                mergedThread.unreadForUser !== existing.unreadForUser ||
                mergedThread.lastMessageAt !== existing.lastMessageAt ||
                mergedThread.lastMessagePreview !== existing.lastMessagePreview ||
                mergedThread.subjectCategory !== existing.subjectCategory
              ) {
                map.set(remote.id, mergedThread);
                changed = true;
              }
            }
          }
          if (!changed) return prev;
          return Array.from(map.values()).sort(
            (a, b) =>
              Date.parse(b.lastMessageAt || b.createdAt || '') -
              Date.parse(a.lastMessageAt || a.createdAt || '')
          );
        });
      }

      if (incomingMessages.length > 0) {
        setSupportMessagesByThreadId((prev) => {
          let changed = false;
          const next: Record<string, SupportMessage[]> = { ...prev };
          const grouped = new Map<string, SupportMessage[]>();
          for (const m of incomingMessages) {
            if (!m.threadId) continue;
            const bucket = grouped.get(m.threadId) || [];
            bucket.push(m);
            grouped.set(m.threadId, bucket);
          }

          for (const [tid, list] of grouped.entries()) {
            const prevList = prev[tid] || [];
            const msgMap = new Map<string, SupportMessage>();
            for (const ex of prevList) {
              msgMap.set(ex.id, ex);
            }
            let threadChanged = false;
            for (const inc of list) {
              const prevMsg = msgMap.get(inc.id);
              if (!prevMsg) {
                msgMap.set(inc.id, inc);
                threadChanged = true;
              } else {
                const mergedRead = Boolean(prevMsg.isRead || inc.isRead);
                if (
                  mergedRead !== prevMsg.isRead ||
                  inc.messageText !== prevMsg.messageText
                ) {
                  msgMap.set(inc.id, { ...prevMsg, ...inc, isRead: mergedRead });
                  threadChanged = true;
                }
              }
            }
            if (threadChanged) {
              changed = true;
              next[tid] = Array.from(msgMap.values()).sort(
                (a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '')
              );
            }
          }
          return changed ? next : prev;
        });
      }

      if (options?.notifyNew && brandNewSupportMsgs.length > 0) {
        const vctx = viewerChatContextRef.current;
        if (vctx.isPreview) return;

        const threadsById = new Map<string, SupportThread>();
        for (const t of supportThreadsRef.current) threadsById.set(t.id, t);
        for (const t of incomingThreads) threadsById.set(t.id, t);

        for (const incoming of brandNewSupportMsgs) {
          if (incoming.isRead) continue;
          const thread = threadsById.get(incoming.threadId);
          if (vctx.isAuthenticated && vctx.role === 'admin' && incoming.senderRole !== 'admin') {
            showToast(
              `رسالة دعم جديدة من ${incoming.senderName || thread?.userName || 'مستخدم'}: ${incoming.messageText}`
            );
            if (soundEnabledRef.current) {
              playNotificationChime('P1');
            }
            emitNotification('admin.support.new_message', {
              targetUserId: 'admin',
              targetRole: 'admin',
              serviceType: 'ride',
              stateVersion: Date.now(),
              dedupeKey: `support_in:${incoming.id}`,
              metadata: {
                thread_id: incoming.threadId,
                sender_name: incoming.senderName || thread?.userName || 'مستخدم',
                user_role_label: incoming.senderRole === 'captain' ? 'كابتن' : 'راكب',
                message_preview: incoming.messageText.slice(0, 80),
              },
            });
          } else if (incoming.senderRole === 'admin') {
            const threadPhone = normalizePhoneInput(thread?.userPhone || '');
            const matchesPassenger =
              vctx.isAuthenticated &&
              vctx.role === 'passenger' &&
              (!thread ||
                (thread.userRole === 'rider' &&
                  ((Boolean(vctx.passengerPhone) &&
                    (threadPhone === vctx.passengerPhone ||
                      normalizePhoneInput(thread.userId) === vctx.passengerPhone)) ||
                    (!vctx.passengerPhone && thread.userId === 'guest-rider'))));
            const matchesCaptain =
              vctx.isAuthenticated &&
              vctx.role === 'driver' &&
              (!thread ||
                (thread.userRole === 'captain' &&
                  (thread.userId === vctx.driverId ||
                    (Boolean(vctx.driverPhone) && threadPhone === vctx.driverPhone))));
            const matchesBlocked =
              !vctx.isAuthenticated &&
              Boolean(vctx.blockedUserId) &&
              (!thread ||
                (thread.userRole === vctx.blockedUserRole &&
                  (thread.userId === vctx.blockedUserId ||
                    (Boolean(vctx.blockedUserPhone) &&
                      threadPhone === vctx.blockedUserPhone))));

            if (!matchesPassenger && !matchesCaptain && !matchesBlocked) continue;

            showToast(`رد جديد من الإدارة: ${incoming.messageText}`);
            if (soundEnabledRef.current) {
              playNotificationChime('P1');
            }
            emitNotification('user.support.admin_replied', {
              targetUserId: thread?.userId || incoming.threadId,
              targetRole: thread?.userRole === 'captain' ? 'captain' : 'sender_rider',
              serviceType: 'ride',
              stateVersion: Date.now(),
              dedupeKey: `support_out:${incoming.id}`,
              metadata: {
                thread_id: incoming.threadId,
                message_preview: incoming.messageText.slice(0, 80),
              },
            });
          }
        }
      }
    },
    [emitNotification, showToast]
  );

  const hydrateFromSupabase = useCallback(async (isManualRetry = false) => {
    if (!isSupabaseConfigured || !supabase) {
      setRealtimeStatus('error');
      setSupabaseFallbackReason(
        SUPABASE_CONFIG_ERROR || 'بيانات ربط Supabase غير متوفرة.'
      );
      return;
    }

    const res = await fetchAllSupabaseState();
    schemaHintsRef.current = res.schemaHints;
    setSupabasePermissionDenied(res.permissionDenied);

    if (!res.ok) {
      const reason = res.errorReason || 'تعذر قراءة البيانات من Supabase';
      setRealtimeStatus('error');
      setSupabaseFallbackReason(`فشل القراءة من Supabase: ${reason}`);
      if (isManualRetry) {
        showToast(`تعذرت المزامنة مع Supabase: ${reason}`);
      }
      return;
    }

    consecutiveSyncFailuresRef.current = 0;
    setRealtimeStatus('connected');
    setSupabaseFallbackReason(null);

    const isEmptyDb =
      res.drivers.length === 0 &&
      res.openRequests.length === 0 &&
      res.completedTrips.length === 0 &&
      !res.passengerActiveRequest &&
      res.transactions.length === 0 &&
      !res.settings;

    if (isEmptyDb) {
      void seedEmptySupabaseTables(res.schemaHints);
    }

    mergeOrderMessagesState(res.orderMessages, { notifyNew: false });
    mergeSupportState(res.supportThreads, res.supportMessages, { notifyNew: false });
    setPasswordResetRequests(
      res.passwordResetRequests.filter((r) => !isPasswordResetExpired(r, Date.now()))
    );

    const hasLegacyDemoRows =
      res.drivers.some((d) => LEGACY_DEMO_DRIVER_IDS.has(d.id)) ||
      res.openRequests.some((r) => LEGACY_DEMO_REQUEST_IDS.has(r.id)) ||
      res.completedTrips.some((t) => LEGACY_DEMO_TRIP_IDS.has(t.id)) ||
      res.transactions.some((tx) => LEGACY_DEMO_TX_IDS.has(tx.id));

    if (hasLegacyDemoRows && supabase) {
      const clientForCleanup = supabase;
      void Promise.allSettled([
        clientForCleanup
          .from('drivers')
          .delete()
          .in('id', Array.from(LEGACY_DEMO_DRIVER_IDS)),
        clientForCleanup
          .from('rides')
          .delete()
          .in('id', [
            ...Array.from(LEGACY_DEMO_REQUEST_IDS),
            ...Array.from(LEGACY_DEMO_TRIP_IDS),
          ]),
        clientForCleanup
          .from('wallet_transactions')
          .delete()
          .in('id', Array.from(LEGACY_DEMO_TX_IDS)),
      ]);
    }

    const nowMs = Date.now();
    const remoteDrivers = res.drivers.filter((d) => !LEGACY_DEMO_DRIVER_IDS.has(d.id));
    const rawOpenRequests = res.openRequests.filter(
      (r) => !LEGACY_DEMO_REQUEST_IDS.has(r.id)
    );
    const expiredOpenRequests = rawOpenRequests.filter((r) => isRideSearchExpired(r, nowMs));
    const remoteOpenRequests = rawOpenRequests.filter((r) => !isRideSearchExpired(r, nowMs));

    const rawRemoteActive =
      res.passengerActiveRequest &&
      !LEGACY_DEMO_REQUEST_IDS.has(res.passengerActiveRequest.id)
        ? res.passengerActiveRequest
        : null;
    const isRemoteActiveExpired = Boolean(
      rawRemoteActive && isRideSearchExpired(rawRemoteActive, nowMs)
    );
    const remotePassengerActiveRequest = isRemoteActiveExpired ? null : rawRemoteActive;

    const expiredIdsToCancel = Array.from(
      new Set([
        ...expiredOpenRequests.map((r) => r.id),
        ...(isRemoteActiveExpired && rawRemoteActive ? [rawRemoteActive.id] : []),
      ])
    ).filter((id) => !cancellingExpiredRideIdsRef.current.has(id));
    expiredIdsToCancel.forEach((id) => {
      cancellingExpiredRideIdsRef.current.add(id);
      void syncCancelExpiredPendingRideInSupabase(id);
    });

    const remoteCompletedTrips = res.completedTrips.filter(
      (t) => !LEGACY_DEMO_TRIP_IDS.has(t.id)
    );
    const remoteOffers = res.offers.filter(
      (o) => o.source !== 'simulated' && !o.driverId.startsWith('sim-')
    );
    const remoteTransactions = res.transactions.filter(
      (tx) => !LEGACY_DEMO_TX_IDS.has(tx.id)
    );

    const remoteAccByPhone = new Map<string, RegisteredAccount>();
    for (const remoteAcc of res.userAccounts) {
      const key = normalizePhoneInput(remoteAcc.phone) || remoteAcc.id;
      remoteAccByPhone.set(key, remoteAcc);
    }

    let expiredRideForCurrentRider: RideRequest | null = null;
    let shouldClearExpiredRideNotice = false;

    setState((prev) => {
      const prevDriverById = new Map<string, Driver>();
      for (const pd of prev.drivers) {
        prevDriverById.set(pd.id, pd);
      }

      const nextDrivers: Driver[] = remoteDrivers.map((rd) => {
        const localMatch = prevDriverById.get(rd.id);
        const key = normalizePhoneInput(rd.phone) || rd.id;
        const matchedAcc = remoteAccByPhone.get(key);
        const isLocalSelf =
          prev.authSession.role === 'driver' &&
          (prev.authSession.driverId === rd.id || prev.selectedDriverId === rd.id);
        return applyAccountStatusToDriver(rd, matchedAcc, localMatch, isLocalSelf);
      });

      const preferredDriverId =
        prev.authSession.role === 'driver' && prev.authSession.driverId
          ? prev.authSession.driverId
          : prev.selectedDriverId;
      const validDriverId = nextDrivers.some((d) => d.id === preferredDriverId)
        ? preferredDriverId
        : nextDrivers[0]?.id || '';

      const mergedAccountsMap = new Map<string, RegisteredAccount>();
      for (const remoteAcc of res.userAccounts) {
        const key = normalizePhoneInput(remoteAcc.phone) || remoteAcc.id;
        mergedAccountsMap.set(key, remoteAcc);
      }
      for (const r of res.riders) {
        const key = normalizePhoneInput(r.phone) || r.id;
        const existing = mergedAccountsMap.get(key);
        if (!existing) {
          mergedAccountsMap.set(key, {
            id: r.id,
            role: 'rider',
            status: 'approved',
            fullName: r.name,
            phone: normalizePhoneInput(r.phone),
            centerName: r.centerName,
            passwordSalt: r.passwordSalt || '',
            passwordHash: r.passwordHash || '',
            createdAt: r.createdAt,
            updatedAt: r.updatedAt || r.createdAt,
          });
        } else if (!existing.centerName && r.centerName) {
          mergedAccountsMap.set(key, { ...existing, centerName: r.centerName });
        }
      }
      for (const d of nextDrivers) {
        const key = normalizePhoneInput(d.phone) || d.id;
        const existing = mergedAccountsMap.get(key);
        const derivedStatus: RegisteredAccount['status'] =
          d.status === 'suspended'
            ? d.docStatus === 'rejected'
              ? 'rejected'
              : 'suspended'
            : d.docStatus === 'rejected'
            ? 'rejected'
            : d.isVerified === false || d.docStatus === 'pending_review'
            ? 'pending_approval'
            : 'approved';
        if (!existing) {
          mergedAccountsMap.set(key, {
            id: d.id,
            role: 'captain',
            status: derivedStatus,
            fullName: d.name,
            phone: normalizePhoneInput(d.phone),
            centerName: d.centerName,
            passwordSalt: d.passwordSalt || '',
            passwordHash: d.passwordHash || '',
            driverId: d.id,
            createdAt: d.createdAt || getFormattedNow(),
            updatedAt: getFormattedNow(),
          });
        } else {
          // NEVER overwrite a persisted pending_approval/rejected/suspended status from `accounts`
          const preservedStatus =
            existing.status === 'pending_approval' ||
            existing.status === 'rejected' ||
            existing.status === 'suspended'
              ? existing.status
              : derivedStatus;
          mergedAccountsMap.set(key, {
            ...existing,
            role: existing.role === 'owner' || existing.role === 'admin' ? existing.role : 'captain',
            driverId: d.id,
            status: preservedStatus,
            centerName: existing.centerName || d.centerName,
          });
        }
      }
      for (const s of res.staffList) {
        const normPhone = normalizePhoneInput(s.phone || '');
        const key = normPhone || s.id;
        const existing = mergedAccountsMap.get(key);
        const isOwnerRow = normPhone === OWNER_PHONE;
        mergedAccountsMap.set(key, {
          id: existing?.id || s.id,
          role: isOwnerRow ? 'owner' : 'admin',
          status: s.isActive ? 'approved' : 'suspended',
          fullName: s.name,
          phone: normPhone || s.staffCode,
          centerName: existing?.centerName || 'إدارة المنصة',
          permission: isOwnerRow ? 'full_admin' : s.permission,
          passwordSalt: s.passwordSalt || existing?.passwordSalt || '',
          passwordHash: s.passwordHash || existing?.passwordHash || '',
          createdAt: s.createdAt,
          updatedAt: s.createdAt,
        });
      }
      const nextAccounts = ensureOwnerAccountPresent(Array.from(mergedAccountsMap.values()));

      const currentRiderPhone = normalizePhoneInput(prev.authSession.passenger?.phone || '');
      const prevActiveId = prev.passengerActiveRequest?.id;
      let storedLastOrderId = '';
      try {
        storedLastOrderId = localStorage.getItem(LAST_RIDER_ORDER_ID_KEY) || '';
      } catch {
        // ignore storage errors
      }
      const activePool = [
        ...(remotePassengerActiveRequest ? [remotePassengerActiveRequest] : []),
        ...remoteOpenRequests,
      ];

      let resolvedPassengerActive: RideRequest | null = null;
      if (currentRiderPhone) {
        resolvedPassengerActive =
          activePool.find(
            (r) => normalizePhoneInput(r.passengerPhone || '') === currentRiderPhone
          ) || null;
      } else if (prevActiveId) {
        resolvedPassengerActive = activePool.find((r) => r.id === prevActiveId) || null;
      }

      if (
        !resolvedPassengerActive &&
        prev.passengerActiveRequest &&
        (prev.passengerActiveRequest.status === 'completed' ||
          prev.passengerActiveRequest.status === 'delivered' ||
          prev.passengerActiveRequest.status === 'returned') &&
        !prev.passengerActiveRequest.ratingSubmitted
      ) {
        const remoteTerminal = res.allRides.find(
          (r) => r.id === prev.passengerActiveRequest?.id
        );
        if (remoteTerminal && !remoteTerminal.ratingSubmitted) {
          resolvedPassengerActive = remoteTerminal;
        }
      }

      if (resolvedPassengerActive) {
        shouldClearExpiredRideNotice = true;
      } else {
        const expiredPool = [
          ...(isRemoteActiveExpired && rawRemoteActive ? [rawRemoteActive] : []),
          ...expiredOpenRequests,
        ];
        const matchedExpiredOpen = expiredPool.find(
          (r) =>
            (prevActiveId && r.id === prevActiveId) ||
            (storedLastOrderId && r.id === storedLastOrderId) ||
            (Boolean(currentRiderPhone) &&
              normalizePhoneInput(r.passengerPhone || '') === currentRiderPhone)
        );
        if (matchedExpiredOpen) {
          expiredRideForCurrentRider = { ...matchedExpiredOpen, status: 'cancelled' };
        } else {
          const targetId = prevActiveId || storedLastOrderId;
          if (targetId && !manualCancelledRideIdsRef.current.has(targetId)) {
            const remoteCancelled = res.allRides.find(
              (r) => r.id === targetId && r.status === 'cancelled'
            );
            if (
              remoteCancelled &&
              !remoteCancelled.assignedDriverId &&
              isRideSearchExpired({ ...remoteCancelled, status: 'bidding' }, nowMs)
            ) {
              expiredRideForCurrentRider = remoteCancelled;
            }
          }
        }
      }

      const nextOpenRequests = resolvedPassengerActive
        ? remoteOpenRequests.filter((r) => r.id !== resolvedPassengerActive!.id)
        : remoteOpenRequests;

      return {
        ...prev,
        riders: res.riders,
        staffList: res.staffList,
        accounts: nextAccounts,
        drivers: nextDrivers,
        openRequests: nextOpenRequests,
        passengerActiveRequest: resolvedPassengerActive,
        completedTrips: remoteCompletedTrips,
        passengerOffers: remoteOffers,
        transactions: remoteTransactions,
        penaltyLogs: res.penaltyLogs.length > 0 ? res.penaltyLogs : prev.penaltyLogs,
        riderComplaints:
          res.riderComplaints.length > 0 ? res.riderComplaints : prev.riderComplaints,
        tripReviews:
          res.tripReviews.length > 0
            ? mergeTripReviews(prev.tripReviews, res.tripReviews)
            : prev.tripReviews,
        settings: res.settings ?? prev.settings,
        selectedDriverId: validDriverId,
      };
    });

    if (shouldClearExpiredRideNotice) {
      persistExpiredPassengerRequest(null);
    } else if (expiredRideForCurrentRider) {
      persistExpiredPassengerRequest(expiredRideForCurrentRider);
      try {
        localStorage.removeItem(LAST_RIDER_ORDER_ID_KEY);
      } catch {
        // ignore storage errors
      }
    }
  }, [
    mergeOrderMessagesState,
    mergeSupportState,
    persistExpiredPassengerRequest,
    showToast,
  ]);

  const refreshDriverRides = useCallback(
    async (isManual = false) => {
      if (!isSupabaseConfigured || !supabase) {
        const msg = SUPABASE_CONFIG_ERROR || 'قاعدة بيانات Supabase غير مهيأة.';
        setDriverRidesSyncError(msg);
        if (isManual) showToast(`تعذر جلب الطلبات: ${msg}`);
        return;
      }
      setIsRefreshingDriverRides(true);
      const res = await fetchDriverRidesAndOffersFromSupabase();
      setIsRefreshingDriverRides(false);

      if (!res.ok) {
        const errMsg = res.error || 'تعذر جلب الطلبات المتاحة من Supabase';
        setDriverRidesSyncError(errMsg);
        if (isManual) showToast(`فشل تحديث الطلبات: ${errMsg}`);
        return;
      }

      setDriverRidesSyncError(null);
      setRealtimeStatus('connected');
      setSupabaseFallbackReason(null);

      const nowMs = Date.now();
      const nonDemoOpen = res.openRequests.filter(
        (r) => !LEGACY_DEMO_REQUEST_IDS.has(r.id)
      );
      nonDemoOpen
        .filter((r) => isRideSearchExpired(r, nowMs))
        .forEach((r) => {
          if (!cancellingExpiredRideIdsRef.current.has(r.id)) {
            cancellingExpiredRideIdsRef.current.add(r.id);
            void syncCancelExpiredPendingRideInSupabase(r.id);
          }
        });
      const cleanOpen = nonDemoOpen.filter((r) => !isRideSearchExpired(r, nowMs));
      const cleanTrips = res.completedTrips.filter(
        (t) => !LEGACY_DEMO_TRIP_IDS.has(t.id)
      );

      if (!hasSeededCaptainFeedRef.current) {
        hasSeededCaptainFeedRef.current = true;
        cleanOpen.forEach((r) => alertedRealtimeRideIdsRef.current.add(r.id));
      } else {
        cleanOpen.forEach((r) => triggerCaptainIncomingOrderAlert(r));
      }

      setState((prev) => {
        const activePassengerId = prev.passengerActiveRequest?.id;
        const activePassengerMatch = activePassengerId
          ? cleanOpen.find((r) => r.id === activePassengerId) ||
            prev.passengerActiveRequest
          : prev.passengerActiveRequest;
        const nextOpenRequests = activePassengerId
          ? cleanOpen.filter((r) => r.id !== activePassengerId)
          : cleanOpen;

        return {
          ...prev,
          openRequests: nextOpenRequests,
          passengerActiveRequest: activePassengerMatch,
          completedTrips: cleanTrips.length > 0 ? cleanTrips : prev.completedTrips,
          passengerOffers: res.offers,
        };
      });
    },
    [showToast, triggerCaptainIncomingOrderAlert]
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setRealtimeStatus('error');
      setSupabaseFallbackReason(
        SUPABASE_CONFIG_ERROR || 'بيانات ربط Supabase غير متوفرة.'
      );
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setRealtimeStatus('error');
      setSupabaseFallbackReason('لا يوجد اتصال بالإنترنت');
    } else {
      setRealtimeStatus('connecting');
      setSupabaseFallbackReason(null);
    }

    const unsubscribeSync = subscribeSupabaseSyncEvents((event) => {
      if (event.ok) {
        consecutiveSyncFailuresRef.current = 0;
        setRealtimeStatus('connected');
        setSupabaseFallbackReason(null);
      } else if (event.reason) {
        consecutiveSyncFailuresRef.current += 1;
        const fullReason = `${event.operation}: ${event.reason}`;
        setRealtimeStatus('error');
        setSupabaseFallbackReason(fullReason);
        showToast(`خطأ Supabase — ${fullReason}`);
      }
    });

    const client = supabase;
    void hydrateFromSupabase(false);

    const channel = client
      .channel('kfs-realtime-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'drivers' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (!oldId) return;
            setState((prev) => ({
              ...prev,
              drivers: prev.drivers.filter((d) => d.id !== oldId),
            }));
            return;
          }
          const incoming = mapRowToDriver(payload.new as RowRecord);
          setState((prev) => {
            const normPhone = normalizePhoneInput(incoming.phone);
            const matchedAcc = prev.accounts.find(
              (a) =>
                a.driverId === incoming.id ||
                (normPhone && normalizePhoneInput(a.phone) === normPhone)
            );
            const localMatch = prev.drivers.find((d) => d.id === incoming.id);
            const isLocalSelf =
              prev.authSession.role === 'driver' &&
              (prev.authSession.driverId === incoming.id ||
                prev.selectedDriverId === incoming.id);
            const merged = applyAccountStatusToDriver(
              incoming,
              matchedAcc,
              localMatch,
              isLocalSelf
            );
            return {
              ...prev,
              drivers: upsertById(prev.drivers, merged, true),
            };
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rides' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (!oldId) return;
            setState((prev) => ({
              ...prev,
              openRequests: prev.openRequests.filter((r) => r.id !== oldId),
              passengerActiveRequest:
                prev.passengerActiveRequest?.id === oldId
                  ? null
                  : prev.passengerActiveRequest,
            }));
            return;
          }
          const { ride, completedTrip } = mapRowToRide(payload.new as RowRecord);
          const isExpiredNow = isRideSearchExpired(ride, Date.now());
          if (isExpiredNow && !cancellingExpiredRideIdsRef.current.has(ride.id)) {
            cancellingExpiredRideIdsRef.current.add(ride.id);
            void syncCancelExpiredPendingRideInSupabase(ride.id);
          }

          if (
            !isExpiredNow &&
            ride.status === 'bidding' &&
            (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') &&
            !alertedRealtimeRideIdsRef.current.has(ride.id)
          ) {
            triggerCaptainIncomingOrderAlert(ride);
          }

          let expiredRiderMatch: RideRequest | null = null;
          setState((prev) => {
            const currentRiderPhone = normalizePhoneInput(
              prev.authSession.passenger?.phone || ''
            );
            const rideRiderPhone = normalizePhoneInput(ride.passengerPhone || '');
            const matchesCurrentRider =
              prev.passengerActiveRequest?.id === ride.id ||
              (Boolean(currentRiderPhone) && rideRiderPhone === currentRiderPhone);

            if (
              ride.status === 'completed' ||
              ride.status === 'delivered' ||
              ride.status === 'returned'
            ) {
              return {
                ...prev,
                openRequests: prev.openRequests.filter((r) => r.id !== ride.id),
                passengerActiveRequest:
                  prev.passengerActiveRequest?.id === ride.id || matchesCurrentRider
                    ? ride
                    : prev.passengerActiveRequest,
                completedTrips: completedTrip
                  ? upsertById(prev.completedTrips, completedTrip, true)
                  : prev.completedTrips,
              };
            }
            if (ride.status === 'cancelled' || isExpiredNow) {
              const ctx = captainProximityRef.current;
              const isAssignedCaptainLocal =
                ctx.activeRole === 'driver' &&
                Boolean(ctx.selectedDriver?.id) &&
                ride.assignedDriverId === ctx.selectedDriver?.id &&
                !manualCancelledRideIdsRef.current.has(ride.id);
              if (isAssignedCaptainLocal && ride.status === 'cancelled') {
                showToast(`قام الراكب بإلغاء الطلب #${ride.id}`);
              }
              if (
                matchesCurrentRider &&
                !manualCancelledRideIdsRef.current.has(ride.id) &&
                !ride.assignedDriverId &&
                (isExpiredNow ||
                  isRideSearchExpired({ ...ride, status: 'bidding' }, Date.now()))
              ) {
                expiredRiderMatch = { ...ride, status: 'cancelled' };
              }
              return {
                ...prev,
                openRequests: prev.openRequests.filter((r) => r.id !== ride.id),
                passengerActiveRequest:
                  prev.passengerActiveRequest?.id === ride.id
                    ? null
                    : prev.passengerActiveRequest,
              };
            }
            if (matchesCurrentRider) {
              return {
                ...prev,
                openRequests: prev.openRequests.filter((r) => r.id !== ride.id),
                passengerActiveRequest: ride,
              };
            }
            return {
              ...prev,
              openRequests: upsertById(prev.openRequests, ride, true),
            };
          });
          if (expiredRiderMatch) {
            persistExpiredPassengerRequest(expiredRiderMatch);
            try {
              localStorage.removeItem(LAST_RIDER_ORDER_ID_KEY);
            } catch {
              // ignore storage errors
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ride_offers' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (!oldId) return;
            setState((prev) => ({
              ...prev,
              passengerOffers: prev.passengerOffers.filter((o) => o.id !== oldId),
            }));
            return;
          }
          const incoming = mapRowToOffer(payload.new as RowRecord);
          setState((prev) => ({
            ...prev,
            passengerOffers: upsertById(prev.passengerOffers, incoming, true),
          }));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'wallet_transactions' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (!oldId) return;
            setState((prev) => ({
              ...prev,
              transactions: prev.transactions.filter((t) => t.id !== oldId),
            }));
            return;
          }
          const incoming = mapRowToTx(payload.new as RowRecord);
          setState((prev) => ({
            ...prev,
            transactions: upsertById(prev.transactions, incoming, true),
          }));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'platform_settings' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (isPasswordResetRowId(oldId)) {
              setPasswordResetRequests((prev) => prev.filter((r) => r.id !== oldId));
            }
            void fetchChatAndSupportStateFromSupabase().then((chatRes) => {
              if (!chatRes.ok) return;
              setPasswordResetRequests(
                chatRes.passwordResetRequests.filter(
                  (r) => !isPasswordResetExpired(r, Date.now())
                )
              );
            });
            return;
          }
          const row = payload.new as RowRecord;
          if (isPasswordResetRowId(row.id)) {
            const parsedList = parsePasswordResetRequestsFromSettingsRows([row], Date.now());
            const rowId = String(row.id || '');
            if (parsedList.length > 0) {
              const incoming = parsedList[0];
              setPasswordResetRequests((prev) => {
                const filtered = prev.filter(
                  (r) =>
                    r.id !== incoming.id &&
                    r.phone !== incoming.phone &&
                    !isPasswordResetExpired(r, Date.now())
                );
                return [incoming, ...filtered];
              });
              if (captainProximityRef.current.activeRole === 'admin') {
                showToast(`طلب استعادة كلمة مرور جديد من ${incoming.fullName}`);
              }
            } else {
              setPasswordResetRequests((prev) => prev.filter((r) => r.id !== rowId));
            }
            return;
          }
          if (isPlatformChatRowId(row.id)) {
            const rowId = String(row.id || '');
            if (
              rowId.startsWith(ORDER_CHAT_RIDER_PREFIX) ||
              rowId.startsWith(ORDER_CHAT_CAPTAIN_PREFIX)
            ) {
              const parsedMsgs = parseOrderChatRowsFromSettings([row]);
              mergeOrderMessagesState(parsedMsgs, { notifyNew: true });
            } else if (
              rowId.startsWith(SUPPORT_THREAD_PREFIX) ||
              rowId.startsWith(SUPPORT_MSG_USER_PREFIX) ||
              rowId.startsWith(SUPPORT_MSG_ADMIN_PREFIX)
            ) {
              const parsed = parseSupportFromSettingsRows([row]);
              mergeSupportState(parsed.supportThreads, parsed.supportMessages, {
                notifyNew: true,
              });
            }
            void fetchChatAndSupportStateFromSupabase().then((chatRes) => {
              if (!chatRes.ok) return;
              mergeOrderMessagesState(chatRes.orderMessages, { notifyNew: true });
              mergeSupportState(chatRes.supportThreads, chatRes.supportMessages, {
                notifyNew: true,
              });
              setPasswordResetRequests(
                chatRes.passwordResetRequests.filter(
                  (r) => !isPasswordResetExpired(r, Date.now())
                )
              );
            });
            return;
          }
          if (isCaptainDocsRowId(row.id)) {
            const docsMap = parseCaptainDocsFromSettingsRows([row]);
            if (docsMap.size > 0) {
              setState((prev) => ({
                ...prev,
                drivers: prev.drivers.map((drv) =>
                  mergeCaptainDocsIntoDriver(drv, docsMap)
                ),
              }));
            }
            return;
          }
          if (isCaptainLocationRowId(row.id)) {
            const locMap = parseCaptainLocationsFromSettingsRows([row]);
            if (locMap.size > 0) {
              setState((prev) => ({
                ...prev,
                drivers: prev.drivers.map((drv) =>
                  mergeCaptainLocationIntoDriver(drv, locMap)
                ),
              }));
            }
            return;
          }
          if (isRideGeoRowId(row.id)) {
            const geoMap = parseRideGeoFromSettingsRows([row]);
            if (geoMap.size > 0) {
              setState((prev) => ({
                ...prev,
                openRequests: prev.openRequests.map((r) =>
                  mergeRideGeoIntoRide(r, geoMap)
                ),
                passengerActiveRequest: prev.passengerActiveRequest
                  ? mergeRideGeoIntoRide(prev.passengerActiveRequest, geoMap)
                  : null,
              }));
            }
            return;
          }
          if (isTermsConsentRowId(row.id)) {
            const consentMap = parseTermsConsentFromSettingsRows([row]);
            if (consentMap.size > 0) {
              setState((prev) => ({
                ...prev,
                accounts: prev.accounts.map((acc) =>
                  mergeTermsConsentIntoAccount(acc, consentMap)
                ),
              }));
            }
            return;
          }
          if (isTripReviewRowId(row.id)) {
            const parsedReviews = parseTripReviewsFromSettingsRows([row]);
            if (parsedReviews.length > 0) {
              setState((prev) => ({
                ...prev,
                tripReviews: mergeTripReviews(prev.tripReviews, parsedReviews),
              }));
            }
            return;
          }
          if (isRiderComplaintFallbackRowId(row.id)) {
            const parsedComplaints = parseRiderComplaintsFromSettingsRows([row]);
            if (parsedComplaints.length > 0) {
              setState((prev) => ({
                ...prev,
                riderComplaints: parsedComplaints.reduce(
                  (acc, c) => upsertById(acc, c, true),
                  prev.riderComplaints
                ),
              }));
            }
            return;
          }
          if (isVehiclePricingRowId(row.id)) {
            const parsedPricing = parseVehiclePricingRow(row);
            if (parsedPricing) {
              setState((prev) => ({
                ...prev,
                settings: {
                  ...prev.settings,
                  vehiclePricing: normalizeVehiclePricing({
                    ...prev.settings.vehiclePricing,
                    [parsedPricing.key]: parsedPricing.rule,
                  }),
                },
              }));
            }
            return;
          }
          if (isPlatformExtendedConfigRowId(row.id)) {
            const ext = parseExtendedConfigFromSettingsRows([row]);
            if (ext) {
              setState((prev) => ({
                ...prev,
                settings: {
                  ...prev.settings,
                  ...ext,
                  vehiclePricing: normalizeVehiclePricing(
                    ext.vehiclePricing || prev.settings.vehiclePricing
                  ),
                },
              }));
            }
            return;
          }
          const rawSettingsRowId = String(row.id || '');
          if (rawSettingsRowId.includes(':') || rawSettingsRowId.startsWith('pricing_')) {
            return;
          }
          const incoming = mapRowToSettings(row);
          setState((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              revenueModel: incoming.revenueModel,
              commissionRate: incoming.commissionRate,
              minWalletLimit: incoming.minWalletLimit,
              welcomeBonus: incoming.welcomeBonus,
              vodafoneCashNumber:
                'vodafone_cash_number' in row ||
                'vodafoneCashNumber' in row ||
                'collection_phone' in row ||
                'collectionPhone' in row ||
                !prev.settings.vodafoneCashNumber
                  ? incoming.vodafoneCashNumber
                  : prev.settings.vodafoneCashNumber,
              instapayNumber:
                'instapay_number' in row || 'instapayNumber' in row
                  ? incoming.instapayNumber
                  : prev.settings.instapayNumber,
              brandLogoUrl:
                'logo_url' in row ||
                'logoUrl' in row ||
                'brand_logo_url' in row ||
                'brandLogoUrl' in row
                  ? incoming.brandLogoUrl
                  : prev.settings.brandLogoUrl,
              captainMatchRadiusKm:
                'captain_match_radius_km' in row || 'captainMatchRadiusKm' in row
                  ? incoming.captainMatchRadiusKm
                  : prev.settings.captainMatchRadiusKm,
              vehiclePricing: normalizeVehiclePricing(prev.settings.vehiclePricing),
            },
          }));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'order_messages' },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          const incoming = mapRowToOrderMessage(payload.new as RowRecord);
          if (!incoming.orderId) return;
          let isBrandNew = false;
          setOrderMessagesByOrderId((prev) => {
            const existing = prev[incoming.orderId] || [];
            const idx = existing.findIndex((m) => m.id === incoming.id);
            if (idx === -1) {
              isBrandNew = true;
              return {
                ...prev,
                [incoming.orderId]: [...existing, incoming],
              };
            }
            const copy = [...existing];
            copy[idx] = incoming;
            return {
              ...prev,
              [incoming.orderId]: copy,
            };
          });

          if (payload.eventType === 'INSERT' && isBrandNew) {
            const ctx = captainProximityRef.current;
            const isForActiveViewer =
              (ctx.activeRole === 'passenger' && incoming.senderRole === 'captain') ||
              (ctx.activeRole === 'driver' && incoming.senderRole === 'rider');
            if (isForActiveViewer) {
              showToast(`رسالة جديدة من ${incoming.senderName}: ${incoming.messageText}`);
            }
            emitNotification('trip.chat.message_received', {
              targetUserId:
                incoming.senderRole === 'captain' ? 'passenger' : ctx.selectedDriver?.id || 'driver',
              targetRole: incoming.senderRole === 'captain' ? 'sender_rider' : 'captain',
              serviceType: 'ride',
              stateVersion: Date.now(),
              dedupeKey: `chat:${incoming.id}`,
              metadata: {
                order_id: incoming.orderId,
                sender_name: incoming.senderName,
                message_preview: incoming.messageText,
              },
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'captain_penalty_logs' },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          const incoming = mapRowToPenaltyLog(payload.new as RowRecord);
          setState((prev) => ({
            ...prev,
            penaltyLogs: upsertById(prev.penaltyLogs, incoming, true),
          }));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rider_complaints' },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          const incoming = mapRowToComplaint(payload.new as RowRecord);
          setState((prev) => ({
            ...prev,
            riderComplaints: upsertById(prev.riderComplaints, incoming, true),
          }));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'support_threads' },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          const incoming = mapRowToSupportThread(payload.new as RowRecord);
          setSupportThreads((prev) => upsertById(prev, incoming, true));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'support_messages' },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          const incoming = mapRowToSupportMessage(payload.new as RowRecord);
          let isBrandNew = false;
          setSupportMessagesByThreadId((prev) => {
            const existing = prev[incoming.threadId] || [];
            const idx = existing.findIndex((m) => m.id === incoming.id);
            if (idx === -1) {
              isBrandNew = true;
              return {
                ...prev,
                [incoming.threadId]: [...existing, incoming].sort(
                  (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
                ),
              };
            }
            const copy = [...existing];
            copy[idx] = incoming;
            return {
              ...prev,
              [incoming.threadId]: copy,
            };
          });

          if (payload.eventType === 'INSERT' && isBrandNew) {
            const ctx = captainProximityRef.current;
            if (incoming.senderRole === 'admin') {
              if (ctx.activeRole !== 'admin') {
                showToast(`رد جديد من الإدارة: ${incoming.messageText}`);
              }
              emitNotification('user.support.admin_replied', {
                targetUserId: incoming.threadId,
                targetRole: 'sender_rider',
                serviceType: 'ride',
                stateVersion: Date.now(),
                dedupeKey: `support_out:${incoming.id}`,
                metadata: {
                  thread_id: incoming.threadId,
                  message_preview: incoming.messageText.slice(0, 80),
                },
              });
            } else {
              if (ctx.activeRole === 'admin') {
                showToast(
                  `رسالة دعم جديدة من ${incoming.senderName || 'مستخدم'}: ${incoming.messageText}`
                );
              }
              emitNotification('admin.support.new_message', {
                targetUserId: 'admin',
                targetRole: 'admin',
                serviceType: 'ride',
                stateVersion: Date.now(),
                dedupeKey: `support_in:${incoming.id}`,
                metadata: {
                  thread_id: incoming.threadId,
                  sender_name: incoming.senderName || 'مستخدم',
                  user_role_label:
                    incoming.senderRole === 'captain' ? 'كابتن' : 'راكب',
                  message_preview: incoming.messageText.slice(0, 80),
                },
              });
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'accounts' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (!oldId || oldId === OWNER_ACCOUNT_ID) return;
            setState((prev) => ({
              ...prev,
              accounts: ensureOwnerAccountPresent(
                prev.accounts.filter((a) => a.id !== oldId)
              ),
            }));
            return;
          }
          const incoming = mapRowToUserAccount(payload.new as RowRecord);
          const normIncomingPhone = normalizePhoneInput(incoming.phone);
          setState((prev) => ({
            ...prev,
            accounts: ensureOwnerAccountPresent(upsertById(prev.accounts, incoming, true)),
            drivers:
              incoming.role === 'captain'
                ? prev.drivers.map((d) =>
                    d.id === incoming.driverId ||
                    (normIncomingPhone && normalizePhoneInput(d.phone) === normIncomingPhone)
                      ? applyAccountStatusToDriver(d, incoming)
                      : d
                  )
                : prev.drivers,
          }));
          if (
            incoming.role === 'captain' &&
            incoming.status === 'rejected' &&
            blockedAccount?.id === incoming.id
          ) {
            setBlockedAccount(incoming);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'riders' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (!oldId) return;
            setState((prev) => ({
              ...prev,
              riders: prev.riders.filter((r) => r.id !== oldId),
            }));
            return;
          }
          const incoming = mapRowToRider(payload.new as RowRecord);
          setState((prev) => ({
            ...prev,
            riders: upsertById(prev.riders, incoming, true),
          }));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'staff' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = String((payload.old as RowRecord)?.id || '');
            if (!oldId) return;
            setState((prev) => ({
              ...prev,
              staffList: prev.staffList.filter((s) => s.id !== oldId),
            }));
            return;
          }
          const incoming = mapRowToStaff(payload.new as RowRecord);
          setState((prev) => ({
            ...prev,
            staffList: upsertById(prev.staffList, incoming, true),
          }));
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          consecutiveSyncFailuresRef.current = 0;
          setRealtimeStatus('connected');
          setSupabaseFallbackReason(null);
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          setRealtimeStatus('error');
          setSupabaseFallbackReason('انقطع الاتصال المباشر بـ Supabase');
        }
      });

    const handleOffline = () => {
      setRealtimeStatus('error');
      setSupabaseFallbackReason('لا يوجد اتصال بالإنترنت');
    };
    const handleOnline = () => {
      setRealtimeStatus('connecting');
      setSupabaseFallbackReason(null);
      void hydrateFromSupabase(false);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('offline', handleOffline);
      window.addEventListener('online', handleOnline);
    }

    return () => {
      unsubscribeSync();
      if (typeof window !== 'undefined') {
        window.removeEventListener('offline', handleOffline);
        window.removeEventListener('online', handleOnline);
      }
      void client.removeChannel(channel);
    };
  }, [
    blockedAccount?.id,
    hydrateFromSupabase,
    emitNotification,
    mergeOrderMessagesState,
    mergeSupportState,
    showToast,
    persistExpiredPassengerRequest,
    triggerCaptainIncomingOrderAlert,
  ]);

  const isDriverScreenActive =
    state.authSession.isAuthenticated &&
    (state.authSession.role === 'driver' ||
      (state.authSession.role === 'admin' && adminPreviewMode === 'driver'));

  useEffect(() => {
    if (!isDriverScreenActive) return;

    void refreshDriverRides(false);

    const interval = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshDriverRides(false);
      }
    }, 8000);

    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshDriverRides(false);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [isDriverScreenActive, refreshDriverRides]);

  const isAdminScreenActive =
    state.authSession.isAuthenticated &&
    state.authSession.role === 'admin' &&
    adminPreviewMode === 'admin';

  useEffect(() => {
    if (!isAdminScreenActive || !isSupabaseConfigured || !supabase) return;
    const pollIntervalMs = adminTrackingRideId ? 3500 : 8000;
    const interval = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void hydrateFromSupabase(false);
      }
    }, pollIntervalMs);

    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void hydrateFromSupabase(false);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [isAdminScreenActive, adminTrackingRideId, hydrateFromSupabase]);

  const isChatPollingEnabled =
    isSupabaseConfigured &&
    Boolean(supabase) &&
    (state.authSession.isAuthenticated || Boolean(blockedSupportUser));

  useEffect(() => {
    if (!isChatPollingEnabled) return;

    let cancelled = false;
    const pollChatSupportAndPassengerRide = async () => {
      if (
        cancelled ||
        (typeof document !== 'undefined' && document.visibilityState !== 'visible')
      ) {
        return;
      }

      const chatRes = await fetchChatAndSupportStateFromSupabase();
      if (!cancelled && chatRes.ok) {
        mergeOrderMessagesState(chatRes.orderMessages, { notifyNew: true });
        mergeSupportState(chatRes.supportThreads, chatRes.supportMessages, {
          notifyNew: true,
        });
        setPasswordResetRequests(
          chatRes.passwordResetRequests.filter((r) => !isPasswordResetExpired(r, Date.now()))
        );
        if (chatRes.tripReviews.length > 0 || chatRes.riderComplaints.length > 0) {
          setState((prev) => ({
            ...prev,
            tripReviews:
              chatRes.tripReviews.length > 0
                ? mergeTripReviews(prev.tripReviews, chatRes.tripReviews)
                : prev.tripReviews,
            riderComplaints:
              chatRes.riderComplaints.length > 0
                ? chatRes.riderComplaints.reduce(
                    (acc, c) => upsertById(acc, c, true),
                    prev.riderComplaints
                  )
                : prev.riderComplaints,
          }));
        }
      }

      const vctx = viewerChatContextRef.current;
      if (
        !cancelled &&
        vctx.isAuthenticated &&
        !vctx.isPreview &&
        vctx.role === 'passenger' &&
        (vctx.passengerPhone || vctx.passengerActiveRideId)
      ) {
        const passengerSync = await fetchPassengerActiveRideAndOffersFromSupabase(
          vctx.passengerPhone || undefined,
          vctx.passengerActiveRideId || undefined
        );
        if (!cancelled && passengerSync.ok) {
          const remoteRide = passengerSync.activeRide;
          const nowMs = Date.now();
          if (
            remoteRide &&
            remoteRide.status !== 'cancelled' &&
            !isRideSearchExpired(remoteRide, nowMs)
          ) {
            setState((prev) => {
              const prevActive = prev.passengerActiveRequest;
              const isSameRide = prevActive?.id === remoteRide.id;
              const nextActive: RideRequest =
                isSameRide && prevActive
                  ? {
                      ...prevActive,
                      ...remoteRide,
                      chatMessages:
                        remoteRide.chatMessages.length > 0
                          ? remoteRide.chatMessages
                          : prevActive.chatMessages,
                      ratingSubmitted:
                        prevActive.ratingSubmitted ?? remoteRide.ratingSubmitted,
                      ratingComment: prevActive.ratingComment ?? remoteRide.ratingComment,
                    }
                  : remoteRide;
              const mergedOffers =
                passengerSync.offers.length > 0
                  ? [
                      ...prev.passengerOffers.filter(
                        (o) => o.requestId !== remoteRide.id
                      ),
                      ...passengerSync.offers,
                    ]
                  : prev.passengerOffers;
              return {
                ...prev,
                passengerActiveRequest: nextActive,
                passengerOffers: mergedOffers,
              };
            });
          } else if (remoteRide && (remoteRide.status === 'cancelled' || isRideSearchExpired(remoteRide, nowMs))) {
            if (isRideSearchExpired(remoteRide, nowMs) && !cancellingExpiredRideIdsRef.current.has(remoteRide.id)) {
              cancellingExpiredRideIdsRef.current.add(remoteRide.id);
              void syncCancelExpiredPendingRideInSupabase(remoteRide.id);
            }
            const expiredSnapshot: RideRequest | null =
              !manualCancelledRideIdsRef.current.has(remoteRide.id) &&
              !remoteRide.assignedDriverId &&
              isRideSearchExpired({ ...remoteRide, status: 'bidding' }, nowMs)
                ? { ...remoteRide, status: 'cancelled' }
                : null;
            setState((prev) => ({
              ...prev,
              openRequests: prev.openRequests.filter((r) => r.id !== remoteRide.id),
              passengerActiveRequest:
                prev.passengerActiveRequest?.id === remoteRide.id
                  ? null
                  : prev.passengerActiveRequest,
            }));
            if (expiredSnapshot) {
              persistExpiredPassengerRequest(expiredSnapshot);
              try {
                localStorage.removeItem(LAST_RIDER_ORDER_ID_KEY);
              } catch {
                // ignore storage errors
              }
            }
          }
        }
      }
    };

    void pollChatSupportAndPassengerRide();
    const interval = window.setInterval(() => {
      void pollChatSupportAndPassengerRide();
    }, 3500);

    const handleResume = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void pollChatSupportAndPassengerRide();
      }
    };
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [isChatPollingEnabled, mergeOrderMessagesState, mergeSupportState]);

  const handleResetDemo = () => {
    if (!state.authSession.isAuthenticated || state.authSession.role !== 'admin') {
      return;
    }
    if (dispatcherRef.current) {
      gateRef.current = new RegistrationApprovalGate({
        dispatcher: dispatcherRef.current,
      });
    }
    const fresh: PersistedState = {
      drivers: [],
      completedTrips: [],
      transactions: [],
      settings: {
        ...INITIAL_SETTINGS,
        brandLogoUrl: state.settings.brandLogoUrl,
        gsheetWebhookUrl: state.settings.gsheetWebhookUrl,
      },
      openRequests: [],
      passengerActiveRequest: null,
      passengerOffers: [],
      selectedDriverId: '',
      riders: state.riders,
      staffList: state.staffList,
      staffMembers: state.staffMembers,
      accounts: state.accounts,
      authSession: state.authSession,
      registrationRequests: [],
      registrationAuditLog: [],
      penaltyLogs: [],
      riderComplaints: [],
      tripReviews: [],
    };
    setState(fresh);
    setLastReceipt(null);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    void seedEmptySupabaseTables(schemaHintsRef.current);
    showToast('تمت إعادة ضبط بيانات TAWSELA في كفر الشيخ بنجاح');
  };

  // PUBLIC CREDENTIAL REGISTRATION & STRICT MANUAL APPROVAL GATE
  const handleSubmitPublicRegistration = async (payload: {
    requested_role: 'rider' | 'captain';
    full_name: string;
    phone: string;
    password: string;
    avatar_url?: string;
    submitted_documents_or_details: RegistrationApprovalRequest['submitted_documents_or_details'];
  }): Promise<{ ok: boolean; error?: string }> => {
    // Hard RBAC guard: public registration NEVER accepts admin/owner
    if (payload.requested_role !== 'rider' && payload.requested_role !== 'captain') {
      return {
        ok: false,
        error: 'التسجيل العام متاح فقط لحساب الراكب أو الكابتن.',
      };
    }

    const gate = gateRef.current;
    if (!gate) {
      return { ok: false, error: 'تعذر تهيئة بوابة التسجيل، حاول مرة أخرى.' };
    }

    const normalizedPhone = normalizePhoneInput(payload.phone);
    const remoteExisting = await fetchUserAccountByPhoneFromSupabase(normalizedPhone);
    const duplicateAccount =
      remoteExisting ||
      state.accounts.find((a) => normalizePhoneInput(a.phone) === normalizedPhone);
    if (duplicateAccount) {
      return {
        ok: false,
        error: 'رقم الموبايل مسجل بالفعل — يرجى تسجيل الدخول برقمك وكلمة المرور.',
      };
    }

    const duplicatePending = state.registrationRequests.find(
      (r) =>
        normalizePhoneInput(r.phone_or_email) === normalizedPhone &&
        r.status === 'pending_approval'
    );
    if (duplicatePending) {
      return {
        ok: false,
        error: 'يوجد طلب تسجيل قيد المراجعة بالفعل لهذا الرقم.',
      };
    }

    let saltedHash: { salt: string; hash: string };
    try {
      saltedHash = await hashSecret(payload.password);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر تشفير كلمة المرور بأمان.',
      };
    }

    const deviceInfo =
      typeof navigator !== 'undefined' && navigator.userAgent
        ? navigator.userAgent.slice(0, 120)
        : 'TAWSELA Web Browser';
    const ipAddress = getSessionClientIp();

    const res = gate.submitRegistration({
      requested_role: payload.requested_role,
      full_name: payload.full_name.trim(),
      phone_or_email: normalizedPhone,
      avatar_url: payload.avatar_url || payload.submitted_documents_or_details.avatarUrl,
      submitted_documents_or_details: payload.submitted_documents_or_details,
      device_info: deviceInfo,
      ip_address: ipAddress,
    });

    const newAccount: RegisteredAccount = {
      id: `ACC-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      fullName: payload.full_name.trim(),
      phone: normalizedPhone,
      centerName: payload.submitted_documents_or_details.centerName,
      role: payload.requested_role,
      status: 'pending_approval',
      passwordSalt: saltedHash.salt,
      passwordHash: saltedHash.hash,
      approvalRequestId: res.request.approval_request_id,
      createdAt: getFormattedNow(),
      updatedAt: getFormattedNow(),
    };

    void syncUpsertUserAccount(newAccount);
    void syncUpsertRegistrationRequest(res.request);
    syncSheetRegistrationRequest(res.request);
    syncSheetUserOrCaptain({
      userId: newAccount.id,
      createdAt: newAccount.createdAt,
      name: newAccount.fullName,
      phone: newAccount.phone,
      role: payload.requested_role === 'captain' ? 'كابتن' : 'راكب',
      accountStatus: 'بانتظار الموافقة',
      penaltyPoints: 0,
    });
    syncSheetAuditOrFinance({
      eventType: 'طلب تسجيل جديد',
      actor: res.request.full_name,
      details: `طلب انضمام (${res.request.requested_role}) — ${res.request.phone_or_email}`,
    });

    const nextRequests = gate.getAllRequests();
    const nextAudit = [...gate.getAuditLog()];

    // Strictly keep applicant blocked (isAuthenticated: false, status: pending_approval)
    setBlockedAccount(newAccount);
    setState((prev) => ({
      ...prev,
      accounts: [newAccount, ...prev.accounts],
      registrationRequests: nextRequests,
      registrationAuditLog: nextAudit,
      authSession: {
        ...DEFAULT_AUTH_SESSION,
        pendingApprovalRequestId: res.request.approval_request_id,
      },
    }));

    showToast('تم إرسال طلب التسجيل بنجاح — حسابك قيد المراجعة من الإدارة');
    return { ok: true };
  };

  const handleApproveRegistration = (approvalRequestId: string) => {
    const gate = gateRef.current;
    if (!gate) return;
    const ownerId = state.authSession.staff?.id || 'OWNER-AHMED';
    const res = gate.approveRegistration(approvalRequestId, ownerId);
    if (!res.ok || !res.request) {
      showToast(res.error || 'تعذر اعتماد طلب التسجيل');
      return;
    }

    const approvedReq = res.request;
    const nextRequests = gate.getAllRequests();
    const nextAudit = [...gate.getAuditLog()];

    let newlyCreatedDriver: Driver | undefined;
    let newlyCreatedWelcomeTx: WalletTransaction | undefined;
    let newlyCreatedStaff: StaffProfile | undefined;

    if (approvedReq.requested_role === 'captain') {
      const details = approvedReq.submitted_documents_or_details;
      const alreadyExists = state.drivers.some(
        (d) => d.phone === approvedReq.phone_or_email
      );
      if (!alreadyExists) {
        const bonusAmount = Math.max(0, state.settings.welcomeBonus ?? 20);
        newlyCreatedDriver = {
          id: `drv-${Date.now()}`,
          name: approvedReq.full_name,
          phone: approvedReq.phone_or_email,
          centerName: details.centerName || 'مدينة كفر الشيخ',
          vehicleType: details.vehicleType || 'toktok',
          carModel: details.carModel || '',
          plateNumber: details.plateNumber || '',
          carColor: details.carColor || '',
          rating: 5.0,
          ratingCount: 1,
          completedTrips: 0,
          walletBalance: bonusAmount,
          status: 'active',
          isOnline: true,
          avatarUrl: approvedReq.avatar_url || details.avatarUrl,
          idFrontUrl: details.idFrontUrl,
          idBackUrl: details.idBackUrl,
          idFrontFileName: details.idFrontFileName,
          idBackFileName: details.idBackFileName,
          licenseImageDataUrl: details.licenseImageDataUrl,
          licenseDocUrl: details.licenseImageDataUrl,
          licenseFileName: details.licenseFileName,
          docStatus: 'verified',
          isVerified: true,
        };
        if (bonusAmount > 0) {
          newlyCreatedWelcomeTx = {
            id: createTxId(),
            dateTime: getFormattedNow(),
            driverId: newlyCreatedDriver.id,
            driverName: newlyCreatedDriver.name,
            type: 'welcome_bonus',
            label: 'رصيد ترحيبي عند اعتماد المالك',
            amount: bonusAmount,
            balanceAfter: bonusAmount,
            methodOrRef: approvedReq.approval_request_id,
            note: `تفعيل يدوي للكابتن (${newlyCreatedDriver.centerName})`,
          };
        }
      }
    } else if (approvedReq.requested_role === 'admin') {
      const details = approvedReq.submitted_documents_or_details;
      newlyCreatedStaff = {
        id: `STF-${Date.now()}`,
        name: approvedReq.full_name,
        codeOrEmail: approvedReq.phone_or_email,
        permission: details.requestedPermission || 'review_drivers',
        createdAt: getFormattedNow(),
        isOwner: false,
      };
    }

    const normalizedReqPhone = normalizePhoneInput(approvedReq.phone_or_email);
    const syncedUpdatedAccounts: RegisteredAccount[] = [];

    setState((prev) => {
      const nextAccounts = prev.accounts.map((acc) => {
        const matchesReq =
          acc.approvalRequestId === approvalRequestId ||
          normalizePhoneInput(acc.phone) === normalizedReqPhone;
        if (!matchesReq) return acc;
        const updated: RegisteredAccount = {
          ...acc,
          status: 'approved',
          driverId: newlyCreatedDriver?.id || acc.driverId,
          updatedAt: getFormattedNow(),
        };
        syncedUpdatedAccounts.push(updated);
        return updated;
      });
      return {
        ...prev,
        registrationRequests: nextRequests,
        registrationAuditLog: nextAudit,
        drivers: newlyCreatedDriver ? [newlyCreatedDriver, ...prev.drivers] : prev.drivers,
        accounts: nextAccounts,
        transactions: newlyCreatedWelcomeTx
          ? [newlyCreatedWelcomeTx, ...prev.transactions]
          : prev.transactions,
        staffMembers: newlyCreatedStaff
          ? [newlyCreatedStaff, ...prev.staffMembers.slice(0, 19)]
          : prev.staffMembers,
      };
    });

    syncedUpdatedAccounts.forEach((u) => {
      void syncUpsertUserAccount(u);
    });

    if (newlyCreatedDriver) {
      void syncUpsertDriver(newlyCreatedDriver, schemaHintsRef.current.driversCamel);
      syncSheetDriverRecord(newlyCreatedDriver, 'مفعل');
      if (newlyCreatedWelcomeTx) {
        void syncUpsertTransaction(newlyCreatedWelcomeTx, schemaHintsRef.current.txCamel);
        syncSheetAuditOrFinance({
          eventId: newlyCreatedWelcomeTx.id,
          eventType: 'رصيد ترحيبي للكابتن',
          actor: ownerId,
          details: `إضافة رصيد ترحيبي للكابتن ${newlyCreatedDriver.name}`,
          amountEgp: newlyCreatedWelcomeTx.amount,
        });
      }
      void dispatchGsheetWithMonitoring(state.settings.gsheetWebhookUrl, 'driver_registered', {
        id: newlyCreatedDriver.id,
        name: newlyCreatedDriver.name,
        phone: newlyCreatedDriver.phone,
        centerName: newlyCreatedDriver.centerName,
        vehicleType: newlyCreatedDriver.vehicleType,
        carModel: newlyCreatedDriver.carModel,
        plateNumber: newlyCreatedDriver.plateNumber,
        docStatus: 'verified',
        approvedBy: ownerId,
      });
    } else if (newlyCreatedStaff) {
      syncSheetUserOrCaptain({
        userId: newlyCreatedStaff.id,
        createdAt: newlyCreatedStaff.createdAt,
        name: newlyCreatedStaff.name,
        phone: newlyCreatedStaff.codeOrEmail,
        role: 'أدمن',
        accountStatus: 'مفعل',
        penaltyPoints: 0,
      });
    }

    void syncUpsertRegistrationRequest(approvedReq);
    syncSheetRegistrationRequest(approvedReq);
    syncSheetAuditOrFinance({
      eventType: 'اعتماد حساب يدوي',
      actor: ownerId,
      details: `تم اعتماد حساب ${approvedReq.full_name} (${approvedReq.requested_role})`,
    });
    showToast(`تم اعتماد حساب ${approvedReq.full_name} وتفعيله بنجاح`);
  };

  const handleRejectRegistration = (approvalRequestId: string, reason: string) => {
    const gate = gateRef.current;
    if (!gate) return;
    const ownerId = state.authSession.staff?.id || 'OWNER-AHMED';
    const res = gate.rejectRegistration(approvalRequestId, ownerId, reason);
    if (!res.ok) {
      showToast(res.error || 'تعذر رفض الطلب');
      return;
    }

    if (res.request) {
      void syncUpsertRegistrationRequest(res.request);
      syncSheetRegistrationRequest(res.request);
      syncSheetAuditOrFinance({
        eventType: 'رفض طلب تسجيل',
        actor: ownerId,
        details: `رفض طلب ${res.request.full_name}: ${reason}`,
      });
    }
    const nextRequests = gate.getAllRequests();
    const nextAudit = [...gate.getAuditLog()];
    const rejectedPhone = res.request
      ? normalizePhoneInput(res.request.phone_or_email)
      : '';
    const rejectedAccs: RegisteredAccount[] = [];
    setState((prev) => ({
      ...prev,
      registrationRequests: nextRequests,
      registrationAuditLog: nextAudit,
      accounts: prev.accounts.map((acc) => {
        if (
          acc.approvalRequestId === approvalRequestId ||
          (rejectedPhone && normalizePhoneInput(acc.phone) === rejectedPhone)
        ) {
          const updated: RegisteredAccount = {
            ...acc,
            status: 'rejected',
            rejectionReason: reason,
            updatedAt: getFormattedNow(),
          };
          rejectedAccs.push(updated);
          return updated;
        }
        return acc;
      }),
    }));
    rejectedAccs.forEach((u) => {
      void syncUpsertUserAccount(u);
    });
    showToast('تم رفض طلب التسجيل وتسجيل السبب في سجل المراجعة غير القابل للتعديل');
  };

  const handleToggleAccountStatus = async (
    accountId: string,
    nextStatus: 'approved' | 'suspended'
  ) => {
    const targetAcc = state.accounts.find((a) => a.id === accountId);
    if (!targetAcc) return;
    if (targetAcc.role === 'owner') {
      showToast('لا يمكن إيقاف حساب مالك المنصة');
      return;
    }
    const normalizedAccPhone = normalizePhoneInput(targetAcc.phone);
    const updatedAcc: RegisteredAccount = {
      ...targetAcc,
      status: nextStatus,
      updatedAt: getFormattedNow(),
    };

    const accRes = await syncUpsertUserAccount(updatedAcc);
    if (!accRes.ok) {
      showToast(`فشل تحديث حالة الحساب في Supabase: ${accRes.error || 'خطأ غير معروف'}`);
      return;
    }

    const matchedDriver =
      targetAcc.role === 'captain'
        ? state.drivers.find(
            (d) =>
              d.id === targetAcc.driverId ||
              normalizePhoneInput(d.phone) === normalizedAccPhone
          )
        : undefined;
    if (matchedDriver) {
      const drvRes = await syncUpsertDriver(
        {
          ...matchedDriver,
          status: nextStatus === 'approved' ? 'active' : 'suspended',
          accountStatus: nextStatus === 'approved' ? 'active' : 'suspended_review',
        },
        schemaHintsRef.current.driversCamel
      );
      if (!drvRes.ok) {
        showToast(`تم تحديث الحساب ولكن تعذر تحديث الكابتن: ${drvRes.error || 'خطأ'}`);
      }
    }

    const matchedStaff = state.staffList.find(
      (s) => s.id === accountId || normalizePhoneInput(s.phone || '') === normalizedAccPhone
    );
    if (matchedStaff) {
      await syncUpsertStaff({ ...matchedStaff, isActive: nextStatus === 'approved' });
    }

    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === accountId ? updatedAcc : a)),
      staffList: prev.staffList.map((s) =>
        s.id === accountId || normalizePhoneInput(s.phone || '') === normalizedAccPhone
          ? { ...s, isActive: nextStatus === 'approved' }
          : s
      ),
      drivers:
        targetAcc.role === 'captain'
          ? prev.drivers.map((d) =>
              d.id === targetAcc.driverId ||
              normalizePhoneInput(d.phone) === normalizedAccPhone
                ? {
                    ...d,
                    status: nextStatus === 'approved' ? 'active' : 'suspended',
                    accountStatus: nextStatus === 'approved' ? 'active' : 'suspended_review',
                  }
                : d
            )
          : prev.drivers,
    }));

    syncSheetUserOrCaptain({
      userId: targetAcc.id,
      name: targetAcc.fullName,
      phone: targetAcc.phone,
      role:
        targetAcc.role === 'admin'
          ? 'أدمن'
          : targetAcc.role === 'captain'
          ? 'كابتن'
          : 'راكب',
      accountStatus: nextStatus === 'approved' ? 'مفعل' : 'موقوف',
      penaltyPoints: 0,
    });
    showToast(
      nextStatus === 'approved'
        ? `تم تفعيل حساب ${targetAcc.fullName}`
        : `تم إيقاف حساب ${targetAcc.fullName}`
    );
  };

  // ADMIN/OWNER STAFF ONBOARDING, PROMOTION & REMOVAL
  const canManageAdminTeam = Boolean(
    state.authSession.isAuthenticated &&
      state.authSession.role === 'admin' &&
      (state.authSession.staff?.isOwner ||
        state.authSession.staff?.staffRole === 'admin' ||
        state.authSession.staff?.permission === 'full_admin')
  );

  const handleCreateAdminStaff = async (payload: {
    fullName: string;
    phone: string;
    password: string;
    permission: StaffPermission;
    role?: StaffRole;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!canManageAdminTeam) {
      return { ok: false, error: 'هذا الإجراء متاح لمدير النظام فقط.' };
    }

    const cleanName = payload.fullName.trim();
    const normalizedPhone = normalizePhoneInput(payload.phone);
    if (cleanName.length < 3) {
      return { ok: false, error: 'يرجى إدخال اسم الموظف بشكل واضح (3 أحرف على الأقل).' };
    }
    if (!isValidEgyptPhone(normalizedPhone)) {
      return { ok: false, error: 'يرجى إدخال رقم موبايل مصري صحيح مكون من 11 رقم.' };
    }
    if (payload.password.length < 6) {
      return { ok: false, error: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.' };
    }

    const remoteExistingAcc = await fetchUserAccountByPhoneFromSupabase(normalizedPhone);
    const localExistingAcc = state.accounts.find(
      (a) => normalizePhoneInput(a.phone) === normalizedPhone
    );
    const localExistingStaff = state.staffList.find(
      (s) => normalizePhoneInput(s.phone || '') === normalizedPhone
    );
    if (remoteExistingAcc || localExistingAcc || localExistingStaff) {
      return {
        ok: false,
        error: 'رقم الموبايل مسجل مسبقاً — يرجى استخدام رقم آخر أو تعديل الحساب الحالي.',
      };
    }

    let saltedHash: { salt: string; hash: string; encoded: string };
    try {
      saltedHash = await formatPbkdf2Record(payload.password);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر تشفير كلمة المرور بأمان.',
      };
    }

    const targetRole: StaffRole =
      payload.role === 'admin' || (!payload.role && payload.permission === 'full_admin')
        ? 'admin'
        : 'operator';
    const targetPermission: StaffPermission =
      targetRole === 'admin'
        ? 'full_admin'
        : payload.permission === 'orders_and_wallets'
        ? 'orders_and_wallets'
        : 'review_drivers';

    const nowStr = getFormattedNow();
    const nowIso = new Date().toISOString();
    const staffId = `STF-${Date.now()}`;

    const newStaffRecord: StaffRecord = {
      id: staffId,
      staffCode: normalizedPhone,
      phone: normalizedPhone,
      name: cleanName,
      role: targetRole,
      permission: targetPermission,
      passwordSalt: saltedHash.salt,
      passwordHash: saltedHash.hash,
      isActive: true,
      createdAt: nowIso,
    };

    const newAdminAcc: RegisteredAccount = {
      id: staffId,
      role: 'admin',
      status: 'approved',
      fullName: cleanName,
      phone: normalizedPhone,
      centerName: 'إدارة المنصة',
      permission: targetPermission,
      passwordSalt: saltedHash.salt,
      passwordHash: saltedHash.hash,
      createdAt: nowStr,
      updatedAt: nowStr,
    };

    const newStaffProfile: StaffProfile = {
      id: staffId,
      name: cleanName,
      codeOrEmail: normalizedPhone,
      permission: targetPermission,
      staffRole: targetRole,
      createdAt: nowStr,
      isOwner: targetRole === 'admin',
    };

    const [staffSyncRes, accSyncRes] = await Promise.all([
      syncUpsertStaff(newStaffRecord),
      syncUpsertUserAccount(newAdminAcc),
    ]);
    if (!staffSyncRes.ok || !accSyncRes.ok) {
      const errMsg =
        staffSyncRes.error ||
        accSyncRes.error ||
        'تعذر حفظ بيانات الموظف في قاعدة البيانات (Supabase).';
      showToast(`فشل إضافة الموظف: ${errMsg}`);
      return { ok: false, error: errMsg };
    }

    const savedStaff: StaffRecord = staffSyncRes.staff
      ? {
          ...newStaffRecord,
          id: staffSyncRes.staff.id,
        }
      : newStaffRecord;
    const savedAcc: RegisteredAccount = accSyncRes.account
      ? {
          ...newAdminAcc,
          id: accSyncRes.account.id,
        }
      : newAdminAcc;
    const savedProfile: StaffProfile = {
      ...newStaffProfile,
      id: savedStaff.id,
    };

    setState((prev) => ({
      ...prev,
      staffList: [savedStaff, ...prev.staffList],
      accounts: ensureOwnerAccountPresent([savedAcc, ...prev.accounts]),
      staffMembers: [savedProfile, ...prev.staffMembers],
    }));

    syncSheetUserOrCaptain({
      userId: savedAcc.id,
      createdAt: savedAcc.createdAt,
      name: savedAcc.fullName,
      phone: savedAcc.phone,
      role: 'أدمن',
      accountStatus: 'مفعل',
      penaltyPoints: 0,
    });
    syncSheetAuditOrFinance({
      eventType: 'إضافة موظف إدارة جديد',
      actor: state.authSession.staff?.name || 'الإدارة',
      details: `إضافة ${cleanName} (${normalizedPhone}) بدور ${targetRole} وصلاحية ${targetPermission}`,
    });
    showToast(
      targetRole === 'admin'
        ? `تمت إضافة المدير ${cleanName} وحفظه في Supabase بنجاح`
        : `تمت إضافة موظف التشغيل ${cleanName} وحفظه في Supabase بنجاح`
    );
    return { ok: true };
  };

  const handlePromoteUserToAdmin = async (
    accountId: string,
    permission: StaffPermission
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!canManageAdminTeam) {
      showToast('هذا الإجراء متاح لمدير النظام فقط');
      return { ok: false, error: 'هذا الإجراء متاح لمدير النظام فقط.' };
    }

    const target = state.accounts.find((a) => a.id === accountId);
    if (!target) {
      return { ok: false, error: 'الحساب غير موجود.' };
    }
    if (target.role === 'owner') {
      return { ok: false, error: 'هذا الحساب هو المالك الرئيسي للمنصة بالفعل.' };
    }

    const targetRole: StaffRole = permission === 'full_admin' ? 'admin' : 'operator';
    const updatedAcc: RegisteredAccount = {
      ...target,
      role: 'admin',
      status: 'approved',
      permission,
      updatedAt: getFormattedNow(),
    };

    const promotedStaff: StaffProfile = {
      id: updatedAcc.id,
      name: updatedAcc.fullName,
      codeOrEmail: updatedAcc.phone,
      permission,
      staffRole: targetRole,
      createdAt: updatedAcc.createdAt,
      isOwner: targetRole === 'admin',
    };

    const promotedStaffRecord: StaffRecord = {
      id: updatedAcc.id,
      staffCode: updatedAcc.phone,
      phone: updatedAcc.phone,
      name: updatedAcc.fullName,
      role: targetRole,
      permission,
      passwordSalt: updatedAcc.passwordSalt,
      passwordHash: updatedAcc.passwordHash,
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    const [accRes, staffRes] = await Promise.all([
      syncUpsertUserAccount(updatedAcc),
      syncUpsertStaff(promotedStaffRecord),
    ]);
    if (!accRes.ok || !staffRes.ok) {
      const errMsg = accRes.error || staffRes.error || 'تعذر حفظ ترقية الموظف في Supabase.';
      showToast(`فشل الترقية: ${errMsg}`);
      return { ok: false, error: errMsg };
    }

    const syncedAcc: RegisteredAccount = accRes.account
      ? { ...updatedAcc, id: accRes.account.id }
      : updatedAcc;
    const syncedStaff: StaffRecord = staffRes.staff
      ? { ...promotedStaffRecord, id: staffRes.staff.id }
      : promotedStaffRecord;

    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === accountId ? syncedAcc : a)),
      staffList: upsertById(prev.staffList, syncedStaff, true),
      staffMembers: upsertById(prev.staffMembers, { ...promotedStaff, id: syncedStaff.id }, true),
    }));

    syncSheetUserOrCaptain({
      userId: syncedAcc.id,
      name: syncedAcc.fullName,
      phone: syncedAcc.phone,
      role: 'أدمن',
      accountStatus: 'مفعل',
      penaltyPoints: 0,
    });
    syncSheetAuditOrFinance({
      eventType: 'ترقية مستخدم إلى مشرف',
      actor: state.authSession.staff?.name || 'الإدارة',
      details: `ترقية ${syncedAcc.fullName} (${syncedAcc.phone}) إلى ${targetRole} بصلاحية ${permission}`,
    });
    showToast(`تمت ترقية ${syncedAcc.fullName} بنجاح`);
    return { ok: true };
  };

  const handleUpdateAdminPermission = async (
    accountId: string,
    permission: StaffPermission
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!canManageAdminTeam) {
      showToast('تعديل صلاحيات الإدارة متاح لمدير النظام فقط');
      return { ok: false, error: 'هذا الإجراء متاح لمدير النظام فقط.' };
    }
    const nextRole: StaffRole = permission === 'full_admin' ? 'admin' : 'operator';
    const targetAcc = state.accounts.find((a) => a.id === accountId);
    const targetStaff = state.staffList.find(
      (s) =>
        s.id === accountId ||
        (targetAcc && normalizePhoneInput(s.phone || '') === normalizePhoneInput(targetAcc.phone))
    );
    if (!targetAcc && !targetStaff) {
      return { ok: false, error: 'الحساب غير موجود.' };
    }

    const updatedAcc: RegisteredAccount | null = targetAcc
      ? {
          ...targetAcc,
          permission,
          updatedAt: getFormattedNow(),
        }
      : null;

    const updatedStaff: StaffRecord | null = targetStaff
      ? {
          ...targetStaff,
          role: nextRole,
          permission,
        }
      : null;

    const [accRes, staffRes] = await Promise.all([
      updatedAcc
        ? syncUpsertUserAccount(updatedAcc)
        : Promise.resolve<{ ok: boolean; error?: string }>({ ok: true }),
      updatedStaff
        ? syncUpsertStaff(updatedStaff)
        : Promise.resolve<{ ok: boolean; error?: string }>({ ok: true }),
    ]);
    if (!accRes.ok || !staffRes.ok) {
      const errMsg = accRes.error || staffRes.error || 'تعذر تحديث الصلاحيات في Supabase.';
      showToast(`فشل تحديث الصلاحيات: ${errMsg}`);
      return { ok: false, error: errMsg };
    }

    setState((prev) => ({
      ...prev,
      accounts: updatedAcc
        ? prev.accounts.map((a) => (a.id === accountId ? updatedAcc : a))
        : prev.accounts,
      staffList: updatedStaff
        ? prev.staffList.map((s) => (s.id === updatedStaff.id ? updatedStaff : s))
        : prev.staffList,
      staffMembers: prev.staffMembers.map((s) =>
        s.id === accountId ? { ...s, permission, staffRole: nextRole, isOwner: nextRole === 'admin' } : s
      ),
    }));

    showToast(`تم تحديث صلاحيات ${targetAcc?.fullName || targetStaff?.name}`);
    return { ok: true };
  };

  const handleRemoveAdminStaff = async (
    accountId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!canManageAdminTeam) {
      showToast('حذف موظف الإدارة متاح لمدير النظام فقط');
      return { ok: false, error: 'هذا الإجراء متاح لمدير النظام فقط.' };
    }
    const target = state.accounts.find((a) => a.id === accountId);
    const targetStaff = state.staffList.find(
      (s) =>
        s.id === accountId ||
        (target && normalizePhoneInput(s.phone || '') === normalizePhoneInput(target.phone))
    );
    if (!target && !targetStaff) return { ok: false, error: 'الحساب غير موجود.' };
    if (target?.role === 'owner' || accountId === OWNER_ACCOUNT_ID) {
      showToast('لا يمكن إزالة حساب مدير المنصة الرئيسي');
      return { ok: false, error: 'لا يمكن إزالة حساب مدير المنصة الرئيسي.' };
    }

    const targetPhone = target?.phone || targetStaff?.phone;
    const [delAccRes, delStaffRes] = await Promise.all([
      syncDeleteUserAccount(target?.id || accountId, targetPhone),
      syncDeleteStaff(targetStaff?.id || accountId, targetPhone),
    ]);
    if (!delAccRes.ok || !delStaffRes.ok) {
      const errMsg = delAccRes.error || delStaffRes.error || 'تعذر حذف الموظف من Supabase.';
      showToast(`فشل الحذف: ${errMsg}`);
      return { ok: false, error: errMsg };
    }

    setState((prev) => ({
      ...prev,
      accounts: ensureOwnerAccountPresent(
        prev.accounts.filter(
          (a) =>
            a.id !== accountId &&
            (!targetPhone || normalizePhoneInput(a.phone) !== normalizePhoneInput(targetPhone))
        )
      ),
      staffList: prev.staffList.filter(
        (s) =>
          s.id !== accountId &&
          (!targetPhone || normalizePhoneInput(s.phone || '') !== normalizePhoneInput(targetPhone))
      ),
      staffMembers: prev.staffMembers.filter((s) => s.id !== accountId),
    }));

    syncSheetAuditOrFinance({
      eventType: 'حذف موظف إدارة',
      actor: state.authSession.staff?.name || 'الإدارة',
      details: `إزالة ${target?.fullName || targetStaff?.name || ''} (${target?.phone || targetStaff?.phone || ''}) من فريق الإدارة`,
    });
    showToast(`تمت إزالة ${target?.fullName || targetStaff?.name} من فريق الإدارة`);
    return { ok: true };
  };

  const handleChangeAdminPassword = async (payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!state.authSession.isAuthenticated || state.authSession.role !== 'admin') {
      return { ok: false, error: 'غير مصرح بتنفيذ هذا الإجراء.' };
    }
    if (payload.newPassword.length < 6) {
      return { ok: false, error: 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل.' };
    }
    if (payload.newPassword === payload.currentPassword) {
      return { ok: false, error: 'كلمة المرور الجديدة يجب أن تختلف عن الحالية.' };
    }

    const staff = state.authSession.staff;
    const normalizedStaffPhone = normalizePhoneInput(staff?.codeOrEmail || '');
    const accountsWithOwner = ensureOwnerAccountPresent(state.accounts);
    const targetAcc = accountsWithOwner.find(
      (a) =>
        (state.authSession.accountId && a.id === state.authSession.accountId) ||
        (normalizedStaffPhone && normalizePhoneInput(a.phone) === normalizedStaffPhone) ||
        (staff?.isOwner && a.role === 'owner')
    );
    const targetStaff = state.staffList.find(
      (s) =>
        (state.authSession.accountId && s.id === state.authSession.accountId) ||
        (normalizedStaffPhone && normalizePhoneInput(s.phone || s.staffCode) === normalizedStaffPhone)
    );

    if (!targetAcc && !targetStaff) {
      return { ok: false, error: 'تعذر العثور على بيانات الحساب الإداري الحالي.' };
    }

    const validViaAcc = targetAcc
      ? await verifySecret(payload.currentPassword, targetAcc.passwordSalt, targetAcc.passwordHash)
      : false;
    const validViaStaff = targetStaff
      ? await verifyPasswordAgainstRecord(payload.currentPassword, {
          passwordSalt: targetStaff.passwordSalt,
          passwordHash: targetStaff.passwordHash,
          password: targetStaff.password,
        })
      : false;
    if (!validViaAcc && !validViaStaff) {
      return { ok: false, error: 'كلمة المرور الحالية غير صحيحة.' };
    }

    let saltedHash: { salt: string; hash: string };
    try {
      saltedHash = await hashSecret(payload.newPassword);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر تشفير كلمة المرور الجديدة.',
      };
    }

    const updatedAcc: RegisteredAccount | null = targetAcc
      ? {
          ...targetAcc,
          passwordSalt: saltedHash.salt,
          passwordHash: saltedHash.hash,
          updatedAt: getFormattedNow(),
        }
      : null;

    const updatedStaff: StaffRecord | null = targetStaff
      ? {
          ...targetStaff,
          passwordSalt: saltedHash.salt,
          passwordHash: saltedHash.hash,
          password: `pbkdf2$${saltedHash.salt}$${saltedHash.hash}`,
        }
      : null;

    const [accRes, staffRes] = await Promise.all([
      updatedAcc
        ? syncUpsertUserAccount(updatedAcc)
        : Promise.resolve<{ ok: boolean; error?: string }>({ ok: true }),
      updatedStaff
        ? syncUpsertStaff(updatedStaff)
        : Promise.resolve<{ ok: boolean; error?: string }>({ ok: true }),
    ]);
    if (!accRes.ok || !staffRes.ok) {
      return {
        ok: false,
        error: accRes.error || staffRes.error || 'تعذر حفظ كلمة المرور الجديدة في Supabase.',
      };
    }

    if (updatedAcc?.role === 'owner') {
      syncStoredOwnerCredentialFromAccount(updatedAcc);
    }

    setState((prev) => ({
      ...prev,
      accounts: updatedAcc
        ? ensureOwnerAccountPresent(
            prev.accounts.map((a) => (a.id === updatedAcc.id ? updatedAcc : a))
          )
        : prev.accounts,
      staffList: updatedStaff
        ? prev.staffList.map((s) => (s.id === updatedStaff.id ? updatedStaff : s))
        : prev.staffList,
    }));

    syncSheetAuditOrFinance({
      eventType: 'تغيير كلمة مرور الإدارة',
      actor: updatedAcc?.fullName || updatedStaff?.name || 'الإدارة',
      details: `تم تحديث كلمة مرور الحساب الإداري (${updatedAcc?.phone || updatedStaff?.phone || ''})`,
    });
    showToast('تم تحديث كلمة المرور وحفظها في Supabase بنجاح');
    return { ok: true };
  };

  const handleClearPendingView = () => {
    setBlockedAccount(null);
    setPendingCaptainId(null);
    setState((prev) => ({
      ...prev,
      authSession: {
        ...prev.authSession,
        pendingApprovalRequestId: undefined,
      },
    }));
  };

  // Auto-unlock (or reflect rejection) for waiting captain live via Supabase Realtime / refresh
  useEffect(() => {
    if (state.authSession.isAuthenticated) return;

    if (pendingCaptainId) {
      const drv = state.drivers.find((d) => d.id === pendingCaptainId);
      if (!drv) return;
      const normPhone = normalizePhoneInput(drv.phone);
      const matchedAcc = state.accounts.find(
        (a) =>
          a.driverId === drv.id ||
          (normPhone && normalizePhoneInput(a.phone) === normPhone)
      );

      if (matchedAcc?.status === 'rejected' || drv.docStatus === 'rejected') {
        setPendingCaptainId(null);
        setBlockedAccount(
          matchedAcc || {
            id: `ACC-${drv.id}`,
            role: 'captain',
            status: 'rejected',
            fullName: drv.name,
            phone: drv.phone,
            passwordSalt: drv.passwordSalt || '',
            passwordHash: drv.passwordHash || '',
            driverId: drv.id,
            createdAt: drv.createdAt || getFormattedNow(),
            updatedAt: getFormattedNow(),
          }
        );
        return;
      }

      if (isCaptainApproved(drv, state.accounts)) {
        setPendingCaptainId(null);
        setBlockedAccount(null);
        setState((prev) => ({
          ...prev,
          selectedDriverId: drv.id,
          authSession: {
            isAuthenticated: true,
            role: 'driver',
            accountId: matchedAcc?.id || drv.id,
            accountStatus: 'approved',
            driverId: drv.id,
            pendingApprovalRequestId: undefined,
          },
        }));
        setActiveRole('driver');
        showToast(`تم تفعيل حسابك يا كابتن ${drv.name}! يمكنك استقبال الطلبات الآن`);
      }
      return;
    }

    if (blockedAccount && blockedAccount.role === 'captain' && blockedAccount.status === 'pending_approval') {
      const blockedPhone = normalizePhoneInput(blockedAccount.phone);
      const matchedAcc = state.accounts.find(
        (a) =>
          a.id === blockedAccount.id ||
          (blockedPhone && normalizePhoneInput(a.phone) === blockedPhone)
      );
      const matchedDrv = state.drivers.find(
        (d) =>
          d.id === blockedAccount.driverId ||
          (blockedPhone && normalizePhoneInput(d.phone) === blockedPhone)
      );
      if (matchedAcc?.status === 'rejected' || matchedDrv?.docStatus === 'rejected') {
        setBlockedAccount(
          matchedAcc || { ...blockedAccount, status: 'rejected' }
        );
        return;
      }
      if (
        matchedAcc?.status === 'approved' &&
        matchedDrv &&
        isCaptainApproved(matchedDrv, state.accounts)
      ) {
        setBlockedAccount(null);
        setState((prev) => ({
          ...prev,
          selectedDriverId: matchedDrv.id,
          authSession: {
            isAuthenticated: true,
            role: 'driver',
            accountId: matchedAcc.id,
            accountStatus: 'approved',
            driverId: matchedDrv.id,
            pendingApprovalRequestId: undefined,
          },
        }));
        setActiveRole('driver');
        showToast(`تم تفعيل حسابك يا كابتن ${matchedDrv.name}! يمكنك استقبال الطلبات الآن`);
      }
    }
  }, [
    pendingCaptainId,
    blockedAccount,
    state.drivers,
    state.accounts,
    state.authSession.isAuthenticated,
    showToast,
  ]);

  const handleRiderLogin = async (payload: {
    phone: string;
    password: string;
    termsAccepted?: boolean;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!payload.termsAccepted) {
      return {
        ok: false,
        error: 'يجب الموافقة على الشروط والأحكام وإخلاء المسؤولية للمتابعة',
      };
    }
    const normalizedPhone = normalizePhoneInput(payload.phone);
    if (!isValidEgyptPhone(normalizedPhone)) {
      return { ok: false, error: 'يرجى إدخال رقم موبايل مصري صحيح (11 رقم).' };
    }
    if (!payload.password) {
      return { ok: false, error: 'يرجى إدخال كلمة المرور.' };
    }

    const [remoteAcc, remoteRider] = await Promise.all([
      fetchUserAccountByPhoneFromSupabase(normalizedPhone),
      fetchRiderByPhoneFromSupabase(normalizedPhone),
    ]);
    const localAcc = state.accounts.find(
      (a) => normalizePhoneInput(a.phone) === normalizedPhone
    );
    const localRider = state.riders.find(
      (r) => normalizePhoneInput(r.phone) === normalizedPhone
    );

    const acc = remoteAcc || localAcc;
    const rider = remoteRider || localRider;

    if (!rider && (!acc || acc.role !== 'rider')) {
      return {
        ok: false,
        error: 'رقم الموبايل غير مسجل كراكب — اختر "حساب جديد" لإنشاء حسابك.',
      };
    }

    if (acc && acc.role === 'rider' && acc.status !== 'approved') {
      setBlockedAccount(acc);
      return { ok: true };
    }

    const validViaAcc = acc
      ? await verifyPasswordAgainstRecord(payload.password, {
          passwordSalt: acc.passwordSalt,
          passwordHash: acc.passwordHash,
        })
      : false;
    const validViaRider = rider
      ? await verifyPasswordAgainstRecord(payload.password, {
          passwordSalt: rider.passwordSalt,
          passwordHash: rider.passwordHash,
          password: rider.password,
        })
      : false;

    if (!validViaAcc && !validViaRider) {
      return {
        ok: false,
        error: 'رقم الموبايل أو كلمة المرور غير صحيحة.',
      };
    }

    const nowIso = new Date().toISOString();
    let riderRecord: RiderRecord = rider || {
      id: acc?.id || `RDR-${Date.now()}`,
      name: acc?.fullName || 'راكب TAWSELA',
      phone: normalizedPhone,
      centerName: acc?.centerName || 'مدينة كفر الشيخ (العاصمة)',
      rating: 5.0,
      passwordSalt: acc?.passwordSalt,
      passwordHash: acc?.passwordHash,
      createdAt: acc?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    let upgradedAcc: RegisteredAccount | undefined = acc;

    const riderNeedsHashUpgrade =
      !riderRecord.passwordSalt ||
      !riderRecord.passwordHash ||
      Boolean(riderRecord.password && !riderRecord.password.startsWith('pbkdf2$'));
    const accNeedsHashUpgrade =
      Boolean(upgradedAcc) && (!upgradedAcc!.passwordSalt || !upgradedAcc!.passwordHash);

    if (riderNeedsHashUpgrade || accNeedsHashUpgrade) {
      try {
        const salted = await formatPbkdf2Record(payload.password);
        if (riderNeedsHashUpgrade) {
          riderRecord = {
            ...riderRecord,
            passwordSalt: salted.salt,
            passwordHash: salted.hash,
            password: undefined,
            updatedAt: nowIso,
          };
          void syncUpsertRider(riderRecord);
        }
        if (upgradedAcc && accNeedsHashUpgrade) {
          upgradedAcc = {
            ...upgradedAcc,
            passwordSalt: salted.salt,
            passwordHash: salted.hash,
            updatedAt: getFormattedNow(),
          };
          void syncUpsertUserAccount(upgradedAcc);
        }
      } catch {
        // non-fatal if WebCrypto fails in restricted context
      }
    }

    const profile = {
      name: riderRecord.name,
      phone: riderRecord.phone,
      loggedInAt: getFormattedNow(),
    };
    const consentIso = new Date().toISOString();
    void syncUpsertTermsConsent({
      phone: normalizedPhone,
      role: 'rider',
      fullName: riderRecord.name,
      acceptedAt: consentIso,
    });
    const accountWithConsent = upgradedAcc
      ? {
          ...upgradedAcc,
          termsAccepted: true,
          termsAcceptedAt: upgradedAcc.termsAcceptedAt || consentIso,
          termsVersion: TAWSELA_TERMS_VERSION,
        }
      : undefined;

    setBlockedAccount(null);
    setPendingCaptainId(null);
    setState((prev) => ({
      ...prev,
      riders: upsertById(prev.riders, riderRecord, true),
      accounts: accountWithConsent
        ? ensureOwnerAccountPresent(upsertById(prev.accounts, accountWithConsent, true))
        : prev.accounts,
      authSession: {
        isAuthenticated: true,
        role: 'passenger',
        accountId: accountWithConsent?.id || riderRecord.id,
        accountStatus: 'approved',
        passenger: profile,
        pendingApprovalRequestId: undefined,
      },
    }));
    setActiveRole('passenger');
    showToast(`أهلاً بك يا ${riderRecord.name} في TAWSELA`);
    return { ok: true };
  };

  const handleRiderRegister = async (payload: {
    name: string;
    phone: string;
    password: string;
    centerName?: string;
    termsAccepted?: boolean;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!payload.termsAccepted) {
      return {
        ok: false,
        error: 'يجب الموافقة على الشروط والأحكام وإخلاء المسؤولية للمتابعة',
      };
    }
    const cleanName = payload.name.trim();
    const normalizedPhone = normalizePhoneInput(payload.phone);
    if (cleanName.length < 2) {
      return { ok: false, error: 'يرجى إدخال الاسم بشكل واضح.' };
    }
    if (!isValidEgyptPhone(normalizedPhone)) {
      return { ok: false, error: 'يرجى إدخال رقم موبايل مصري صحيح (11 رقم).' };
    }
    if (payload.password.length < 6) {
      return { ok: false, error: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.' };
    }

    const [remoteAcc, remoteRider] = await Promise.all([
      fetchUserAccountByPhoneFromSupabase(normalizedPhone),
      fetchRiderByPhoneFromSupabase(normalizedPhone),
    ]);
    const localAcc = state.accounts.find(
      (a) => normalizePhoneInput(a.phone) === normalizedPhone
    );
    const localRider = state.riders.find(
      (r) => normalizePhoneInput(r.phone) === normalizedPhone
    );
    if (remoteAcc || remoteRider || localAcc || localRider) {
      return {
        ok: false,
        error: 'رقم الموبايل مسجل مسبقاً — يرجى اختيار "تسجيل الدخول" وإدخال كلمة المرور.',
      };
    }

    let saltedHash: { salt: string; hash: string; encoded: string };
    try {
      saltedHash = await formatPbkdf2Record(payload.password);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر تشفير كلمة المرور بأمان.',
      };
    }

    const nowIso = new Date().toISOString();
    const nowStr = getFormattedNow();
    const riderId = `RDR-${Date.now()}`;

    const riderRecord: RiderRecord = {
      id: riderId,
      name: cleanName,
      phone: normalizedPhone,
      centerName: payload.centerName || 'مدينة كفر الشيخ (العاصمة)',
      rating: 5.0,
      passwordSalt: saltedHash.salt,
      passwordHash: saltedHash.hash,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const riderAccount: RegisteredAccount = {
      id: `ACC-${riderId}`,
      role: 'rider',
      status: 'approved',
      fullName: cleanName,
      phone: normalizedPhone,
      centerName: riderRecord.centerName,
      passwordSalt: saltedHash.salt,
      passwordHash: saltedHash.hash,
      termsAccepted: true,
      termsAcceptedAt: nowIso,
      termsVersion: TAWSELA_TERMS_VERSION,
      createdAt: nowStr,
      updatedAt: nowStr,
    };

    const [riderSyncRes, accSyncRes] = await Promise.all([
      syncUpsertRider(riderRecord),
      syncUpsertUserAccount(riderAccount),
    ]);
    if (!riderSyncRes.ok || !accSyncRes.ok) {
      const errMsg =
        riderSyncRes.error ||
        accSyncRes.error ||
        'تعذر حفظ بيانات الحساب في قاعدة البيانات (Supabase).';
      showToast(`فشل إنشاء الحساب: ${errMsg}`);
      return { ok: false, error: errMsg };
    }

    void syncUpsertTermsConsent({
      phone: normalizedPhone,
      role: 'rider',
      fullName: cleanName,
      acceptedAt: nowIso,
    });

    const savedRider = riderSyncRes.rider
      ? { ...riderRecord, id: riderSyncRes.rider.id }
      : riderRecord;
    const savedAccount = accSyncRes.account
      ? {
          ...riderAccount,
          id: accSyncRes.account.id,
          termsAccepted: true,
          termsAcceptedAt: nowIso,
          termsVersion: TAWSELA_TERMS_VERSION,
        }
      : riderAccount;

    const profile = {
      name: savedRider.name,
      phone: savedRider.phone,
      loggedInAt: nowStr,
    };

    setBlockedAccount(null);
    setPendingCaptainId(null);
    setState((prev) => ({
      ...prev,
      riders: upsertById(prev.riders, savedRider, true),
      accounts: ensureOwnerAccountPresent(upsertById(prev.accounts, savedAccount, true)),
      authSession: {
        isAuthenticated: true,
        role: 'passenger',
        accountId: savedAccount.id,
        accountStatus: 'approved',
        passenger: profile,
        pendingApprovalRequestId: undefined,
      },
    }));
    setActiveRole('passenger');

    void sendToGoogleSheets(state.settings.gsheetWebhookUrl, 'passenger_login', {
      name: savedRider.name,
      phone: savedRider.phone,
    });
    syncSheetUserOrCaptain({
      userId: savedAccount.id,
      createdAt: savedAccount.createdAt,
      name: savedAccount.fullName,
      phone: savedAccount.phone,
      role: 'راكب',
      accountStatus: 'مفعل',
      penaltyPoints: 0,
    });
    showToast(`تم إنشاء حسابك وحفظه بنجاح! أهلاً بك يا ${savedRider.name} في TAWSELA`);
    return { ok: true };
  };

  const handleCaptainLogin = async (payload: {
    phone: string;
    password: string;
    termsAccepted?: boolean;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!payload.termsAccepted) {
      return {
        ok: false,
        error: 'يجب الموافقة على الشروط والأحكام وإخلاء المسؤولية للمتابعة',
      };
    }
    const normalizedPhone = normalizePhoneInput(payload.phone);
    if (!isValidEgyptPhone(normalizedPhone)) {
      return { ok: false, error: 'يرجى إدخال رقم موبايل مصري صحيح (11 رقم).' };
    }
    if (!payload.password) {
      return { ok: false, error: 'يرجى إدخال كلمة المرور.' };
    }

    const [remoteDrv, remoteAcc] = await Promise.all([
      fetchDriverByPhoneFromSupabase(normalizedPhone),
      fetchUserAccountByPhoneFromSupabase(normalizedPhone),
    ]);
    const localDrv = state.drivers.find(
      (d) => normalizePhoneInput(d.phone) === normalizedPhone
    );
    const localAcc = state.accounts.find(
      (a) => normalizePhoneInput(a.phone) === normalizedPhone
    );

    const drv = remoteDrv || localDrv;
    const acc = remoteAcc || localAcc;

    if (!drv && (!acc || acc.role !== 'captain')) {
      return {
        ok: false,
        error: 'رقم الموبايل غير مسجل ككابتن بعد — اختر "حساب جديد" للتسجيل.',
      };
    }

    const validViaDrv = drv
      ? await verifyPasswordAgainstRecord(payload.password, {
          passwordSalt: drv.passwordSalt,
          passwordHash: drv.passwordHash,
          password: drv.password,
        })
      : false;
    const validViaAcc = acc
      ? await verifyPasswordAgainstRecord(payload.password, {
          passwordSalt: acc.passwordSalt,
          passwordHash: acc.passwordHash,
        })
      : false;

    if (!validViaDrv && !validViaAcc) {
      return {
        ok: false,
        error: 'رقم الموبايل أو كلمة المرور غير صحيحة.',
      };
    }

    if (!drv) {
      if (acc && acc.role === 'captain') {
        if (acc.status === 'pending_approval' || acc.status === 'rejected' || acc.status === 'suspended') {
          setPendingCaptainId(null);
          setBlockedAccount(acc);
          return { ok: true };
        }
      }
      return {
        ok: false,
        error: 'حساب الكابتن قيد استكمال البيانات، يرجى التواصل مع الإدارة.',
      };
    }

    let upgradedDrv = applyAccountStatusToDriver(drv, acc);
    let upgradedAcc = acc;

    const drvNeedsHashUpgrade =
      !upgradedDrv.passwordSalt ||
      !upgradedDrv.passwordHash ||
      Boolean(upgradedDrv.password && !upgradedDrv.password.startsWith('pbkdf2$'));
    const accNeedsHashUpgrade =
      Boolean(upgradedAcc) && (!upgradedAcc!.passwordSalt || !upgradedAcc!.passwordHash);

    if (drvNeedsHashUpgrade || accNeedsHashUpgrade) {
      let salted: { salt: string; hash: string; encoded: string } | null = null;
      try {
        salted = await formatPbkdf2Record(payload.password);
      } catch {
        salted = null;
      }
      if (salted && drvNeedsHashUpgrade) {
        upgradedDrv = {
          ...upgradedDrv,
          passwordSalt: salted.salt,
          passwordHash: salted.hash,
          password: undefined,
        };
        void syncUpsertDriver(upgradedDrv, schemaHintsRef.current.driversCamel);
      }
      if (upgradedAcc && salted && accNeedsHashUpgrade) {
        upgradedAcc = {
          ...upgradedAcc,
          passwordSalt: salted.salt,
          passwordHash: salted.hash,
          updatedAt: getFormattedNow(),
        };
        void syncUpsertUserAccount(upgradedAcc);
      }
    }

    setState((prev) => ({
      ...prev,
      drivers: upsertById(prev.drivers, upgradedDrv, true),
      accounts: upgradedAcc
        ? ensureOwnerAccountPresent(upsertById(prev.accounts, upgradedAcc, true))
        : prev.accounts,
    }));

    if (upgradedAcc?.status === 'rejected' || upgradedDrv.docStatus === 'rejected') {
      setPendingCaptainId(null);
      setBlockedAccount(
        upgradedAcc || {
          id: `ACC-${upgradedDrv.id}`,
          role: 'captain',
          status: 'rejected',
          fullName: upgradedDrv.name,
          phone: upgradedDrv.phone,
          passwordSalt: upgradedDrv.passwordSalt || '',
          passwordHash: upgradedDrv.passwordHash || '',
          driverId: upgradedDrv.id,
          createdAt: getFormattedNow(),
          updatedAt: getFormattedNow(),
        }
      );
      return { ok: true };
    }

    if (
      upgradedAcc?.status === 'suspended' ||
      upgradedDrv.status === 'suspended' ||
      upgradedDrv.accountStatus === 'suspended_review'
    ) {
      setPendingCaptainId(null);
      setBlockedAccount(
        upgradedAcc || {
          id: `ACC-${upgradedDrv.id}`,
          role: 'captain',
          status: 'suspended',
          fullName: upgradedDrv.name,
          phone: upgradedDrv.phone,
          passwordSalt: upgradedDrv.passwordSalt || '',
          passwordHash: upgradedDrv.passwordHash || '',
          driverId: upgradedDrv.id,
          createdAt: getFormattedNow(),
          updatedAt: getFormattedNow(),
        }
      );
      return { ok: true };
    }

    const isApproved =
      isCaptainApproved(upgradedDrv, upgradedAcc ? [upgradedAcc] : []) &&
      upgradedAcc?.status !== 'pending_approval';
    if (!isApproved) {
      setBlockedAccount(null);
      setPendingCaptainId(upgradedDrv.id);
      return { ok: true };
    }

    const consentIso = new Date().toISOString();
    void syncUpsertTermsConsent({
      phone: normalizedPhone,
      role: 'captain',
      fullName: upgradedDrv.name,
      acceptedAt: consentIso,
    });

    setPendingCaptainId(null);
    setBlockedAccount(null);
    setState((prev) => {
      const consentedAcc = upgradedAcc
        ? {
            ...upgradedAcc,
            termsAccepted: true,
            termsAcceptedAt: upgradedAcc.termsAcceptedAt || consentIso,
            termsVersion: TAWSELA_TERMS_VERSION,
          }
        : undefined;
      return {
        ...prev,
        selectedDriverId: upgradedDrv.id,
        accounts: consentedAcc
          ? ensureOwnerAccountPresent(upsertById(prev.accounts, consentedAcc, true))
          : prev.accounts,
        authSession: {
          isAuthenticated: true,
          role: 'driver',
          accountId: consentedAcc?.id || upgradedDrv.id,
          accountStatus: 'approved',
          driverId: upgradedDrv.id,
          pendingApprovalRequestId: undefined,
        },
      };
    });
    setActiveRole('driver');
    void refreshDriverRides(false);
    showToast(`أهلاً كابتن ${upgradedDrv.name}`);
    return { ok: true };
  };

  const handleCaptainQuickRegister = async (payload: {
    name: string;
    phone: string;
    password: string;
    centerName?: string;
    vehicleType: VehicleType;
    carModel?: string;
    plateNumber?: string;
    carColor?: string;
    avatarUrl: string;
    idFrontUrl: string;
    idBackUrl: string;
    idFrontFileName?: string;
    idBackFileName?: string;
    licenseDocUrl?: string;
    licenseFileName?: string;
    termsAccepted?: boolean;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!payload.termsAccepted) {
      return {
        ok: false,
        error: 'يجب الموافقة على الشروط والأحكام وإخلاء المسؤولية للمتابعة',
      };
    }
    const cleanName = payload.name.trim();
    const normalizedPhone = normalizePhoneInput(payload.phone);
    if (cleanName.length < 3) {
      return { ok: false, error: 'يرجى إدخال الاسم بالكامل (3 أحرف على الأقل).' };
    }
    if (!isValidEgyptPhone(normalizedPhone)) {
      return { ok: false, error: 'يرجى إدخال رقم هاتف مصري صحيح (11 رقم).' };
    }
    if (payload.password.length < 6) {
      return { ok: false, error: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.' };
    }
    if (!payload.avatarUrl || !payload.idFrontUrl || !payload.idBackUrl) {
      return {
        ok: false,
        error: 'يرجى إرفاق الصورة الشخصية وصورة البطاقة الشخصية (الوجه والظهر) لإتمام التسجيل.',
      };
    }

    const [remoteDrv, remoteAcc] = await Promise.all([
      fetchDriverByPhoneFromSupabase(normalizedPhone),
      fetchUserAccountByPhoneFromSupabase(normalizedPhone),
    ]);
    const localDrv = state.drivers.find(
      (d) => normalizePhoneInput(d.phone) === normalizedPhone
    );
    const localAcc = state.accounts.find(
      (a) => normalizePhoneInput(a.phone) === normalizedPhone
    );
    if (remoteDrv || localDrv || remoteAcc || localAcc) {
      return {
        ok: false,
        error: 'رقم الموبايل مسجل مسبقاً — يرجى اختيار "تسجيل الدخول" برقمك وكلمة المرور.',
      };
    }

    let saltedHash: { salt: string; hash: string; encoded: string };
    try {
      saltedHash = await formatPbkdf2Record(payload.password);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر تشفير كلمة المرور بأمان.',
      };
    }

    const resolvedCenterName = payload.centerName?.trim() || KFS_CENTERS[0].name;
    const centerId = resolveCenterIdFromName(resolvedCenterName) || 'kfs_city';
    const center = getCenterById(centerId);
    const welcomeBonus = Math.max(0, state.settings.welcomeBonus ?? 20);
    const driverId = `DRV-${Date.now()}`;
    const nowStr = getFormattedNow();

    const newDriver: Driver = {
      id: driverId,
      name: cleanName,
      phone: normalizedPhone,
      centerName: resolvedCenterName,
      currentCenterId: centerId,
      vehicleType: payload.vehicleType || 'toktok',
      carModel: (payload.carModel || '').trim(),
      plateNumber: (payload.plateNumber || '').trim(),
      carColor: (payload.carColor || '').trim(),
      rating: 5.0,
      ratingCount: 1,
      completedTrips: 0,
      walletBalance: welcomeBonus,
      status: 'active',
      accountStatus: 'active',
      isOnline: false,
      currentLat: center.lat,
      currentLng: center.lng,
      searchRadiusKm: state.settings.captainMatchRadiusKm ?? 10,
      avatarUrl: payload.avatarUrl,
      idFrontUrl: payload.idFrontUrl,
      idBackUrl: payload.idBackUrl,
      idFrontFileName: payload.idFrontFileName,
      idBackFileName: payload.idBackFileName,
      licenseDocUrl: payload.licenseDocUrl,
      licenseImageDataUrl: payload.licenseDocUrl,
      licenseFileName: payload.licenseFileName,
      docStatus: 'pending_review',
      isVerified: false,
      penaltyPoints: 0,
      reliabilityScore: 100,
      complaintsCount: 0,
      needsAdminReview: true,
      createdAt: nowStr,
      passwordSalt: saltedHash.salt,
      passwordHash: saltedHash.hash,
    };

    const consentIso = new Date().toISOString();
    void syncUpsertTermsConsent({
      phone: normalizedPhone,
      role: 'captain',
      fullName: cleanName,
      acceptedAt: consentIso,
    });

    const newCaptainAcc: RegisteredAccount = {
      id: `ACC-${driverId}`,
      role: 'captain',
      status: 'pending_approval',
      fullName: cleanName,
      phone: normalizedPhone,
      centerName: resolvedCenterName,
      passwordSalt: saltedHash.salt,
      passwordHash: saltedHash.hash,
      driverId,
      termsAccepted: true,
      termsAcceptedAt: consentIso,
      termsVersion: TAWSELA_TERMS_VERSION,
      createdAt: nowStr,
      updatedAt: nowStr,
    };

    const welcomeTx: WalletTransaction | null =
      welcomeBonus > 0
        ? {
            id: createTxId(),
            dateTime: nowStr,
            driverId: newDriver.id,
            driverName: newDriver.name,
            type: 'welcome_bonus',
            label: 'رصيد ترحيبي للكابتن الجديد',
            amount: welcomeBonus,
            balanceAfter: welcomeBonus,
            methodOrRef: newDriver.id,
            note: `رصيد ترحيبي (${welcomeBonus} ج.م) عند تسجيل كابتن جديد`,
          }
        : null;

    const drvRes = await syncUpsertDriver(newDriver, schemaHintsRef.current.driversCamel);
    if (!drvRes.ok) {
      const errMsg = drvRes.error || 'تعذر حفظ بيانات الكابتن في قاعدة البيانات (Supabase).';
      showToast(`فشل تسجيل الكابتن: ${errMsg}`);
      return { ok: false, error: errMsg };
    }

    const savedDriver: Driver = drvRes.driver
      ? {
          ...newDriver,
          ...drvRes.driver,
          docStatus: 'pending_review',
          isVerified: false,
          isOnline: false,
          needsAdminReview: true,
          createdAt: drvRes.driver.createdAt || nowStr,
          centerName: newDriver.centerName,
          currentCenterId: newDriver.currentCenterId,
          currentLat: newDriver.currentLat,
          currentLng: newDriver.currentLng,
          searchRadiusKm: newDriver.searchRadiusKm,
          avatarUrl: newDriver.avatarUrl,
          idFrontUrl: newDriver.idFrontUrl,
          idBackUrl: newDriver.idBackUrl,
          idFrontFileName: newDriver.idFrontFileName,
          idBackFileName: newDriver.idBackFileName,
          licenseDocUrl: newDriver.licenseDocUrl,
          licenseImageDataUrl: newDriver.licenseImageDataUrl,
          licenseFileName: newDriver.licenseFileName,
        }
      : newDriver;

    const accSyncRes = await syncUpsertUserAccount({
      ...newCaptainAcc,
      driverId: savedDriver.id,
    });
    if (!accSyncRes.ok) {
      if (supabase) {
        await supabase.from('drivers').delete().eq('id', savedDriver.id);
      }
      const errMsg = accSyncRes.error || 'تعذر حفظ حساب الكابتن في جدول الحسابات (Supabase).';
      showToast(`فشل تسجيل الكابتن: ${errMsg}`);
      return { ok: false, error: errMsg };
    }

    const savedCaptainAcc: RegisteredAccount = accSyncRes.account
      ? { ...newCaptainAcc, id: accSyncRes.account.id, driverId: savedDriver.id, status: 'pending_approval' }
      : { ...newCaptainAcc, driverId: savedDriver.id };

    if (welcomeTx) {
      const txRes = await syncUpsertTransaction(
        { ...welcomeTx, driverId: savedDriver.id },
        schemaHintsRef.current.txCamel
      );
      if (!txRes.ok) {
        showToast(`تم تسجيل الكابتن ولكن تعذر تسجيل حركة المكافأة: ${txRes.error || 'خطأ'}`);
      }
    }

    setState((prev) => ({
      ...prev,
      drivers: [savedDriver, ...prev.drivers],
      accounts: ensureOwnerAccountPresent([savedCaptainAcc, ...prev.accounts]),
      transactions: welcomeTx
        ? [{ ...welcomeTx, driverId: savedDriver.id }, ...prev.transactions]
        : prev.transactions,
    }));
    setPendingCaptainId(savedDriver.id);

    syncSheetDriverRecord(savedDriver, 'بانتظار الموافقة');
    syncSheetUserOrCaptain({
      userId: savedCaptainAcc.id,
      createdAt: nowStr,
      name: cleanName,
      phone: normalizedPhone,
      role: 'كابتن',
      accountStatus: 'بانتظار الموافقة',
      penaltyPoints: 0,
    });
    emitNotification('admin.registration.new_request', {
      targetUserId: 'admin',
      targetRole: 'admin',
      serviceType: 'account',
      stateVersion: Date.now(),
      dedupeKey: `captain_reg:${savedDriver.id}`,
      metadata: {
        applicant_name: savedDriver.name,
        requested_role_label: 'كابتن',
        contact: savedDriver.phone,
        vehicle_summary:
          [
            savedDriver.carModel,
            savedDriver.plateNumber ? `(${savedDriver.plateNumber})` : '',
          ]
            .filter(Boolean)
            .join(' ') || getVehicleOption(savedDriver.vehicleType).shortName,
      },
    });
    showToast(`تم تسجيل طلبك يا كابتن ${savedDriver.name} — بانتظار مراجعة الإدارة والموافقة`);
    return { ok: true };
  };

  const handleStaffLogin = async (payload: {
    phone: string;
    password: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const normalizedPhone = normalizePhoneInput(payload.phone);
    if (!isValidEgyptPhone(normalizedPhone)) {
      return { ok: false, error: 'يرجى إدخال رقم موبايل مصري صحيح (11 رقم).' };
    }
    if (!payload.password) {
      return { ok: false, error: 'يرجى إدخال كلمة المرور.' };
    }

    const completeStaffSession = (params: {
      id: string;
      name: string;
      phone: string;
      staffRole: StaffRole;
      permission: StaffPermission;
      createdAt: string;
      staffRecord?: StaffRecord;
    }) => {
      const effectivePermission: StaffPermission =
        params.staffRole === 'admin'
          ? 'full_admin'
          : params.permission === 'full_admin'
          ? 'review_drivers'
          : params.permission;
      const staffProfile: StaffProfile = {
        id: params.id,
        name: params.name,
        codeOrEmail: params.phone,
        permission: effectivePermission,
        staffRole: params.staffRole,
        createdAt: params.createdAt,
        isOwner: params.staffRole === 'admin',
      };

      setBlockedAccount(null);
      setPendingCaptainId(null);
      setState((prev) => ({
        ...prev,
        staffList: params.staffRecord
          ? upsertById(prev.staffList, params.staffRecord, true)
          : prev.staffList,
        authSession: {
          isAuthenticated: true,
          role: 'admin',
          accountId: params.id,
          accountStatus: 'approved',
          staff: staffProfile,
          pendingApprovalRequestId: undefined,
        },
      }));
      setActiveRole('admin');
      showToast(
        params.staffRole === 'admin'
          ? `مرحباً ${params.name} — تم فتح لوحة الإدارة الكاملة`
          : `مرحباً ${params.name} — تم فتح لوحة التشغيل بصلاحياتك المحددة`
      );
    };

    const upgradeStaffPasswordIfPlaintext = async (
      staffRec: StaffRecord
    ): Promise<StaffRecord> => {
      const needsUpgrade =
        !staffRec.passwordSalt ||
        !staffRec.passwordHash ||
        Boolean(staffRec.password && !staffRec.password.startsWith('pbkdf2$'));
      if (!needsUpgrade) return staffRec;
      try {
        const salted = await formatPbkdf2Record(payload.password);
        const upgraded: StaffRecord = {
          ...staffRec,
          password: salted.encoded,
          passwordSalt: salted.salt,
          passwordHash: salted.hash,
        };
        void syncUpsertStaff(upgraded);
        return upgraded;
      } catch {
        return staffRec;
      }
    };

    // 1. Primary verification against Supabase `staff` table (phone, password, is_active = true)
    const remoteRes = await authenticateStaffByPhoneFromSupabase(
      normalizedPhone,
      payload.password
    );
    if (remoteRes.ok) {
      const matched = await upgradeStaffPasswordIfPlaintext(remoteRes.staff);
      completeStaffSession({
        id: matched.id,
        name: matched.name,
        phone: matched.phone || normalizedPhone,
        staffRole: matched.role,
        permission: matched.permission,
        createdAt: matched.createdAt,
        staffRecord: matched,
      });
      return { ok: true };
    }

    if (remoteRes.deactivated) {
      return {
        ok: false,
        error: remoteRes.error || 'حساب الموظف موقوف حالياً من الإدارة.',
      };
    }

    if (!remoteRes.notFoundOrColumnMissing) {
      // Also check if owner changed password in user_accounts while staff table was un-updated
      const remoteAcc = await fetchUserAccountByPhoneFromSupabase(normalizedPhone);
      const localAccPool = ensureOwnerAccountPresent(state.accounts);
      const matchedAcc =
        remoteAcc ||
        localAccPool.find(
          (a) =>
            (a.role === 'owner' || a.role === 'admin') &&
            normalizePhoneInput(a.phone) === normalizedPhone
        );
      if (matchedAcc && matchedAcc.status === 'approved') {
        const validAccPwd = await verifyPasswordAgainstRecord(payload.password, {
          passwordSalt: matchedAcc.passwordSalt,
          passwordHash: matchedAcc.passwordHash,
        });
        if (validAccPwd) {
          const derivedRole: StaffRole =
            matchedAcc.role === 'owner' || matchedAcc.permission === 'full_admin'
              ? 'admin'
              : 'operator';
          completeStaffSession({
            id: matchedAcc.id,
            name: matchedAcc.fullName,
            phone: matchedAcc.phone,
            staffRole: derivedRole,
            permission: matchedAcc.permission || 'full_admin',
            createdAt: matchedAcc.createdAt,
          });
          return { ok: true };
        }
      }
      return {
        ok: false,
        error: remoteRes.error || 'رقم الموبايل أو كلمة المرور غير صحيحة.',
      };
    }

    // 2. Local staffList fallback (when offline or before SQL migration runs)
    const localStaff = state.staffList.find(
      (s) =>
        normalizePhoneInput(s.phone || s.staffCode) === normalizedPhone
    );
    if (localStaff) {
      if (!localStaff.isActive) {
        return { ok: false, error: 'حساب الموظف موقوف حالياً من الإدارة.' };
      }
      const validStaffPwd = await verifyPasswordAgainstRecord(payload.password, {
        passwordSalt: localStaff.passwordSalt,
        passwordHash: localStaff.passwordHash,
        password: localStaff.password,
      });
      if (!validStaffPwd) {
        return { ok: false, error: 'رقم الموبايل أو كلمة المرور غير صحيحة.' };
      }
      const upgradedLocalStaff = await upgradeStaffPasswordIfPlaintext(localStaff);
      completeStaffSession({
        id: upgradedLocalStaff.id,
        name: upgradedLocalStaff.name,
        phone: upgradedLocalStaff.phone || normalizedPhone,
        staffRole: upgradedLocalStaff.role,
        permission: upgradedLocalStaff.permission,
        createdAt: upgradedLocalStaff.createdAt,
        staffRecord: upgradedLocalStaff,
      });
      return { ok: true };
    }

    // 3. Fallback to `user_accounts` (owner/admin accounts)
    const remoteAccount = await fetchUserAccountByPhoneFromSupabase(normalizedPhone);
    const localPool = ensureOwnerAccountPresent(state.accounts);
    const localAccount = localPool.find(
      (a) => normalizePhoneInput(a.phone) === normalizedPhone
    );
    const acc = remoteAccount || localAccount;

    if (!acc || (acc.role !== 'owner' && acc.role !== 'admin')) {
      return {
        ok: false,
        error: 'رقم الموبايل غير مسجل ضمن موظفي الإدارة أو الحساب غير مفعل.',
      };
    }
    if (acc.status !== 'approved') {
      return { ok: false, error: 'هذا الحساب الإداري موقوف أو قيد المراجعة.' };
    }
    const validPwd = await verifyPasswordAgainstRecord(payload.password, {
      passwordSalt: acc.passwordSalt,
      passwordHash: acc.passwordHash,
    });
    if (!validPwd) {
      return { ok: false, error: 'رقم الموبايل أو كلمة المرور غير صحيحة.' };
    }

    const derivedRole: StaffRole =
      acc.role === 'owner' || acc.permission === 'full_admin' ? 'admin' : 'operator';
    completeStaffSession({
      id: acc.id,
      name: acc.fullName,
      phone: acc.phone,
      staffRole: derivedRole,
      permission: acc.role === 'owner' ? 'full_admin' : acc.permission || 'review_drivers',
      createdAt: acc.createdAt,
    });
    return { ok: true };
  };

  const handleRequestPasswordResetOtp = async (
    phone: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const normalizedPhone = normalizePhoneInput(phone);
    if (!isValidEgyptPhone(normalizedPhone)) {
      return { ok: false, error: 'يرجى إدخال رقم موبايل مصري صحيح (11 رقم).' };
    }
    const res = await syncRequestPasswordResetOtp(normalizedPhone);
    if (!res.ok || !res.request) {
      return {
        ok: false,
        error: res.error || 'هذا الرقم غير مسجل',
      };
    }
    const createdReq = res.request;
    setPasswordResetRequests((prev) => {
      const filtered = prev.filter(
        (r) =>
          r.id !== createdReq.id &&
          r.phone !== createdReq.phone &&
          !isPasswordResetExpired(r, Date.now())
      );
      return [createdReq, ...filtered];
    });
    return { ok: true };
  };

  const handleVerifyPasswordResetOtp = async (
    phone: string,
    otpCode: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const normalizedPhone = normalizePhoneInput(phone);
    const res = await syncVerifyPasswordResetOtp(normalizedPhone, otpCode);
    if (!res.ok) {
      if (res.error && res.error.includes('انتهت صلاحية')) {
        setPasswordResetRequests((prev) =>
          prev.filter((r) => r.phone !== normalizedPhone)
        );
      }
      return { ok: false, error: res.error || 'كود التأكيد غير صحيح.' };
    }
    return { ok: true };
  };

  const handleCompletePasswordResetWithOtp = async (payload: {
    phone: string;
    otpCode: string;
    newPassword: string;
  }): Promise<{ ok: boolean; error?: string; role?: UserAccountRole }> => {
    const normalizedPhone = normalizePhoneInput(payload.phone);
    if (!isValidEgyptPhone(normalizedPhone)) {
      return { ok: false, error: 'يرجى إدخال رقم موبايل مصري صحيح (11 رقم).' };
    }
    if (!payload.newPassword || payload.newPassword.length < 6) {
      return { ok: false, error: 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل.' };
    }

    const res = await syncCompletePasswordResetWithOtp(
      normalizedPhone,
      payload.otpCode,
      payload.newPassword
    );
    if (!res.ok || !res.account || !res.salted) {
      return {
        ok: false,
        error: res.error || 'تعذر تحديث كلمة المرور، يرجى التحقق من كود التأكيد.',
      };
    }

    const updatedAcc = res.account;
    const { salt, hash, encoded } = res.salted;
    if (updatedAcc.role === 'owner') {
      syncStoredOwnerCredentialFromAccount(updatedAcc);
    }

    setPasswordResetRequests((prev) => prev.filter((r) => r.phone !== normalizedPhone));

    setState((prev) => ({
      ...prev,
      accounts: ensureOwnerAccountPresent(upsertById(prev.accounts, updatedAcc, true)),
      riders: prev.riders.map((r) =>
        normalizePhoneInput(r.phone) === normalizedPhone
          ? { ...r, passwordSalt: salt, passwordHash: hash, password: encoded }
          : r
      ),
      drivers: prev.drivers.map((d) =>
        normalizePhoneInput(d.phone) === normalizedPhone
          ? { ...d, passwordSalt: salt, passwordHash: hash, password: encoded }
          : d
      ),
      staffList: prev.staffList.map((s) =>
        normalizePhoneInput(s.phone || s.staffCode) === normalizedPhone
          ? { ...s, passwordSalt: salt, passwordHash: hash, password: encoded }
          : s
      ),
    }));

    showToast('تم تحديث كلمة المرور بنجاح، يمكنك تسجيل الدخول الآن');
    return { ok: true, role: updatedAcc.role };
  };

  const handleToggleStaffActive = async (
    staffId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!canManageAdminTeam) {
      return { ok: false, error: 'غير مصرح بهذا الإجراء.' };
    }
    const target = state.staffList.find((s) => s.id === staffId);
    if (!target) return { ok: false, error: 'الموظف غير موجود.' };
    if (target.id === OWNER_ACCOUNT_ID || target.staffCode === OWNER_ACCOUNT_ID) {
      return { ok: false, error: 'لا يمكن إيقاف حساب مدير المنصة الرئيسي.' };
    }
    const updated: StaffRecord = { ...target, isActive: !target.isActive };
    const staffRes = await syncUpsertStaff(updated);
    if (!staffRes.ok) {
      showToast(`تعذر تحديث حالة الموظف: ${staffRes.error || 'خطأ غير معروف'}`);
      return { ok: false, error: staffRes.error };
    }
    const matchingAcc = state.accounts.find(
      (a) =>
        a.id === staffId ||
        (target.phone && normalizePhoneInput(a.phone) === normalizePhoneInput(target.phone))
    );
    if (matchingAcc) {
      await syncUpsertUserAccount({
        ...matchingAcc,
        status: updated.isActive ? 'approved' : 'suspended',
        updatedAt: getFormattedNow(),
      });
    }
    setState((prev) => ({
      ...prev,
      staffList: prev.staffList.map((s) => (s.id === staffId ? updated : s)),
      accounts: prev.accounts.map((a) =>
        a.id === staffId ||
        (target.phone && normalizePhoneInput(a.phone) === normalizePhoneInput(target.phone))
          ? { ...a, status: updated.isActive ? 'approved' : 'suspended' }
          : a
      ),
    }));
    showToast(updated.isActive ? `تم تفعيل حساب ${target.name}` : `تم إيقاف حساب ${target.name}`);
    return { ok: true };
  };

  const handleDeleteStaffRecord = async (
    staffId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!canManageAdminTeam) {
      return { ok: false, error: 'غير مصرح بهذا الإجراء.' };
    }
    if (staffId === OWNER_ACCOUNT_ID) {
      return { ok: false, error: 'لا يمكن حذف حساب مدير المنصة الرئيسي.' };
    }
    const targetStaff = state.staffList.find((s) => s.id === staffId);
    const targetPhone = targetStaff?.phone;
    const [delStaffRes, delAccRes] = await Promise.all([
      syncDeleteStaff(staffId, targetPhone),
      syncDeleteUserAccount(staffId, targetPhone),
    ]);
    if (!delStaffRes.ok || !delAccRes.ok) {
      const errMsg = delStaffRes.error || delAccRes.error || 'تعذر حذف الموظف من Supabase.';
      showToast(`فشل حذف الموظف: ${errMsg}`);
      return { ok: false, error: errMsg };
    }
    setState((prev) => ({
      ...prev,
      staffList: prev.staffList.filter((s) => s.id !== staffId),
      accounts: ensureOwnerAccountPresent(
        prev.accounts.filter(
          (a) =>
            a.id !== staffId &&
            (!targetPhone || normalizePhoneInput(a.phone) !== normalizePhoneInput(targetPhone))
        )
      ),
    }));
    showToast('تم حذف الموظف من القائمة وSupabase');
    return { ok: true };
  };

  const handleAdminPortalAuthenticated = (owner: {
    ownerId: string;
    ownerName: string;
    emailOrPhone: string;
    isOwner?: boolean;
    permission?: StaffPermission;
  }) => {
    const isOwner = owner.isOwner ?? true;
    const perm = isOwner ? 'full_admin' : owner.permission || 'full_admin';
    const staffRole: StaffRole = isOwner || perm === 'full_admin' ? 'admin' : 'operator';
    const ownerProfile: StaffProfile = {
      id: owner.ownerId,
      name: owner.ownerName,
      codeOrEmail: owner.emailOrPhone,
      permission: perm,
      staffRole,
      createdAt: getFormattedNow(),
      isOwner: staffRole === 'admin',
    };
    setBlockedAccount(null);
    setState((prev) => ({
      ...prev,
      authSession: {
        isAuthenticated: true,
        role: 'admin',
        accountId: owner.ownerId,
        accountStatus: 'approved',
        staff: ownerProfile,
        pendingApprovalRequestId: undefined,
      },
    }));
    navigateToPublicRootSpa();
    setIsAdminPortalRoute(false);
    setActiveRole('admin');
    showToast(`مرحباً ${owner.ownerName} — تم فتح لوحة الإدارة`);
  };

  const handleSimulateSecurityAttempt = () => {
    const gate = gateRef.current;
    if (!gate) return;
    const suspiciousIp = '102.45.88.19';
    const suspiciousDevice = 'SuspiciousBot/2.0 (Automated Admin Probe)';

    gate.submitRegistration({
      requested_role: 'admin',
      full_name: 'حساب إداري غير مصرح 1',
      phone_or_email: 'attacker@twsilh-probe.test',
      submitted_documents_or_details: {
        summary: 'محاولة وصول إداري مشبوهة #1',
        requestedPermission: 'full_admin',
      },
      device_info: suspiciousDevice,
      ip_address: suspiciousIp,
    });

    gate.submitRegistration({
      requested_role: 'admin',
      full_name: 'حساب إداري غير مصرح 2',
      phone_or_email: 'attacker@twsilh-probe.test',
      submitted_documents_or_details: {
        summary: 'محاولة وصول إداري متكررة #2',
        requestedPermission: 'full_admin',
      },
      device_info: suspiciousDevice,
      ip_address: suspiciousIp,
    });

    setState((prev) => ({
      ...prev,
      registrationRequests: gate.getAllRequests(),
      registrationAuditLog: [...gate.getAuditLog()],
    }));
    showToast('تم رصد محاولتي تسجيل إداري مشبوهتين وإطلاق تنبيه أمني P0!');
  };

  const handleSignOut = () => {
    clearAuthSessionStorage();
    setAdminPreviewMode('admin');
    setBlockedAccount(null);
    setPendingCaptainId(null);
    setState((prev) => ({
      ...prev,
      authSession: DEFAULT_AUTH_SESSION,
    }));
    setActiveRole('passenger');
    if (supabase) {
      void supabase.auth.signOut().catch(() => {});
    }
  };

  // PASSENGER ACTIONS
  const handleCreatePassengerRequest = async (payload: {
    serviceType: ServiceType;
    tripScope: TripScope;
    pickupCenterId: string;
    pickupDistrict: string;
    pickupLandmark: string;
    pickupZoneId?: string;
    pickupLat?: number;
    pickupLng?: number;
    dropoffCenterId: string;
    dropoffDistrict: string;
    dropoffLandmark: string;
    dropoffZoneId?: string;
    dropoffLat?: number;
    dropoffLng?: number;
    vehicleType: VehicleType;
    offeredFare: number;
    notes: string;
    distanceKm?: number;
    estimatedMinutes?: number;
    fairPrice?: number;
    parcelSummary?: string;
    recipientName?: string;
    recipientPhone?: string;
    codEnabled?: boolean;
    codAmount?: number;
    feePayer?: FeePayer;
    hidePhoneNumber?: boolean;
    tripPreferences?: TripPreferenceTag[];
    paymentMethod?: OrderPaymentMethod;
    cashChangePreference?: CashChangePreference;
  }) => {
    const fallbackEst = estimateKfsRoute({
      tripScope: payload.tripScope,
      pickupCenterId: payload.pickupCenterId,
      pickupDistrict: payload.pickupDistrict,
      dropoffCenterId: payload.dropoffCenterId,
      dropoffDistrict: payload.dropoffDistrict,
    });
    const est = {
      distanceKm:
        payload.distanceKm && Number.isFinite(payload.distanceKm)
          ? payload.distanceKm
          : fallbackEst.distanceKm,
      estimatedMinutes:
        payload.estimatedMinutes && Number.isFinite(payload.estimatedMinutes)
          ? payload.estimatedMinutes
          : fallbackEst.estimatedMinutes,
    };
    const fair =
      payload.fairPrice && Number.isFinite(payload.fairPrice)
        ? payload.fairPrice
        : calculateKfsFairPrice(est.distanceKm, payload.vehicleType, payload.tripScope, {
            serviceType: payload.serviceType,
            vehiclePricing: state.settings.vehiclePricing,
          });

    const sanitizedFare = Math.max(10, Math.round(Number(payload.offeredFare) || 0));
    const passengerName = state.authSession.passenger?.name || 'أنت (الراكب)';
    const passengerPhone = state.authSession.passenger?.phone;
    const hidePhoneNumber =
      payload.hidePhoneNumber ??
      state.authSession.passenger?.defaultHidePhoneNumber ??
      false;
    const isDelivery = payload.serviceType === 'delivery';
    const orderId = `${isDelivery ? 'PKG' : 'REQ'}-${Date.now().toString().slice(-5)}${Math.floor(10 + Math.random() * 89)}`;
    const otpCode = isDelivery ? String(Math.floor(1000 + Math.random() * 9000)) : undefined;
    const tripPin = String(Math.floor(1000 + Math.random() * 9000));
    const paymentMethod: OrderPaymentMethod = payload.paymentMethod ?? 'cash';
    const createdAtIso = new Date().toISOString();

    const newReq: RideRequest = {
      id: orderId,
      serviceType: payload.serviceType,
      stateVersion: 1,
      passengerName,
      passengerPhone,
      hidePhoneNumber,
      passengerRating: 4.9,
      tripScope: payload.tripScope,
      pickupCenterId: payload.pickupCenterId,
      pickupDistrict: payload.pickupDistrict,
      pickupLandmark: payload.pickupLandmark,
      pickupZoneId: payload.pickupZoneId,
      pickupLat: payload.pickupLat,
      pickupLng: payload.pickupLng,
      dropoffCenterId: payload.dropoffCenterId,
      dropoffDistrict: payload.dropoffDistrict,
      dropoffLandmark: payload.dropoffLandmark,
      dropoffZoneId: payload.dropoffZoneId,
      dropoffLat: payload.dropoffLat,
      dropoffLng: payload.dropoffLng,
      vehicleType: payload.vehicleType,
      distanceKm: est.distanceKm,
      estimatedMinutes: est.estimatedMinutes,
      fairPrice: fair,
      offeredFare: sanitizedFare,
      notes: payload.notes,
      status: 'bidding',
      createdAt: 'الآن',
      createdAtIso,
      isFromPassengerMode: true,
      chatMessages: [],
      tripPreferences: payload.tripPreferences ?? [],
      paymentMethod,
      cashChangePreference:
        paymentMethod === 'cash' ? payload.cashChangePreference : undefined,
      tripPin,
      ...(isDelivery
        ? {
            parcelSummary: payload.parcelSummary,
            recipientName: payload.recipientName,
            recipientPhone: payload.recipientPhone,
            codEnabled: payload.codEnabled,
            codAmount: payload.codAmount ?? 0,
            feePayer: payload.feePayer ?? 'sender',
            otpCode,
            failedOtpAttempts: 0,
          }
        : {}),
    };

    const syncRes = await syncUpsertRide(
      newReq,
      undefined,
      schemaHintsRef.current.ridesCamel
    );
    if (!syncRes.ok) {
      const errMsg = syncRes.error || 'تعذر حفظ الطلب في قاعدة بيانات Supabase';
      showToast(`فشل إنشاء الطلب: ${errMsg}`);
      return { ok: false, error: errMsg };
    }

    const persistedReq: RideRequest = syncRes.ride
      ? {
          ...newReq,
          id: syncRes.ride.id,
          createdAt: syncRes.ride.createdAt || newReq.createdAt,
          createdAtIso: syncRes.ride.createdAtIso || newReq.createdAtIso,
        }
      : newReq;

    persistExpiredPassengerRequest(null);
    try {
      localStorage.setItem(LAST_RIDER_ORDER_ID_KEY, persistedReq.id);
    } catch {
      // ignore storage errors
    }

    const matchRadiusKm = state.settings.captainMatchRadiusKm ?? 10;

    setState((prev) => {
      const prevReq = prev.passengerActiveRequest;
      const shouldPreservePrevInOpen =
        prevReq &&
        prevReq.id !== persistedReq.id &&
        prevReq.status !== 'completed' &&
        prevReq.status !== 'delivered' &&
        prevReq.status !== 'returned' &&
        prevReq.status !== 'cancelled' &&
        normalizePhoneInput(prevReq.passengerPhone || '') !==
          normalizePhoneInput(passengerPhone || '');
      return {
        ...prev,
        openRequests: shouldPreservePrevInOpen
          ? upsertById(prev.openRequests, prevReq, true)
          : prev.openRequests,
        passengerActiveRequest: persistedReq,
        passengerOffers: prev.passengerOffers.filter((o) => o.requestId !== persistedReq.id),
        authSession: prev.authSession.passenger
          ? {
              ...prev.authSession,
              passenger: {
                ...prev.authSession.passenger,
                defaultHidePhoneNumber: hidePhoneNumber,
              },
            }
          : prev.authSession,
      };
    });
    syncSheetOrder({ request: persistedReq });
    void dispatchGsheetWithMonitoring(
      state.settings.gsheetWebhookUrl,
      isDelivery ? 'delivery_requested' : 'ride_requested',
      {
        id: persistedReq.id,
        serviceType: persistedReq.serviceType,
        passengerName,
        passengerPhone: passengerPhone || '',
        vehicleType: persistedReq.vehicleType,
        tripScope: persistedReq.tripScope,
        pickup: `${persistedReq.pickupDistrict} (${persistedReq.pickupLandmark})`,
        dropoff: `${persistedReq.dropoffDistrict} (${persistedReq.dropoffLandmark})`,
        offeredFare: persistedReq.offeredFare,
        fairPrice: persistedReq.fairPrice,
        parcelSummary: persistedReq.parcelSummary || '',
        codAmount: persistedReq.codAmount || 0,
      }
    );

    const pickupSummary = `${getCenterById(persistedReq.pickupCenterId).name} - ${persistedReq.pickupDistrict}`;
    const dropoffSummary = `${getCenterById(persistedReq.dropoffCenterId).name} - ${persistedReq.dropoffDistrict}`;
    const riderId = passengerPhone || 'passenger';

    emitNotification(
      isDelivery ? 'delivery.searching.started' : 'ride.request.searching',
      {
        targetUserId: riderId,
        targetRole: 'sender_rider',
        serviceType: payload.serviceType,
        stateVersion: 1,
        metadata: {
          order_id: persistedReq.id,
          pickup_summary: pickupSummary,
          dropoff_summary: dropoffSummary,
          parcel_summary: persistedReq.parcelSummary,
          fare: persistedReq.offeredFare,
        },
      }
    );

    // Notify approved online captains of the matching vehicle type
    const eligibleDrivers = state.drivers.filter((d) => {
      const drvRadius = d.searchRadiusKm ?? matchRadiusKm;
      const hasExplicitGps = d.currentLat != null && d.currentLng != null;
      return (
        isCaptainApproved(d, state.accounts) &&
        d.isOnline &&
        !isDriverWalletBlocked(d.walletBalance, state.settings.minWalletLimit) &&
        d.vehicleType === persistedReq.vehicleType &&
        (evaluateCaptainProximity(d, persistedReq, drvRadius).eligible || !hasExplicitGps)
      );
    });

    if (eligibleDrivers.length === 0) {
      emitNotification('admin.zone.surge_unfulfilled', {
        targetUserId: 'admin',
        targetRole: 'admin',
        serviceType: payload.serviceType,
        stateVersion: 1,
        metadata: {
          order_id: persistedReq.id,
          zone_id: persistedReq.pickupCenterId,
          zone_name: getCenterById(persistedReq.pickupCenterId).name,
          pending_count: 1,
        },
      });
    } else {
      eligibleDrivers.forEach((drv) => {
        const drvRadius = drv.searchRadiusKm ?? matchRadiusKm;
        const prox = evaluateCaptainProximity(drv, persistedReq, drvRadius);
        alertedRealtimeRideIdsRef.current.add(persistedReq.id);
        emitNotification(
          isDelivery ? 'captain.delivery.matched' : 'captain.request.matched',
          {
            targetUserId: drv.id,
            targetRole: 'captain',
            serviceType: payload.serviceType,
            stateVersion: 1,
            dedupeKey: `match:${persistedReq.id}:${drv.id}`,
            metadata: {
              order_id: persistedReq.id,
              zone_name: getCenterById(persistedReq.pickupCenterId).name,
              pickup_summary: pickupSummary,
              dropoff_summary: dropoffSummary,
              distance_km: persistedReq.distanceKm,
              pickup_distance_km: prox.distanceKm,
              captain_zone: prox.driverZoneLabel,
              fare: persistedReq.offeredFare,
              parcel_summary: persistedReq.parcelSummary,
              cod_amount: persistedReq.codAmount ?? 0,
              service_label: isDelivery ? 'توصيل طرد' : 'مشوار',
              cod_indicator: persistedReq.codEnabled
                ? `COD ${persistedReq.codAmount ?? 0} ج.م`
                : 'كاش مباشر',
            },
          }
        );
      });
    }

    showToast(
      isDelivery
        ? 'تم إرسال طلب توصيل الطرد وحفظه بنجاح'
        : 'تم إرسال طلبك للكباتن وحفظه بنجاح'
    );
    return { ok: true };
  };

  const handleReorderExpiredRequest = async (req: RideRequest) => {
    return handleCreatePassengerRequest({
      serviceType: req.serviceType ?? 'ride',
      tripScope: req.tripScope,
      pickupCenterId: req.pickupCenterId,
      pickupDistrict: req.pickupDistrict,
      pickupLandmark: req.pickupLandmark,
      pickupZoneId: req.pickupZoneId,
      pickupLat: req.pickupLat,
      pickupLng: req.pickupLng,
      dropoffCenterId: req.dropoffCenterId,
      dropoffDistrict: req.dropoffDistrict,
      dropoffLandmark: req.dropoffLandmark,
      dropoffZoneId: req.dropoffZoneId,
      dropoffLat: req.dropoffLat,
      dropoffLng: req.dropoffLng,
      vehicleType: req.vehicleType,
      offeredFare: req.offeredFare,
      notes: req.notes || '',
      distanceKm: req.distanceKm,
      estimatedMinutes: req.estimatedMinutes,
      fairPrice: req.fairPrice,
      parcelSummary: req.parcelSummary,
      recipientName: req.recipientName,
      recipientPhone: req.recipientPhone,
      codEnabled: req.codEnabled,
      codAmount: req.codAmount,
      feePayer: req.feePayer,
      hidePhoneNumber: req.hidePhoneNumber,
      tripPreferences: req.tripPreferences,
      paymentMethod: req.paymentMethod,
      cashChangePreference: req.cashChangePreference,
    });
  };

  const handleDismissExpiredRequest = () => {
    persistExpiredPassengerRequest(null);
  };

  const getRiderActiveRequest = (src: PersistedState): RideRequest | null => {
    const rPhone = normalizePhoneInput(src.authSession.passenger?.phone || '');
    const direct = src.passengerActiveRequest;
    if (
      direct &&
      (!rPhone || !direct.passengerPhone || normalizePhoneInput(direct.passengerPhone) === rPhone)
    ) {
      return direct;
    }
    if (!rPhone) return null;
    return (
      src.openRequests.find(
        (r) => normalizePhoneInput(r.passengerPhone || '') === rPhone
      ) || null
    );
  };

  const handleUpdatePassengerFare = async (newFare: number) => {
    const sanitized = Math.max(10, Math.round(Number(newFare) || 0));
    const current = getRiderActiveRequest(state);
    if (!current || current.status !== 'bidding') return;

    const nextVer = (current.stateVersion ?? 1) + 1;
    const nextFareReq = { ...current, offeredFare: sanitized, stateVersion: nextVer };
    const syncRes = await syncUpsertRide(
      nextFareReq,
      undefined,
      schemaHintsRef.current.ridesCamel
    );
    if (!syncRes.ok) {
      showToast(`تعذر تحديث السعر في Supabase: ${syncRes.error || 'خطأ غير معروف'}`);
      return;
    }

    syncSheetOrder({ request: nextFareReq });
    emitNotification('ride.bid.counter_updated', {
      targetUserId: state.authSession.passenger?.phone || 'passenger',
      targetRole: 'sender_rider',
      serviceType: current.serviceType ?? 'ride',
      stateVersion: nextVer,
      dedupeKey: `counter:${current.id}:${sanitized}:${Date.now()}`,
      metadata: {
        order_id: current.id,
        actor_id: state.authSession.passenger?.phone || 'passenger',
        fare: sanitized,
      },
    });

    setState((prev) => {
      const prevTarget = getRiderActiveRequest(prev);
      if (!prevTarget || prevTarget.status !== 'bidding') {
        return prev;
      }
      const updatedReq: RideRequest = {
        ...prevTarget,
        offeredFare: sanitized,
        stateVersion: (prevTarget.stateVersion ?? 1) + 1,
      };
      return {
        ...prev,
        passengerActiveRequest:
          prev.passengerActiveRequest?.id === prevTarget.id
            ? updatedReq
            : prev.passengerActiveRequest,
        openRequests: prev.openRequests.map((r) =>
          r.id === prevTarget.id ? updatedReq : r
        ),
      };
    });
  };

  const handleCancelPassengerRequest = async () => {
    const current = getRiderActiveRequest(state);
    if (current) {
      manualCancelledRideIdsRef.current.add(current.id);
      const nextVer = (current.stateVersion ?? 1) + 1;
      const cancelledReq: RideRequest = { ...current, status: 'cancelled', stateVersion: nextVer };
      const cancelRes = await syncUpsertRide(
        cancelledReq,
        undefined,
        schemaHintsRef.current.ridesCamel
      );
      if (!cancelRes.ok) {
        manualCancelledRideIdsRef.current.delete(current.id);
        showToast(`تعذر إلغاء الطلب في Supabase: ${cancelRes.error || 'خطأ غير معروف'}`);
        return;
      }
      persistExpiredPassengerRequest(null);
      try {
        localStorage.removeItem(LAST_RIDER_ORDER_ID_KEY);
      } catch {
        // ignore storage errors
      }
      syncSheetOrder({ request: cancelledReq, cancelReason: 'إلغاء من الراكب' });
      emitNotification('ride.request.cancelled', {
        targetUserId: state.authSession.passenger?.phone || 'passenger',
        targetRole: 'sender_rider',
        serviceType: current.serviceType ?? 'ride',
        stateVersion: nextVer,
        metadata: {
          order_id: current.id,
          cancel_reason: 'إلغاء من الراكب',
        },
        explicitStatus: 'cancelled',
      });
      if (current.assignedDriverId) {
        emitNotification('captain.ride.cancelled', {
          targetUserId: current.assignedDriverId,
          targetRole: 'captain',
          serviceType: current.serviceType ?? 'ride',
          stateVersion: nextVer,
          metadata: {
            order_id: current.id,
            passenger_name: current.passengerName,
            fee_note:
              current.status === 'arrived' || current.status === 'arrived_pickup'
                ? 'تم إلغاء الطلب بعد وصولك للنقطة.'
                : 'لا توجد رسوم إلغاء مطبقة.',
          },
          explicitStatus: 'cancelled',
        });
      }
    }
    setState((prev) => {
      const prevTarget = getRiderActiveRequest(prev);
      const clearId = prevTarget?.id || current?.id;
      return {
        ...prev,
        passengerActiveRequest:
          clearId && prev.passengerActiveRequest?.id === clearId
            ? null
            : prev.passengerActiveRequest,
        openRequests: clearId
          ? prev.openRequests.filter((r) => r.id !== clearId)
          : prev.openRequests,
        passengerOffers: clearId
          ? prev.passengerOffers.filter((o) => o.requestId !== clearId)
          : prev.passengerOffers,
      };
    });
    showToast('تم إلغاء الطلب');
  };

  const handleSkipRating = () => {
    setState((prev) => {
      const prevTarget = getRiderActiveRequest(prev);
      const clearId = prevTarget?.id;
      return {
        ...prev,
        passengerActiveRequest:
          clearId && prev.passengerActiveRequest?.id === clearId
            ? null
            : prev.passengerActiveRequest,
        openRequests: clearId
          ? prev.openRequests.filter((r) => r.id !== clearId)
          : prev.openRequests,
        passengerOffers: clearId
          ? prev.passengerOffers.filter((o) => o.requestId !== clearId)
          : prev.passengerOffers,
      };
    });
  };

  const handleAcceptOffer = async (offer: DriverOffer) => {
    const safeProposedFare = Math.max(10, Number(offer.proposedFare) || 0);
    const currentReq = getRiderActiveRequest(state);
    const assignedDriver = state.drivers.find((d) => d.id === offer.driverId);
    const nowIso = new Date().toISOString();
    const ensuredTripPin =
      currentReq?.tripPin || String(Math.floor(1000 + Math.random() * 9000));

    if (
      !currentReq ||
      currentReq.status !== 'bidding' ||
      offer.requestId !== currentReq.id
    ) {
      return;
    }

    if (isRideSearchExpired(currentReq)) {
      showToast('انتهت مهلة البحث لهذا الطلب (10 دقائق) — يرجى إنشاء طلب جديد.');
      return;
    }

    if (assignedDriver) {
      if (!isCaptainApproved(assignedDriver, state.accounts)) {
        showToast('حساب هذا الكابتن غير مفعل حالياً — يمكنك اختيار عرض كابتن آخر.');
        return;
      }
      const drvSyncRes = await syncUpsertDriver(
        assignedDriver,
        schemaHintsRef.current.driversCamel
      );
      if (!drvSyncRes.ok) {
        showToast(`تعذر التحقق من بيانات الكابتن في Supabase: ${drvSyncRes.error || 'خطأ'}`);
        return;
      }
    }

    const nextVer = (currentReq.stateVersion ?? 1) + 1;
    const isDelivery = currentReq.serviceType === 'delivery';
    const updatedOffersForRide: DriverOffer[] = state.passengerOffers
      .filter((o) => o.requestId === currentReq.id)
      .map((o) => ({
        ...o,
        status: o.id === offer.id ? 'accepted' : 'rejected',
      }));
    const updatedReq: RideRequest = {
      ...currentReq,
      stateVersion: nextVer,
      status: 'driver_assigned',
      assignedDriverId: offer.driverId,
      assignedOffer: { ...offer, status: 'accepted', proposedFare: safeProposedFare },
      finalFare: safeProposedFare,
      tripPin: ensuredTripPin,
      assignedAt: nowIso,
      assignedCaptainLat: assignedDriver?.currentLat,
      assignedCaptainLng: assignedDriver?.currentLng,
      captainEnRouteConfirmed: false,
      noMovementWarned: false,
      noMovementWarningAt: undefined,
      autoReopenedReason: undefined,
    };

    const [rideSyncRes, offerSyncRes] = await Promise.all([
      syncClaimRideAtomically(updatedReq, schemaHintsRef.current.ridesCamel),
      syncUpsertOffers(
        updatedOffersForRide,
        schemaHintsRef.current.offersCamel,
        currentReq.vehicleType
      ),
    ]);
    if (!rideSyncRes.ok) {
      showToast(
        rideSyncRes.alreadyClaimed
          ? 'تم قبول هذا الطلب بالفعل أو لم يعد متاحاً.'
          : `تعذر تأكيد قبول العرض في Supabase: ${rideSyncRes.error || 'خطأ غير معروف'}`
      );
      if (rideSyncRes.alreadyClaimed) void hydrateFromSupabase(false);
      return;
    }
    if (!offerSyncRes.ok) {
      showToast(`تم تعيين الكابتن ولكن تعذر تحديث حالة العرض: ${offerSyncRes.error || 'خطأ'}`);
    }

    syncSheetOrder({ request: updatedReq, captain: assignedDriver });
    syncSheetBid({
      offer: { ...offer, status: 'accepted', proposedFare: safeProposedFare },
      captainPhone: assignedDriver?.phone,
      statusOverride: 'مقبول',
    });

    emitNotification(
      isDelivery ? 'delivery.courier.assigned' : 'ride.captain.assigned',
      {
        targetUserId: state.authSession.passenger?.phone || 'passenger',
        targetRole: 'sender_rider',
        serviceType: currentReq.serviceType ?? 'ride',
        stateVersion: nextVer,
        metadata: {
          order_id: currentReq.id,
          captain_name: offer.driverName,
          vehicle_model: offer.carModel,
          plate_number: offer.plateNumber,
          parcel_summary: currentReq.parcelSummary,
          fare: safeProposedFare,
        },
        explicitStatus: 'driver_assigned',
      }
    );

    emitNotification('captain.bid.accepted', {
      targetUserId: offer.driverId,
      targetRole: 'captain',
      serviceType: currentReq.serviceType ?? 'ride',
      stateVersion: nextVer,
      metadata: {
        order_id: currentReq.id,
        passenger_name: currentReq.passengerName,
        fare: safeProposedFare,
      },
      explicitStatus: 'driver_assigned',
    });

    // P3 bid lost notice to other live bidding drivers on this ride
    state.passengerOffers
      .filter(
        (o) =>
          o.requestId === currentReq.id &&
          o.id !== offer.id &&
          o.source === 'live_driver'
      )
      .forEach((other) => {
        emitNotification('captain.bid.lost', {
          targetUserId: other.driverId,
          targetRole: 'captain',
          serviceType: currentReq.serviceType ?? 'ride',
          stateVersion: nextVer,
          dedupeKey: `bid_lost:${currentReq.id}:${other.driverId}`,
          metadata: { order_id: currentReq.id },
        });
      });

    setState((prev) => {
      const prevReq = getRiderActiveRequest(prev);
      if (
        !prevReq ||
        prevReq.status !== 'bidding' ||
        offer.requestId !== prevReq.id
      ) {
        return prev;
      }
      const nextOffers: DriverOffer[] = prev.passengerOffers.map((o) =>
        o.requestId === prevReq.id
          ? { ...o, status: o.id === offer.id ? 'accepted' : 'rejected' }
          : o
      );
      return {
        ...prev,
        passengerActiveRequest:
          prev.passengerActiveRequest?.id === prevReq.id
            ? updatedReq
            : prev.passengerActiveRequest,
        openRequests: prev.openRequests.map((r) =>
          r.id === prevReq.id ? updatedReq : r
        ),
        passengerOffers: nextOffers,
      };
    });
    showToast(`تم قبول عرض كابتن ${offer.driverName} — الكابتن في الطريق إليك`);
  };

  const handleDeclineOffer = async (offerId: string) => {
    const target = state.passengerOffers.find((o) => o.id === offerId);
    if (target) {
      const parentRide =
        state.passengerActiveRequest?.id === target.requestId
          ? state.passengerActiveRequest
          : state.openRequests.find((r) => r.id === target.requestId);
      const res = await syncUpsertOffers(
        [{ ...target, status: 'rejected' }],
        schemaHintsRef.current.offersCamel,
        parentRide?.vehicleType || 'toktok'
      );
      if (!res.ok) {
        showToast(`تعذر رفض العرض في Supabase: ${res.error || 'خطأ'}`);
        return;
      }
      syncSheetBid({
        offer: { ...target, status: 'rejected' },
        captainPhone: state.drivers.find((d) => d.id === target.driverId)?.phone,
        statusOverride: 'مرفوض',
      });
    }
    setState((prev) => ({
      ...prev,
      passengerOffers: prev.passengerOffers.map((o) =>
        o.id === offerId ? { ...o, status: 'rejected' } : o
      ),
    }));
  };

  // COMPLETE TRIP OR DELIVERY & AUTOMATIC COMMISSION + COD SETTLEMENT ENGINE
  const finalizeTripAndDeductCommission = (
    prev: PersistedState,
    tripToFinish: RideRequest,
    terminalStatus: 'completed' | 'delivered' | 'returned' = 'completed'
  ): {
    nextState: PersistedState;
    receipt: TripReceipt | null;
    finishedTrip?: RideRequest;
    completedTripRecord?: CompletedTrip;
    updatedDriverRecord?: Driver;
    newTxRecord?: WalletTransaction;
  } => {
    // Hard guard against double-completion / double-deduction
    if (
      tripToFinish.status === 'completed' ||
      tripToFinish.status === 'delivered' ||
      tripToFinish.status === 'returned' ||
      tripToFinish.status === 'cancelled'
    ) {
      return { nextState: prev, receipt: null };
    }

    const isDelivery = tripToFinish.serviceType === 'delivery';
    const rawFare =
      terminalStatus === 'returned'
        ? tripToFinish.returnFee ?? 10
        : tripToFinish.finalFare ??
          tripToFinish.assignedOffer?.proposedFare ??
          tripToFinish.offeredFare;
    const finalFare = Math.max(0, Math.round((Number(rawFare) || 0) * 100) / 100);
    const codCollected =
      isDelivery &&
      terminalStatus === 'delivered' &&
      tripToFinish.codEnabled &&
      (tripToFinish.codAmount ?? 0) > 0
        ? Math.round((Number(tripToFinish.codAmount) || 0) * 100) / 100
        : 0;

    const assignedDriverId =
      tripToFinish.assignedDriverId || tripToFinish.assignedOffer?.driverId;
    const realDriver = prev.drivers.find((d) => d.id === assignedDriverId);

    const { revenueModel } = prev.settings;
    const safeRate = Math.max(0, Number(prev.settings.commissionRate) || 0);
    const commissionAmount =
      revenueModel === 'percentage'
        ? Math.round(((finalFare * safeRate) / 100) * 100) / 100
        : 0;
    const driverNetProfit = Math.round((finalFare - commissionAmount) * 100) / 100;

    const pickupC = getCenterById(tripToFinish.pickupCenterId);
    const dropoffC = getCenterById(tripToFinish.dropoffCenterId);
    const tripCode = `${isDelivery ? 'DL' : 'TR'}-${Math.floor(2042 + prev.completedTrips.length)}`;
    const nowStr = getFormattedNow();

    const newCompletedTrip: CompletedTrip = {
      id: tripCode,
      serviceType: tripToFinish.serviceType ?? 'ride',
      dateTime: nowStr,
      tripScope: tripToFinish.tripScope,
      pickupLabel: `${pickupC.name} · ${tripToFinish.pickupDistrict}`,
      pickupLandmark: tripToFinish.pickupLandmark,
      dropoffLabel: `${dropoffC.name} · ${tripToFinish.dropoffDistrict}`,
      dropoffLandmark: tripToFinish.dropoffLandmark,
      distanceKm: tripToFinish.distanceKm,
      vehicleType: tripToFinish.vehicleType,
      passengerName: tripToFinish.passengerName,
      driverId: realDriver ? realDriver.id : assignedDriverId || '',
      driverName: realDriver
        ? realDriver.name
        : tripToFinish.assignedOffer?.driverName || 'كابتن',
      driverAvatarUrl: realDriver?.avatarUrl || tripToFinish.assignedOffer?.avatarUrl,
      finalFare,
      codAmount: codCollected > 0 ? codCollected : undefined,
      parcelSummary: tripToFinish.parcelSummary,
      recipientName: tripToFinish.recipientName,
      deliveryOutcome: isDelivery
        ? terminalStatus === 'returned'
          ? 'returned'
          : 'delivered'
        : undefined,
      revenueModel,
      commissionRate: revenueModel === 'percentage' ? safeRate : 0,
      platformProfit: commissionAmount,
      driverNetProfit,
      paymentMethod:
        tripToFinish.paymentMethod === 'instapay_vodafone'
          ? 'إنستاباي / فودافون كاش'
          : 'كاش',
    };

    let updatedDrivers = prev.drivers;
    let updatedTransactions = prev.transactions;
    let receipt: TripReceipt | null = null;
    let updatedDriverRecord: Driver | undefined;
    let newTxRecord: WalletTransaction | undefined;

    if (realDriver) {
      const prevBal = Number(realDriver.walletBalance) || 0;
      const newBal = Math.round((prevBal - commissionAmount) * 100) / 100;
      const prevCod = Number(realDriver.codCashHeld) || 0;
      const nextCod = Math.round((prevCod + codCollected) * 100) / 100;

      updatedDriverRecord = {
        ...realDriver,
        walletBalance: newBal,
        codCashHeld: nextCod,
        completedTrips: realDriver.completedTrips + 1,
      };

      updatedDrivers = prev.drivers.map((d) =>
        d.id === realDriver.id ? updatedDriverRecord! : d
      );

      if (commissionAmount > 0) {
        newTxRecord = {
          id: createTxId(),
          dateTime: nowStr,
          driverId: realDriver.id,
          driverName: realDriver.name,
          type: 'commission_deduction',
          label: isDelivery
            ? `خصم عمولة توصيل طرد #${tripCode}`
            : `خصم عمولة مشوار #${tripCode}`,
          amount: -commissionAmount,
          balanceAfter: newBal,
          methodOrRef: tripCode,
          note: `عمولة ${safeRate}% من أجرة ${finalFare} ج.م`,
        };
        updatedTransactions = [newTxRecord, ...prev.transactions];
      }

      receipt = {
        orderId: tripToFinish.id,
        tripId: tripCode,
        serviceType: tripToFinish.serviceType ?? 'ride',
        driverName: realDriver.name,
        driverAvatarUrl: realDriver.avatarUrl,
        passengerName: tripToFinish.passengerName,
        passengerPhone: tripToFinish.passengerPhone,
        ratingSubmittedByCaptain: false,
        codCollected: codCollected > 0 ? codCollected : undefined,
        totalCashCollected: finalFare,
        commissionDeducted: commissionAmount,
        commissionRate: revenueModel === 'percentage' ? safeRate : 0,
        revenueModel,
        driverNetProfit,
        previousBalance: prevBal,
        newWalletBalance: newBal,
        pickupLabel: `${pickupC.name} (${tripToFinish.pickupDistrict})`,
        dropoffLabel: `${dropoffC.name} (${tripToFinish.dropoffDistrict})`,
      };
    }

    const finishedTrip: RideRequest = {
      ...tripToFinish,
      stateVersion: (tripToFinish.stateVersion ?? 1) + 1,
      status: terminalStatus,
      finalFare,
    };

    const isPassengerActive = prev.passengerActiveRequest?.id === tripToFinish.id;

    return {
      nextState: {
        ...prev,
        drivers: updatedDrivers,
        completedTrips: [newCompletedTrip, ...prev.completedTrips],
        transactions: updatedTransactions,
        passengerActiveRequest: isPassengerActive
          ? finishedTrip
          : prev.passengerActiveRequest,
        openRequests: prev.openRequests.map((r) =>
          r.id === tripToFinish.id ? finishedTrip : r
        ),
      },
      receipt,
      finishedTrip,
      completedTripRecord: newCompletedTrip,
      updatedDriverRecord,
      newTxRecord,
    };
  };

  const handleUpdateTripStatus = async (requestId: string, nextStatus: TripStatus): Promise<void> => {
    const target =
      state.passengerActiveRequest?.id === requestId
        ? state.passengerActiveRequest
        : state.openRequests.find((r) => r.id === requestId);

    if (
      !target ||
      target.status === 'completed' ||
      target.status === 'delivered' ||
      target.status === 'returned' ||
      target.status === 'cancelled'
    ) {
      return;
    }

    const isDelivery = target.serviceType === 'delivery';
    const nextVer = (target.stateVersion ?? 1) + 1;
    const riderId = target.passengerPhone || 'passenger';
    const captainName = target.assignedOffer?.driverName || 'الكابتن';
    const pickupSummary = `${getCenterById(target.pickupCenterId).name} - ${target.pickupDistrict}`;
    const dropoffSummary = `${getCenterById(target.dropoffCenterId).name} - ${target.dropoffDistrict}`;

    if (
      nextStatus === 'completed' ||
      nextStatus === 'delivered' ||
      nextStatus === 'returned'
    ) {
      if (completingIdsRef.current.has(requestId)) {
        return;
      }
      completingIdsRef.current.add(requestId);
      try {
        const {
          nextState,
          receipt,
          finishedTrip,
          completedTripRecord,
          updatedDriverRecord,
          newTxRecord,
        } = finalizeTripAndDeductCommission(state, target, nextStatus);

        if (updatedDriverRecord) {
          const drvRes = await syncUpsertDriver(
            updatedDriverRecord,
            schemaHintsRef.current.driversCamel
          );
          if (!drvRes.ok) {
            showToast(
              `تعذر تحديث رصيد وبيانات الكابتن في Supabase: ${drvRes.error || 'خطأ غير معروف'}`
            );
            return;
          }
        }

        if (finishedTrip) {
          const rideRes = await syncUpsertRide(
            finishedTrip,
            completedTripRecord,
            schemaHintsRef.current.ridesCamel
          );
          if (!rideRes.ok) {
            showToast(
              `تعذر حفظ إنهاء الرحلة في Supabase: ${rideRes.error || 'خطأ غير معروف'}`
            );
            return;
          }
        }

        if (newTxRecord) {
          const txRes = await syncUpsertTransaction(
            newTxRecord,
            schemaHintsRef.current.txCamel
          );
          if (!txRes.ok) {
            showToast(
              `تم إنهاء الرحلة ولكن تعذر تسجيل قيد العمولة في Supabase: ${txRes.error || 'خطأ'}`
            );
          }
        }

        setState(nextState);
        if (receipt) {
          setLastReceipt(receipt);
        }
        if (finishedTrip) {
          syncSheetOrder({
            request: finishedTrip,
            captain:
              updatedDriverRecord ||
              state.drivers.find((d) => d.id === finishedTrip.assignedDriverId),
            completedAt: new Date().toISOString(),
          });
        }
        if (updatedDriverRecord) {
          syncSheetDriverRecord(updatedDriverRecord);
          if (
            isDriverWalletBlocked(
              updatedDriverRecord.walletBalance,
              state.settings.minWalletLimit
            )
          ) {
            emitNotification('captain.wallet.low_blocked', {
              targetUserId: updatedDriverRecord.id,
              targetRole: 'captain',
              serviceType: target.serviceType ?? 'ride',
              stateVersion: nextVer,
              metadata: {
                balance_after: updatedDriverRecord.walletBalance,
                min_limit: state.settings.minWalletLimit,
              },
            });
          }
          const codLimit = updatedDriverRecord.codCashLimit ?? 2000;
          const codHeld = updatedDriverRecord.codCashHeld ?? 0;
          if (codHeld >= codLimit * 0.85 && codHeld > 0) {
            emitNotification('captain.delivery.cod_limit_warning', {
              targetUserId: updatedDriverRecord.id,
              targetRole: 'captain',
              serviceType: 'delivery',
              stateVersion: nextVer,
              metadata: {
                cod_held: codHeld,
                cod_limit: codLimit,
              },
            });
            emitNotification('admin.delivery.cod_dispute_or_limit', {
              targetUserId: 'admin',
              targetRole: 'admin',
              serviceType: 'delivery',
              stateVersion: nextVer,
              metadata: {
                order_id: target.id,
                captain_name: updatedDriverRecord.name,
                issue_detail: `عهدة الكاش (${codHeld} ج.م) تجاوزت 85% من سقف الكابتن`,
                cod_amount: codHeld,
              },
            });
          }
        }
        if (newTxRecord) {
          syncSheetAuditOrFinance({
            eventId: newTxRecord.id,
            eventType: isDelivery ? 'عمولة توصيل طرد' : 'عمولة رحلة مكتملة',
            actor: newTxRecord.driverName,
            details: newTxRecord.note || newTxRecord.label,
            amountEgp: Math.abs(newTxRecord.amount),
          });
        }
        if (completedTripRecord) {
          syncSheetAuditOrFinance({
            eventId: completedTripRecord.id,
            eventType: isDelivery ? 'اكتمال توصيل طرد' : 'اكتمال رحلة',
            actor: completedTripRecord.driverName,
            details: `${completedTripRecord.pickupLabel} -> ${completedTripRecord.dropoffLabel} (${completedTripRecord.passengerName})`,
            amountEgp: completedTripRecord.finalFare,
          });
          void dispatchGsheetWithMonitoring(
            state.settings.gsheetWebhookUrl,
            nextStatus === 'returned'
              ? 'delivery_failed_returned'
              : isDelivery
              ? 'delivery_completed'
              : 'ride_completed',
            {
              id: completedTripRecord.id,
              serviceType: completedTripRecord.serviceType,
              passengerName: completedTripRecord.passengerName,
              driverName: completedTripRecord.driverName,
              vehicleType: completedTripRecord.vehicleType,
              finalFare: completedTripRecord.finalFare,
              codAmount: completedTripRecord.codAmount || 0,
              platformProfit: completedTripRecord.platformProfit,
              pickup: completedTripRecord.pickupLabel,
              dropoff: completedTripRecord.dropoffLabel,
            }
          );

          emitNotification(
            isDelivery ? 'delivery.delivered_cod' : 'ride.trip.completed',
            {
              targetUserId: riderId,
              targetRole: 'sender_rider',
              serviceType: target.serviceType ?? 'ride',
              stateVersion: nextVer,
              metadata: {
                order_id: target.id,
                captain_name: captainName,
                parcel_summary: target.parcelSummary,
                recipient_name: target.recipientName,
                cod_amount: target.codEnabled ? target.codAmount ?? 0 : 0,
                delivery_fee: completedTripRecord.finalFare,
                fee_payer: target.feePayer === 'recipient' ? 'المستلم' : 'المرسل',
                fare: completedTripRecord.finalFare,
              },
              explicitStatus: nextStatus,
            }
          );

          if (target.assignedDriverId) {
            if (isDelivery) {
              if (nextStatus === 'returned') {
                emitNotification('captain.delivery.return_initiated', {
                  targetUserId: target.assignedDriverId,
                  targetRole: 'captain',
                  serviceType: 'delivery',
                  stateVersion: nextVer,
                  metadata: {
                    order_id: target.id,
                    pickup_area: pickupSummary,
                    return_fee: target.returnFee ?? completedTripRecord.finalFare,
                  },
                  explicitStatus: 'returned',
                });
              } else {
                const codLimit = updatedDriverRecord?.codCashLimit ?? 2000;
                const codHeld = updatedDriverRecord?.codCashHeld ?? 0;
                emitNotification('captain.delivery.cod_settlement', {
                  targetUserId: target.assignedDriverId,
                  targetRole: 'captain',
                  serviceType: 'delivery',
                  stateVersion: nextVer,
                  metadata: {
                    order_id: target.id,
                    cod_amount: completedTripRecord.codAmount ?? 0,
                    net_change: completedTripRecord.driverNetProfit,
                    remaining_cod_limit: Math.max(0, codLimit - codHeld),
                  },
                  explicitStatus: 'delivered',
                });
              }
            } else {
              emitNotification('captain.trip.completed', {
                targetUserId: target.assignedDriverId,
                targetRole: 'captain',
                serviceType: 'ride',
                stateVersion: nextVer,
                metadata: {
                  order_id: target.id,
                  fare: completedTripRecord.finalFare,
                  driver_net: completedTripRecord.driverNetProfit,
                },
                explicitStatus: 'completed',
              });
            }
          }
        }
        showToast(
          nextStatus === 'returned'
            ? 'تم إغلاق المرتجع وتحصيل رسوم الإرجاع'
            : state.settings.revenueModel === 'percentage'
            ? 'تم إنهاء الطلب وخصم العمولة من المحفظة تلقائياً'
            : 'تم إنهاء الطلب وتسجيله (نظام الاشتراك الثابت — 0 ج.م عمولة)'
        );
      } finally {
        setTimeout(() => {
          completingIdsRef.current.delete(requestId);
        }, 1000);
      }
      return;
    }

    const updatedRide: RideRequest = {
      ...target,
      status: nextStatus,
      stateVersion: nextVer,
    };
    const rideUpdateRes = await syncUpsertRide(
      updatedRide,
      undefined,
      schemaHintsRef.current.ridesCamel
    );
    if (!rideUpdateRes.ok) {
      showToast(
        `تعذر تحديث حالة الطلب في Supabase: ${rideUpdateRes.error || 'خطأ غير معروف'}`
      );
      return;
    }
    syncSheetOrder({
      request: updatedRide,
      captain: state.drivers.find((d) => d.id === updatedRide.assignedDriverId),
    });

    setState((prev) => {
      const prevTarget =
        prev.passengerActiveRequest?.id === requestId
          ? prev.passengerActiveRequest
          : prev.openRequests.find((r) => r.id === requestId);
      if (!prevTarget) return prev;

      const updated: RideRequest = {
        ...prevTarget,
        status: nextStatus,
        stateVersion: (prevTarget.stateVersion ?? 1) + 1,
      };
      return {
        ...prev,
        passengerActiveRequest:
          prev.passengerActiveRequest?.id === requestId
            ? updated
            : prev.passengerActiveRequest,
        openRequests: prev.openRequests.map((r) => (r.id === requestId ? updated : r)),
      };
    });

    if (nextStatus === 'arrived') {
      emitNotification('ride.captain.arrived', {
        targetUserId: riderId,
        targetRole: 'sender_rider',
        serviceType: 'ride',
        stateVersion: nextVer,
        metadata: {
          order_id: target.id,
          captain_name: captainName,
          plate_number: target.assignedOffer?.plateNumber,
          pickup_summary: pickupSummary,
        },
        explicitStatus: 'arrived',
      });
      showToast('تم تحديث الحالة: الكابتن وصل نقطة الانطلاق');
    } else if (nextStatus === 'in_progress') {
      emitNotification('ride.trip.started', {
        targetUserId: riderId,
        targetRole: 'sender_rider',
        serviceType: 'ride',
        stateVersion: nextVer,
        metadata: {
          order_id: target.id,
          dropoff_summary: dropoffSummary,
        },
        explicitStatus: 'in_progress',
      });
      showToast('تم بدء المشوار');
    } else if (nextStatus === 'arrived_pickup') {
      emitNotification('delivery.arrived_pickup', {
        targetUserId: riderId,
        targetRole: 'sender_rider',
        serviceType: 'delivery',
        stateVersion: nextVer,
        metadata: {
          order_id: target.id,
          captain_name: captainName,
          pickup_summary: pickupSummary,
        },
        explicitStatus: 'arrived_pickup',
      });
      showToast('وصل المندوب لنقطة استلام الطرد');
    } else if (nextStatus === 'picked_up') {
      emitNotification('delivery.picked_up', {
        targetUserId: riderId,
        targetRole: 'sender_rider',
        serviceType: 'delivery',
        stateVersion: nextVer,
        metadata: {
          order_id: target.id,
          captain_name: captainName,
          parcel_summary: target.parcelSummary,
          dropoff_summary: dropoffSummary,
        },
        explicitStatus: 'picked_up',
      });
      showToast('تم استلام الطرد في عهدة الكابتن');
    } else if (nextStatus === 'in_transit') {
      emitNotification('delivery.in_transit', {
        targetUserId: riderId,
        targetRole: 'sender_rider',
        serviceType: 'delivery',
        stateVersion: nextVer,
        metadata: {
          order_id: target.id,
          captain_name: captainName,
          dropoff_summary: dropoffSummary,
          distance_km: target.distanceKm,
        },
        explicitStatus: 'in_transit',
      });
      showToast('الطرد في الطريق للمستلم الآن');
    } else if (nextStatus === 'arrived_dropoff') {
      emitNotification('delivery.otp_required', {
        targetUserId: target.recipientPhone || riderId,
        targetRole: 'recipient',
        serviceType: 'delivery',
        stateVersion: nextVer,
        metadata: {
          order_id: target.id,
          captain_name: captainName,
          dropoff_area: dropoffSummary,
          otp_code: target.otpCode || '4829',
          cod_amount: target.codEnabled ? target.codAmount ?? 0 : 0,
        },
        explicitStatus: 'arrived_dropoff',
      });
      showToast('وصل الكابتن للمستلم — مطلوب إدخال كود التسليم (OTP)');
    }
  };

  const handleVerifyDeliveryOtpAndComplete = (
    requestId: string,
    enteredOtp: string
  ): { ok: boolean; error?: string } => {
    const target =
      state.passengerActiveRequest?.id === requestId
        ? state.passengerActiveRequest
        : state.openRequests.find((r) => r.id === requestId);
    if (!target) return { ok: false, error: 'الطلب غير موجود' };

    const expected = (target.otpCode || '4829').trim();
    if (enteredOtp.trim() !== expected) {
      const attempts = (target.failedOtpAttempts ?? 0) + 1;
      const updated: RideRequest = { ...target, failedOtpAttempts: attempts };
      setState((prev) => ({
        ...prev,
        passengerActiveRequest:
          prev.passengerActiveRequest?.id === requestId
            ? updated
            : prev.passengerActiveRequest,
        openRequests: prev.openRequests.map((r) => (r.id === requestId ? updated : r)),
      }));
      if (attempts >= 3) {
        emitNotification('admin.delivery.cod_dispute_or_limit', {
          targetUserId: 'admin',
          targetRole: 'admin',
          serviceType: 'delivery',
          stateVersion: target.stateVersion ?? 1,
          metadata: {
            order_id: target.id,
            captain_name: target.assignedOffer?.driverName || 'الكابتن',
            issue_detail: `إدخال كود تسليم OTP خاطئ ${attempts} مرات متتالية`,
            cod_amount: target.codAmount ?? 0,
          },
        });
      }
      return {
        ok: false,
        error: `كود التسليم غير صحيح (محاولة ${attempts}${attempts >= 3 ? ' — تم تنبيه الإدارة' : ''})`,
      };
    }

    void handleUpdateTripStatus(requestId, 'delivered');
    return { ok: true };
  };

  const handleFailDeliveryAndReturn = async (
    requestId: string,
    reason: string,
    returnFee: number
  ): Promise<void> => {
    const target =
      state.passengerActiveRequest?.id === requestId
        ? state.passengerActiveRequest
        : state.openRequests.find((r) => r.id === requestId);
    if (!target) return;

    const nextVer = (target.stateVersion ?? 1) + 1;
    const updated: RideRequest = {
      ...target,
      status: 'failed_delivery',
      stateVersion: nextVer,
      failReason: reason,
      returnFee,
    };

    const rideRes = await syncUpsertRide(
      updated,
      undefined,
      schemaHintsRef.current.ridesCamel
    );
    if (!rideRes.ok) {
      showToast(
        `تعذر تسجيل حالة تعذر التسليم في Supabase: ${rideRes.error || 'خطأ غير معروف'}`
      );
      return;
    }

    setState((prev) => ({
      ...prev,
      passengerActiveRequest:
        prev.passengerActiveRequest?.id === requestId
          ? updated
          : prev.passengerActiveRequest,
      openRequests: prev.openRequests.map((r) => (r.id === requestId ? updated : r)),
    }));
    syncSheetOrder({
      request: updated,
      captain: state.drivers.find((d) => d.id === updated.assignedDriverId),
      cancelReason: reason,
    });

    emitNotification('delivery.failed_or_returning', {
      targetUserId: target.passengerPhone || 'passenger',
      targetRole: 'sender_rider',
      serviceType: 'delivery',
      stateVersion: nextVer,
      metadata: {
        order_id: target.id,
        fail_reason: reason,
        return_fee: returnFee,
      },
      explicitStatus: 'failed_delivery',
    });
    showToast('تم تسجيل تعذر التسليم وبدء إرجاع الطرد للمرسل');
  };

  const handleTriggerSOS = (request: RideRequest) => {
    const pickupSummary = `${getCenterById(request.pickupCenterId).name} - ${request.pickupDistrict}`;
    const dropoffSummary = `${getCenterById(request.dropoffCenterId).name} - ${request.dropoffDistrict}`;
    const incidentId = `SOS-${Date.now().toString().slice(-5)}`;

    emitNotification('admin.sos.triggered', {
      targetUserId: 'admin',
      targetRole: 'admin',
      serviceType: request.serviceType ?? 'ride',
      stateVersion: (request.stateVersion ?? 1) + 10,
      dedupeKey: `sos:${request.id}:${Date.now()}`,
      metadata: {
        incident_id: incidentId,
        order_id: request.id,
        passenger_name: request.passengerName,
        captain_name: request.assignedOffer?.driverName || 'غير معيّن',
        plate_number: request.assignedOffer?.plateNumber || '—',
        pickup_summary: pickupSummary,
        dropoff_summary: dropoffSummary,
      },
    });
    void dispatchGsheetWithMonitoring(state.settings.gsheetWebhookUrl, 'sos_emergency', {
      id: request.id,
      incidentId,
      passengerName: request.passengerName,
      captainName: request.assignedOffer?.driverName || '',
      plateNumber: request.assignedOffer?.plateNumber || '',
      pickup: pickupSummary,
      dropoff: dropoffSummary,
    });
    syncSheetAuditOrFinance({
      eventId: incidentId,
      eventType: 'طوارئ SOS عاجلة',
      actor: request.passengerName,
      details: `طلب #${request.id} · كابتن ${request.assignedOffer?.driverName || 'غير معيّن'} · ${pickupSummary} -> ${dropoffSummary}`,
    });
    showToast('تم إطلاق تنبيه الطوارئ العاجل P0 لإدارة TAWSELA!');
  };

  const handleUpdateDefaultPhonePrivacy = (hidePhone: boolean) => {
    setState((prev) => ({
      ...prev,
      authSession: prev.authSession.passenger
        ? {
            ...prev.authSession,
            passenger: {
              ...prev.authSession.passenger,
              defaultHidePhoneNumber: hidePhone,
            },
          }
        : prev.authSession,
    }));
  };

  const handleToggleRidePhonePrivacy = (requestId: string) => {
    const currentTarget =
      state.passengerActiveRequest?.id === requestId
        ? state.passengerActiveRequest
        : state.openRequests.find((r) => r.id === requestId);
    if (!currentTarget) return;

    const nextHide = !(currentTarget.hidePhoneNumber ?? false);
    const updated: RideRequest = {
      ...currentTarget,
      hidePhoneNumber: nextHide,
      stateVersion: (currentTarget.stateVersion ?? 1) + 1,
    };

    void syncUpsertRide(updated, undefined, schemaHintsRef.current.ridesCamel);
    syncSheetOrder({
      request: updated,
      captain: state.drivers.find((d) => d.id === updated.assignedDriverId),
    });
    setState((prev) => ({
      ...prev,
      passengerActiveRequest:
        prev.passengerActiveRequest?.id === requestId
          ? updated
          : prev.passengerActiveRequest,
      openRequests: prev.openRequests.map((r) => (r.id === requestId ? updated : r)),
      authSession: prev.authSession.passenger
        ? {
            ...prev.authSession,
            passenger: {
              ...prev.authSession.passenger,
              defaultHidePhoneNumber: nextHide,
            },
          }
        : prev.authSession,
    }));

    showToast(
      nextHide
        ? 'تم إخفاء رقمك عن الكابتن — التواصل عبر الشات فقط'
        : 'تم إظهار رقمك للكابتن للاتصال المباشر'
    );
  };

  const handleMarkTripChatRead = useCallback(
    (requestId: string, readerRole: 'rider' | 'captain') => {
      if (!requestId) return;
      const senderToMark = readerRole === 'rider' ? 'captain' : 'rider';
      const currentList = orderMessagesByOrderIdRef.current[requestId] || [];
      const unreadIds = currentList
        .filter(
          (m) =>
            (m.orderId === requestId || m.rideId === requestId) &&
            m.senderRole === senderToMark &&
            !m.isRead
        )
        .map((m) => m.id);

      setOrderMessagesByOrderId((prev) => {
        const list = prev[requestId];
        if (!list || !list.some((m) => m.senderRole === senderToMark && !m.isRead)) {
          return prev;
        }
        return {
          ...prev,
          [requestId]: list.map((m) =>
            m.senderRole === senderToMark ? { ...m, isRead: true } : m
          ),
        };
      });

      if (unreadIds.length > 0) {
        void syncMarkOrderMessagesRead(
          requestId,
          readerRole,
          schemaHintsRef.current.orderMessagesCamel,
          unreadIds
        );
      }
    },
    []
  );

  const handleSendChat = (
    requestId: string,
    text: string,
    sender: 'passenger' | 'driver',
    quickTag?: string
  ) => {
    const trimmed = text.trim();
    if (!trimmed || !requestId) return;

    const currentTarget =
      state.passengerActiveRequest?.id === requestId
        ? state.passengerActiveRequest
        : state.openRequests.find((r) => r.id === requestId);

    const senderRole: 'rider' | 'captain' =
      sender === 'passenger' ? 'rider' : 'captain';
    const receiverRole: 'rider' | 'captain' =
      senderRole === 'rider' ? 'captain' : 'rider';
    const senderName =
      sender === 'passenger'
        ? currentTarget?.passengerName || state.authSession.passenger?.name || 'الراكب'
        : currentTarget?.assignedOffer?.driverName || selectedDriver?.name || 'الكابتن';
    const riderPhoneNorm = normalizePhoneInput(
      currentTarget?.passengerPhone || state.authSession.passenger?.phone || ''
    );
    const captainId =
      currentTarget?.assignedDriverId ||
      currentTarget?.assignedOffer?.driverId ||
      state.selectedDriverId ||
      '';
    const senderId =
      sender === 'passenger' ? riderPhoneNorm || 'passenger' : captainId || 'captain';
    const receiverId =
      senderRole === 'rider' ? captainId : riderPhoneNorm || 'passenger';
    const msgId = `MSG-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nowIso = new Date().toISOString();

    alertedChatMessageIdsRef.current.add(msgId);

    const orderMsg: OrderMessage = {
      id: msgId,
      orderId: requestId,
      rideId: requestId,
      senderId,
      senderRole,
      senderName,
      receiverId: receiverId || undefined,
      receiverRole,
      messageText: trimmed,
      quickTag,
      createdAt: nowIso,
      isRead: false,
    };

    setOrderMessagesByOrderId((prev) => {
      const existing = prev[requestId] || [];
      if (existing.some((m) => m.id === msgId)) return prev;
      return {
        ...prev,
        [requestId]: [...existing, orderMsg],
      };
    });
    void syncInsertOrderMessage(orderMsg, schemaHintsRef.current.orderMessagesCamel);
    syncSheetOrderChatMessage({
      messageId: msgId,
      orderId: requestId,
      senderRole: sender === 'passenger' ? 'راكب' : 'كابتن',
      senderName,
      text: trimmed,
      timestamp: nowIso,
    });

    if (currentTarget) {
      const legacyMsg = {
        id: msgId,
        sender,
        senderName,
        text: trimmed,
        timestamp: getShortTime(),
        quickTag,
        isRead: false,
        senderId,
        senderRole,
      };
      const updated: RideRequest = {
        ...currentTarget,
        chatMessages: [...currentTarget.chatMessages, legacyMsg],
      };
      void syncUpsertRide(updated, undefined, schemaHintsRef.current.ridesCamel);

      setState((prev) => ({
        ...prev,
        passengerActiveRequest:
          prev.passengerActiveRequest?.id === requestId
            ? updated
            : prev.passengerActiveRequest,
        openRequests: prev.openRequests.map((r) => (r.id === requestId ? updated : r)),
      }));

      emitNotification('trip.chat.message_received', {
        targetUserId:
          sender === 'passenger'
            ? captainId || state.selectedDriverId
            : riderPhoneNorm || 'passenger',
        targetRole: sender === 'passenger' ? 'captain' : 'sender_rider',
        serviceType: currentTarget.serviceType ?? 'ride',
        stateVersion: Date.now(),
        dedupeKey: `chat:${msgId}`,
        metadata: {
          order_id: requestId,
          sender_name: senderName,
          message_preview: trimmed,
        },
      });
    }
  };

  // REAL-TIME SUPPORT CHAT HANDLERS (Rider <-> Admin & Captain <-> Admin)
  const handleSendSupportMessage = useCallback(
    (payload: {
      threadId?: string;
      userId: string;
      userRole: SupportUserRole;
      userName: string;
      userPhone: string;
      orderId?: string;
      subjectCategory: string;
      senderRole: SupportUserRole;
      messageText: string;
      attachmentUrl?: string;
    }): string => {
      const trimmed = payload.messageText.trim();
      const sanitizedAttachment = payload.attachmentUrl
        ? sanitizeSupportAttachmentUrl(payload.attachmentUrl) || undefined
        : undefined;
      if (!trimmed && !sanitizedAttachment) return payload.threadId || '';

      const nowIso = new Date().toISOString();
      const normalizedPhone = normalizePhoneInput(payload.userPhone || '');
      const normalizedUserId =
        payload.userRole === 'rider'
          ? normalizedPhone || payload.userId || 'guest-rider'
          : payload.userId || normalizedPhone || 'captain';
      const resolvedPhone = normalizedPhone || payload.userPhone || '';
      const targetThreadId =
        payload.threadId ||
        `SUP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const msgId = `SMSG-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const preview =
        trimmed || (sanitizedAttachment ? '📷 صورة مرفقة' : 'رسالة جديدة');

      alertedSupportMessageIdsRef.current.add(msgId);

      const existingThread = supportThreadsRef.current.find(
        (t) => t.id === targetThreadId
      );
      const updatedThread: SupportThread = existingThread
        ? {
            ...existingThread,
            userId: existingThread.userId || normalizedUserId,
            userPhone: existingThread.userPhone || resolvedPhone,
            userName: payload.userName || existingThread.userName,
            orderId: payload.orderId || existingThread.orderId,
            subjectCategory:
              payload.subjectCategory || existingThread.subjectCategory,
            status: 'open',
            unreadForAdmin: (existingThread.unreadForAdmin || 0) + 1,
            unreadForUser: 0,
            lastMessagePreview: preview,
            lastMessageAt: nowIso,
          }
        : {
            id: targetThreadId,
            userId: normalizedUserId,
            userRole: payload.userRole,
            userName: payload.userName,
            userPhone: resolvedPhone,
            orderId: payload.orderId || undefined,
            subjectCategory: payload.subjectCategory || 'استفسار عام',
            status: 'open',
            unreadForAdmin: 1,
            unreadForUser: 0,
            lastMessagePreview: preview,
            lastMessageAt: nowIso,
            createdAt: nowIso,
          };

      setSupportThreads((prev) => [
        updatedThread,
        ...prev.filter((t) => t.id !== targetThreadId),
      ]);

      const msg: SupportMessage = {
        id: msgId,
        threadId: targetThreadId,
        senderId: normalizedUserId,
        senderRole: payload.senderRole,
        senderName: payload.userName,
        messageText: trimmed || 'صورة مرفقة',
        attachmentUrl: sanitizedAttachment,
        isRead: false,
        createdAt: nowIso,
      };

      setSupportMessagesByThreadId((prev) => {
        const existing = prev[targetThreadId] || [];
        if (existing.some((m) => m.id === msg.id)) return prev;
        return {
          ...prev,
          [targetThreadId]: [...existing, msg],
        };
      });

      void syncUpsertSupportThread(updatedThread);
      void syncInsertSupportMessage(msg);
      syncSheetSupportMessage({ thread: updatedThread, message: msg });

      emitNotification('admin.support.new_message', {
        targetUserId: 'admin',
        targetRole: 'admin',
        serviceType: 'ride',
        stateVersion: Date.now(),
        dedupeKey: `support_in:${msgId}`,
        metadata: {
          thread_id: targetThreadId,
          order_id: payload.orderId || '',
          sender_name: payload.userName,
          user_role_label: payload.userRole === 'captain' ? 'كابتن' : 'راكب',
          message_preview: preview.slice(0, 80),
        },
      });

      return targetThreadId;
    },
    [emitNotification]
  );

  const handleSendAdminSupportReply = useCallback(
    (payload: {
      threadId: string;
      messageText: string;
      attachmentUrl?: string;
      senderName?: string;
    }) => {
      const trimmed = payload.messageText.trim();
      const sanitizedAttachment = payload.attachmentUrl
        ? sanitizeSupportAttachmentUrl(payload.attachmentUrl) || undefined
        : undefined;
      if (!trimmed && !sanitizedAttachment) return;

      const nowIso = new Date().toISOString();
      const msgId = `SMSG-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const preview =
        trimmed || (sanitizedAttachment ? '📷 مرفق من الإدارة' : 'رد الإدارة');

      alertedSupportMessageIdsRef.current.add(msgId);

      const existingThread = supportThreadsRef.current.find(
        (t) => t.id === payload.threadId
      );
      const targetThread: SupportThread | undefined = existingThread
        ? {
            ...existingThread,
            unreadForAdmin: 0,
            unreadForUser: (existingThread.unreadForUser || 0) + 1,
            lastMessagePreview: preview,
            lastMessageAt: nowIso,
          }
        : undefined;

      if (targetThread) {
        setSupportThreads((prev) =>
          prev.map((t) => (t.id === payload.threadId ? targetThread : t))
        );
      }

      const adminId = state.authSession.staff?.id || 'ADMIN-TWSILA';
      const adminDisplayName =
        payload.senderName || state.authSession.staff?.name || 'إدارة TAWSELA';

      const msg: SupportMessage = {
        id: msgId,
        threadId: payload.threadId,
        senderId: adminId,
        senderRole: 'admin',
        senderName: adminDisplayName,
        messageText: trimmed || 'مرفق صورة من الإدارة',
        attachmentUrl: sanitizedAttachment,
        isRead: false,
        createdAt: nowIso,
      };

      setSupportMessagesByThreadId((prev) => {
        const existing = prev[payload.threadId] || [];
        if (existing.some((m) => m.id === msg.id)) return prev;
        return {
          ...prev,
          [payload.threadId]: [...existing, msg],
        };
      });

      if (targetThread) {
        void syncUpsertSupportThread(targetThread);
        syncSheetSupportMessage({ thread: targetThread, message: msg });
      }
      void syncInsertSupportMessage(msg);

      emitNotification('user.support.admin_replied', {
        targetUserId: targetThread?.userId || payload.threadId,
        targetRole: targetThread?.userRole === 'captain' ? 'captain' : 'sender_rider',
        serviceType: 'ride',
        stateVersion: Date.now(),
        dedupeKey: `support_out:${msgId}`,
        metadata: {
          thread_id: payload.threadId,
          order_id: targetThread?.orderId || '',
          message_preview: preview.slice(0, 80),
        },
      });
    },
    [emitNotification, state.authSession.staff]
  );

  const handleMarkSupportThreadRead = useCallback(
    (threadId: string, readerRole: 'user' | 'admin') => {
      if (!threadId) return;
      const existingThread = supportThreadsRef.current.find((t) => t.id === threadId);
      const currentMsgs = supportMessagesByThreadIdRef.current[threadId] || [];
      const unreadIds = currentMsgs
        .filter((m) =>
          readerRole === 'admin'
            ? m.senderRole !== 'admin' && !m.isRead
            : m.senderRole === 'admin' && !m.isRead
        )
        .map((m) => m.id);
      const hasUnreadThreadCounter =
        readerRole === 'admin'
          ? (existingThread?.unreadForAdmin || 0) > 0
          : (existingThread?.unreadForUser || 0) > 0;

      if (unreadIds.length === 0 && !hasUnreadThreadCounter) return;

      if (hasUnreadThreadCounter) {
        setSupportThreads((prev) =>
          prev.map((t) => {
            if (t.id !== threadId) return t;
            return readerRole === 'admin'
              ? { ...t, unreadForAdmin: 0 }
              : { ...t, unreadForUser: 0 };
          })
        );
      }
      if (unreadIds.length > 0) {
        setSupportMessagesByThreadId((prev) => {
          const list = prev[threadId];
          if (!list) return prev;
          return {
            ...prev,
            [threadId]: list.map((m) => {
              if (readerRole === 'admin' && m.senderRole !== 'admin' && !m.isRead) {
                return { ...m, isRead: true };
              }
              if (readerRole === 'user' && m.senderRole === 'admin' && !m.isRead) {
                return { ...m, isRead: true };
              }
              return m;
            }),
          };
        });
      }
      void syncMarkSupportMessagesRead(
        threadId,
        readerRole,
        unreadIds.length > 0 ? unreadIds : undefined
      );
    },
    []
  );

  const handleUpdateSupportThreadTopic = useCallback(
    (threadId: string, subjectCategory: string, orderId?: string) => {
      const existing = supportThreadsRef.current.find((t) => t.id === threadId);
      if (!existing) return;
      const updated: SupportThread = {
        ...existing,
        subjectCategory,
        orderId: orderId !== undefined ? orderId || undefined : existing.orderId,
      };
      setSupportThreads((prev) =>
        prev.map((t) => (t.id === threadId ? updated : t))
      );
      void syncUpsertSupportThread(updated);
    },
    []
  );

  const handleResolveSupportThread = useCallback(
    (threadId: string) => {
      const existing = supportThreadsRef.current.find((t) => t.id === threadId);
      if (existing) {
        const updated: SupportThread = {
          ...existing,
          status: 'resolved',
          unreadForAdmin: 0,
        };
        setSupportThreads((prev) =>
          prev.map((t) => (t.id === threadId ? updated : t))
        );
        void syncUpsertSupportThread(updated);
        syncSheetSupportMessage({
          thread: updated,
          message: {
            id: `SUP-RES-${updated.id}`,
            threadId: updated.id,
            senderId: state.authSession.staff?.id || 'ADMIN-TWSILA',
            senderRole: 'admin',
            senderName: state.authSession.staff?.name || 'إدارة TAWSELA',
            messageText: 'تم إغلاق التذكرة وتحديدها كمحلولة ✓',
            isRead: true,
            createdAt: new Date().toISOString(),
          },
        });
      }
      showToast('تم إغلاق محادثة الدعم وتحديدها كمحلولة ✓');
    },
    [showToast]
  );

  const handleReopenSupportThread = useCallback(
    (threadId: string) => {
      const existing = supportThreadsRef.current.find((t) => t.id === threadId);
      if (existing) {
        const updated: SupportThread = {
          ...existing,
          status: 'open',
        };
        setSupportThreads((prev) =>
          prev.map((t) => (t.id === threadId ? updated : t))
        );
        void syncUpsertSupportThread(updated);
      }
      showToast('تمت إعادة فتح محادثة الدعم');
    },
    [showToast]
  );

  const handleSubmitRating = (stars: number, comment: string) => {
    const req = getRiderActiveRequest(state);
    const trimmedNote = comment.trim();
    const nowIso = new Date().toISOString();
    let savedReviewRecord: TripReviewRecord | null = null;

    if (req) {
      const driverId = req.assignedDriverId || '';
      const targetDriver = driverId
        ? state.drivers.find((d) => d.id === driverId)
        : undefined;
      if (targetDriver) {
        const total = targetDriver.rating * targetDriver.ratingCount + stars;
        const count = targetDriver.ratingCount + 1;
        const ratedDriver: Driver = {
          ...targetDriver,
          rating: Math.round((total / count) * 10) / 10,
          ratingCount: count,
        };
        void syncUpsertDriver(ratedDriver, schemaHintsRef.current.driversCamel);
      }
      const matchedCompleted = state.completedTrips.find(
        (ct, idx) => idx === 0 && ct.passengerName === req.passengerName
      );
      void syncUpsertRide(
        { ...req, ratingSubmitted: stars, ratingComment: trimmedNote },
        matchedCompleted
          ? { ...matchedCompleted, passengerRating: stars, passengerComment: trimmedNote }
          : undefined,
        schemaHintsRef.current.ridesCamel
      );

      const captainDisplayName =
        targetDriver?.name || req.assignedOffer?.driverName || 'الكابتن';
      savedReviewRecord = {
        id: req.id,
        orderId: req.id,
        tripCode: matchedCompleted?.id,
        riderName: req.passengerName || state.authSession.passenger?.name || 'الراكب',
        riderPhone: req.passengerPhone || state.authSession.passenger?.phone,
        captainId: driverId,
        captainName: captainDisplayName,
        riderToCaptainStars: stars,
        riderToCaptainNote: trimmedNote || undefined,
        riderToCaptainAt: nowIso,
        updatedAt: nowIso,
      };
      void syncUpsertTripReview(savedReviewRecord);

      if (stars <= 2 || trimmedNote.length > 0) {
        emitNotification('admin.quality.repeated_issues', {
          targetUserId: 'admin',
          targetRole: 'admin',
          serviceType: req.serviceType ?? 'ride',
          stateVersion: Date.now(),
          dedupeKey: `rider_rev:${req.id}`,
          metadata: {
            account_id: driverId,
            account_name: captainDisplayName,
            issue_count: stars,
            issue_detail: `تقييم راكب (${stars}★) للرحلة #${req.id}${
              trimmedNote ? `: ${trimmedNote}` : ''
            }`,
          },
        });
      }
    }

    setState((prev) => {
      const currReq = getRiderActiveRequest(prev);
      if (!currReq) return prev;
      const driverId = currReq.assignedDriverId;

      const updatedDrivers = driverId
        ? prev.drivers.map((d) => {
            if (d.id !== driverId) return d;
            const total = d.rating * d.ratingCount + stars;
            const count = d.ratingCount + 1;
            return {
              ...d,
              rating: Math.round((total / count) * 10) / 10,
              ratingCount: count,
            };
          })
        : prev.drivers;

      const updatedCompleted = prev.completedTrips.map((ct, idx) =>
        idx === 0 && ct.passengerName === currReq.passengerName
          ? { ...ct, passengerRating: stars, passengerComment: trimmedNote }
          : ct
      );

      return {
        ...prev,
        drivers: updatedDrivers,
        completedTrips: updatedCompleted,
        tripReviews: savedReviewRecord
          ? mergeTripReviews(prev.tripReviews, [savedReviewRecord])
          : prev.tripReviews,
        passengerActiveRequest:
          prev.passengerActiveRequest?.id === currReq.id
            ? null
            : prev.passengerActiveRequest,
        openRequests: prev.openRequests.filter((r) => r.id !== currReq.id),
        passengerOffers: prev.passengerOffers.filter((o) => o.requestId !== currReq.id),
      };
    });
    showToast('شكراً لتقييمك! تم حفظ التقييم والملاحظة في قاعدة البيانات');
  };

  const handleSubmitCaptainRating = (payload: {
    orderId: string;
    tripCode?: string;
    riderName: string;
    riderPhone?: string;
    captainId: string;
    captainName: string;
    stars: number;
    note: string;
  }) => {
    const cleanStars = Math.max(1, Math.min(5, Math.round(Number(payload.stars) || 5)));
    const trimmedNote = payload.note.trim();
    const nowIso = new Date().toISOString();
    const reviewRecord: TripReviewRecord = {
      id: payload.orderId,
      orderId: payload.orderId,
      tripCode: payload.tripCode,
      riderName: payload.riderName || 'الراكب',
      riderPhone: payload.riderPhone,
      captainId: payload.captainId,
      captainName: payload.captainName,
      captainToRiderStars: cleanStars,
      captainToRiderNote: trimmedNote || undefined,
      captainToRiderAt: nowIso,
      updatedAt: nowIso,
    };

    void syncUpsertTripReview(reviewRecord);
    setState((prev) => ({
      ...prev,
      tripReviews: mergeTripReviews(prev.tripReviews, [reviewRecord]),
    }));
    setLastReceipt((prev) =>
      prev && (prev.orderId === payload.orderId || prev.tripId === payload.tripCode)
        ? { ...prev, ratingSubmittedByCaptain: true }
        : prev
    );

    if (cleanStars <= 2 || trimmedNote.length > 0) {
      emitNotification('admin.quality.repeated_issues', {
        targetUserId: 'admin',
        targetRole: 'admin',
        serviceType: 'ride',
        stateVersion: Date.now(),
        dedupeKey: `captain_rev:${payload.orderId}`,
        metadata: {
          account_id: payload.riderPhone || payload.orderId,
          account_name: payload.riderName,
          issue_count: cleanStars,
          issue_detail: `تقييم كابتن ${payload.captainName} للراكب (${cleanStars}★) على رحلة #${
            payload.tripCode || payload.orderId
          }${trimmedNote ? `: ${trimmedNote}` : ''}`,
        },
      });
    }
    showToast('تم إرسال تقييمك للراكب وحفظه في السجل');
  };

  // DRIVER ACTIONS
  const handleToggleDriverOnline = async (driverId: string): Promise<void> => {
    void unlockNotificationAudio();
    const target = state.drivers.find((d) => d.id === driverId);
    if (!target) return;
    if (!isCaptainApproved(target, state.accounts)) {
      showToast('حسابك قيد المراجعة لدى الإدارة — لا يمكن استقبال الطلبات قبل الموافقة');
      return;
    }
    const nextOnline = !target.isOnline;
    const drvRes = await syncUpsertDriver(
      { ...target, isOnline: nextOnline },
      schemaHintsRef.current.driversCamel
    );
    if (!drvRes.ok) {
      showToast(
        `تعذر تحديث حالة الاتصال في Supabase: ${drvRes.error || 'خطأ غير معروف'}`
      );
      return;
    }
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) =>
        d.id === driverId ? { ...d, isOnline: nextOnline } : d
      ),
    }));
    if (nextOnline) {
      if (captainProximityRef.current.selectedDriver?.id === driverId) {
        captainProximityRef.current = {
          ...captainProximityRef.current,
          selectedDriver: {
            ...captainProximityRef.current.selectedDriver,
            isOnline: true,
          },
        };
      }
      void refreshDriverRides(false);
    }
  };

  const handleUpdateDriverLocation = (
    driverId: string,
    location: {
      zoneId: string;
      zoneName: string;
      centerName: string;
      lat: number;
      lng: number;
    },
    opts?: { silent?: boolean }
  ) => {
    const locUpdatedAt = new Date().toISOString();
    const target = state.drivers.find((d) => d.id === driverId);
    const updatedDriver: Driver | null = target
      ? {
          ...target,
          centerName: location.centerName,
          current_zone_id: location.zoneId,
          currentZoneName: location.zoneName,
          currentLat: location.lat,
          currentLng: location.lng,
          locationUpdatedAt: locUpdatedAt,
        }
      : null;
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) =>
        d.id === driverId
          ? {
              ...d,
              centerName: location.centerName,
              current_zone_id: location.zoneId,
              currentZoneName: location.zoneName,
              currentLat: location.lat,
              currentLng: location.lng,
              locationUpdatedAt: locUpdatedAt,
            }
          : d
      ),
    }));
    if (updatedDriver) {
      void syncUpsertDriverLocation(updatedDriver);
      if (!opts?.silent) {
        void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
      }
    }
    if (!opts?.silent) {
      showToast(`تم تحديث موقعك النشط إلى: ${location.centerName} · ${location.zoneName}`);
    }
  };

  const handleUpdateDriverRadius = (driverId: string, radiusKm: number) => {
    const target = state.drivers.find((d) => d.id === driverId);
    const updatedDriver: Driver | null = target
      ? { ...target, searchRadiusKm: radiusKm }
      : null;
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) =>
        d.id === driverId ? { ...d, searchRadiusKm: radiusKm } : d
      ),
    }));
    if (updatedDriver) {
      void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
    }
    showToast(`تم ضبط نطاق استقبال الطلبات إلى ${radiusKm} كم`);
  };

  const handleRegisterDriver = async (
    payload: {
      name: string;
      phone: string;
      centerName: string;
      vehicleType: VehicleType;
      carModel: string;
      plateNumber: string;
      carColor: string;
      licenseImageDataUrl?: string;
      licenseFileName?: string;
    },
    autoSignInAsDriver = false
  ): Promise<void> => {
    const bonusAmount = Math.max(0, state.settings.welcomeBonus ?? 20);
    const hasDoc = Boolean(payload.licenseImageDataUrl);
    const resolvedCenterId = resolveCenterIdFromName(payload.centerName);
    const resolvedCenter = getCenterById(resolvedCenterId);
    const newDriver: Driver = {
      id: `drv-${Date.now()}`,
      name: payload.name,
      phone: payload.phone,
      centerName: payload.centerName,
      vehicleType: payload.vehicleType,
      carModel: payload.carModel,
      plateNumber: payload.plateNumber,
      carColor: payload.carColor,
      rating: 5.0,
      ratingCount: 1,
      completedTrips: 0,
      walletBalance: bonusAmount,
      status: 'active',
      isOnline: true,
      current_zone_id: resolvedCenter.id,
      currentZoneName: resolvedCenter.name,
      currentLat: resolvedCenter.lat,
      currentLng: resolvedCenter.lng,
      licenseImageDataUrl: payload.licenseImageDataUrl,
      licenseFileName: payload.licenseFileName,
      docStatus: hasDoc ? 'pending_review' : 'verified',
    };

    const drvRes = await syncUpsertDriver(
      newDriver,
      schemaHintsRef.current.driversCamel
    );
    if (!drvRes.ok) {
      showToast(
        `فشل تسجيل الكابتن في Supabase: ${drvRes.error || 'خطأ غير معروف'}`
      );
      return;
    }

    const welcomeTx: WalletTransaction | null =
      bonusAmount > 0
        ? {
            id: createTxId(),
            dateTime: getFormattedNow(),
            driverId: newDriver.id,
            driverName: newDriver.name,
            type: 'welcome_bonus',
            label: 'رصيد ترحيبي مجاني عند التسجيل',
            amount: bonusAmount,
            balanceAfter: bonusAmount,
            methodOrRef: 'مكافأة تسجيل',
            note: `تفعيل حساب ${payload.centerName}`,
          }
        : null;

    if (welcomeTx) {
      const txRes = await syncUpsertTransaction(
        welcomeTx,
        schemaHintsRef.current.txCamel
      );
      if (!txRes.ok) {
        showToast(
          `تم تسجيل الكابتن ولكن تعذر حفظ الرصيد الترحيبي في Supabase: ${txRes.error || 'خطأ'}`
        );
      }
    }

    setState((prev) => ({
      ...prev,
      drivers: [newDriver, ...prev.drivers],
      transactions: welcomeTx ? [welcomeTx, ...prev.transactions] : prev.transactions,
      selectedDriverId: newDriver.id,
      authSession: autoSignInAsDriver
        ? { isAuthenticated: true, role: 'driver', driverId: newDriver.id }
        : prev.authSession,
    }));
    if (autoSignInAsDriver) {
      setActiveRole('driver');
    }
    syncSheetDriverRecord(newDriver);
    if (welcomeTx) {
      syncSheetAuditOrFinance({
        eventId: welcomeTx.id,
        eventType: 'رصيد ترحيبي للكابتن',
        actor: 'النظام',
        details: `مكافأة تسجيل كابتن ${newDriver.name}`,
        amountEgp: welcomeTx.amount,
      });
    }
    if (newDriver.docStatus === 'pending_review') {
      emitNotification('admin.user.pending_review', {
        targetUserId: 'admin',
        targetRole: 'admin',
        serviceType: 'account',
        stateVersion: 1,
        metadata: {
          approval_request_id: newDriver.id,
          full_name: newDriver.name,
          phone_or_email: newDriver.phone,
          requested_role: 'captain',
          requested_role_ar: 'كابتن',
          details_summary: `${newDriver.centerName} · ${newDriver.carModel}`,
        },
      });
    }
    void dispatchGsheetWithMonitoring(state.settings.gsheetWebhookUrl, 'driver_registered', {
      id: newDriver.id,
      name: newDriver.name,
      phone: newDriver.phone,
      centerName: newDriver.centerName,
      vehicleType: newDriver.vehicleType,
      carModel: newDriver.carModel,
      plateNumber: newDriver.plateNumber,
      docStatus: newDriver.docStatus,
      licenseFileName: newDriver.licenseFileName || '',
      welcomeBonus: bonusAmount,
    });
    showToast(
      bonusAmount > 0
        ? `تم تسجيل الكابتن ${payload.name} وإضافة ${bonusAmount} ج.م رصيد ترحيبي`
        : `تم تسجيل الكابتن ${payload.name} بنجاح`
    );
  };

  const createOfferFromDriver = (
    req: RideRequest,
    driver: Driver,
    fare: number
  ): DriverOffer => ({
    id: `OFF-LIVE-${Date.now()}`,
    requestId: req.id,
    driverId: driver.id,
    driverName: driver.name,
    driverPhone: driver.phone,
    avatarUrl: driver.avatarUrl,
    carModel: driver.carModel,
    plateNumber: driver.plateNumber,
    carColor: driver.carColor,
    rating: driver.rating,
    totalTrips: driver.completedTrips,
    etaMinutes: 3,
    proposedFare: Math.max(10, Math.round(Number(fare) || 0)),
    isPassengerPrice: fare === req.offeredFare,
    status: 'pending',
    createdAt: getShortTime(),
    source: 'live_driver',
  });

  const handleDriverAcceptAtPassengerPrice = async (
    req: RideRequest,
    driver: Driver
  ): Promise<void> => {
    if (
      !isCaptainApproved(driver, state.accounts) ||
      isDriverWalletBlocked(driver.walletBalance, state.settings.minWalletLimit) ||
      req.status !== 'bidding' ||
      isRideSearchExpired(req) ||
      req.vehicleType !== driver.vehicleType
    ) {
      if (!isCaptainApproved(driver, state.accounts)) {
        showToast('حسابك لم يُعتمد من الإدارة بعد ولا يمكنك قبول الطلبات.');
      } else if (isDriverWalletBlocked(driver.walletBalance, state.settings.minWalletLimit)) {
        showToast(
          `رصيد محفظتك (${driver.walletBalance} ج.م) أقل من الحد الأدنى المسموح (${state.settings.minWalletLimit} ج.م) — يرجى شحن المحفظة أولاً.`
        );
      } else if (isRideSearchExpired(req)) {
        showToast('انتهت مهلة البحث لهذا الطلب (10 دقائق).');
      }
      return;
    }

    const safeFare = Math.max(10, Math.round(Number(req.offeredFare) || 0));
    const offer = createOfferFromDriver(req, driver, safeFare);

    if (req.isFromPassengerMode || Boolean(req.passengerPhone)) {
      const pendingCheck = await syncCheckRideStillPending(req.id);
      if (pendingCheck.ok && !pendingCheck.stillPending) {
        showToast('تم قبول هذا الطلب بالفعل بواسطة كابتن آخر أو تم إلغاؤه.');
        void refreshDriverRides(false);
        return;
      }
      const offerRes = await syncUpsertOffers(
        [offer],
        schemaHintsRef.current.offersCamel,
        req.vehicleType
      );
      if (!offerRes.ok) {
        showToast(
          `تعذر إرسال قبولك وحفظ العرض في Supabase: ${offerRes.error || 'خطأ غير معروف'}`
        );
        return;
      }
      setState((prev) => ({
        ...prev,
        passengerOffers: [
          offer,
          ...prev.passengerOffers.filter(
            (o) => !(o.driverId === driver.id && o.requestId === req.id)
          ),
        ],
      }));
      syncSheetBid({
        offer,
        captainPhone: driver.phone,
        statusOverride: 'معلق',
      });
      emitNotification('ride.bid.received', {
        targetUserId: req.passengerPhone || 'passenger',
        targetRole: 'sender_rider',
        serviceType: req.serviceType ?? 'ride',
        stateVersion: req.stateVersion ?? 1,
        dedupeKey: `livebid:${req.id}:${offer.id}`,
        metadata: {
          order_id: req.id,
          actor_id: driver.id,
          captain_name: driver.name,
          vehicle_model: driver.carModel,
          eta_minutes: offer.etaMinutes,
          fare: safeFare,
          collapse_key: `offers_${req.id}`,
        },
      });
      showToast('تم إرسال قبولك بالسعر المقترح إلى واجهة الراكب');
    } else {
      const drvRes = await syncUpsertDriver(
        driver,
        schemaHintsRef.current.driversCamel
      );
      if (!drvRes.ok) {
        showToast(
          `تعذر التحقق من حساب الكابتن في Supabase: ${drvRes.error || 'خطأ غير معروف'}`
        );
        return;
      }

      const nextVer = (req.stateVersion ?? 1) + 1;
      const acceptedOffer: DriverOffer = { ...offer, status: 'accepted' };
      const nowIso = new Date().toISOString();
      const ensuredTripPin =
        req.tripPin || String(Math.floor(1000 + Math.random() * 9000));
      const updatedReq: RideRequest = {
        ...req,
        stateVersion: nextVer,
        status: 'driver_assigned',
        assignedDriverId: driver.id,
        assignedOffer: acceptedOffer,
        finalFare: safeFare,
        tripPin: ensuredTripPin,
        assignedAt: nowIso,
        assignedCaptainLat: driver.currentLat,
        assignedCaptainLng: driver.currentLng,
        captainEnRouteConfirmed: false,
        noMovementWarned: false,
        noMovementWarningAt: undefined,
        autoReopenedReason: undefined,
      };
      const rideRes = await syncClaimRideAtomically(
        updatedReq,
        schemaHintsRef.current.ridesCamel
      );
      if (!rideRes.ok) {
        showToast(
          rideRes.alreadyClaimed
            ? 'تم قبول هذا الطلب بالفعل بواسطة كابتن آخر أو تم إلغاؤه.'
            : `تعذر حفظ قبول الطلب في Supabase: ${rideRes.error || 'خطأ غير معروف'}`
        );
        if (rideRes.alreadyClaimed) void refreshDriverRides(false);
        return;
      }
      const offerRes = await syncUpsertOffers(
        [acceptedOffer],
        schemaHintsRef.current.offersCamel,
        req.vehicleType
      );
      if (!offerRes.ok) {
        showToast(
          `تم تأكيد الطلب ولكن تعذر تحديث سجل العرض: ${offerRes.error || 'خطأ'}`
        );
      }
      setState((prev) => ({
        ...prev,
        openRequests: prev.openRequests.map((r) =>
          r.id === req.id && r.status === 'bidding' ? updatedReq : r
        ),
      }));
      syncSheetOrder({ request: updatedReq, captain: driver });
      syncSheetBid({
        offer: acceptedOffer,
        captainPhone: driver.phone,
        statusOverride: 'مقبول',
      });
      emitNotification('captain.bid.accepted', {
        targetUserId: driver.id,
        targetRole: 'captain',
        serviceType: req.serviceType ?? 'ride',
        stateVersion: nextVer,
        metadata: {
          order_id: req.id,
          passenger_name: req.passengerName,
          fare: safeFare,
        },
        explicitStatus: 'driver_assigned',
      });
      showToast(`تم قبول الطلب بسعر ${safeFare} ج.م — توجه لنقطة الانطلاق`);
    }
  };

  const handleDriverSendCounterOffer = async (
    req: RideRequest,
    driver: Driver,
    proposedFare: number
  ): Promise<void> => {
    const safeFare = Math.round(Number(proposedFare) || 0);
    if (
      !isCaptainApproved(driver, state.accounts) ||
      isDriverWalletBlocked(driver.walletBalance, state.settings.minWalletLimit) ||
      req.status !== 'bidding' ||
      isRideSearchExpired(req) ||
      req.vehicleType !== driver.vehicleType ||
      !Number.isFinite(safeFare) ||
      safeFare < 10
    ) {
      if (!isCaptainApproved(driver, state.accounts)) {
        showToast('حسابك لم يُعتمد من الإدارة بعد ولا يمكنك تقديم عروض أسعار.');
      } else if (isDriverWalletBlocked(driver.walletBalance, state.settings.minWalletLimit)) {
        showToast(
          `رصيد محفظتك (${driver.walletBalance} ج.م) أقل من الحد الأدنى المسموح (${state.settings.minWalletLimit} ج.م) — يرجى شحن المحفظة أولاً.`
        );
      } else if (isRideSearchExpired(req)) {
        showToast('انتهت مهلة البحث لهذا الطلب (10 دقائق).');
      }
      return;
    }

    const offer = createOfferFromDriver(req, driver, safeFare);

    if (req.isFromPassengerMode || Boolean(req.passengerPhone)) {
      const pendingCheck = await syncCheckRideStillPending(req.id);
      if (pendingCheck.ok && !pendingCheck.stillPending) {
        showToast('تم قبول هذا الطلب بالفعل بواسطة كابتن آخر أو تم إلغاؤه.');
        void refreshDriverRides(false);
        return;
      }
      const offerRes = await syncUpsertOffers(
        [offer],
        schemaHintsRef.current.offersCamel,
        req.vehicleType
      );
      if (!offerRes.ok) {
        showToast(
          `تعذر حفظ عرض السعر في Supabase: ${offerRes.error || 'خطأ غير معروف'}`
        );
        return;
      }
      setState((prev) => ({
        ...prev,
        passengerOffers: [
          offer,
          ...prev.passengerOffers.filter(
            (o) => !(o.driverId === driver.id && o.requestId === req.id)
          ),
        ],
      }));
      syncSheetBid({
        offer,
        captainPhone: driver.phone,
        statusOverride: 'معلق',
      });
      emitNotification('ride.bid.received', {
        targetUserId: req.passengerPhone || 'passenger',
        targetRole: 'sender_rider',
        serviceType: req.serviceType ?? 'ride',
        stateVersion: req.stateVersion ?? 1,
        dedupeKey: `livebid:${req.id}:${offer.id}`,
        metadata: {
          order_id: req.id,
          actor_id: driver.id,
          captain_name: driver.name,
          vehicle_model: driver.carModel,
          eta_minutes: offer.etaMinutes,
          fare: safeFare,
          collapse_key: `offers_${req.id}`,
        },
      });
      showToast(`تم إرسال عرضك (${safeFare} ج.م) إلى واجهة الراكب`);
    } else {
      const drvRes = await syncUpsertDriver(
        driver,
        schemaHintsRef.current.driversCamel
      );
      if (!drvRes.ok) {
        showToast(
          `تعذر التحقق من حساب الكابتن في Supabase: ${drvRes.error || 'خطأ غير معروف'}`
        );
        return;
      }

      const nextVer = (req.stateVersion ?? 1) + 1;
      const acceptedOffer: DriverOffer = { ...offer, status: 'accepted' };
      const nowIso = new Date().toISOString();
      const ensuredTripPin =
        req.tripPin || String(Math.floor(1000 + Math.random() * 9000));
      const updatedReq: RideRequest = {
        ...req,
        stateVersion: nextVer,
        status: 'driver_assigned',
        assignedDriverId: driver.id,
        assignedOffer: acceptedOffer,
        finalFare: safeFare,
        tripPin: ensuredTripPin,
        assignedAt: nowIso,
        assignedCaptainLat: driver.currentLat,
        assignedCaptainLng: driver.currentLng,
        captainEnRouteConfirmed: false,
        noMovementWarned: false,
        noMovementWarningAt: undefined,
        autoReopenedReason: undefined,
      };
      const rideRes = await syncClaimRideAtomically(
        updatedReq,
        schemaHintsRef.current.ridesCamel
      );
      if (!rideRes.ok) {
        showToast(
          rideRes.alreadyClaimed
            ? 'تم قبول هذا الطلب بالفعل بواسطة كابتن آخر أو تم إلغاؤه.'
            : `تعذر حفظ العرض وتعيين الرحلة في Supabase: ${rideRes.error || 'خطأ غير معروف'}`
        );
        if (rideRes.alreadyClaimed) void refreshDriverRides(false);
        return;
      }
      const offerRes = await syncUpsertOffers(
        [acceptedOffer],
        schemaHintsRef.current.offersCamel,
        req.vehicleType
      );
      if (!offerRes.ok) {
        showToast(
          `تم تأكيد الطلب ولكن تعذر تحديث سجل العرض: ${offerRes.error || 'خطأ'}`
        );
      }
      setState((prev) => ({
        ...prev,
        openRequests: prev.openRequests.map((r) =>
          r.id === req.id && r.status === 'bidding' ? updatedReq : r
        ),
      }));
      syncSheetOrder({ request: updatedReq, captain: driver });
      syncSheetBid({
        offer: acceptedOffer,
        captainPhone: driver.phone,
        statusOverride: 'مقبول',
      });
      emitNotification('captain.bid.accepted', {
        targetUserId: driver.id,
        targetRole: 'captain',
        serviceType: req.serviceType ?? 'ride',
        stateVersion: nextVer,
        metadata: {
          order_id: req.id,
          passenger_name: req.passengerName,
          fare: safeFare,
        },
        explicitStatus: 'driver_assigned',
      });
      showToast(`وافق العميل ${req.passengerName} على عرضك (${safeFare} ج.م)`);
    }
  };

  // CAPTAIN PENALTY POINTS & RIDER COMPLAINT ENGINE
  const applyCaptainPenalty = useCallback(
    (
      captainId: string,
      pointsToDeduct: number,
      reasonType: PenaltyReasonType,
      notes: string,
      createdBy: string,
      orderId?: string
    ) => {
      const safePoints = Math.max(0, Math.round(Number(pointsToDeduct) || 0));
      if (!captainId || safePoints === 0) return;

      const targetDriver = state.drivers.find((d) => d.id === captainId);
      if (!targetDriver) return;

      const suspendThreshold = state.settings.penaltySuspendThreshold ?? 50;
      const complaintThreshold = state.settings.complaintSuspendCountThreshold ?? 3;
      const nextPenaltyPoints = (targetDriver.penaltyPoints ?? 0) + safePoints;
      const nextReliabilityScore = Math.max(0, 100 - nextPenaltyPoints);
      const currentComplaints = targetDriver.complaintsCount ?? 0;
      const shouldSuspend =
        nextPenaltyPoints >= suspendThreshold || currentComplaints >= complaintThreshold;
      const nextAccountStatus: CaptainReliabilityStatus = shouldSuspend
        ? 'suspended_review'
        : nextPenaltyPoints >= 20
        ? 'warning'
        : 'active';

      const updatedDriver: Driver = {
        ...targetDriver,
        penaltyPoints: nextPenaltyPoints,
        reliabilityScore: nextReliabilityScore,
        accountStatus: nextAccountStatus,
        needsAdminReview: shouldSuspend ? true : targetDriver.needsAdminReview,
        status: shouldSuspend ? 'suspended' : targetDriver.status,
      };

      const logEntry: CaptainPenaltyLog = {
        id: `PEN-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        captainId: targetDriver.id,
        captainName: targetDriver.name,
        orderId,
        reasonType,
        pointsDeducted: safePoints,
        notes,
        createdBy,
        createdAt: new Date().toISOString(),
      };

      const targetDriverPhone = normalizePhoneInput(targetDriver.phone);
      const suspendedAccounts = shouldSuspend
        ? state.accounts
            .filter(
              (acc) =>
                acc.driverId === captainId ||
                normalizePhoneInput(acc.phone) === targetDriverPhone
            )
            .map((acc) => ({
              ...acc,
              status: 'suspended' as const,
              updatedAt: getFormattedNow(),
            }))
        : [];
      setState((prev) => ({
        ...prev,
        drivers: prev.drivers.map((d) => (d.id === captainId ? updatedDriver : d)),
        penaltyLogs: [logEntry, ...prev.penaltyLogs],
        accounts: shouldSuspend
          ? prev.accounts.map((acc) =>
              acc.driverId === captainId ||
              normalizePhoneInput(acc.phone) === targetDriverPhone
                ? { ...acc, status: 'suspended', updatedAt: getFormattedNow() }
                : acc
            )
          : prev.accounts,
      }));
      suspendedAccounts.forEach((acc) => void syncUpsertUserAccount(acc));
      void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
      void syncInsertPenaltyLog(logEntry);
      syncSheetDriverRecord(updatedDriver);
      syncSheetPenaltyLog({
        log: logEntry,
        movementType: 'خصم',
        balanceAfter: nextPenaltyPoints,
      });

      const reasonLabel =
        reasonType === 'captain_cancelled_no_reason'
          ? 'إلغاء رحلة بدون عذر'
          : reasonType === 'rider_complaint'
          ? 'شكوى راكب معتمدة'
          : reasonType === 'captain_no_movement_3m'
          ? 'عدم التحرك خلال 3 دقائق'
          : 'تعديل إداري';

      emitNotification('captain.penalty.deducted', {
        targetUserId: targetDriver.id,
        targetRole: 'captain',
        serviceType: 'account',
        stateVersion: Date.now(),
        dedupeKey: `penalty:${logEntry.id}`,
        metadata: {
          points_deducted: safePoints,
          reason_label: reasonLabel,
          reliability_score: nextReliabilityScore,
          total_penalty_points: nextPenaltyPoints,
        },
      });

      if (shouldSuspend) {
        emitNotification('admin.quality.repeated_issues', {
          targetUserId: 'admin',
          targetRole: 'admin',
          serviceType: 'account',
          stateVersion: Date.now(),
          dedupeKey: `suspend_review:${targetDriver.id}:${nextPenaltyPoints}`,
          metadata: {
            account_id: targetDriver.id,
            account_name: targetDriver.name,
            issue_count: Math.max(currentComplaints, Math.ceil(nextPenaltyPoints / 10)),
            issue_detail: `بلغ الكابتن ${nextPenaltyPoints} نقطة خصم (${currentComplaints} شكاوى) — حسابه موقوف للمراجعة`,
          },
        });
      }
    },
    [emitNotification, state.drivers, state.settings.complaintSuspendCountThreshold, state.settings.penaltySuspendThreshold]
  );

  const handleConfirmCaptainEnRoute = (requestId: string) => {
    const target =
      state.passengerActiveRequest?.id === requestId
        ? state.passengerActiveRequest
        : state.openRequests.find((r) => r.id === requestId);
    if (!target || target.status !== 'driver_assigned') return;

    const updated: RideRequest = {
      ...target,
      captainEnRouteConfirmed: true,
      noMovementWarned: false,
    };
    setState((prev) => ({
      ...prev,
      passengerActiveRequest:
        prev.passengerActiveRequest?.id === requestId ? updated : prev.passengerActiveRequest,
      openRequests: prev.openRequests.map((r) => (r.id === requestId ? updated : r)),
    }));
    void syncUpsertRide(updated, undefined, schemaHintsRef.current.ridesCamel);
    showToast('تم تأكيد تحركك نحو نقطة الانطلاق وإيقاف مؤقت الـ 3 دقائق');
  };

  const handleCaptainCancelTrip = async (
    requestId: string,
    driverId: string,
    reasonCategory: 'no_valid_reason' | 'emergency_or_rider_unreachable',
    notes: string
  ): Promise<void> => {
    const target =
      state.passengerActiveRequest?.id === requestId
        ? state.passengerActiveRequest
        : state.openRequests.find((r) => r.id === requestId);
    if (!target || target.assignedDriverId !== driverId) return;

    const driver = state.drivers.find((d) => d.id === driverId);
    const nextVer = (target.stateVersion ?? 1) + 1;
    const reopened: RideRequest = {
      ...target,
      stateVersion: nextVer,
      status: 'bidding',
      assignedDriverId: undefined,
      assignedOffer: undefined,
      finalFare: undefined,
      assignedAt: undefined,
      assignedCaptainLat: undefined,
      assignedCaptainLng: undefined,
      captainEnRouteConfirmed: false,
      noMovementWarned: false,
      noMovementWarningAt: undefined,
      autoReopenedReason: 'captain_cancelled',
    };

    const rejectedDriverOffers = state.passengerOffers
      .filter((o) => o.requestId === requestId && o.driverId === driverId)
      .map((o) => ({ ...o, status: 'rejected' as const }));

    const rideRes = await syncUpsertRide(
      reopened,
      undefined,
      schemaHintsRef.current.ridesCamel
    );
    if (!rideRes.ok) {
      showToast(
        `تعذر تحديث حالة إلغاء الرحلة في Supabase: ${rideRes.error || 'خطأ غير معروف'}`
      );
      return;
    }
    if (rejectedDriverOffers.length > 0) {
      await syncUpsertOffers(
        rejectedDriverOffers,
        schemaHintsRef.current.offersCamel,
        target.vehicleType
      );
    }

    const updatedOffers = state.passengerOffers.map((o) =>
      o.requestId === requestId && o.driverId === driverId
        ? { ...o, status: 'rejected' as const }
        : o
    );

    setState((prev) => ({
      ...prev,
      passengerActiveRequest:
        prev.passengerActiveRequest?.id === requestId ? reopened : prev.passengerActiveRequest,
      openRequests: prev.openRequests.map((r) => (r.id === requestId ? reopened : r)),
      passengerOffers: updatedOffers,
    }));
    syncSheetOrder({
      request: reopened,
      captain: driver,
      cancelReason:
        notes.trim() ||
        (reasonCategory === 'no_valid_reason'
          ? 'إلغاء كابتن بدون سبب'
          : 'عذر طارئ من الكابتن'),
    });

    emitNotification('ride.captain.cancelled_reopened', {
      targetUserId: target.passengerPhone || 'passenger',
      targetRole: 'sender_rider',
      serviceType: target.serviceType ?? 'ride',
      stateVersion: nextVer,
      dedupeKey: `cap_cancel:${requestId}:${nextVer}`,
      metadata: {
        order_id: requestId,
        captain_name: driver?.name || 'الكابتن',
        cancel_reason:
          notes.trim() ||
          (reasonCategory === 'no_valid_reason'
            ? 'إلغاء من الكابتن'
            : 'ظرف طارئ / تعذر الوصول للراكب'),
      },
      explicitStatus: 'bidding',
    });
    dispatcherRef.current?.resetOrderState(requestId);

    if (reasonCategory === 'no_valid_reason') {
      const pts = state.settings.unjustifiedCancelPenaltyPoints ?? 10;
      applyCaptainPenalty(
        driverId,
        pts,
        'captain_cancelled_no_reason',
        notes.trim() || 'إلغاء الرحلة بعد القبول بدون عذر مقبول',
        driverId,
        requestId
      );
      showToast(`تم إلغاء الرحلة وإعادتها للبحث · تم خصم -${pts} نقطة التزام من حسابك`);
    } else {
      showToast('تم إلغاء الرحلة لعذر طارئ وإعادتها للبحث عن كابتن آخر');
    }
  };

  const handleSubmitRiderComplaint = (payload: {
    orderId: string;
    captainId: string;
    captainName: string;
    category: RiderComplaintCategory;
    details: string;
  }) => {
    const complaintId = `CMP-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const riderName = state.authSession.passenger?.name || 'راكب TAWSELA';
    const newComplaint: RiderComplaint = {
      id: complaintId,
      orderId: payload.orderId,
      riderName,
      captainId: payload.captainId,
      captainName: payload.captainName,
      category: payload.category,
      details: payload.details.trim() || payload.category,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    const targetDriver = state.drivers.find((d) => d.id === payload.captainId);
    const complaintThreshold = state.settings.complaintSuspendCountThreshold ?? 3;
    let updatedDriver: Driver | undefined;
    if (targetDriver) {
      const nextCount = (targetDriver.complaintsCount ?? 0) + 1;
      const hitLimit = nextCount >= complaintThreshold;
      updatedDriver = {
        ...targetDriver,
        complaintsCount: nextCount,
        needsAdminReview: hitLimit ? true : targetDriver.needsAdminReview,
        accountStatus: hitLimit ? 'suspended_review' : targetDriver.accountStatus ?? 'active',
        status: hitLimit ? 'suspended' : targetDriver.status,
      };
    }

    const updatedDriverPhone = updatedDriver
      ? normalizePhoneInput(updatedDriver.phone)
      : '';
    const suspendedRiderAccounts =
      updatedDriver && updatedDriver.status === 'suspended'
        ? state.accounts
            .filter(
              (acc) =>
                acc.driverId === updatedDriver!.id ||
                normalizePhoneInput(acc.phone) === updatedDriverPhone
            )
            .map((acc) => ({
              ...acc,
              status: 'suspended' as const,
              updatedAt: getFormattedNow(),
            }))
        : [];
    setState((prev) => ({
      ...prev,
      riderComplaints: [newComplaint, ...prev.riderComplaints],
      drivers: updatedDriver
        ? prev.drivers.map((d) => (d.id === updatedDriver!.id ? updatedDriver! : d))
        : prev.drivers,
      accounts:
        updatedDriver && updatedDriver.status === 'suspended'
          ? prev.accounts.map((acc) =>
              acc.driverId === updatedDriver!.id ||
              normalizePhoneInput(acc.phone) === updatedDriverPhone
                ? { ...acc, status: 'suspended', updatedAt: getFormattedNow() }
                : acc
            )
          : prev.accounts,
    }));

    suspendedRiderAccounts.forEach((acc) => void syncUpsertUserAccount(acc));
    void syncUpsertRiderComplaint(newComplaint);
    syncSheetAuditOrFinance({
      eventId: newComplaint.id,
      eventType: 'شكوى راكب جديدة',
      actor: riderName,
      details: `شكوى (${payload.category}) ضد كابتن ${payload.captainName} على طلب #${payload.orderId}`,
    });
    if (updatedDriver) {
      void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
      syncSheetDriverRecord(updatedDriver);
    }

    emitNotification('admin.quality.repeated_issues', {
      targetUserId: 'admin',
      targetRole: 'admin',
      serviceType: 'ride',
      stateVersion: Date.now(),
      dedupeKey: `complaint:${complaintId}`,
      metadata: {
        account_id: payload.captainId,
        account_name: payload.captainName,
        issue_count: updatedDriver?.complaintsCount ?? 1,
        issue_detail: `شكوى راكب (${payload.category}) على الطلب #${payload.orderId}`,
      },
    });
    showToast('تم إرسال شكواك لإدارة TAWSELA للمراجعة واتخاذ الإجراء اللازم');
  };

  const handleConfirmComplaintPenalty = (complaintId: string, customPoints?: number) => {
    const complaint = state.riderComplaints.find((c) => c.id === complaintId);
    if (!complaint || complaint.status !== 'pending') return;
    const pts = customPoints ?? state.settings.complaintPenaltyPoints ?? 15;
    const reviewer = state.authSession.staff?.name || 'الإدارة';

    const updatedComplaint: RiderComplaint = {
      ...complaint,
      status: 'penalty_applied',
      pointsDeducted: pts,
      reviewedAt: new Date().toISOString(),
      reviewedBy: reviewer,
    };

    setState((prev) => ({
      ...prev,
      riderComplaints: prev.riderComplaints.map((c) =>
        c.id === complaintId ? updatedComplaint : c
      ),
    }));
    void syncUpsertRiderComplaint(updatedComplaint);
    applyCaptainPenalty(
      complaint.captainId,
      pts,
      'rider_complaint',
      `شكوى راكب (${complaint.category}): ${complaint.details}`,
      reviewer,
      complaint.orderId
    );
    showToast(`تم اعتماد الشكوى وخصم -${pts} نقطة التزام من كابتن ${complaint.captainName}`);
  };

  const handleDismissComplaint = (complaintId: string) => {
    const complaint = state.riderComplaints.find((c) => c.id === complaintId);
    if (!complaint || complaint.status !== 'pending') return;
    const updatedComplaint: RiderComplaint = {
      ...complaint,
      status: 'dismissed',
      reviewedAt: new Date().toISOString(),
      reviewedBy: state.authSession.staff?.name || 'الإدارة',
    };
    setState((prev) => ({
      ...prev,
      riderComplaints: prev.riderComplaints.map((c) =>
        c.id === complaintId ? updatedComplaint : c
      ),
    }));
    void syncUpsertRiderComplaint(updatedComplaint);
    showToast('تم حفظ الشكوى دون خصم نقاط');
  };

  const handleAdminManualPenalty = (captainId: string, points: number, notes: string) => {
    applyCaptainPenalty(
      captainId,
      points,
      'admin_manual_adjustment',
      notes.trim() || 'خصم نقاط إداري',
      state.authSession.staff?.name || 'الإدارة'
    );
    showToast(`تم خصم -${points} نقطة التزام من الكابتن`);
  };

  const handleAdminResetCaptainPenalties = (captainId: string) => {
    const target = state.drivers.find((d) => d.id === captainId);
    if (!target) return;
    const updated: Driver = {
      ...target,
      penaltyPoints: 0,
      reliabilityScore: 100,
      complaintsCount: 0,
      needsAdminReview: false,
      accountStatus: 'active',
      status: 'active',
    };
    const targetPhone = normalizePhoneInput(target.phone);
    const reapprovedAccounts = state.accounts
      .filter(
        (acc) =>
          acc.driverId === captainId || normalizePhoneInput(acc.phone) === targetPhone
      )
      .map((acc) => ({
        ...acc,
        status: 'approved' as const,
        updatedAt: getFormattedNow(),
      }));
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === captainId ? updated : d)),
      accounts: prev.accounts.map((acc) =>
        acc.driverId === captainId || normalizePhoneInput(acc.phone) === targetPhone
          ? { ...acc, status: 'approved', updatedAt: getFormattedNow() }
          : acc
      ),
    }));
    reapprovedAccounts.forEach((acc) => void syncUpsertUserAccount(acc));
    void syncUpsertDriver(updated, schemaHintsRef.current.driversCamel);
    syncSheetDriverRecord(updated, 'مفعل');
    syncSheetPenaltyLog({
      log: {
        id: `PEN-RST-${Date.now()}`,
        captainId: updated.id,
        captainName: updated.name,
        reasonType: 'admin_manual_adjustment',
        pointsDeducted: target.penaltyPoints ?? 0,
        notes: 'تصفير نقاط الخصم وإعادة تفعيل حساب الكابتن',
        createdBy: state.authSession.staff?.name || 'الأدمن',
        createdAt: new Date().toISOString(),
      },
      movementType: 'استرداد',
      balanceAfter: 0,
    });
    showToast(`تم تصفير نقاط الخصم وإعادة تفعيل حساب كابتن ${target.name}`);
  };

  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  useEffect(() => {
    const MOVEMENT_TIMEOUT_MS = 180_000; // 3 minutes
    const GRACE_AFTER_WARNING_MS = 30_000; // 30s grace after warning alert

    const timer = setInterval(() => {
      const curr = latestStateRef.current;
      const nowMs = Date.now();

      // 1) Auto-cancel any pending bidding ride after 10 minutes from DB created_at
      const allTrackedPool = new Map<string, RideRequest>();
      if (curr.passengerActiveRequest) {
        allTrackedPool.set(curr.passengerActiveRequest.id, curr.passengerActiveRequest);
      }
      for (const r of curr.openRequests) {
        if (!allTrackedPool.has(r.id)) {
          allTrackedPool.set(r.id, r);
        }
      }

      const riderNormPhone = normalizePhoneInput(curr.authSession.passenger?.phone || '');
      const expiredBiddingRides = Array.from(allTrackedPool.values()).filter(
        (r) => r.status === 'bidding' && isRideSearchExpired(r, nowMs)
      );

      for (const expReq of expiredBiddingRides) {
        if (cancellingExpiredRideIdsRef.current.has(expReq.id)) continue;
        cancellingExpiredRideIdsRef.current.add(expReq.id);

        const belongsToCurrentRider =
          curr.passengerActiveRequest?.id === expReq.id ||
          (curr.authSession.role === 'passenger' &&
            Boolean(riderNormPhone) &&
            normalizePhoneInput(expReq.passengerPhone || '') === riderNormPhone);

        const cancelledSnapshot: RideRequest = {
          ...expReq,
          status: 'cancelled',
          stateVersion: (expReq.stateVersion ?? 1) + 1,
        };

        setState((prev) => ({
          ...prev,
          passengerActiveRequest:
            prev.passengerActiveRequest?.id === expReq.id ? null : prev.passengerActiveRequest,
          openRequests: prev.openRequests.filter((r) => r.id !== expReq.id),
          passengerOffers: prev.passengerOffers.filter((o) => o.requestId !== expReq.id),
        }));

        if (belongsToCurrentRider) {
          persistExpiredPassengerRequest(cancelledSnapshot);
          try {
            localStorage.removeItem(LAST_RIDER_ORDER_ID_KEY);
          } catch {
            // ignore storage errors
          }
          emitNotification('ride.request.cancelled', {
            targetUserId: curr.authSession.passenger?.phone || 'passenger',
            targetRole: 'sender_rider',
            serviceType: expReq.serviceType ?? 'ride',
            stateVersion: cancelledSnapshot.stateVersion ?? Date.now(),
            dedupeKey: `ride_expired:${expReq.id}`,
            metadata: {
              order_id: expReq.id,
              cancel_reason: 'انتهى وقت البحث (10 دقائق) لعدم استجابة أي كابتن',
            },
            explicitStatus: 'cancelled',
          });
          showToast(
            'انتهى وقت البحث (10 دقائق) لعدم استجابة أي كابتن — يمكنك إعادة الطلب بضغطة واحدة'
          );
        }

        syncSheetOrder({
          request: cancelledSnapshot,
          cancelReason: 'انتهاء مهلة البحث التلقائية (10 دقائق)',
        });

        void syncCancelExpiredPendingRideInSupabase(expReq.id).then((res) => {
          if (!res.ok) {
            cancellingExpiredRideIdsRef.current.delete(expReq.id);
          }
        });
      }

      // 2) Auto-reopen driver_assigned rides if captain did not move within 3 minutes
      const candidates: RideRequest[] = Array.from(allTrackedPool.values()).filter(
        (r) => r.status === 'driver_assigned' && Boolean(r.assignedAt)
      );

      if (candidates.length === 0) return;

      for (const req of candidates) {
        if (req.captainEnRouteConfirmed) continue;
        const assignedMs = Date.parse(req.assignedAt || '');
        if (!Number.isFinite(assignedMs)) continue;

        const drv = curr.drivers.find((d) => d.id === req.assignedDriverId);
        if (
          drv &&
          req.assignedCaptainLat != null &&
          req.assignedCaptainLng != null &&
          drv.currentLat != null &&
          drv.currentLng != null
        ) {
          const movedKm = calcDistanceKm(
            req.assignedCaptainLat,
            req.assignedCaptainLng,
            drv.currentLat,
            drv.currentLng
          );
          if (movedKm >= 0.08) {
            const movedReq: RideRequest = {
              ...req,
              captainEnRouteConfirmed: true,
              noMovementWarned: false,
            };
            setState((prev) => ({
              ...prev,
              passengerActiveRequest:
                prev.passengerActiveRequest?.id === req.id
                  ? movedReq
                  : prev.passengerActiveRequest,
              openRequests: prev.openRequests.map((r) =>
                r.id === req.id ? movedReq : r
              ),
            }));
            void syncUpsertRide(movedReq, undefined, schemaHintsRef.current.ridesCamel);
            continue;
          }
        }

        const elapsedMs = nowMs - assignedMs;
        if (elapsedMs >= MOVEMENT_TIMEOUT_MS && !req.noMovementWarned) {
          const warnAtIso = new Date(nowMs).toISOString();
          const warnedReq: RideRequest = {
            ...req,
            noMovementWarned: true,
            noMovementWarningAt: warnAtIso,
          };
          setState((prev) => ({
            ...prev,
            passengerActiveRequest:
              prev.passengerActiveRequest?.id === req.id
                ? warnedReq
                : prev.passengerActiveRequest,
            openRequests: prev.openRequests.map((r) =>
              r.id === req.id ? warnedReq : r
            ),
          }));
          void syncUpsertRide(warnedReq, undefined, schemaHintsRef.current.ridesCamel);

          if (req.assignedDriverId) {
            emitNotification('captain.no_movement.warning', {
              targetUserId: req.assignedDriverId,
              targetRole: 'captain',
              serviceType: req.serviceType ?? 'ride',
              stateVersion: (req.stateVersion ?? 1) + 1,
              dedupeKey: `nomove_warn:${req.id}:${req.assignedDriverId}`,
              metadata: {
                order_id: req.id,
              },
            });
          }
          showToast(
            `تنبيه للكابتن: تحرك نحو نقطة الانطلاق خلال 3 دقائق للطلب #${req.id} أو سيتم تحويل الطلب تلقائياً`
          );
          continue;
        }

        const warnMs = req.noMovementWarningAt ? Date.parse(req.noMovementWarningAt) : NaN;
        const graceExpired =
          req.noMovementWarned &&
          ((Number.isFinite(warnMs) && nowMs - warnMs >= GRACE_AFTER_WARNING_MS) ||
            elapsedMs >= MOVEMENT_TIMEOUT_MS + GRACE_AFTER_WARNING_MS);

        if (graceExpired) {
          const nextVer = (req.stateVersion ?? 1) + 1;
          const reopenedReq: RideRequest = {
            ...req,
            stateVersion: nextVer,
            status: 'bidding',
            assignedDriverId: undefined,
            assignedOffer: undefined,
            finalFare: undefined,
            assignedAt: undefined,
            assignedCaptainLat: undefined,
            assignedCaptainLng: undefined,
            captainEnRouteConfirmed: false,
            noMovementWarned: false,
            noMovementWarningAt: undefined,
            autoReopenedReason: 'captain_no_movement_3m',
          };
          const updatedOffers = curr.passengerOffers.map((o) =>
            o.requestId === req.id && o.driverId === req.assignedDriverId
              ? { ...o, status: 'rejected' as const }
              : o
          );
          setState((prev) => ({
            ...prev,
            passengerActiveRequest:
              prev.passengerActiveRequest?.id === req.id
                ? reopenedReq
                : prev.passengerActiveRequest,
            openRequests: prev.openRequests.map((r) =>
              r.id === req.id ? reopenedReq : r
            ),
            passengerOffers: updatedOffers,
          }));
          void syncUpsertRide(reopenedReq, undefined, schemaHintsRef.current.ridesCamel);
          void syncUpsertOffers(updatedOffers, schemaHintsRef.current.offersCamel);
          syncSheetOrder({
            request: reopenedReq,
            cancelReason: 'عدم تحرك الكابتن خلال 3 دقائق',
          });

          emitNotification('ride.captain.reassigned_no_movement', {
            targetUserId: req.passengerPhone || 'passenger',
            targetRole: 'sender_rider',
            serviceType: req.serviceType ?? 'ride',
            stateVersion: nextVer,
            dedupeKey: `auto_reopen:${req.id}:${nextVer}`,
            metadata: {
              order_id: req.id,
            },
            explicitStatus: 'bidding',
          });
          dispatcherRef.current?.resetOrderState(req.id);
          showToast(
            `تم إعادة فتح الطلب #${req.id} تلقائياً لعدم تحرك الكابتن خلال 3 دقائق (بدون أي رسوم على الراكب)`
          );
        }
      }
    }, 5000);

    return () => clearInterval(timer);
  }, [emitNotification, persistExpiredPassengerRequest, showToast]);

  // ADMIN ACTIONS
  const handleSaveSettings = async (
    next: PlatformSettings
  ): Promise<{ ok: boolean; error?: string }> => {
    const normalizedNext: PlatformSettings = {
      ...next,
      vehiclePricing: normalizeVehiclePricing(next.vehiclePricing),
    };
    const res = await syncUpsertSettings(
      normalizedNext,
      schemaHintsRef.current.settingsRowId,
      schemaHintsRef.current.settingsCamel
    );
    if (!res.ok) {
      const errMsg = res.error || 'خطأ غير معروف';
      console.error('[App] Failed to save platform_settings:', errMsg);
      showToast(`فشل حفظ الإعدادات في Supabase: ${errMsg}`);
      return { ok: false, error: errMsg };
    }
    const persistedSettings: PlatformSettings = res.settings
      ? {
          ...normalizedNext,
          ...res.settings,
          vehiclePricing: normalizeVehiclePricing(
            res.settings.vehiclePricing || normalizedNext.vehiclePricing
          ),
        }
      : normalizedNext;
    setState((prev) => ({
      ...prev,
      settings: persistedSettings,
    }));
    setGoogleSheetsWebhookOverride(persistedSettings.gsheetWebhookUrl);
    syncSheetAuditOrFinance({
      eventType: 'تحديث إعدادات المنصة',
      actor: state.authSession.staff?.name || 'الإدارة',
      details: `نموذج الربح: ${persistedSettings.revenueModel} · العمولة: ${persistedSettings.commissionRate}% · نطاق الكابتن: ${persistedSettings.captainMatchRadiusKm ?? 10} كم · إنستاباي: ${persistedSettings.instapayNumber || '-'}`,
    });
    showToast('تم حفظ الإعدادات والأسعار في Supabase بنجاح');
    return { ok: true };
  };

  const handleTopUpDriver = async (
    driverId: string,
    amount: number,
    method: TopUpMethod,
    note: string
  ): Promise<void> => {
    const numericAmount = Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      showToast('يجب أن يكون مبلغ الشحن أكبر من 0 ج.م');
      return;
    }

    const target = state.drivers.find((d) => d.id === driverId);
    if (!target) return;
    const newBalance =
      Math.round((Number(target.walletBalance) + numericAmount) * 100) / 100;
    const updatedDriver: Driver = { ...target, walletBalance: newBalance };
    const newTx: WalletTransaction = {
      id: createTxId(),
      dateTime: getFormattedNow(),
      driverId: target.id,
      driverName: target.name,
      type: 'wallet_topup',
      label: `شحن محفظة — ${method}`,
      amount: numericAmount,
      balanceAfter: newBalance,
      methodOrRef: method,
      note: note || 'تمت التسوية بواسطة الإدارة',
    };

    const drvRes = await syncUpsertDriver(
      updatedDriver,
      schemaHintsRef.current.driversCamel
    );
    if (!drvRes.ok) {
      showToast(
        `فشل شحن محفظة الكابتن في Supabase: ${drvRes.error || 'خطأ غير معروف'}`
      );
      return;
    }
    const txRes = await syncUpsertTransaction(
      newTx,
      schemaHintsRef.current.txCamel
    );
    if (!txRes.ok) {
      showToast(
        `تم تحديث الرصيد ولكن تعذر تسجيل قيد الشحن في Supabase: ${txRes.error || 'خطأ'}`
      );
    }

    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === driverId ? updatedDriver : d)),
      transactions: [newTx, ...prev.transactions],
    }));
    syncSheetDriverRecord(updatedDriver);
    syncSheetAuditOrFinance({
      eventId: newTx.id,
      eventType: `شحن محفظة كابتن (${method})`,
      actor: state.authSession.staff?.name || 'الإدارة',
      details: `شحن رصيد كابتن ${target.name} — الرصيد بعد الشحن: ${newBalance} ج.م`,
      amountEgp: numericAmount,
    });
    void dispatchGsheetWithMonitoring(state.settings.gsheetWebhookUrl, 'wallet_topup', {
      driverId: target.id,
      driverName: target.name,
      amount: numericAmount,
      method,
      balanceAfter: newBalance,
      note: newTx.note,
    });
    emitNotification('captain.wallet.updated', {
      targetUserId: target.id,
      targetRole: 'captain',
      serviceType: 'ride',
      stateVersion: Date.now(),
      metadata: {
        amount: `+${numericAmount}`,
        method,
        balance_after: newBalance,
      },
    });
    showToast(`تم شحن رصيد المحفظة (+${numericAmount} ج.م) وتحديث السجل المالي`);
  };

  const handleSettleDriverCod = async (driverId: string): Promise<void> => {
    const target = state.drivers.find((d) => d.id === driverId);
    if (!target || (target.codCashHeld ?? 0) <= 0) return;
    const settledAmount = target.codCashHeld ?? 0;
    const updatedDriver: Driver = { ...target, codCashHeld: 0 };
    const drvRes = await syncUpsertDriver(
      updatedDriver,
      schemaHintsRef.current.driversCamel
    );
    if (!drvRes.ok) {
      showToast(
        `فشل تصفير عهدة COD في Supabase: ${drvRes.error || 'خطأ غير معروف'}`
      );
      return;
    }
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === driverId ? updatedDriver : d)),
    }));
    syncSheetDriverRecord(updatedDriver);
    syncSheetAuditOrFinance({
      eventType: 'تسوية عهدة كاش COD',
      actor: state.authSession.staff?.name || 'الإدارة',
      details: `تصفير عهدة COD لكابتن ${target.name}`,
      amountEgp: settledAmount,
    });
    showToast(`تم تصفير عهدة تحصيل COD لكابتن ${target.name}`);
  };

  const handleToggleDriverStatus = async (driverId: string): Promise<void> => {
    const target = state.drivers.find((d) => d.id === driverId);
    if (!target) return;
    const nextDriverStatus = target.status === 'active' ? 'suspended' : 'active';
    const updatedDriver: Driver = {
      ...target,
      status: nextDriverStatus,
      accountStatus: nextDriverStatus === 'active' ? 'active' : 'suspended_review',
    };
    const drvRes = await syncUpsertDriver(
      updatedDriver,
      schemaHintsRef.current.driversCamel
    );
    if (!drvRes.ok) {
      showToast(
        `فشل تغيير حالة الكابتن في Supabase: ${drvRes.error || 'خطأ غير معروف'}`
      );
      return;
    }
    const targetPhone = normalizePhoneInput(target.phone);
    const nextAccStatusFromToggle: RegisteredAccount['status'] =
      target.status === 'active' ? 'suspended' : 'approved';
    const toggledAccounts = state.accounts
      .filter(
        (acc) =>
          acc.driverId === driverId ||
          (targetPhone && normalizePhoneInput(acc.phone) === targetPhone)
      )
      .map((acc) => ({
        ...acc,
        status: nextAccStatusFromToggle,
        updatedAt: getFormattedNow(),
      }));
    if (toggledAccounts.length > 0) {
      await Promise.all(toggledAccounts.map((acc) => syncUpsertUserAccount(acc)));
    }
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === driverId ? updatedDriver : d)),
      accounts: prev.accounts.map((acc) => {
        const matches =
          acc.driverId === driverId ||
          (targetPhone && normalizePhoneInput(acc.phone) === targetPhone);
        if (!matches) return acc;
        return {
          ...acc,
          status: nextAccStatusFromToggle,
          updatedAt: getFormattedNow(),
        };
      }),
    }));
    syncSheetDriverRecord(updatedDriver);
    showToast(
      nextDriverStatus === 'active'
        ? `تم تفعيل حساب كابتن ${target.name}`
        : `تم إيقاف حساب كابتن ${target.name}`
    );
  };

  const handleReviewDriverDoc = async (
    driverId: string,
    docStatus: DriverDocStatus
  ): Promise<{ ok: boolean; error?: string }> => {
    const target = state.drivers.find((d) => d.id === driverId);
    if (!target) {
      return { ok: false, error: 'تعذر العثور على الكابتن' };
    }
    const updatedDriver: Driver = {
      ...target,
      docStatus,
      isVerified: docStatus === 'verified',
      isOnline: docStatus === 'verified' ? true : false,
      needsAdminReview: docStatus === 'pending_review',
      status: docStatus === 'rejected' ? 'suspended' : 'active',
      accountStatus: docStatus === 'rejected' ? 'suspended_review' : 'active',
    };
    const drvRes = await syncUpsertDriver(
      updatedDriver,
      schemaHintsRef.current.driversCamel
    );
    if (!drvRes.ok) {
      const errMsg = drvRes.error || 'خطأ غير معروف';
      showToast(`فشل حفظ نتيجة مراجعة المستند في Supabase: ${errMsg}`);
      return { ok: false, error: errMsg };
    }
    const targetPhone = normalizePhoneInput(target.phone);
    const nextAccStatus: RegisteredAccount['status'] =
      docStatus === 'rejected'
        ? 'rejected'
        : docStatus === 'pending_review'
        ? 'pending_approval'
        : 'approved';
    const reviewedAccounts = state.accounts
      .filter(
        (acc) =>
          acc.driverId === driverId ||
          (targetPhone && normalizePhoneInput(acc.phone) === targetPhone)
      )
      .map((acc) => ({
        ...acc,
        driverId: acc.driverId || target.id,
        status: nextAccStatus,
        updatedAt: getFormattedNow(),
      }));
    if (reviewedAccounts.length > 0) {
      const accResults = await Promise.all(
        reviewedAccounts.map((acc) => syncUpsertUserAccount(acc))
      );
      const failedAcc = accResults.find((r) => !r.ok);
      if (failedAcc && !failedAcc.ok) {
        const errMsg = failedAcc.error || 'تعذر تحديث حالة الحساب في جدول accounts';
        showToast(`فشل تحديث حالة الكابتن في جدول الحسابات: ${errMsg}`);
        return { ok: false, error: errMsg };
      }
    }
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === driverId ? updatedDriver : d)),
      accounts: prev.accounts.map((acc) => {
        const matches =
          acc.driverId === driverId ||
          (targetPhone && normalizePhoneInput(acc.phone) === targetPhone);
        if (!matches) return acc;
        return {
          ...acc,
          driverId: acc.driverId || target.id,
          status: nextAccStatus,
          updatedAt: getFormattedNow(),
        };
      }),
    }));
    syncSheetDriverRecord(
      updatedDriver,
      docStatus === 'rejected' ? 'موقوف' : docStatus === 'verified' ? 'مفعل' : 'بانتظار الموافقة'
    );
    void dispatchGsheetWithMonitoring(state.settings.gsheetWebhookUrl, 'driver_doc_reviewed', {
      driverId: target.id,
      driverName: target.name,
      docStatus,
      reviewedBy: state.authSession.staff?.name || 'الإدارة',
    });
    emitNotification('captain.docs.status_changed', {
      targetUserId: target.id,
      targetRole: 'captain',
      serviceType: 'account',
      stateVersion: Date.now(),
      metadata: {
        captain_name: target.name,
        doc_status_label:
          docStatus === 'verified' ? 'مستندات معتمدة وموثقة' : 'مرفوض — يلزم إعادة الرفع',
        doc_note:
          docStatus === 'verified'
            ? 'تم تفعيل حسابك للعمل في كفر الشيخ.'
            : 'تم إيقاف الحساب مؤقتاً لحين تحديث صورة الرخصة.',
      },
    });
    showToast(
      docStatus === 'verified'
        ? `تمت الموافقة وتفعيل حساب كابتن ${target.name} بنجاح`
        : `تم رفض مستند كابتن ${target.name} وإيقاف الحساب`
    );
    return { ok: true };
  };

  const handleApproveCaptainRegistration = async (
    idOrPhone: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const normTarget = normalizePhoneInput(idOrPhone);
    const matchedDriver = state.drivers.find(
      (d) =>
        d.id === idOrPhone ||
        (normTarget && normalizePhoneInput(d.phone) === normTarget)
    );
    const targetNormPhone = normalizePhoneInput(matchedDriver?.phone || idOrPhone);
    const matchedAccounts = state.accounts.filter(
      (acc) =>
        acc.id === idOrPhone ||
        acc.driverId === idOrPhone ||
        (matchedDriver && acc.driverId === matchedDriver.id) ||
        (targetNormPhone && normalizePhoneInput(acc.phone) === targetNormPhone)
    );

    if (!matchedDriver && matchedAccounts.length === 0) {
      return { ok: false, error: 'تعذر العثور على بيانات الكابتن المحددة' };
    }

    let persistedDriver: Driver | null = null;
    if (matchedDriver) {
      const approvedDriver: Driver = {
        ...matchedDriver,
        status: 'active',
        accountStatus: 'active',
        docStatus: 'verified',
        isVerified: true,
        isOnline: true,
        needsAdminReview: false,
      };
      const drvRes = await syncUpsertDriver(
        approvedDriver,
        schemaHintsRef.current.driversCamel
      );
      if (!drvRes.ok) {
        const errMsg = drvRes.error || 'تعذر تفعيل الكابتن في قاعدة البيانات';
        showToast(`فشل تفعيل الكابتن: ${errMsg}`);
        return { ok: false, error: errMsg };
      }
      persistedDriver = drvRes.driver
        ? {
            ...approvedDriver,
            ...drvRes.driver,
            status: 'active',
            accountStatus: 'active',
            docStatus: 'verified',
            isVerified: true,
            isOnline: true,
            needsAdminReview: false,
          }
        : approvedDriver;
    }

    if (matchedAccounts.length > 0) {
      const updatedAccounts = matchedAccounts.map((acc) => ({
        ...acc,
        role: acc.role === 'owner' || acc.role === 'admin' ? acc.role : ('captain' as const),
        status: 'approved' as const,
        driverId: persistedDriver?.id || acc.driverId,
        rejectionReason: undefined,
        updatedAt: getFormattedNow(),
      }));
      const accResults = await Promise.all(
        updatedAccounts.map((acc) => syncUpsertUserAccount(acc))
      );
      const failedAcc = accResults.find((r) => !r.ok);
      if (failedAcc && !failedAcc.ok) {
        const errMsg = failedAcc.error || 'تعذر تحديث حالة الحساب في جدول accounts';
        showToast(`فشل اعتماد الحساب في Supabase: ${errMsg}`);
        return { ok: false, error: errMsg };
      }
    }

    const updatedAccountIds = new Set(matchedAccounts.map((a) => a.id));
    setState((prev) => ({
      ...prev,
      drivers: persistedDriver
        ? prev.drivers.map((d) => (d.id === persistedDriver!.id ? persistedDriver! : d))
        : prev.drivers,
      accounts: prev.accounts.map((acc) => {
        if (
          !updatedAccountIds.has(acc.id) &&
          !(persistedDriver && acc.driverId === persistedDriver.id) &&
          !(targetNormPhone && normalizePhoneInput(acc.phone) === targetNormPhone)
        ) {
          return acc;
        }
        return {
          ...acc,
          status: 'approved',
          driverId: persistedDriver?.id || acc.driverId,
          rejectionReason: undefined,
          updatedAt: getFormattedNow(),
        };
      }),
    }));

    const captainDisplayName =
      persistedDriver?.name || matchedAccounts[0]?.fullName || 'الكابتن';
    if (persistedDriver) {
      syncSheetDriverRecord(persistedDriver, 'مفعل');
      emitNotification('captain.docs.status_changed', {
        targetUserId: persistedDriver.id,
        targetRole: 'captain',
        serviceType: 'account',
        stateVersion: Date.now(),
        metadata: {
          captain_name: captainDisplayName,
          doc_status_label: 'معتمد ومفعل',
          doc_note: 'تمت موافقة الإدارة على حسابك — يمكنك الآن استقبال الطلبات في كفر الشيخ.',
        },
      });
    }
    showToast(`تمت الموافقة على كابتن ${captainDisplayName} وتفعيله في قاعدة البيانات بنجاح`);
    return { ok: true };
  };

  const handleRejectCaptainRegistration = async (
    idOrPhone: string,
    reason?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const cleanReason =
      (reason || '').trim() || 'لم يتم اعتماد طلب التسجيل من الإدارة';
    const normTarget = normalizePhoneInput(idOrPhone);
    const matchedDriver = state.drivers.find(
      (d) =>
        d.id === idOrPhone ||
        (normTarget && normalizePhoneInput(d.phone) === normTarget)
    );
    const targetNormPhone = normalizePhoneInput(matchedDriver?.phone || idOrPhone);
    const matchedAccounts = state.accounts.filter(
      (acc) =>
        acc.id === idOrPhone ||
        acc.driverId === idOrPhone ||
        (matchedDriver && acc.driverId === matchedDriver.id) ||
        (targetNormPhone && normalizePhoneInput(acc.phone) === targetNormPhone)
    );

    if (!matchedDriver && matchedAccounts.length === 0) {
      return { ok: false, error: 'تعذر العثور على بيانات الكابتن المحددة' };
    }

    let persistedDriver: Driver | null = null;
    if (matchedDriver) {
      const rejectedDriver: Driver = {
        ...matchedDriver,
        status: 'suspended',
        accountStatus: 'suspended_review',
        docStatus: 'rejected',
        isVerified: false,
        isOnline: false,
        needsAdminReview: false,
      };
      const drvRes = await syncUpsertDriver(
        rejectedDriver,
        schemaHintsRef.current.driversCamel
      );
      if (!drvRes.ok) {
        const errMsg = drvRes.error || 'تعذر تحديث رفض الكابتن في قاعدة البيانات';
        showToast(`فشل رفض الكابتن: ${errMsg}`);
        return { ok: false, error: errMsg };
      }
      persistedDriver = drvRes.driver
        ? {
            ...rejectedDriver,
            ...drvRes.driver,
            status: 'suspended',
            accountStatus: 'suspended_review',
            docStatus: 'rejected',
            isVerified: false,
            isOnline: false,
            needsAdminReview: false,
          }
        : rejectedDriver;
    }

    if (matchedAccounts.length > 0) {
      const updatedAccounts = matchedAccounts.map((acc) => ({
        ...acc,
        status: 'rejected' as const,
        driverId: persistedDriver?.id || acc.driverId,
        rejectionReason: cleanReason,
        updatedAt: getFormattedNow(),
      }));
      const accResults = await Promise.all(
        updatedAccounts.map((acc) => syncUpsertUserAccount(acc))
      );
      const failedAcc = accResults.find((r) => !r.ok);
      if (failedAcc && !failedAcc.ok) {
        const errMsg = failedAcc.error || 'تعذر تحديث حالة الرفض في جدول accounts';
        showToast(`فشل رفض الحساب في Supabase: ${errMsg}`);
        return { ok: false, error: errMsg };
      }
    }

    const updatedAccountIds = new Set(matchedAccounts.map((a) => a.id));
    setState((prev) => ({
      ...prev,
      drivers: persistedDriver
        ? prev.drivers.map((d) => (d.id === persistedDriver!.id ? persistedDriver! : d))
        : prev.drivers,
      accounts: prev.accounts.map((acc) => {
        if (
          !updatedAccountIds.has(acc.id) &&
          !(persistedDriver && acc.driverId === persistedDriver.id) &&
          !(targetNormPhone && normalizePhoneInput(acc.phone) === targetNormPhone)
        ) {
          return acc;
        }
        return {
          ...acc,
          status: 'rejected',
          driverId: persistedDriver?.id || acc.driverId,
          rejectionReason: cleanReason,
          updatedAt: getFormattedNow(),
        };
      }),
    }));

    const captainDisplayName =
      persistedDriver?.name || matchedAccounts[0]?.fullName || 'الكابتن';
    if (persistedDriver) {
      syncSheetDriverRecord(persistedDriver, 'موقوف');
      emitNotification('captain.docs.status_changed', {
        targetUserId: persistedDriver.id,
        targetRole: 'captain',
        serviceType: 'account',
        stateVersion: Date.now(),
        metadata: {
          captain_name: captainDisplayName,
          doc_status_label: 'مرفوض من الإدارة',
          doc_note: cleanReason,
        },
      });
    }
    showToast(`تم رفض طلب تسجيل كابتن ${captainDisplayName} وحفظ الحالة في Supabase`);
    return { ok: true };
  };

  const handleChargeSubscription = async (driverId: string): Promise<void> => {
    const target = state.drivers.find((d) => d.id === driverId);
    if (!target) return;
    const fee =
      state.settings.subscriptionCadence === 'daily'
        ? state.settings.subscriptionDailyFee
        : state.settings.subscriptionMonthlyFee;
    const cadenceLabel =
      state.settings.subscriptionCadence === 'daily' ? 'يومي' : 'شهري';
    const newBal = Math.round((target.walletBalance - fee) * 100) / 100;
    const updatedDriver: Driver = { ...target, walletBalance: newBal };
    const newTx: WalletTransaction = {
      id: createTxId(),
      dateTime: getFormattedNow(),
      driverId: target.id,
      driverName: target.name,
      type: 'subscription_fee',
      label: `رسوم اشتراك ${cadenceLabel}`,
      amount: -fee,
      balanceAfter: newBal,
      methodOrRef: `اشتراك ${cadenceLabel}`,
      note: `تفعيل باقة الاشتراك ال${cadenceLabel}`,
    };

    const drvRes = await syncUpsertDriver(
      updatedDriver,
      schemaHintsRef.current.driversCamel
    );
    if (!drvRes.ok) {
      showToast(
        `فشل تحصيل الاشتراك في Supabase: ${drvRes.error || 'خطأ غير معروف'}`
      );
      return;
    }
    const txRes = await syncUpsertTransaction(
      newTx,
      schemaHintsRef.current.txCamel
    );
    if (!txRes.ok) {
      showToast(
        `تم تحديث رصيد الكابتن ولكن تعذر حفظ قيد الاشتراك في Supabase: ${txRes.error || 'خطأ'}`
      );
    }

    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === driverId ? updatedDriver : d)),
      transactions: [newTx, ...prev.transactions],
    }));
    syncSheetDriverRecord(updatedDriver);
    syncSheetAuditOrFinance({
      eventId: newTx.id,
      eventType: `تحصيل اشتراك ${cadenceLabel}`,
      actor: state.authSession.staff?.name || 'الإدارة',
      details: `تحصيل اشتراك ${cadenceLabel} من كابتن ${target.name}`,
      amountEgp: fee,
    });
    showToast('تم تحصيل رسوم الاشتراك الثابت وتسجيلها في الإيرادات');
  };

  const ACTIVE_TRIP_STATUSES: TripStatus[] = [
    'driver_assigned',
    'arrived',
    'in_progress',
    'arrived_pickup',
    'picked_up',
    'in_transit',
    'arrived_dropoff',
    'failed_delivery',
  ];

  const effectiveSelectedDriverId =
    state.authSession.role === 'driver' && state.authSession.driverId
      ? state.authSession.driverId
      : state.selectedDriverId;

  const activeDriverTrip = useMemo(() => {
    if (
      state.passengerActiveRequest &&
      state.passengerActiveRequest.assignedDriverId === effectiveSelectedDriverId &&
      ACTIVE_TRIP_STATUSES.includes(state.passengerActiveRequest.status)
    ) {
      return state.passengerActiveRequest;
    }
    return (
      state.openRequests.find(
        (r) =>
          r.assignedDriverId === effectiveSelectedDriverId &&
          ACTIVE_TRIP_STATUSES.includes(r.status)
      ) || null
    );
  }, [state.passengerActiveRequest, state.openRequests, effectiveSelectedDriverId]);

  const selectedDriver = useMemo(
    () =>
      state.drivers.find((d) => d.id === effectiveSelectedDriverId) ||
      state.drivers[0] ||
      null,
    [state.drivers, effectiveSelectedDriverId]
  );

  const activeCaptainRadiusKm =
    selectedDriver?.searchRadiusKm ?? state.settings.captainMatchRadiusKm ?? 10;

  captainProximityRef.current = {
    selectedDriver,
    accounts: state.accounts,
    radiusKm: activeCaptainRadiusKm,
    minWalletLimit: state.settings.minWalletLimit,
    activeRole,
  };

  // Match all open bidding rides for the captain's vehicle type across Kafr El-Sheikh, sorting nearby/in-radius rides first
  const { driverFeedRequests, otherVehicleOpenCount } = useMemo(() => {
    if (!selectedDriver || !isCaptainApproved(selectedDriver, state.accounts)) {
      return { driverFeedRequests: [] as RideRequest[], otherVehicleOpenCount: 0 };
    }
    const radiusKm = activeCaptainRadiusKm;
    const seenIds = new Set<string>();
    const candidates: Array<{ req: RideRequest; eligible: boolean; distanceKm: number }> = [];
    let otherCount = 0;

    const tryPush = (req: RideRequest) => {
      if (seenIds.has(req.id) || req.status !== 'bidding' || isRideSearchExpired(req)) {
        return;
      }
      seenIds.add(req.id);
      if (req.vehicleType !== selectedDriver.vehicleType) {
        otherCount += 1;
        return;
      }
      const prox = evaluateCaptainProximity(selectedDriver, req, radiusKm);
      candidates.push({
        req,
        eligible: prox.eligible,
        distanceKm: prox.distanceKm,
      });
    };

    if (state.passengerActiveRequest) {
      tryPush(state.passengerActiveRequest);
    }
    for (const req of state.openRequests) {
      tryPush(req);
    }

    candidates.sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      return a.distanceKm - b.distanceKm;
    });
    return {
      driverFeedRequests: candidates.map((c) => c.req),
      otherVehicleOpenCount: otherCount,
    };
  }, [
    state.passengerActiveRequest,
    state.openRequests,
    state.accounts,
    selectedDriver,
    activeCaptainRadiusKm,
  ]);

  const pendingPassengerOffers = useMemo(
    () => state.passengerOffers.filter((o) => o.status === 'pending'),
    [state.passengerOffers]
  );

  const submittedOfferRequestIds = useMemo(() => {
    return pendingPassengerOffers
      .filter((o) => o.driverId === effectiveSelectedDriverId && o.source === 'live_driver')
      .map((o) => o.requestId);
  }, [pendingPassengerOffers, effectiveSelectedDriverId]);

  const allLiveRides = useMemo(() => {
    const map = new Map<string, RideRequest>();
    if (state.passengerActiveRequest) {
      map.set(state.passengerActiveRequest.id, state.passengerActiveRequest);
    }
    for (const r of state.openRequests) {
      if (!map.has(r.id)) {
        map.set(r.id, r);
      }
    }
    return Array.from(map.values()).filter(
      (r) => r.status === 'bidding' || ACTIVE_TRIP_STATUSES.includes(r.status)
    );
  }, [state.passengerActiveRequest, state.openRequests]);

  const activeTripsCount = useMemo(
    () => allLiveRides.filter((r) => ACTIVE_TRIP_STATUSES.includes(r.status)).length,
    [allLiveRides]
  );

  const riderRatingStatsByPhone = useMemo(() => {
    const totals: Record<string, { sum: number; count: number }> = {};
    for (const rev of state.tripReviews) {
      const stars = Number(rev.captainToRiderStars);
      const phoneKey = normalizePhoneInput(rev.riderPhone || '');
      if (!phoneKey || !Number.isFinite(stars) || stars <= 0) continue;
      if (!totals[phoneKey]) totals[phoneKey] = { sum: 0, count: 0 };
      totals[phoneKey].sum += stars;
      totals[phoneKey].count += 1;
    }
    const out: Record<string, { avg: number; count: number }> = {};
    for (const [phone, entry] of Object.entries(totals)) {
      out[phone] = {
        avg: Math.round((entry.sum / entry.count) * 10) / 10,
        count: entry.count,
      };
    }
    return out;
  }, [state.tripReviews]);

  useEffect(() => {
    if (!incomingCaptainOrder) return;
    const stillOpen = driverFeedRequests.some(
      (r) => r.id === incomingCaptainOrder.request.id && r.status === 'bidding'
    );
    if (!stillOpen || !selectedDriver?.isOnline) {
      setIncomingCaptainOrder(null);
    }
  }, [driverFeedRequests, incomingCaptainOrder, selectedDriver?.isOnline]);

  const handleAdminCancelRide = async (
    rideId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const target =
      state.passengerActiveRequest?.id === rideId
        ? state.passengerActiveRequest
        : state.openRequests.find((r) => r.id === rideId);
    if (!target) {
      return { ok: false, error: 'الطلب غير موجود' };
    }
    const nextVer = (target.stateVersion ?? 1) + 1;
    const cancelledReq: RideRequest = {
      ...target,
      status: 'cancelled',
      stateVersion: nextVer,
    };
    const cancelRes = await syncUpsertRide(
      cancelledReq,
      undefined,
      schemaHintsRef.current.ridesCamel
    );
    if (!cancelRes.ok) {
      const errMsg = cancelRes.error || 'تعذر إلغاء الطلب في Supabase';
      showToast(`فشل إلغاء الطلب: ${errMsg}`);
      return { ok: false, error: errMsg };
    }
    setState((prev) => ({
      ...prev,
      passengerActiveRequest:
        prev.passengerActiveRequest?.id === rideId ? null : prev.passengerActiveRequest,
      openRequests: prev.openRequests.filter((r) => r.id !== rideId),
      passengerOffers: prev.passengerOffers.filter((o) => o.requestId !== rideId),
    }));
    syncSheetOrder({ request: cancelledReq, cancelReason: 'إلغاء إداري من لوحة التحكم' });
    showToast(`تم إلغاء الطلب #${rideId} وتحديث قاعدة بيانات Supabase`);
    return { ok: true };
  };

  const hasGsheetsConnected = Boolean(
    resolveGsheetWebhookUrl(state.settings.gsheetWebhookUrl)
  );

  const roleNotifications = useMemo(
    () =>
      notifications.filter((n) => {
        if (activeRole === 'passenger') {
          return n.targetRole === 'sender_rider' || n.targetRole === 'recipient';
        }
        if (activeRole === 'driver') {
          return n.targetRole === 'captain';
        }
        return true;
      }),
    [notifications, activeRole]
  );

  const unreadNotificationsCount = useMemo(
    () => roleNotifications.filter((n) => !n.read).length,
    [roleNotifications]
  );

  const criticalBannerNotif = useMemo(
    () => roleNotifications.find((n) => n.priority === 'P0' && !n.acked) || null,
    [roleNotifications]
  );

  const hasCriticalUnread = Boolean(criticalBannerNotif);

  const handleAckAndNavigate = (item: InAppNotificationItem) => {
    dispatcherRef.current?.confirmAck(item.eventId);
    setNotifications((prev) =>
      prev.map((n) =>
        n.id === item.id ? { ...n, read: true, acked: true } : n
      )
    );
    setShowNotifCenter(false);
  };

  const handleResolveAdminAlert = (alertId: string) => {
    const target = adminAlerts.find((a) => a.id === alertId);
    if (target) {
      dispatcherRef.current?.confirmAck(target.eventId);
      setNotifications((prev) =>
        prev.map((n) =>
          n.eventId === target.eventId ? { ...n, read: true, acked: true } : n
        )
      );
    }
    setAdminAlerts((prev) =>
      prev.map((a) =>
        a.id === alertId ? { ...a, resolved: true, resolvedAt: getShortTime() } : a
      )
    );
  };

  const handleTriggerDailyDigest = () => {
    const rideGmv =
      Math.round(
        state.completedTrips
          .filter((t) => (t.serviceType ?? 'ride') === 'ride')
          .reduce((s, t) => s + (Number(t.finalFare) || 0), 0) * 100
      ) / 100;
    const deliveryGmv =
      Math.round(
        state.completedTrips
          .filter((t) => t.serviceType === 'delivery')
          .reduce((s, t) => s + (Number(t.finalFare) || 0), 0) * 100
      ) / 100;
    const totalCodSettled =
      Math.round(
        state.completedTrips.reduce((s, t) => s + (Number(t.codAmount) || 0), 0) * 100
      ) / 100;
    const netProfit =
      Math.round(
        state.completedTrips.reduce((s, t) => s + (Number(t.platformProfit) || 0), 0) * 100
      ) / 100;
    const todayIso = new Date().toISOString().slice(0, 10);

    emitNotification('admin.digest.daily_summary', {
      targetUserId: 'admin',
      targetRole: 'admin',
      serviceType: 'ride',
      stateVersion: Date.now(),
      dedupeKey: `digest:${Date.now()}`,
      metadata: {
        date: todayIso,
        total_trips: state.completedTrips.length,
        ride_gmv: rideGmv,
        delivery_gmv: deliveryGmv,
        total_cod_settled: totalCodSettled,
        net_profit: netProfit,
      },
    });
    showToast('تم إصدار ملخص التشغيل اليومي P3 في سجل التنبيهات والإشعارات');
  };

  const pendingApprovalRequest = useMemo(() => {
    const pendingId = state.authSession.pendingApprovalRequestId;
    if (!pendingId) return null;
    return (
      state.registrationRequests.find((r) => r.approval_request_id === pendingId) || null
    );
  }, [state.authSession.pendingApprovalRequestId, state.registrationRequests]);

  // Strict Data Isolation Views per Authenticated User
  const passengerPhoneNorm = normalizePhoneInput(
    state.authSession.passenger?.phone || ''
  );
  const passengerName = state.authSession.passenger?.name || '';

  const isolatedPassengerActiveRequest = useMemo(() => {
    const req = state.passengerActiveRequest;
    if (
      req &&
      (!req.passengerPhone ||
        !passengerPhoneNorm ||
        normalizePhoneInput(req.passengerPhone) === passengerPhoneNorm)
    ) {
      return req;
    }
    if (!passengerPhoneNorm) return null;
    return (
      state.openRequests.find(
        (r) =>
          normalizePhoneInput(r.passengerPhone || '') === passengerPhoneNorm &&
          r.status !== 'cancelled'
      ) || null
    );
  }, [state.passengerActiveRequest, state.openRequests, passengerPhoneNorm]);

  const isolatedPassengerCompletedTrips = useMemo(
    () =>
      state.completedTrips.filter(
        (t) => !passengerName || t.passengerName === passengerName
      ),
    [state.completedTrips, passengerName]
  );

  const isolatedPassengerSupportThreads = useMemo(
    () =>
      supportThreads.filter((t) => {
        if (t.userRole !== 'rider') return false;
        if (!passengerPhoneNorm) return t.userId === 'guest-rider';
        return (
          normalizePhoneInput(t.userPhone) === passengerPhoneNorm ||
          normalizePhoneInput(t.userId) === passengerPhoneNorm ||
          t.userId === passengerPhoneNorm
        );
      }),
    [supportThreads, passengerPhoneNorm]
  );

  const isolatedDriverTransactions = useMemo(
    () =>
      selectedDriver
        ? state.transactions.filter((tx) => tx.driverId === selectedDriver.id)
        : [],
    [state.transactions, selectedDriver]
  );

  const driverPhoneNorm = normalizePhoneInput(selectedDriver?.phone || '');
  const isolatedCaptainSupportThreads = useMemo(
    () =>
      selectedDriver
        ? supportThreads.filter(
            (t) =>
              t.userRole === 'captain' &&
              (t.userId === selectedDriver.id ||
                (driverPhoneNorm && normalizePhoneInput(t.userPhone) === driverPhoneNorm))
          )
        : [],
    [supportThreads, selectedDriver, driverPhoneNorm]
  );

  const isFullAdminSession = Boolean(
    state.authSession.isAuthenticated &&
      state.authSession.role === 'admin' &&
      (state.authSession.staff?.isOwner ||
        state.authSession.staff?.staffRole === 'admin' ||
        (!state.authSession.staff?.staffRole &&
          (state.authSession.staff?.permission || 'full_admin') === 'full_admin'))
  );
  const isAdminPreviewActive = isFullAdminSession && adminPreviewMode !== 'admin';
  const effectiveViewRole: AppRole = isAdminPreviewActive
    ? adminPreviewMode
    : state.authSession.role;

  viewerChatContextRef.current = {
    role: effectiveViewRole,
    isAuthenticated: state.authSession.isAuthenticated,
    isPreview: isAdminPreviewActive,
    passengerPhone: passengerPhoneNorm,
    passengerActiveRideId: isolatedPassengerActiveRequest?.id || '',
    driverId: selectedDriver?.id || '',
    driverPhone: driverPhoneNorm,
    activeDriverTripId: activeDriverTrip?.id || '',
    blockedUserId: blockedSupportUser?.userId || '',
    blockedUserRole: blockedSupportUser?.userRole || '',
    blockedUserPhone: blockedSupportUser
      ? normalizePhoneInput(blockedSupportUser.userPhone)
      : '',
  };

  const previewDriver = useMemo<Driver>(() => {
    const existing =
      state.drivers.find(
        (d) => d.status === 'active' && (d.isVerified ?? d.docStatus === 'verified')
      ) || state.drivers[0];
    if (existing) return existing;
    return {
      id: 'PREVIEW-CAPTAIN',
      name: 'معاينة واجهة الكابتن',
      phone: state.authSession.staff?.codeOrEmail || '01022628521',
      centerName: 'مدينة كفر الشيخ (العاصمة)',
      vehicleType: 'toktok',
      carModel: 'نموذج معاينة المركبة',
      plateNumber: '—',
      carColor: '—',
      rating: 5,
      ratingCount: 0,
      completedTrips: 0,
      walletBalance: 0,
      codCashHeld: 0,
      codCashLimit: 1000,
      status: 'active',
      isVerified: true,
      isOnline: true,
      current_zone_id: 'kfs_city_center',
      currentZoneName: 'مدينة كفر الشيخ',
      currentLat: 31.1107,
      currentLng: 30.9388,
      docStatus: 'verified',
    };
  }, [state.drivers, state.authSession.staff?.codeOrEmail]);

  const previewDriverTransactions = useMemo(
    () => state.transactions.filter((tx) => tx.driverId === previewDriver.id),
    [state.transactions, previewDriver.id]
  );

  const previewDriverFeedRequests = useMemo(() => {
    const allOpen = [
      ...(state.passengerActiveRequest ? [state.passengerActiveRequest] : []),
      ...state.openRequests,
    ].filter((req) => req.status === 'bidding');
    const matched = allOpen.filter((req) => req.vehicleType === previewDriver.vehicleType);
    return matched.length > 0 ? matched : allOpen;
  }, [state.passengerActiveRequest, state.openRequests, previewDriver.vehicleType]);

  const blockPreviewMutation = useCallback(
    (actionLabel?: string) => {
      showToast(
        actionLabel
          ? `وضع المعاينة للقراءة فقط — لا يتم تنفيذ (${actionLabel}) على بيانات Supabase أو الأرصدة`
          : 'وضع المعاينة للقراءة فقط — لا يتم تعديل بيانات Supabase أو الأرصدة الحقيقية'
      );
    },
    [showToast]
  );

  const currentUserLabel =
    effectiveViewRole === 'passenger'
      ? isAdminPreviewActive
        ? `${state.authSession.staff?.name || 'المدير العام'} (معاينة راكب)`
        : state.authSession.passenger?.name
      : effectiveViewRole === 'driver'
      ? isAdminPreviewActive
        ? `${previewDriver?.name || 'كابتن'} (معاينة كابتن)`
        : selectedDriver?.name
      : state.authSession.staff?.name;

  if (!state.authSession.isAuthenticated) {
    if (isAdminPortalRoute) {
      return (
        <>
          {toastMsg && (
            <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-[#0B1220] text-[#B5F329] text-xs font-bold shadow-xl border border-white/10 whitespace-nowrap">
              {toastMsg}
            </div>
          )}
          <AdminPortalAuth
            settings={state.settings}
            accounts={state.accounts}
            onAuthenticatedOwner={handleAdminPortalAuthenticated}
          />
        </>
      );
    }

    const blockedPhoneNorm = blockedSupportUser
      ? normalizePhoneInput(blockedSupportUser.userPhone)
      : '';
    const blockedSupportThreads = blockedSupportUser
      ? supportThreads.filter(
          (t) =>
            t.userRole === blockedSupportUser.userRole &&
            (t.userId === blockedSupportUser.userId ||
              (Boolean(blockedPhoneNorm) &&
                normalizePhoneInput(t.userPhone) === blockedPhoneNorm))
        )
      : [];

    return (
      <>
        {toastMsg && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-[#0B1220] text-[#B5F329] text-xs font-bold shadow-xl border border-white/10 whitespace-nowrap">
            {toastMsg}
          </div>
        )}
        <AuthOnboarding
          settings={state.settings}
          realtimeStatus={realtimeStatus}
          supabaseFallbackReason={supabaseFallbackReason}
          pendingCaptain={
            pendingCaptainId
              ? state.drivers.find((d) => d.id === pendingCaptainId) || null
              : null
          }
          pendingApprovalRequest={pendingApprovalRequest}
          blockedAccount={blockedAccount}
          onRiderLogin={handleRiderLogin}
          onRiderRegister={handleRiderRegister}
          onCaptainLogin={handleCaptainLogin}
          onCaptainRegister={handleCaptainQuickRegister}
          onStaffLogin={handleStaffLogin}
          onRequestPasswordResetOtp={handleRequestPasswordResetOtp}
          onVerifyPasswordResetOtp={handleVerifyPasswordResetOtp}
          onCompletePasswordResetWithOtp={handleCompletePasswordResetWithOtp}
          onClearPendingView={handleClearPendingView}
          onRefreshApprovalStatus={async () => {
            await hydrateFromSupabase(true);
          }}
          onOpenSupportForBlockedUser={(user) => setBlockedSupportUser(user)}
        />
        {blockedSupportUser && (
          <SupportChatModal
            isOpen={Boolean(blockedSupportUser)}
            onClose={() => setBlockedSupportUser(null)}
            userRole={blockedSupportUser.userRole}
            userId={blockedSupportUser.userId}
            userName={blockedSupportUser.userName}
            userPhone={blockedSupportUser.userPhone}
            threads={blockedSupportThreads}
            messagesByThreadId={supportMessagesByThreadId}
            onSendMessage={handleSendSupportMessage}
            onMarkThreadRead={(threadId) => handleMarkSupportThreadRead(threadId, 'user')}
            onUpdateThreadTopic={handleUpdateSupportThreadTopic}
          />
        )}
      </>
    );
  }

  return (
    <div
      dir="rtl"
      className={
        effectiveViewRole === 'passenger'
          ? 'h-[100dvh] w-full max-w-full bg-[#F8FAFC] text-[#0B1220] flex flex-col overflow-hidden'
          : 'min-h-screen w-full max-w-full overflow-x-clip bg-[#F8FAFC] text-[#0B1220] flex flex-col'
      }
    >
      {isAdminPreviewActive && (
        <div className="sticky top-0 z-50 w-full bg-[#0B1220] text-white border-b-2 border-[#B5F329] shadow-lg">
          <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 text-xs flex-wrap min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#B5F329] text-[#0B1220] font-black shrink-0">
                <Eye className="w-3.5 h-3.5" />
                <span>
                  {adminPreviewMode === 'passenger'
                    ? 'وضع معاينة واجهة الراكب'
                    : 'وضع معاينة واجهة الكابتن'}
                </span>
              </span>
              <span className="text-[11px] font-bold text-slate-300 leading-snug">
                للقراءة فقط — جلسة المدير العام محفوظة ولن يتم تعديل أي بيانات حقيقية في Supabase
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 flex-wrap w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setAdminPreviewMode('passenger')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black cursor-pointer flex items-center gap-1 transition-colors ${
                  adminPreviewMode === 'passenger'
                    ? 'bg-white text-[#0B1220]'
                    : 'bg-[#131C31] hover:bg-white/10 text-slate-200'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>واجهة الراكب</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminPreviewMode('driver')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black cursor-pointer flex items-center gap-1 transition-colors ${
                  adminPreviewMode === 'driver'
                    ? 'bg-white text-[#0B1220]'
                    : 'bg-[#131C31] hover:bg-white/10 text-slate-200'
                }`}
              >
                <Car className="w-3.5 h-3.5" />
                <span>واجهة الكابتن</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminPreviewMode('admin')}
                className="px-3 py-1.5 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-[11px] font-black cursor-pointer flex items-center gap-1.5 transition-colors"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>العودة إلى لوحة الإدارة</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {effectiveViewRole !== 'passenger' && (
        <TopRoleBar
          activeRole={effectiveViewRole}
          onResetDemo={
            !isAdminPreviewActive && state.authSession.role === 'admin'
              ? handleResetDemo
              : undefined
          }
          onSignOut={handleSignOut}
          realtimeStatus={realtimeStatus}
          supabaseFallbackReason={supabaseFallbackReason}
          hasGsheetsConnected={hasGsheetsConnected}
          brandLogoUrl={state.settings.brandLogoUrl}
          currentUserLabel={currentUserLabel}
          unreadNotificationsCount={unreadNotificationsCount}
          hasCriticalUnread={hasCriticalUnread}
          onOpenNotifications={() => setShowNotifCenter(true)}
        />
      )}

      {/* Critical P0 Banner with ACK escalation cancel */}
      {criticalBannerNotif && (
        <div className="bg-rose-600 text-white px-4 py-2.5 border-b border-rose-700">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="font-bold">
              <span className="font-black ml-2">[طوارئ P0]</span>
              <span>{criticalBannerNotif.title}: </span>
              <span className="font-normal text-rose-100">{criticalBannerNotif.body}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleAckAndNavigate(criticalBannerNotif)}
                className="px-3 py-1 rounded-lg bg-white text-rose-700 hover:bg-rose-50 font-black cursor-pointer whitespace-nowrap"
              >
                استلام وتأكيد التنبيه (ACK)
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          className={`fixed ${
            effectiveViewRole === 'passenger' ? 'bottom-24' : 'bottom-5'
          } left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-xl bg-slate-950 text-[#B5F329] text-xs font-bold shadow-xl border border-slate-700 text-center break-words`}
        >
          {toastMsg}
        </div>
      )}

      <NotificationCenter
        isOpen={showNotifCenter}
        onClose={() => setShowNotifCenter(false)}
        activeRole={state.authSession.role}
        notifications={roleNotifications}
        fallbackLogs={state.authSession.role === 'admin' ? fallbackLogs : []}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        pushPermission={pushPermission}
        onRequestPushPermission={async () => {
          const perm = await requestBrowserPushPermission();
          setPushPermission(perm);
        }}
        onAckAndNavigate={handleAckAndNavigate}
        onMarkAllRead={() => {
          roleNotifications.forEach((n) => dispatcherRef.current?.confirmAck(n.eventId));
          setNotifications((prev) =>
            prev.map((n) =>
              roleNotifications.some((rn) => rn.id === n.id)
                ? { ...n, read: true, acked: true }
                : n
            )
          );
        }}
        onClearNotifications={() => {
          if (state.authSession.role === 'admin') {
            setNotifications([]);
            setFallbackLogs([]);
          } else {
            const visibleIds = new Set(roleNotifications.map((n) => n.id));
            setNotifications((prev) => prev.filter((n) => !visibleIds.has(n.id)));
          }
        }}
      />

      <main
        className={
          effectiveViewRole === 'passenger'
            ? 'flex-1 min-h-0 flex flex-col w-full min-w-0'
            : 'flex-1 w-full min-w-0'
        }
      >
        {effectiveViewRole === 'passenger' && (
          <PassengerMode
            activeRequest={isAdminPreviewActive ? null : isolatedPassengerActiveRequest}
            expiredRequest={isAdminPreviewActive ? null : expiredPassengerRequest}
            onReorderExpiredRequest={
              isAdminPreviewActive
                ? async () => {
                    blockPreviewMutation('إعادة الطلب');
                    return { ok: false, error: 'وضع المعاينة للقراءة فقط' };
                  }
                : handleReorderExpiredRequest
            }
            onDismissExpiredRequest={
              isAdminPreviewActive ? () => {} : handleDismissExpiredRequest
            }
            offers={
              isAdminPreviewActive
                ? []
                : isolatedPassengerActiveRequest
                ? pendingPassengerOffers.filter(
                    (o) => o.requestId === isolatedPassengerActiveRequest.id
                  )
                : []
            }
            drivers={state.drivers}
            completedTrips={
              isAdminPreviewActive
                ? state.completedTrips
                : isolatedPassengerCompletedTrips
            }
            settings={state.settings}
            passengerProfile={
              isAdminPreviewActive
                ? {
                    name: `${state.authSession.staff?.name || 'أحمد عبدالحميد'} (معاينة)`,
                    phone: state.authSession.staff?.codeOrEmail || '01022628521',
                    loggedInAt: 'وضع المعاينة',
                  }
                : state.authSession.passenger
            }
            orderMessages={
              isAdminPreviewActive
                ? []
                : isolatedPassengerActiveRequest
                ? (orderMessagesByOrderId[isolatedPassengerActiveRequest.id] || []).filter(
                    (m) =>
                      m.orderId === isolatedPassengerActiveRequest.id ||
                      m.rideId === isolatedPassengerActiveRequest.id
                  )
                : []
            }
            onSignOut={handleSignOut}
            realtimeStatus={realtimeStatus}
            supabaseFallbackReason={supabaseFallbackReason}
            hasGsheetsConnected={hasGsheetsConnected}
            brandLogoUrl={state.settings.brandLogoUrl}
            unreadNotificationsCount={unreadNotificationsCount}
            hasCriticalUnread={hasCriticalUnread}
            onOpenNotifications={() => setShowNotifCenter(true)}
            onCreateRequest={
              isAdminPreviewActive
                ? async () => {
                    blockPreviewMutation('إنشاء طلب مشوار');
                    return { ok: false, error: 'وضع المعاينة للقراءة فقط' };
                  }
                : handleCreatePassengerRequest
            }
            onUpdateOfferedFare={
              isAdminPreviewActive
                ? () => blockPreviewMutation('تعديل السعر')
                : handleUpdatePassengerFare
            }
            onCancelRequest={
              isAdminPreviewActive
                ? () => blockPreviewMutation('إلغاء الطلب')
                : handleCancelPassengerRequest
            }
            onAcceptOffer={
              isAdminPreviewActive
                ? () => blockPreviewMutation('قبول العرض')
                : handleAcceptOffer
            }
            onDeclineOffer={
              isAdminPreviewActive
                ? () => blockPreviewMutation('رفض العرض')
                : handleDeclineOffer
            }
            onAdvanceTripStatus={
              isAdminPreviewActive
                ? () => blockPreviewMutation('تحديث حالة الرحلة')
                : (nextStatus) =>
                    isolatedPassengerActiveRequest &&
                    handleUpdateTripStatus(isolatedPassengerActiveRequest.id, nextStatus)
            }
            onTogglePhonePrivacy={
              isAdminPreviewActive
                ? () => blockPreviewMutation('تعديل خصوصية الرقم')
                : (reqId) => handleToggleRidePhonePrivacy(reqId)
            }
            onUpdateDefaultPhonePrivacy={
              isAdminPreviewActive
                ? () => blockPreviewMutation('تعديل خصوصية الرقم')
                : handleUpdateDefaultPhonePrivacy
            }
            onSendChat={
              isAdminPreviewActive
                ? () => blockPreviewMutation('إرسال رسالة')
                : (text, sender, quickTag) =>
                    isolatedPassengerActiveRequest &&
                    handleSendChat(isolatedPassengerActiveRequest.id, text, sender, quickTag)
            }
            onMarkChatRead={
              isAdminPreviewActive
                ? () => {}
                : (reqId) => handleMarkTripChatRead(reqId, 'rider')
            }
            onSubmitRating={
              isAdminPreviewActive
                ? () => blockPreviewMutation('إرسال تقييم')
                : handleSubmitRating
            }
            onSkipRating={isAdminPreviewActive ? () => {} : handleSkipRating}
            onTriggerSOS={
              isAdminPreviewActive
                ? () => blockPreviewMutation('بلاغ الطوارئ SOS')
                : handleTriggerSOS
            }
            onSubmitComplaint={
              isAdminPreviewActive
                ? () => blockPreviewMutation('إرسال شكوى')
                : handleSubmitRiderComplaint
            }
            supportThreads={isAdminPreviewActive ? [] : isolatedPassengerSupportThreads}
            supportMessagesByThreadId={isAdminPreviewActive ? {} : supportMessagesByThreadId}
            onSendSupportMessage={
              isAdminPreviewActive
                ? () => {
                    blockPreviewMutation('إرسال رسالة دعم');
                  }
                : handleSendSupportMessage
            }
            onMarkSupportThreadRead={
              isAdminPreviewActive
                ? () => {}
                : (threadId) => handleMarkSupportThreadRead(threadId, 'user')
            }
            onUpdateSupportThreadTopic={
              isAdminPreviewActive ? () => {} : handleUpdateSupportThreadTopic
            }
          />
        )}

        {(() => {
          const activeDriverView = isAdminPreviewActive ? previewDriver : selectedDriver;
          if (effectiveViewRole !== 'driver' || !activeDriverView) return null;
          return (
            <DriverMode
              driver={activeDriverView}
            onToggleOnline={
              isAdminPreviewActive
                ? () => blockPreviewMutation('تبديل حالة الاتصال')
                : handleToggleDriverOnline
            }
            onUpdateDriverLocation={
              isAdminPreviewActive
                ? () => blockPreviewMutation('تحديث موقع الكابتن')
                : handleUpdateDriverLocation
            }
            onUpdateDriverRadius={
              isAdminPreviewActive
                ? () => blockPreviewMutation('تغيير نطاق البحث')
                : handleUpdateDriverRadius
            }
            openRequests={isAdminPreviewActive ? previewDriverFeedRequests : driverFeedRequests}
            activeDriverTrip={isAdminPreviewActive ? null : activeDriverTrip}
            orderMessages={
              isAdminPreviewActive
                ? []
                : activeDriverTrip
                ? (orderMessagesByOrderId[activeDriverTrip.id] || []).filter(
                    (m) =>
                      m.orderId === activeDriverTrip.id ||
                      m.rideId === activeDriverTrip.id
                  )
                : []
            }
            settings={state.settings}
            transactions={
              isAdminPreviewActive ? previewDriverTransactions : isolatedDriverTransactions
            }
            lastReceipt={isAdminPreviewActive ? null : lastReceipt}
            onClearReceipt={() => setLastReceipt(null)}
            onAcceptAtPassengerPrice={
              isAdminPreviewActive
                ? () => blockPreviewMutation('قبول الطلب')
                : handleDriverAcceptAtPassengerPrice
            }
            onSendCounterOffer={
              isAdminPreviewActive
                ? () => blockPreviewMutation('إرسال عرض سعر')
                : handleDriverSendCounterOffer
            }
            onUpdateTripStatus={
              isAdminPreviewActive
                ? () => blockPreviewMutation('تحديث حالة الرحلة')
                : handleUpdateTripStatus
            }
            onConfirmCaptainEnRoute={
              isAdminPreviewActive
                ? () => blockPreviewMutation('تأكيد التحرك')
                : handleConfirmCaptainEnRoute
            }
            onCaptainCancelTrip={
              isAdminPreviewActive
                ? () => blockPreviewMutation('إلغاء الرحلة')
                : handleCaptainCancelTrip
            }
            onVerifyDeliveryOtpAndComplete={
              isAdminPreviewActive
                ? () => {
                    blockPreviewMutation('تأكيد رمز التسليم');
                    return { ok: false, error: 'وضع المعاينة للقراءة فقط' };
                  }
                : handleVerifyDeliveryOtpAndComplete
            }
            onFailDeliveryAndReturn={
              isAdminPreviewActive
                ? () => blockPreviewMutation('تسجيل مرتجع')
                : handleFailDeliveryAndReturn
            }
            onSendChat={
              isAdminPreviewActive
                ? () => blockPreviewMutation('إرسال رسالة')
                : handleSendChat
            }
            onMarkChatRead={
              isAdminPreviewActive
                ? () => {}
                : (reqId) => handleMarkTripChatRead(reqId, 'captain')
            }
            submittedOfferRequestIds={isAdminPreviewActive ? [] : submittedOfferRequestIds}
            onRefreshRequests={() => void refreshDriverRides(true)}
            isRefreshingRequests={isRefreshingDriverRides}
            requestsFetchError={driverRidesSyncError}
            otherVehicleOpenCount={isAdminPreviewActive ? 0 : otherVehicleOpenCount}
            onSignOut={handleSignOut}
            supportThreads={isAdminPreviewActive ? [] : isolatedCaptainSupportThreads}
            supportMessagesByThreadId={isAdminPreviewActive ? {} : supportMessagesByThreadId}
            onSendSupportMessage={
              isAdminPreviewActive
                ? () => {
                    blockPreviewMutation('إرسال رسالة دعم');
                  }
                : handleSendSupportMessage
            }
            onMarkSupportThreadRead={
              isAdminPreviewActive
                ? () => {}
                : (threadId) => handleMarkSupportThreadRead(threadId, 'user')
            }
            onUpdateSupportThreadTopic={
              isAdminPreviewActive ? () => {} : handleUpdateSupportThreadTopic
            }
            soundEnabled={soundEnabled}
            onToggleSound={handleToggleSound}
            incomingOrderAlert={isAdminPreviewActive ? null : incomingCaptainOrder}
            onDismissIncomingAlert={() => setIncomingCaptainOrder(null)}
            onSubmitCaptainRating={
              isAdminPreviewActive
                ? () => blockPreviewMutation('إرسال تقييم الراكب')
                : handleSubmitCaptainRating
            }
            riderRatingStatsByPhone={riderRatingStatsByPhone}
            />
          );
        })()}

        {effectiveViewRole === 'admin' && (
          <AdminDashboard
            drivers={state.drivers}
            completedTrips={state.completedTrips}
            activeTripsCount={activeTripsCount}
            liveRides={allLiveRides}
            onAdminCancelRide={handleAdminCancelRide}
            onTrackingRideChange={setAdminTrackingRideId}
            onRefreshData={() => {
              void hydrateFromSupabase(true);
              showToast('جاري تحديث البيانات من Supabase...');
            }}
            transactions={state.transactions}
            settings={state.settings}
            staffProfile={state.authSession.staff}
            adminAlerts={adminAlerts}
            registrationRequests={state.registrationRequests}
            registrationAuditLog={state.registrationAuditLog}
            penaltyLogs={state.penaltyLogs}
            riderComplaints={state.riderComplaints}
            tripReviews={state.tripReviews}
            riderRatingStatsByPhone={riderRatingStatsByPhone}
            accounts={state.accounts}
            staffList={state.staffList}
            previewMode={isFullAdminSession ? adminPreviewMode : undefined}
            onChangePreviewMode={
              isFullAdminSession ? (mode) => setAdminPreviewMode(mode) : undefined
            }
            onSignOut={handleSignOut}
            onToggleStaffActive={handleToggleStaffActive}
            onDeleteStaffRecord={handleDeleteStaffRecord}
            onToggleAccountStatus={handleToggleAccountStatus}
            onCreateAdminStaff={handleCreateAdminStaff}
            onPromoteUserToAdmin={handlePromoteUserToAdmin}
            onUpdateAdminPermission={handleUpdateAdminPermission}
            onRemoveAdminStaff={handleRemoveAdminStaff}
            onChangeAdminPassword={handleChangeAdminPassword}
            onApproveRegistration={handleApproveRegistration}
            onRejectRegistration={handleRejectRegistration}
            onSimulateSecurityAttempt={handleSimulateSecurityAttempt}
            onResolveAdminAlert={handleResolveAdminAlert}
            onTriggerDailyDigest={handleTriggerDailyDigest}
            onSettleDriverCod={handleSettleDriverCod}
            onSaveSettings={handleSaveSettings}
            onTopUpDriver={handleTopUpDriver}
            onToggleDriverStatus={handleToggleDriverStatus}
            onReviewDriverDoc={handleReviewDriverDoc}
            onApproveCaptain={handleApproveCaptainRegistration}
            onRejectCaptain={handleRejectCaptainRegistration}
            onChargeSubscription={handleChargeSubscription}
            onConfirmComplaintPenalty={handleConfirmComplaintPenalty}
            onDismissComplaint={handleDismissComplaint}
            onAdminManualPenalty={handleAdminManualPenalty}
            onResetCaptainPenalties={handleAdminResetCaptainPenalties}
            onRegisterDriver={(payload) => handleRegisterDriver(payload, false)}
            supabasePermissionDenied={supabasePermissionDenied}
            onRetrySupabaseSync={() => {
              void hydrateFromSupabase(true);
              showToast('جاري إعادة مزامنة الجداول مع Supabase...');
            }}
            supportThreads={supportThreads}
            supportMessagesByThreadId={supportMessagesByThreadId}
            onSendAdminSupportReply={handleSendAdminSupportReply}
            onMarkSupportThreadReadByAdmin={(threadId) =>
              handleMarkSupportThreadRead(threadId, 'admin')
            }
            onResolveSupportThread={handleResolveSupportThread}
            onReopenSupportThread={handleReopenSupportThread}
            passwordResetRequests={passwordResetRequests.filter(
              (r) => !isPasswordResetExpired(r)
            )}
          />
        )}
      </main>
    </div>
  );
}
