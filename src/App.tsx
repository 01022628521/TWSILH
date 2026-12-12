import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthOnboarding } from './components/AuthOnboarding';
import { DriverMode } from './components/DriverMode';
import { NotificationCenter } from './components/NotificationCenter';
import { PassengerMode } from './components/PassengerMode';
import { TopRoleBar } from './components/TopRoleBar';
import {
  calculateKfsFairPrice,
  estimateKfsRoute,
  getCenterById,
  isDriverWalletBlocked,
} from './data/kfsLocations';
import {
  evaluateCaptainProximity,
  resolveCenterIdFromName,
} from './data/kfsVectorZones';
import {
  INITIAL_COMPLETED_TRIPS,
  INITIAL_DRIVERS,
  INITIAL_OPEN_REQUESTS,
  INITIAL_SETTINGS,
  INITIAL_TRANSACTIONS,
} from './data/seedData';
import { resolveGsheetWebhookUrl, sendToGoogleSheets } from './lib/gsheetsSync';
import { sanitizeSupportAttachmentUrl } from './lib/supportAttachment';
import { SupabaseRealtimeStatus, supabase } from './lib/supabase';
import {
  RowRecord,
  SupabaseSchemaHints,
  fetchAllSupabaseState,
  mapRowToDriver,
  mapRowToComplaint,
  mapRowToOffer,
  mapRowToOrderMessage,
  mapRowToPenaltyLog,
  mapRowToRide,
  mapRowToSettings,
  mapRowToSupportMessage,
  mapRowToSupportThread,
  mapRowToTx,
  seedEmptySupabaseTables,
  syncInsertOrderMessage,
  syncInsertPenaltyLog,
  syncInsertSupportMessage,
  syncMarkOrderMessagesRead,
  syncMarkSupportMessagesRead,
  syncUpsertDriver,
  syncUpsertOffers,
  syncUpsertRegistrationRequest,
  syncUpsertRiderComplaint,
  syncUpsertRide,
  syncUpsertSettings,
  syncUpsertSupportThread,
  syncUpsertTransaction,
} from './lib/supabaseSync';
import { NotificationDispatcher } from './notifications/dispatcher';
import { RegistrationApprovalGate } from './notifications/registrationGate';
import {
  getBrowserPushPermission,
  playNotificationChime,
  requestBrowserPushPermission,
  triggerBrowserPushNotification,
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
  PenaltyReasonType,
  PlatformSettings,
  RegistrationApprovalRequest,
  RegistrationAuditEntry,
  RegistrationRole,
  RideRequest,
  RiderComplaint,
  RiderComplaintCategory,
  ServiceType,
  StaffProfile,
  SupportMessage,
  SupportThread,
  SupportUserRole,
  TopUpMethod,
  TripPreferenceTag,
  TripReceipt,
  TripScope,
  TripStatus,
  VehicleType,
  WalletTransaction,
} from './types';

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

interface PersistedState {
  drivers: Driver[];
  completedTrips: CompletedTrip[];
  transactions: WalletTransaction[];
  settings: PlatformSettings;
  openRequests: RideRequest[];
  passengerActiveRequest: RideRequest | null;
  passengerOffers: DriverOffer[];
  selectedDriverId: string;
  staffMembers: StaffProfile[];
  authSession: AuthSession;
  registrationRequests: RegistrationApprovalRequest[];
  registrationAuditLog: RegistrationAuditEntry[];
  penaltyLogs: CaptainPenaltyLog[];
  riderComplaints: RiderComplaint[];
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
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (parsed && Array.isArray(parsed.drivers) && parsed.settings) {
        return {
          drivers: parsed.drivers,
          completedTrips: parsed.completedTrips || INITIAL_COMPLETED_TRIPS,
          transactions: parsed.transactions || INITIAL_TRANSACTIONS,
          openRequests: parsed.openRequests || INITIAL_OPEN_REQUESTS,
          passengerActiveRequest: parsed.passengerActiveRequest || null,
          passengerOffers: parsed.passengerOffers || [],
          selectedDriverId:
            parsed.selectedDriverId || parsed.drivers[0]?.id || INITIAL_DRIVERS[0].id,
          staffMembers: Array.isArray(parsed.staffMembers) ? parsed.staffMembers : [],
          authSession: parsed.authSession || DEFAULT_AUTH_SESSION,
          registrationRequests: Array.isArray(parsed.registrationRequests)
            ? parsed.registrationRequests
            : [],
          registrationAuditLog: Array.isArray(parsed.registrationAuditLog)
            ? parsed.registrationAuditLog
            : [],
          penaltyLogs: Array.isArray(parsed.penaltyLogs) ? parsed.penaltyLogs : [],
          riderComplaints: Array.isArray(parsed.riderComplaints) ? parsed.riderComplaints : [],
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
    drivers: INITIAL_DRIVERS,
    completedTrips: INITIAL_COMPLETED_TRIPS,
    transactions: INITIAL_TRANSACTIONS,
    settings: INITIAL_SETTINGS,
    openRequests: INITIAL_OPEN_REQUESTS,
    passengerActiveRequest: null,
    passengerOffers: [],
    selectedDriverId: INITIAL_DRIVERS[0].id,
    staffMembers: [],
    authSession: DEFAULT_AUTH_SESSION,
    registrationRequests: [],
    registrationAuditLog: [],
    penaltyLogs: [],
    riderComplaints: [],
  };
}

export default function App() {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [activeRole, setActiveRole] = useState<AppRole>(
    state.authSession?.role || 'passenger'
  );
  const [lastReceipt, setLastReceipt] = useState<TripReceipt | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] =
    useState<SupabaseRealtimeStatus>('connecting');
  const [supabasePermissionDenied, setSupabasePermissionDenied] = useState(false);

  // Real-time Notification Engine State
  const [notifications, setNotifications] = useState<InAppNotificationItem[]>([]);
  const [adminAlerts, setAdminAlerts] = useState<AdminAlertItem[]>([]);
  const [fallbackLogs, setFallbackLogs] = useState<FallbackLogEntry[]>([]);
  const [showNotifCenter, setShowNotifCenter] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | 'unsupported'
  >(getBrowserPushPermission);
  const [orderMessagesByOrderId, setOrderMessagesByOrderId] = useState<
    Record<string, OrderMessage[]>
  >({});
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
  const supportThreadsRef = useRef<SupportThread[]>(supportThreads);
  supportThreadsRef.current = supportThreads;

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
  }>({
    selectedDriver: null,
    radiusKm: 10,
    minWalletLimit: 0,
    activeRole: 'passenger',
  });
  const alertedRealtimeRideIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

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
        const driverActive =
          (activeReq &&
            activeReq.assignedDriverId === state.selectedDriverId &&
            activeReq.status !== 'bidding' &&
            activeReq.status !== 'completed' &&
            activeReq.status !== 'delivered' &&
            activeReq.status !== 'returned') ||
          state.openRequests.some(
            (r) =>
              r.assignedDriverId === state.selectedDriverId &&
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
      presenceRef.current = {
        user_id:
          activeRole === 'driver'
            ? state.selectedDriverId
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

  const hydrateFromSupabase = useCallback(async () => {
    const res = await fetchAllSupabaseState();
    schemaHintsRef.current = res.schemaHints;
    setSupabasePermissionDenied(res.permissionDenied);

    if (!res.ok) {
      return;
    }

    const isEmptyDb =
      res.drivers.length === 0 &&
      res.openRequests.length === 0 &&
      res.completedTrips.length === 0 &&
      !res.passengerActiveRequest &&
      res.transactions.length === 0 &&
      !res.settings;

    if (isEmptyDb) {
      await seedEmptySupabaseTables(res.schemaHints);
      return;
    }

    if (res.orderMessages.length > 0) {
      const grouped: Record<string, OrderMessage[]> = {};
      for (const m of res.orderMessages) {
        if (!grouped[m.orderId]) grouped[m.orderId] = [];
        grouped[m.orderId].push(m);
      }
      setOrderMessagesByOrderId(grouped);
    }

    if (res.supportThreads.length > 0) {
      setSupportThreads((prev) => {
        const merged = [...prev];
        for (const t of res.supportThreads) {
          const idx = merged.findIndex((item) => item.id === t.id);
          if (idx === -1) merged.push(t);
          else merged[idx] = t;
        }
        return merged;
      });
    }

    if (res.supportMessages.length > 0) {
      setSupportMessagesByThreadId((prev) => {
        const next: Record<string, SupportMessage[]> = { ...prev };
        for (const m of res.supportMessages) {
          const existing = next[m.threadId] || [];
          if (!existing.some((item) => item.id === m.id)) {
            next[m.threadId] = [...existing, m].sort(
              (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
            );
          }
        }
        return next;
      });
    }

    setState((prev) => {
      const nextDrivers = res.drivers.length > 0 ? res.drivers : prev.drivers;
      const validDriverId = nextDrivers.some((d) => d.id === prev.selectedDriverId)
        ? prev.selectedDriverId
        : nextDrivers[0]?.id || prev.selectedDriverId;

      return {
        ...prev,
        drivers: nextDrivers,
        openRequests: res.openRequests,
        passengerActiveRequest: res.passengerActiveRequest,
        completedTrips: res.completedTrips,
        passengerOffers: res.offers,
        transactions: res.transactions,
        penaltyLogs: res.penaltyLogs.length > 0 ? res.penaltyLogs : prev.penaltyLogs,
        riderComplaints:
          res.riderComplaints.length > 0 ? res.riderComplaints : prev.riderComplaints,
        settings: res.settings ?? prev.settings,
        selectedDriverId: validDriverId,
      };
    });
  }, []);

  useEffect(() => {
    if (!supabase) {
      setRealtimeStatus('error');
      return;
    }

    const client = supabase;
    void hydrateFromSupabase();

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
          setState((prev) => ({
            ...prev,
            drivers: upsertById(prev.drivers, incoming, true),
          }));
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
          if (
            ride.status === 'bidding' &&
            (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') &&
            !alertedRealtimeRideIdsRef.current.has(ride.id)
          ) {
            const ctx = captainProximityRef.current;
            const drv = ctx.selectedDriver;
            if (
              drv &&
              drv.status === 'active' &&
              drv.isOnline &&
              !isDriverWalletBlocked(drv.walletBalance, ctx.minWalletLimit) &&
              drv.vehicleType === ride.vehicleType
            ) {
              const prox = evaluateCaptainProximity(drv, ride, ctx.radiusKm);
              if (prox.eligible) {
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
                  showToast(
                    `طلب جديد في نطاقك (${prox.distanceKm} كم): ${ride.pickupDistrict} (${ride.offeredFare} ج.م)`
                  );
                }
              }
            }
          }
          setState((prev) => {
            if (
              ride.status === 'completed' ||
              ride.status === 'delivered' ||
              ride.status === 'returned'
            ) {
              return {
                ...prev,
                openRequests: prev.openRequests.filter((r) => r.id !== ride.id),
                passengerActiveRequest:
                  prev.passengerActiveRequest?.id === ride.id
                    ? ride
                    : prev.passengerActiveRequest,
                completedTrips: completedTrip
                  ? upsertById(prev.completedTrips, completedTrip, true)
                  : prev.completedTrips,
              };
            }
            if (ride.status === 'cancelled') {
              return {
                ...prev,
                openRequests: prev.openRequests.filter((r) => r.id !== ride.id),
                passengerActiveRequest:
                  prev.passengerActiveRequest?.id === ride.id
                    ? null
                    : prev.passengerActiveRequest,
              };
            }
            const isPassengerRow =
              prev.passengerActiveRequest?.id === ride.id ||
              (ride.isFromPassengerMode && !prev.passengerActiveRequest);
            if (isPassengerRow) {
              return {
                ...prev,
                passengerActiveRequest: ride,
              };
            }
            return {
              ...prev,
              openRequests: upsertById(prev.openRequests, ride, true),
            };
          });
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
          if (payload.eventType === 'DELETE') return;
          const incoming = mapRowToSettings(payload.new as RowRecord);
          setState((prev) => ({
            ...prev,
            settings: incoming,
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
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeStatus('error');
        }
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [hydrateFromSupabase, emitNotification, showToast]);

  const handleResetDemo = () => {
    if (dispatcherRef.current) {
      gateRef.current = new RegistrationApprovalGate({
        dispatcher: dispatcherRef.current,
      });
    }
    const fresh: PersistedState = {
      drivers: INITIAL_DRIVERS,
      completedTrips: INITIAL_COMPLETED_TRIPS,
      transactions: INITIAL_TRANSACTIONS,
      settings: {
        ...INITIAL_SETTINGS,
        brandLogoUrl: state.settings.brandLogoUrl,
        gsheetWebhookUrl: state.settings.gsheetWebhookUrl,
      },
      openRequests: INITIAL_OPEN_REQUESTS,
      passengerActiveRequest: null,
      passengerOffers: [],
      selectedDriverId: INITIAL_DRIVERS[0].id,
      staffMembers: state.staffMembers,
      authSession: state.authSession,
      registrationRequests: [],
      registrationAuditLog: [],
      penaltyLogs: [],
      riderComplaints: [],
    };
    setState(fresh);
    setLastReceipt(null);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    void seedEmptySupabaseTables(schemaHintsRef.current);
    showToast('تمت إعادة ضبط بيانات Twsila في كفر الشيخ بنجاح');
  };

  // MANDATORY MANUAL REGISTRATION GATE & AUTHENTICATION HANDLERS
  const handleSubmitRegistration = (payload: {
    requested_role: RegistrationRole;
    full_name: string;
    phone_or_email: string;
    avatar_url?: string;
    submitted_documents_or_details: RegistrationApprovalRequest['submitted_documents_or_details'];
    customIp?: string;
  }) => {
    const gate = gateRef.current;
    if (!gate) return;

    const deviceInfo =
      typeof navigator !== 'undefined' && navigator.userAgent
        ? navigator.userAgent.slice(0, 120)
        : 'Twsila Web Browser';
    const ipAddress = payload.customIp || getSessionClientIp();

    const res = gate.submitRegistration({
      requested_role: payload.requested_role,
      full_name: payload.full_name,
      phone_or_email: payload.phone_or_email,
      avatar_url: payload.avatar_url || payload.submitted_documents_or_details.avatarUrl,
      submitted_documents_or_details: payload.submitted_documents_or_details,
      device_info: deviceInfo,
      ip_address: ipAddress,
    });

    void syncUpsertRegistrationRequest(res.request);

    const nextRequests = gate.getAllRequests();
    const nextAudit = [...gate.getAuditLog()];

    // Strictly keep applicant blocked (isAuthenticated: false, pendingApprovalRequestId set)
    setState((prev) => ({
      ...prev,
      registrationRequests: nextRequests,
      registrationAuditLog: nextAudit,
      authSession: {
        ...prev.authSession,
        isAuthenticated: false,
        pendingApprovalRequestId: res.request.approval_request_id,
      },
    }));

    showToast(
      res.suspiciousSecurityTriggered
        ? 'تم تسجيل الطلب مع إطلاق تنبيه أمني P0 للمالك!'
        : `تم استلام طلب التسجيل (#${res.request.approval_request_id}) — الحساب بانتظار موافقة المالك`
    );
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
          carModel: details.carModel || 'مركبة مسجلة',
          plateNumber: details.plateNumber || 'ك ف ش 000',
          carColor: details.carColor || 'أبيض',
          rating: 5.0,
          ratingCount: 1,
          completedTrips: 0,
          walletBalance: bonusAmount,
          status: 'active',
          isOnline: true,
          avatarUrl: approvedReq.avatar_url || details.avatarUrl,
          licenseImageDataUrl: details.licenseImageDataUrl,
          licenseFileName: details.licenseFileName,
          docStatus: 'verified',
        };
        if (bonusAmount > 0) {
          newlyCreatedWelcomeTx = {
            id: `TX-${9006 + state.transactions.length}`,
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

    setState((prev) => ({
      ...prev,
      registrationRequests: nextRequests,
      registrationAuditLog: nextAudit,
      drivers: newlyCreatedDriver ? [newlyCreatedDriver, ...prev.drivers] : prev.drivers,
      transactions: newlyCreatedWelcomeTx
        ? [newlyCreatedWelcomeTx, ...prev.transactions]
        : prev.transactions,
      staffMembers: newlyCreatedStaff
        ? [newlyCreatedStaff, ...prev.staffMembers.slice(0, 19)]
        : prev.staffMembers,
    }));

    if (newlyCreatedDriver) {
      void syncUpsertDriver(newlyCreatedDriver, schemaHintsRef.current.driversCamel);
      if (newlyCreatedWelcomeTx) {
        void syncUpsertTransaction(newlyCreatedWelcomeTx, schemaHintsRef.current.txCamel);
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
    }

    void syncUpsertRegistrationRequest(approvedReq);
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
    }
    const nextRequests = gate.getAllRequests();
    const nextAudit = [...gate.getAuditLog()];
    setState((prev) => ({
      ...prev,
      registrationRequests: nextRequests,
      registrationAuditLog: nextAudit,
    }));
    showToast('تم رفض طلب التسجيل وتسجيل السبب في سجل المراجعة غير القابل للتعديل');
  };

  const handleEnterApprovedAccount = (approvalRequestId: string) => {
    const gate = gateRef.current;
    if (!gate) return;
    const access = gate.assertActiveAccess(approvalRequestId);
    if (!access.allowed || !access.request) {
      showToast('الحساب غير مفعل بعد — يتطلب موافقة المالك اليدوية أولاً.');
      return;
    }

    const req = access.request;
    if (req.requested_role === 'rider') {
      const profile = {
        name: req.full_name,
        phone: req.phone_or_email,
        loggedInAt: getFormattedNow(),
      };
      setState((prev) => ({
        ...prev,
        authSession: {
          isAuthenticated: true,
          role: 'passenger',
          passenger: profile,
          pendingApprovalRequestId: undefined,
        },
      }));
      setActiveRole('passenger');
      showToast(`تم تفعيل دخولك كراكب معتمد — أهلاً بك يا ${req.full_name}`);
    } else if (req.requested_role === 'captain') {
      const matched =
        state.drivers.find((d) => d.phone === req.phone_or_email) || state.drivers[0];
      setState((prev) => ({
        ...prev,
        selectedDriverId: matched?.id || prev.selectedDriverId,
        authSession: {
          isAuthenticated: true,
          role: 'driver',
          driverId: matched?.id,
          pendingApprovalRequestId: undefined,
        },
      }));
      setActiveRole('driver');
      showToast(`أهلاً كابتن ${req.full_name} — حسابك معتمد وجاهز للعمل`);
    } else {
      const staffMatch = state.staffMembers.find(
        (s) => s.codeOrEmail === req.phone_or_email
      ) || {
        id: `STF-${req.applicant_id}`,
        name: req.full_name,
        codeOrEmail: req.phone_or_email,
        permission:
          req.submitted_documents_or_details.requestedPermission || 'review_drivers',
        createdAt: getFormattedNow(),
        isOwner: false,
      };
      setState((prev) => ({
        ...prev,
        authSession: {
          isAuthenticated: true,
          role: 'admin',
          staff: staffMatch,
          pendingApprovalRequestId: undefined,
        },
      }));
      setActiveRole('admin');
      showToast(`مرحباً ${req.full_name} — تم تفعيل صلاحياتك الإدارية`);
    }
  };

  const handleClearPendingView = () => {
    setState((prev) => ({
      ...prev,
      authSession: {
        ...prev.authSession,
        pendingApprovalRequestId: undefined,
      },
    }));
  };

  const handlePassengerLogin = (payload: { name: string; phone: string }) => {
    const profile = {
      name: payload.name,
      phone: payload.phone,
      loggedInAt: getFormattedNow(),
    };
    setState((prev) => ({
      ...prev,
      authSession: {
        isAuthenticated: true,
        role: 'passenger',
        passenger: profile,
        pendingApprovalRequestId: undefined,
      },
    }));
    setActiveRole('passenger');
    void sendToGoogleSheets(state.settings.gsheetWebhookUrl, 'passenger_login', {
      name: profile.name,
      phone: profile.phone,
    });
    showToast(`أهلاً بك يا ${profile.name} في Twsila`);
  };

  const handleExistingDriverLogin = (driverId: string) => {
    const drv = state.drivers.find((d) => d.id === driverId);
    setState((prev) => ({
      ...prev,
      selectedDriverId: driverId,
      authSession: {
        isAuthenticated: true,
        role: 'driver',
        driverId,
        pendingApprovalRequestId: undefined,
      },
    }));
    setActiveRole('driver');
    if (drv) {
      showToast(`تم تسجيل الدخول بحساب كابتن ${drv.name}`);
    }
  };

  const handleOwnerLogin = () => {
    const ownerProfile: StaffProfile = {
      id: 'OWNER-AHMED',
      name: 'أحمد عبدالحميد (المالك)',
      codeOrEmail: '01022628521',
      permission: 'full_admin',
      createdAt: getFormattedNow(),
      isOwner: true,
    };
    setState((prev) => ({
      ...prev,
      authSession: {
        isAuthenticated: true,
        role: 'admin',
        staff: ownerProfile,
        pendingApprovalRequestId: undefined,
      },
    }));
    setActiveRole('admin');
    showToast('مرحباً أحمد عبدالحميد — تم فتح بوابة المالك');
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
    setState((prev) => ({
      ...prev,
      authSession: {
        ...prev.authSession,
        isAuthenticated: false,
      },
    }));
  };

  // Build simulated driver offers tailored to Kafr El-Sheikh vehicles (Toktok / Motorcycle / Car)
  const buildSimulatedOffers = (
    request: RideRequest,
    availableDrivers: Driver[],
    minWalletLimit: number,
    maxRadiusKm = 10
  ): DriverOffer[] => {
    const eligible = availableDrivers.filter(
      (d) =>
        d.status === 'active' &&
        d.isOnline &&
        !isDriverWalletBlocked(d.walletBalance, minWalletLimit) &&
        evaluateCaptainProximity(d, request, maxRadiusKm).eligible
    );

    const poolByVehicle: Record<
      VehicleType,
      { name: string; model: string; plate: string; color: string; rating: number; trips: number }[]
    > = {
      toktok: [
        {
          name: 'حمادة صبحي',
          model: 'توكتوك بجاج RE 2024',
          plate: 'ك ف ش 841',
          color: 'أسود / أصفر',
          rating: 4.9,
          trips: 612,
        },
        {
          name: 'سعيد عبد الله',
          model: 'توكتوك TVS كينج',
          plate: 'ك ف ش 319',
          color: 'أصفر',
          rating: 4.8,
          trips: 428,
        },
        {
          name: 'إبراهيم الشهاوي',
          model: 'توكتوك بجاج 2022',
          plate: 'ك ف ش 507',
          color: 'أسود',
          rating: 4.7,
          trips: 295,
        },
      ],
      motorcycle: [
        {
          name: 'أشرف المغازي',
          model: 'هوجان F250',
          plate: 'ل هـ س 612',
          color: 'أحمر',
          rating: 4.9,
          trips: 480,
        },
        {
          name: 'وليد الدسوقي',
          model: 'بجاج بوكسر 150',
          plate: 'ل هـ م 204',
          color: 'أسود',
          rating: 4.8,
          trips: 315,
        },
        {
          name: 'علاء رزق',
          model: 'دايون 4',
          plate: 'ل هـ أ 893',
          color: 'أزرق',
          rating: 4.7,
          trips: 220,
        },
      ],
      car: [
        {
          name: 'طارق عبد الحميد',
          model: 'هيونداي أكسنت RB 2022',
          plate: 'ل ط أ 519',
          color: 'فضي',
          rating: 4.9,
          trips: 382,
        },
        {
          name: 'إسلام نبيل',
          model: 'نيسان صني 2023',
          plate: 'ل م ي 248',
          color: 'أبيض',
          rating: 4.8,
          trips: 274,
        },
        {
          name: 'محمد صلاح الدين',
          model: 'شيفروليه أفيو 2021',
          plate: 'ل ب د 693',
          color: 'رمادي',
          rating: 4.7,
          trips: 195,
        },
      ],
    };

    const selectedPool = poolByVehicle[request.vehicleType];
    const matchingReal = eligible.find((d) => d.vehicleType === request.vehicleType);

    return selectedPool.map((sim, idx) => {
      const fareDelta =
        idx === 0
          ? 0
          : idx === 1
          ? 5
          : request.offeredFare < request.fairPrice
          ? 10
          : 5;

      return {
        id: `OFF-${Date.now()}-${idx}`,
        requestId: request.id,
        driverId: idx === 0 && matchingReal ? matchingReal.id : `sim-${request.vehicleType}-${idx}`,
        driverName: idx === 0 && matchingReal ? matchingReal.name : sim.name,
        avatarUrl: idx === 0 && matchingReal ? matchingReal.avatarUrl : undefined,
        carModel: idx === 0 && matchingReal ? matchingReal.carModel : sim.model,
        plateNumber: idx === 0 && matchingReal ? matchingReal.plateNumber : sim.plate,
        carColor: idx === 0 && matchingReal ? matchingReal.carColor : sim.color,
        rating: idx === 0 && matchingReal ? matchingReal.rating : sim.rating,
        totalTrips: idx === 0 && matchingReal ? matchingReal.completedTrips : sim.trips,
        etaMinutes: idx === 0 ? 3 : idx === 1 ? 5 : 7,
        proposedFare: Math.max(10, request.offeredFare + fareDelta),
        isPassengerPrice: fareDelta === 0,
        status: 'pending',
        createdAt: getShortTime(),
        source: 'simulated',
      };
    });
  };

  // PASSENGER ACTIONS
  const handleCreatePassengerRequest = (payload: {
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
        : calculateKfsFairPrice(est.distanceKm, payload.vehicleType, payload.tripScope);

    const sanitizedFare = Math.max(10, Math.round(Number(payload.offeredFare) || 0));
    const passengerName = state.authSession.passenger?.name || 'أنت (الراكب)';
    const passengerPhone = state.authSession.passenger?.phone;
    const hidePhoneNumber =
      payload.hidePhoneNumber ??
      state.authSession.passenger?.defaultHidePhoneNumber ??
      true;
    const isDelivery = payload.serviceType === 'delivery';
    const orderId = `${isDelivery ? 'PKG' : 'REQ'}-${Math.floor(100 + Math.random() * 899)}`;
    const otpCode = isDelivery ? String(Math.floor(1000 + Math.random() * 9000)) : undefined;
    const tripPin = String(Math.floor(1000 + Math.random() * 9000));
    const paymentMethod: OrderPaymentMethod = payload.paymentMethod ?? 'cash';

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

    const matchRadiusKm = state.settings.captainMatchRadiusKm ?? 10;
    const simOffers = buildSimulatedOffers(
      newReq,
      state.drivers,
      state.settings.minWalletLimit,
      matchRadiusKm
    );

    setState((prev) => ({
      ...prev,
      passengerActiveRequest: newReq,
      passengerOffers: simOffers,
      authSession: prev.authSession.passenger
        ? {
            ...prev.authSession,
            passenger: {
              ...prev.authSession.passenger,
              defaultHidePhoneNumber: hidePhoneNumber,
            },
          }
        : prev.authSession,
    }));
    void syncUpsertRide(newReq, undefined, schemaHintsRef.current.ridesCamel);
    void syncUpsertOffers(simOffers, schemaHintsRef.current.offersCamel);
    void dispatchGsheetWithMonitoring(
      state.settings.gsheetWebhookUrl,
      isDelivery ? 'delivery_requested' : 'ride_requested',
      {
        id: newReq.id,
        serviceType: newReq.serviceType,
        passengerName,
        passengerPhone: passengerPhone || '',
        vehicleType: newReq.vehicleType,
        tripScope: newReq.tripScope,
        pickup: `${newReq.pickupDistrict} (${newReq.pickupLandmark})`,
        dropoff: `${newReq.dropoffDistrict} (${newReq.dropoffLandmark})`,
        offeredFare: newReq.offeredFare,
        fairPrice: newReq.fairPrice,
        parcelSummary: newReq.parcelSummary || '',
        codAmount: newReq.codAmount || 0,
      }
    );

    const pickupSummary = `${getCenterById(newReq.pickupCenterId).name} - ${newReq.pickupDistrict}`;
    const dropoffSummary = `${getCenterById(newReq.dropoffCenterId).name} - ${newReq.dropoffDistrict}`;
    const riderId = passengerPhone || 'passenger';

    emitNotification(
      isDelivery ? 'delivery.searching.started' : 'ride.request.searching',
      {
        targetUserId: riderId,
        targetRole: 'sender_rider',
        serviceType: payload.serviceType,
        stateVersion: 1,
        metadata: {
          order_id: newReq.id,
          pickup_summary: pickupSummary,
          dropoff_summary: dropoffSummary,
          parcel_summary: newReq.parcelSummary,
          fare: newReq.offeredFare,
        },
      }
    );

    // Strict Proximity Filtering: Notify ONLY online captains in the same center OR within captain's chosen radius
    const eligibleDrivers = state.drivers.filter((d) => {
      const drvRadius = d.searchRadiusKm ?? matchRadiusKm;
      return (
        d.status === 'active' &&
        d.isOnline &&
        !isDriverWalletBlocked(d.walletBalance, state.settings.minWalletLimit) &&
        d.vehicleType === newReq.vehicleType &&
        evaluateCaptainProximity(d, newReq, drvRadius).eligible
      );
    });

    if (eligibleDrivers.length === 0) {
      emitNotification('admin.zone.surge_unfulfilled', {
        targetUserId: 'admin',
        targetRole: 'admin',
        serviceType: payload.serviceType,
        stateVersion: 1,
        metadata: {
          order_id: newReq.id,
          zone_id: newReq.pickupCenterId,
          zone_name: getCenterById(newReq.pickupCenterId).name,
          pending_count: 1,
        },
      });
    } else {
      eligibleDrivers.forEach((drv) => {
        const drvRadius = drv.searchRadiusKm ?? matchRadiusKm;
        const prox = evaluateCaptainProximity(drv, newReq, drvRadius);
        alertedRealtimeRideIdsRef.current.add(newReq.id);
        emitNotification(
          isDelivery ? 'captain.delivery.matched' : 'captain.request.matched',
          {
            targetUserId: drv.id,
            targetRole: 'captain',
            serviceType: payload.serviceType,
            stateVersion: 1,
            dedupeKey: `match:${newReq.id}:${drv.id}`,
            metadata: {
              order_id: newReq.id,
              zone_name: getCenterById(newReq.pickupCenterId).name,
              pickup_summary: pickupSummary,
              dropoff_summary: dropoffSummary,
              distance_km: newReq.distanceKm,
              pickup_distance_km: prox.distanceKm,
              captain_zone: prox.driverZoneLabel,
              fare: newReq.offeredFare,
              parcel_summary: newReq.parcelSummary,
              cod_amount: newReq.codAmount ?? 0,
              service_label: isDelivery ? 'توصيل طرد' : 'مشوار',
              cod_indicator: newReq.codEnabled
                ? `COD ${newReq.codAmount ?? 0} ج.م`
                : 'كاش مباشر',
            },
          }
        );
      });
    }

    // Feed simulated offers through notification coalescer (10s collapse_key)
    simOffers.forEach((off, idx) => {
      emitNotification('ride.bid.received', {
        targetUserId: riderId,
        targetRole: 'sender_rider',
        serviceType: payload.serviceType,
        stateVersion: 1,
        dedupeKey: `bid:${newReq.id}:${off.id}`,
        metadata: {
          order_id: newReq.id,
          actor_id: off.driverId,
          captain_name: off.driverName,
          vehicle_model: off.carModel,
          eta_minutes: off.etaMinutes,
          fare: off.proposedFare,
          collapse_key: `offers_${newReq.id}`,
          occurrence_count: idx + 1,
        },
      });
    });

    showToast(
      isDelivery
        ? 'تم إرسال طلب توصيل الطرد للمندوبين القريبين في كفر الشيخ'
        : 'تم إرسال طلبك للكباتن القريبين في كفر الشيخ'
    );
  };

  const handleUpdatePassengerFare = (newFare: number) => {
    const sanitized = Math.max(10, Math.round(Number(newFare) || 0));
    const current = state.passengerActiveRequest;
    if (current && current.status === 'bidding') {
      const nextVer = (current.stateVersion ?? 1) + 1;
      void syncUpsertRide(
        { ...current, offeredFare: sanitized, stateVersion: nextVer },
        undefined,
        schemaHintsRef.current.ridesCamel
      );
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
    }
    setState((prev) => {
      if (!prev.passengerActiveRequest || prev.passengerActiveRequest.status !== 'bidding') {
        return prev;
      }
      return {
        ...prev,
        passengerActiveRequest: {
          ...prev.passengerActiveRequest,
          offeredFare: sanitized,
          stateVersion: (prev.passengerActiveRequest.stateVersion ?? 1) + 1,
        },
      };
    });
  };

  const handleCancelPassengerRequest = () => {
    const current = state.passengerActiveRequest;
    if (current) {
      const nextVer = (current.stateVersion ?? 1) + 1;
      void syncUpsertRide(
        { ...current, status: 'cancelled', stateVersion: nextVer },
        undefined,
        schemaHintsRef.current.ridesCamel
      );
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
    setState((prev) => ({
      ...prev,
      passengerActiveRequest: null,
      passengerOffers: [],
    }));
    showToast('تم إلغاء الطلب');
  };

  const handleSkipRating = () => {
    setState((prev) => ({
      ...prev,
      passengerActiveRequest: null,
      passengerOffers: [],
    }));
  };

  const handleAcceptOffer = (offer: DriverOffer) => {
    const safeProposedFare = Math.max(10, Number(offer.proposedFare) || 0);
    const currentReq = state.passengerActiveRequest;
    const assignedDriver = state.drivers.find((d) => d.id === offer.driverId);
    const nowIso = new Date().toISOString();
    const ensuredTripPin =
      currentReq?.tripPin || String(Math.floor(1000 + Math.random() * 9000));

    if (
      currentReq &&
      currentReq.status === 'bidding' &&
      offer.requestId === currentReq.id
    ) {
      const nextVer = (currentReq.stateVersion ?? 1) + 1;
      const isDelivery = currentReq.serviceType === 'delivery';
      const updatedOffers: DriverOffer[] = state.passengerOffers.map((o) => ({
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
      void syncUpsertRide(updatedReq, undefined, schemaHintsRef.current.ridesCamel);
      void syncUpsertOffers(updatedOffers, schemaHintsRef.current.offersCamel);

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

      // P3 bid lost notice to other live bidding drivers
      state.passengerOffers
        .filter((o) => o.id !== offer.id && o.source === 'live_driver')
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
    }
    setState((prev) => {
      if (
        !prev.passengerActiveRequest ||
        prev.passengerActiveRequest.status !== 'bidding' ||
        offer.requestId !== prev.passengerActiveRequest.id
      ) {
        return prev;
      }
      const nextVer = (prev.passengerActiveRequest.stateVersion ?? 1) + 1;
      const updatedOffers: DriverOffer[] = prev.passengerOffers.map((o) => ({
        ...o,
        status: o.id === offer.id ? 'accepted' : 'rejected',
      }));
      const updatedReq: RideRequest = {
        ...prev.passengerActiveRequest,
        stateVersion: nextVer,
        status: 'driver_assigned',
        assignedDriverId: offer.driverId,
        assignedOffer: { ...offer, status: 'accepted', proposedFare: safeProposedFare },
        finalFare: safeProposedFare,
        tripPin: prev.passengerActiveRequest.tripPin || ensuredTripPin,
        assignedAt: nowIso,
        assignedCaptainLat: assignedDriver?.currentLat,
        assignedCaptainLng: assignedDriver?.currentLng,
        captainEnRouteConfirmed: false,
        noMovementWarned: false,
        noMovementWarningAt: undefined,
        autoReopenedReason: undefined,
      };
      return {
        ...prev,
        passengerActiveRequest: updatedReq,
        passengerOffers: updatedOffers,
      };
    });
    showToast(`تم قبول عرض كابتن ${offer.driverName} — الكابتن في الطريق إليك`);
  };

  const handleDeclineOffer = (offerId: string) => {
    const target = state.passengerOffers.find((o) => o.id === offerId);
    if (target) {
      void syncUpsertOffers(
        [{ ...target, status: 'rejected' }],
        schemaHintsRef.current.offersCamel
      );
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
      driverId: realDriver ? realDriver.id : assignedDriverId || 'sim-driver',
      driverName: realDriver
        ? realDriver.name
        : tripToFinish.assignedOffer?.driverName || 'كابتن الشريك',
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
          id: `TX-${9006 + prev.transactions.length}`,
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
        tripId: tripCode,
        serviceType: tripToFinish.serviceType ?? 'ride',
        driverName: realDriver.name,
        driverAvatarUrl: realDriver.avatarUrl,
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

  const handleUpdateTripStatus = (requestId: string, nextStatus: TripStatus) => {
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
      const {
        nextState,
        receipt,
        finishedTrip,
        completedTripRecord,
        updatedDriverRecord,
        newTxRecord,
      } = finalizeTripAndDeductCommission(state, target, nextStatus);
      setState(nextState);
      if (receipt) {
        setLastReceipt(receipt);
      }
      if (finishedTrip) {
        void syncUpsertRide(
          finishedTrip,
          completedTripRecord,
          schemaHintsRef.current.ridesCamel
        );
      }
      if (updatedDriverRecord) {
        void syncUpsertDriver(updatedDriverRecord, schemaHintsRef.current.driversCamel);
        if (isDriverWalletBlocked(updatedDriverRecord.walletBalance, state.settings.minWalletLimit)) {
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
        void syncUpsertTransaction(newTxRecord, schemaHintsRef.current.txCamel);
      }
      if (completedTripRecord) {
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
      setTimeout(() => {
        completingIdsRef.current.delete(requestId);
      }, 1000);
      return;
    }

    const updatedRide: RideRequest = {
      ...target,
      status: nextStatus,
      stateVersion: nextVer,
    };
    void syncUpsertRide(updatedRide, undefined, schemaHintsRef.current.ridesCamel);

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

    handleUpdateTripStatus(requestId, 'delivered');
    return { ok: true };
  };

  const handleFailDeliveryAndReturn = (
    requestId: string,
    reason: string,
    returnFee: number
  ) => {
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

    setState((prev) => ({
      ...prev,
      passengerActiveRequest:
        prev.passengerActiveRequest?.id === requestId
          ? updated
          : prev.passengerActiveRequest,
      openRequests: prev.openRequests.map((r) => (r.id === requestId ? updated : r)),
    }));
    void syncUpsertRide(updated, undefined, schemaHintsRef.current.ridesCamel);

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
    showToast('تم إطلاق تنبيه الطوارئ العاجل P0 لإدارة Twsila!');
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

    const nextHide = !(currentTarget.hidePhoneNumber ?? true);
    const updated: RideRequest = {
      ...currentTarget,
      hidePhoneNumber: nextHide,
      stateVersion: (currentTarget.stateVersion ?? 1) + 1,
    };

    void syncUpsertRide(updated, undefined, schemaHintsRef.current.ridesCamel);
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
      const senderToMark = readerRole === 'rider' ? 'captain' : 'rider';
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
      void syncMarkOrderMessagesRead(
        requestId,
        readerRole,
        schemaHintsRef.current.orderMessagesCamel
      );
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
    if (!trimmed) return;

    const currentTarget =
      state.passengerActiveRequest?.id === requestId
        ? state.passengerActiveRequest
        : state.openRequests.find((r) => r.id === requestId);

    const senderRole: 'rider' | 'captain' =
      sender === 'passenger' ? 'rider' : 'captain';
    const senderName =
      sender === 'passenger'
        ? currentTarget?.passengerName || state.authSession.passenger?.name || 'الراكب'
        : currentTarget?.assignedOffer?.driverName || selectedDriver?.name || 'الكابتن';
    const senderId =
      sender === 'passenger'
        ? currentTarget?.passengerPhone || 'passenger'
        : currentTarget?.assignedDriverId || state.selectedDriverId;
    const msgId = `MSG-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nowIso = new Date().toISOString();

    const orderMsg: OrderMessage = {
      id: msgId,
      orderId: requestId,
      senderId,
      senderRole,
      senderName,
      messageText: trimmed,
      quickTag,
      createdAt: nowIso,
      isRead: false,
    };

    setOrderMessagesByOrderId((prev) => ({
      ...prev,
      [requestId]: [...(prev[requestId] || []), orderMsg],
    }));
    void syncInsertOrderMessage(orderMsg, schemaHintsRef.current.orderMessagesCamel);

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
            ? currentTarget.assignedDriverId || state.selectedDriverId
            : currentTarget.passengerPhone || 'passenger',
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
      const targetThreadId =
        payload.threadId ||
        `SUP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const msgId = `SMSG-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const preview =
        trimmed || (sanitizedAttachment ? '📷 صورة مرفقة' : 'رسالة جديدة');

      const existingThread = supportThreadsRef.current.find(
        (t) => t.id === targetThreadId
      );
      const updatedThread: SupportThread = existingThread
        ? {
            ...existingThread,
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
            userId: payload.userId,
            userRole: payload.userRole,
            userName: payload.userName,
            userPhone: payload.userPhone,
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
        senderId: payload.userId,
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
        payload.senderName || state.authSession.staff?.name || 'إدارة Twsila';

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
      setSupportThreads((prev) =>
        prev.map((t) => {
          if (t.id !== threadId) return t;
          return readerRole === 'admin'
            ? { ...t, unreadForAdmin: 0 }
            : { ...t, unreadForUser: 0 };
        })
      );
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
      void syncMarkSupportMessagesRead(threadId, readerRole);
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
    const req = state.passengerActiveRequest;
    if (req) {
      const driverId = req.assignedDriverId;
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
        { ...req, ratingSubmitted: stars, ratingComment: comment },
        matchedCompleted
          ? { ...matchedCompleted, passengerRating: stars, passengerComment: comment }
          : undefined,
        schemaHintsRef.current.ridesCamel
      );
    }

    setState((prev) => {
      const currReq = prev.passengerActiveRequest;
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
          ? { ...ct, passengerRating: stars, passengerComment: comment }
          : ct
      );

      return {
        ...prev,
        drivers: updatedDrivers,
        completedTrips: updatedCompleted,
        passengerActiveRequest: null,
        passengerOffers: [],
      };
    });
    showToast('شكراً لتقييمك! نتمنى لك مشاوير آمنة في كفر الشيخ');
  };

  // DRIVER ACTIONS
  const handleToggleDriverOnline = (driverId: string) => {
    const target = state.drivers.find((d) => d.id === driverId);
    if (target) {
      void syncUpsertDriver(
        { ...target, isOnline: !target.isOnline },
        schemaHintsRef.current.driversCamel
      );
    }
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) =>
        d.id === driverId ? { ...d, isOnline: !d.isOnline } : d
      ),
    }));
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
    const target = state.drivers.find((d) => d.id === driverId);
    const updatedDriver: Driver | null = target
      ? {
          ...target,
          centerName: location.centerName,
          current_zone_id: location.zoneId,
          currentZoneName: location.zoneName,
          currentLat: location.lat,
          currentLng: location.lng,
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
            }
          : d
      ),
    }));
    if (updatedDriver) {
      void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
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

  const handleRegisterDriver = (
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
  ) => {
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

    const welcomeTx: WalletTransaction | null =
      bonusAmount > 0
        ? {
            id: `TX-${9006 + state.transactions.length}`,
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
    void syncUpsertDriver(newDriver, schemaHintsRef.current.driversCamel);
    if (welcomeTx) {
      void syncUpsertTransaction(welcomeTx, schemaHintsRef.current.txCamel);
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

  const handleDriverAcceptAtPassengerPrice = (req: RideRequest, driver: Driver) => {
    if (
      isDriverWalletBlocked(driver.walletBalance, state.settings.minWalletLimit) ||
      driver.status === 'suspended' ||
      req.status !== 'bidding' ||
      req.vehicleType !== driver.vehicleType
    ) {
      return;
    }

    const safeFare = Math.max(10, Math.round(Number(req.offeredFare) || 0));
    const offer = createOfferFromDriver(req, driver, safeFare);

    if (req.isFromPassengerMode) {
      setState((prev) => ({
        ...prev,
        passengerOffers: [
          offer,
          ...prev.passengerOffers.filter((o) => o.driverId !== driver.id),
        ],
      }));
      void syncUpsertOffers([offer], schemaHintsRef.current.offersCamel);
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
      setState((prev) => ({
        ...prev,
        openRequests: prev.openRequests.map((r) =>
          r.id === req.id && r.status === 'bidding' ? updatedReq : r
        ),
      }));
      void syncUpsertRide(updatedReq, undefined, schemaHintsRef.current.ridesCamel);
      void syncUpsertOffers([acceptedOffer], schemaHintsRef.current.offersCamel);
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

  const handleDriverSendCounterOffer = (
    req: RideRequest,
    driver: Driver,
    proposedFare: number
  ) => {
    const safeFare = Math.round(Number(proposedFare) || 0);
    if (
      isDriverWalletBlocked(driver.walletBalance, state.settings.minWalletLimit) ||
      driver.status === 'suspended' ||
      req.status !== 'bidding' ||
      req.vehicleType !== driver.vehicleType ||
      !Number.isFinite(safeFare) ||
      safeFare < 10
    ) {
      return;
    }

    const offer = createOfferFromDriver(req, driver, safeFare);

    if (req.isFromPassengerMode) {
      setState((prev) => ({
        ...prev,
        passengerOffers: [
          offer,
          ...prev.passengerOffers.filter((o) => o.driverId !== driver.id),
        ],
      }));
      void syncUpsertOffers([offer], schemaHintsRef.current.offersCamel);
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
      setState((prev) => ({
        ...prev,
        openRequests: prev.openRequests.map((r) =>
          r.id === req.id && r.status === 'bidding' ? updatedReq : r
        ),
      }));
      void syncUpsertRide(updatedReq, undefined, schemaHintsRef.current.ridesCamel);
      void syncUpsertOffers([acceptedOffer], schemaHintsRef.current.offersCamel);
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

      setState((prev) => ({
        ...prev,
        drivers: prev.drivers.map((d) => (d.id === captainId ? updatedDriver : d)),
        penaltyLogs: [logEntry, ...prev.penaltyLogs],
      }));
      void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
      void syncInsertPenaltyLog(logEntry);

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

  const handleCaptainCancelTrip = (
    requestId: string,
    driverId: string,
    reasonCategory: 'no_valid_reason' | 'emergency_or_rider_unreachable',
    notes: string
  ) => {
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
    void syncUpsertRide(reopened, undefined, schemaHintsRef.current.ridesCamel);
    void syncUpsertOffers(updatedOffers, schemaHintsRef.current.offersCamel);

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
          (reasonCategory === 'no_valid_reason' ? 'إلغاء من الكابتن' : 'ظرف طارئ / تعذر الوصول للراكب'),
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
    const riderName = state.authSession.passenger?.name || 'راكب Twsila';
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

    setState((prev) => ({
      ...prev,
      riderComplaints: [newComplaint, ...prev.riderComplaints],
      drivers: updatedDriver
        ? prev.drivers.map((d) => (d.id === updatedDriver!.id ? updatedDriver! : d))
        : prev.drivers,
    }));

    void syncUpsertRiderComplaint(newComplaint);
    if (updatedDriver) {
      void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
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
    showToast('تم إرسال شكواك لإدارة Twsila للمراجعة واتخاذ الإجراء اللازم');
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
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === captainId ? updated : d)),
    }));
    void syncUpsertDriver(updated, schemaHintsRef.current.driversCamel);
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
      const candidates: RideRequest[] = [
        ...(curr.passengerActiveRequest ? [curr.passengerActiveRequest] : []),
        ...curr.openRequests,
      ].filter((r) => r.status === 'driver_assigned' && Boolean(r.assignedAt));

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
  }, [emitNotification, showToast]);

  // ADMIN ACTIONS
  const handleSaveSettings = (next: PlatformSettings) => {
    setState((prev) => ({
      ...prev,
      settings: next,
    }));
    void syncUpsertSettings(
      next,
      schemaHintsRef.current.settingsRowId,
      schemaHintsRef.current.settingsCamel
    );
  };

  const handleTopUpDriver = (
    driverId: string,
    amount: number,
    method: TopUpMethod,
    note: string
  ) => {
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
      id: `TX-${9006 + state.transactions.length}`,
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

    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === driverId ? updatedDriver : d)),
      transactions: [newTx, ...prev.transactions],
    }));
    void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
    void syncUpsertTransaction(newTx, schemaHintsRef.current.txCamel);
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

  const handleSettleDriverCod = (driverId: string) => {
    const target = state.drivers.find((d) => d.id === driverId);
    if (!target || (target.codCashHeld ?? 0) <= 0) return;
    const updatedDriver: Driver = { ...target, codCashHeld: 0 };
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === driverId ? updatedDriver : d)),
    }));
    void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
    showToast(`تم تصفير عهدة تحصيل COD لكابتن ${target.name}`);
  };

  const handleReplenishRequests = () => {
    const stamp = Date.now();
    const freshSeeded: RideRequest[] = INITIAL_OPEN_REQUESTS.map((r, idx) => ({
      ...r,
      id: `${r.serviceType === 'delivery' ? 'PKG' : 'REQ'}-${Math.floor(510 + (stamp % 300) + idx)}`,
      stateVersion: 1,
      status: 'bidding',
      createdAt: 'الآن',
      chatMessages: [],
    }));
    setState((prev) => ({
      ...prev,
      openRequests: [
        ...prev.openRequests.filter(
          (r) => r.status !== 'completed' && r.status !== 'delivered' && r.status !== 'returned'
        ),
        ...freshSeeded,
      ],
    }));
    void Promise.all(
      freshSeeded.map((r) =>
        syncUpsertRide(r, undefined, schemaHintsRef.current.ridesCamel)
      )
    );
    showToast('تم جلب طلبات مشاوير وطرود جديدة في كفر الشيخ');
  };

  const handleToggleDriverStatus = (driverId: string) => {
    const target = state.drivers.find((d) => d.id === driverId);
    if (target) {
      const updatedDriver: Driver = {
        ...target,
        status: target.status === 'active' ? 'suspended' : 'active',
      };
      void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
    }
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) =>
        d.id === driverId
          ? { ...d, status: d.status === 'active' ? 'suspended' : 'active' }
          : d
      ),
    }));
  };

  const handleReviewDriverDoc = (driverId: string, docStatus: DriverDocStatus) => {
    const target = state.drivers.find((d) => d.id === driverId);
    if (!target) return;
    const updatedDriver: Driver = {
      ...target,
      docStatus,
      status: docStatus === 'rejected' ? 'suspended' : 'active',
    };
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === driverId ? updatedDriver : d)),
    }));
    void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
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
        doc_status_label: docStatus === 'verified' ? 'مستندات معتمدة وموثقة' : 'مرفوض — يلزم إعادة الرفع',
        doc_note:
          docStatus === 'verified'
            ? 'تم تفعيل حسابك للعمل في كفر الشيخ.'
            : 'تم إيقاف الحساب مؤقتاً لحين تحديث صورة الرخصة.',
      },
    });
    showToast(
      docStatus === 'verified'
        ? `تم توثيق مستند كابتن ${target.name} بنجاح`
        : `تم رفض مستند كابتن ${target.name} وإيقاف الحساب مؤقتاً`
    );
  };

  const handleChargeSubscription = (driverId: string) => {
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
      id: `TX-${9006 + state.transactions.length}`,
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

    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === driverId ? updatedDriver : d)),
      transactions: [newTx, ...prev.transactions],
    }));
    void syncUpsertDriver(updatedDriver, schemaHintsRef.current.driversCamel);
    void syncUpsertTransaction(newTx, schemaHintsRef.current.txCamel);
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

  const activeDriverTrip = useMemo(() => {
    if (
      state.passengerActiveRequest &&
      state.passengerActiveRequest.assignedDriverId === state.selectedDriverId &&
      ACTIVE_TRIP_STATUSES.includes(state.passengerActiveRequest.status)
    ) {
      return state.passengerActiveRequest;
    }
    return (
      state.openRequests.find(
        (r) =>
          r.assignedDriverId === state.selectedDriverId &&
          ACTIVE_TRIP_STATUSES.includes(r.status)
      ) || null
    );
  }, [state.passengerActiveRequest, state.openRequests, state.selectedDriverId]);

  const selectedDriver = useMemo(
    () => state.drivers.find((d) => d.id === state.selectedDriverId) || state.drivers[0],
    [state.drivers, state.selectedDriverId]
  );

  const activeCaptainRadiusKm =
    selectedDriver.searchRadiusKm ?? state.settings.captainMatchRadiusKm ?? 10;

  captainProximityRef.current = {
    selectedDriver,
    radiusKm: activeCaptainRadiusKm,
    minWalletLimit: state.settings.minWalletLimit,
    activeRole,
  };

  // Strict vehicle-type + proximity matching: only same center OR within captain's chosen radius (5 / 10 / 15 km)
  const driverFeedRequests = useMemo(() => {
    const radiusKm = activeCaptainRadiusKm;
    const candidates: Array<{ req: RideRequest; distanceKm: number }> = [];

    const tryPush = (req: RideRequest) => {
      if (req.status !== 'bidding' || req.vehicleType !== selectedDriver.vehicleType) {
        return;
      }
      const prox = evaluateCaptainProximity(selectedDriver, req, radiusKm);
      if (prox.eligible) {
        candidates.push({ req, distanceKm: prox.distanceKm });
      }
    };

    if (state.passengerActiveRequest) {
      tryPush(state.passengerActiveRequest);
    }
    for (const req of state.openRequests) {
      tryPush(req);
    }

    candidates.sort((a, b) => a.distanceKm - b.distanceKm);
    return candidates.map((c) => c.req);
  }, [
    state.passengerActiveRequest,
    state.openRequests,
    selectedDriver,
    activeCaptainRadiusKm,
  ]);

  const pendingPassengerOffers = useMemo(
    () => state.passengerOffers.filter((o) => o.status === 'pending'),
    [state.passengerOffers]
  );

  const submittedOfferRequestIds = useMemo(() => {
    return pendingPassengerOffers
      .filter((o) => o.driverId === state.selectedDriverId && o.source === 'live_driver')
      .map((o) => o.requestId);
  }, [pendingPassengerOffers, state.selectedDriverId]);

  const activeTripsCount =
    (state.passengerActiveRequest &&
    ACTIVE_TRIP_STATUSES.includes(state.passengerActiveRequest.status)
      ? 1
      : 0) +
    state.openRequests.filter((r) => ACTIVE_TRIP_STATUSES.includes(r.status)).length;

  const hasGsheetsConnected = Boolean(
    resolveGsheetWebhookUrl(state.settings.gsheetWebhookUrl)
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const criticalBannerNotif = useMemo(
    () => notifications.find((n) => n.priority === 'P0' && !n.acked) || null,
    [notifications]
  );

  const hasCriticalUnread = Boolean(criticalBannerNotif);

  const handleAckAndNavigate = (item: InAppNotificationItem) => {
    dispatcherRef.current?.confirmAck(item.eventId);
    setNotifications((prev) =>
      prev.map((n) =>
        n.id === item.id ? { ...n, read: true, acked: true } : n
      )
    );
    if (item.deepLink.startsWith('twsila://driver') || item.deepLink.startsWith('twsila://captain')) {
      setActiveRole('driver');
    } else if (item.deepLink.startsWith('twsila://admin')) {
      setActiveRole('admin');
    } else if (item.deepLink.startsWith('twsila://support')) {
      setActiveRole(item.targetRole === 'captain' ? 'driver' : 'passenger');
    } else if (
      item.deepLink.startsWith('twsila://order') ||
      item.deepLink.startsWith('twsila://delivery')
    ) {
      setActiveRole('passenger');
    }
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

  const pendingOwnerQueueCount = useMemo(
    () => state.registrationRequests.filter((r) => r.status === 'pending_approval').length,
    [state.registrationRequests]
  );

  const currentUserLabel =
    activeRole === 'passenger'
      ? state.authSession.passenger?.name
      : activeRole === 'driver'
      ? selectedDriver?.name
      : state.authSession.staff?.name;

  if (!state.authSession.isAuthenticated) {
    return (
      <>
        {toastMsg && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-950 text-lime-400 text-xs font-bold shadow-xl border border-slate-700 whitespace-nowrap">
            {toastMsg}
          </div>
        )}
        <AuthOnboarding
          drivers={state.drivers}
          settings={state.settings}
          hasGsheetsConnected={hasGsheetsConnected}
          pendingApprovalRequest={pendingApprovalRequest}
          pendingOwnerQueueCount={pendingOwnerQueueCount}
          onSubmitRegistration={handleSubmitRegistration}
          onEnterApprovedAccount={handleEnterApprovedAccount}
          onClearPendingView={handleClearPendingView}
          onPassengerLogin={handlePassengerLogin}
          onExistingDriverLogin={handleExistingDriverLogin}
          onOwnerLogin={handleOwnerLogin}
        />
      </>
    );
  }

  return (
    <div dir="rtl" className="min-h-screen bg-slate-100 text-slate-950 flex flex-col">
      <TopRoleBar
        activeRole={activeRole}
        onSelectRole={(role) => {
          setActiveRole(role);
          setState((prev) => ({
            ...prev,
            authSession: { ...prev.authSession, role },
          }));
        }}
        onResetDemo={handleResetDemo}
        onSignOut={handleSignOut}
        hasLivePassengerRequest={Boolean(
          state.passengerActiveRequest && state.passengerActiveRequest.status === 'bidding'
        )}
        liveOffersCount={pendingPassengerOffers.length}
        realtimeStatus={realtimeStatus}
        hasGsheetsConnected={hasGsheetsConnected}
        brandLogoUrl={state.settings.brandLogoUrl}
        currentUserLabel={currentUserLabel}
        unreadNotificationsCount={unreadNotificationsCount}
        hasCriticalUnread={hasCriticalUnread}
        onOpenNotifications={() => setShowNotifCenter(true)}
      />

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
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-950 text-lime-400 text-xs font-bold shadow-xl border border-slate-700 whitespace-nowrap">
          {toastMsg}
        </div>
      )}

      <NotificationCenter
        isOpen={showNotifCenter}
        onClose={() => setShowNotifCenter(false)}
        activeRole={activeRole}
        notifications={notifications}
        fallbackLogs={fallbackLogs}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        pushPermission={pushPermission}
        onRequestPushPermission={async () => {
          const perm = await requestBrowserPushPermission();
          setPushPermission(perm);
        }}
        onAckAndNavigate={handleAckAndNavigate}
        onMarkAllRead={() => {
          notifications.forEach((n) => dispatcherRef.current?.confirmAck(n.eventId));
          setNotifications((prev) =>
            prev.map((n) => ({ ...n, read: true, acked: true }))
          );
        }}
        onClearNotifications={() => {
          setNotifications([]);
          setFallbackLogs([]);
        }}
      />

      <main className="flex-1">
        {activeRole === 'passenger' && (
          <PassengerMode
            activeRequest={state.passengerActiveRequest}
            offers={pendingPassengerOffers}
            drivers={state.drivers}
            settings={state.settings}
            passengerProfile={state.authSession.passenger}
            orderMessages={
              state.passengerActiveRequest
                ? orderMessagesByOrderId[state.passengerActiveRequest.id] || []
                : []
            }
            onCreateRequest={handleCreatePassengerRequest}
            onUpdateOfferedFare={handleUpdatePassengerFare}
            onCancelRequest={handleCancelPassengerRequest}
            onAcceptOffer={handleAcceptOffer}
            onDeclineOffer={handleDeclineOffer}
            onAdvanceTripStatus={(nextStatus) =>
              state.passengerActiveRequest &&
              handleUpdateTripStatus(state.passengerActiveRequest.id, nextStatus)
            }
            onTogglePhonePrivacy={(reqId) => handleToggleRidePhonePrivacy(reqId)}
            onUpdateDefaultPhonePrivacy={handleUpdateDefaultPhonePrivacy}
            onSendChat={(text, sender, quickTag) =>
              state.passengerActiveRequest &&
              handleSendChat(state.passengerActiveRequest.id, text, sender, quickTag)
            }
            onMarkChatRead={(reqId) => handleMarkTripChatRead(reqId, 'rider')}
            onSubmitRating={handleSubmitRating}
            onSkipRating={handleSkipRating}
            onSwitchToDriver={() => setActiveRole('driver')}
            onTriggerSOS={handleTriggerSOS}
            onSubmitComplaint={handleSubmitRiderComplaint}
            supportThreads={supportThreads}
            supportMessagesByThreadId={supportMessagesByThreadId}
            onSendSupportMessage={handleSendSupportMessage}
            onMarkSupportThreadRead={(threadId) =>
              handleMarkSupportThreadRead(threadId, 'user')
            }
            onUpdateSupportThreadTopic={handleUpdateSupportThreadTopic}
          />
        )}

        {activeRole === 'driver' && (
          <DriverMode
            drivers={state.drivers}
            selectedDriverId={state.selectedDriverId}
            onSelectDriverId={(id) => {
              setLastReceipt(null);
              setState((prev) => ({ ...prev, selectedDriverId: id }));
            }}
            onToggleOnline={handleToggleDriverOnline}
            onUpdateDriverLocation={handleUpdateDriverLocation}
            onUpdateDriverRadius={handleUpdateDriverRadius}
            onRegisterDriver={(payload) => handleRegisterDriver(payload, false)}
            openRequests={driverFeedRequests}
            activeDriverTrip={activeDriverTrip}
            orderMessages={
              activeDriverTrip
                ? orderMessagesByOrderId[activeDriverTrip.id] || []
                : []
            }
            settings={state.settings}
            transactions={state.transactions}
            lastReceipt={lastReceipt}
            onClearReceipt={() => setLastReceipt(null)}
            onAcceptAtPassengerPrice={handleDriverAcceptAtPassengerPrice}
            onSendCounterOffer={handleDriverSendCounterOffer}
            onUpdateTripStatus={handleUpdateTripStatus}
            onConfirmCaptainEnRoute={handleConfirmCaptainEnRoute}
            onCaptainCancelTrip={handleCaptainCancelTrip}
            onVerifyDeliveryOtpAndComplete={handleVerifyDeliveryOtpAndComplete}
            onFailDeliveryAndReturn={handleFailDeliveryAndReturn}
            onSendChat={handleSendChat}
            onMarkChatRead={(reqId) => handleMarkTripChatRead(reqId, 'captain')}
            onSwitchToAdmin={() => setActiveRole('admin')}
            onSwitchToPassenger={() => setActiveRole('passenger')}
            onReplenishRequests={handleReplenishRequests}
            submittedOfferRequestIds={submittedOfferRequestIds}
            supportThreads={supportThreads}
            supportMessagesByThreadId={supportMessagesByThreadId}
            onSendSupportMessage={handleSendSupportMessage}
            onMarkSupportThreadRead={(threadId) =>
              handleMarkSupportThreadRead(threadId, 'user')
            }
            onUpdateSupportThreadTopic={handleUpdateSupportThreadTopic}
          />
        )}

        {activeRole === 'admin' && (
          <AdminDashboard
            drivers={state.drivers}
            completedTrips={state.completedTrips}
            activeTripsCount={activeTripsCount}
            transactions={state.transactions}
            settings={state.settings}
            staffProfile={state.authSession.staff}
            adminAlerts={adminAlerts}
            registrationRequests={state.registrationRequests}
            registrationAuditLog={state.registrationAuditLog}
            penaltyLogs={state.penaltyLogs}
            riderComplaints={state.riderComplaints}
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
            onChargeSubscription={handleChargeSubscription}
            onConfirmComplaintPenalty={handleConfirmComplaintPenalty}
            onDismissComplaint={handleDismissComplaint}
            onAdminManualPenalty={handleAdminManualPenalty}
            onResetCaptainPenalties={handleAdminResetCaptainPenalties}
            onRegisterDriver={(payload) => handleRegisterDriver(payload, false)}
            supabasePermissionDenied={supabasePermissionDenied}
            onRetrySupabaseSync={() => {
              void hydrateFromSupabase();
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
          />
        )}
      </main>
    </div>
  );
}
