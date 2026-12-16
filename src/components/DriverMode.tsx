import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  BellRing,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crosshair,
  EyeOff,
  Headphones,
  History,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  MessageSquare,
  Navigation,
  Package,
  Phone,
  Plus,
  Power,
  Receipt,
  RefreshCw,
  Repeat,
  RotateCcw,
  ShieldAlert,
  Snowflake,
  Star,
  User,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import {
  KFS_CENTERS,
  getCenterById,
  getVehicleOption,
  isDriverWalletBlocked,
} from '../data/kfsLocations';
import {
  KfsPlaceSuggestion,
  buildImmediateLocalPlace,
  calculateKfsPlacesDistance,
  fetchOsrmRoute,
  haversineKm,
  isWithinKafrElSheikh,
  reverseGeocodeKfs,
} from '../data/kfsPlaces';
import { normalizePhoneInput } from '../lib/authSecurity';
import {
  GPS_UNAVAILABLE_MESSAGE,
  captureAccurateGpsPosition,
  isValidCoordinatePair,
  resolveGoogleMapsLocationInput,
} from '../lib/locationUtils';
import {
  KFS_ADMIN_CENTERS_VECTOR,
  KfsZoneNode,
  evaluateCaptainProximity,
  findZoneNodeById,
  getZonesByCenterId,
  resolveCaptainCoordinates,
  resolveRequestPickupCoordinates,
} from '../data/kfsVectorZones';
import {
  Driver,
  OrderMessage,
  PlatformSettings,
  RideRequest,
  SupportMessage,
  SupportThread,
  SupportUserRole,
  TripPreferenceTag,
  TripReceipt,
  TripStatus,
  WalletTransaction,
} from '../types';
import { CaptainAvatar } from './CaptainAvatar';
import { unlockNotificationAudio } from '../notifications/sound';
import { SupportChatModal } from './SupportChatModal';
import { TripChatDrawer } from './TripChatDrawer';
import { TwsilaLiveMap } from './TwsilaLiveMap';
import { VehicleIcon } from './VehicleIcon';

interface DriverModeProps {
  driver: Driver;
  onToggleOnline: (driverId: string) => void;
  onUpdateDriverLocation: (
    driverId: string,
    location: {
      zoneId: string;
      zoneName: string;
      centerName: string;
      lat: number;
      lng: number;
    },
    opts?: { silent?: boolean }
  ) => void;
  onUpdateDriverRadius: (driverId: string, radiusKm: number) => void;
  openRequests: RideRequest[];
  activeDriverTrip: RideRequest | null;
  orderMessages?: OrderMessage[];
  settings: PlatformSettings;
  transactions: WalletTransaction[];
  lastReceipt: TripReceipt | null;
  onClearReceipt: () => void;
  onAcceptAtPassengerPrice: (request: RideRequest, driver: Driver) => void;
  onSendCounterOffer: (request: RideRequest, driver: Driver, proposedFare: number) => void;
  onUpdateTripStatus: (requestId: string, nextStatus: TripStatus) => void;
  onConfirmCaptainEnRoute?: (requestId: string) => void;
  onCaptainCancelTrip?: (
    requestId: string,
    driverId: string,
    reasonCategory: 'no_valid_reason' | 'emergency_or_rider_unreachable',
    notes: string
  ) => void;
  onVerifyDeliveryOtpAndComplete: (
    requestId: string,
    enteredOtp: string
  ) => { ok: boolean; error?: string };
  onFailDeliveryAndReturn: (
    requestId: string,
    reason: string,
    returnFee: number
  ) => void;
  onSendChat: (
    requestId: string,
    text: string,
    sender: 'passenger' | 'driver',
    quickTag?: string
  ) => void;
  onMarkChatRead?: (requestId: string) => void;
  submittedOfferRequestIds: string[];
  supportThreads?: SupportThread[];
  supportMessagesByThreadId?: Record<string, SupportMessage[]>;
  onSendSupportMessage?: (payload: {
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
  }) => string | void;
  onMarkSupportThreadRead?: (threadId: string) => void;
  onUpdateSupportThreadTopic?: (
    threadId: string,
    subjectCategory: string,
    orderId?: string
  ) => void;
  onRefreshRequests?: () => void;
  isRefreshingRequests?: boolean;
  requestsFetchError?: string | null;
  otherVehicleOpenCount?: number;
  onSignOut?: () => void;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  incomingOrderAlert?: { request: RideRequest; distanceKm: number } | null;
  onDismissIncomingAlert?: () => void;
  onSubmitCaptainRating?: (payload: {
    orderId: string;
    tripCode?: string;
    riderName: string;
    riderPhone?: string;
    captainId: string;
    captainName: string;
    stars: number;
    note: string;
  }) => void;
  riderRatingStatsByPhone?: Record<string, { avg: number; count: number }>;
}

const PREFERENCE_BADGE_MAP: Record<TripPreferenceTag, { label: string }> = {
  ac: { label: 'تكييف' },
  luggage: { label: 'معايا شنط' },
  large_parcel: { label: 'طرد كبير' },
  round_trip: { label: 'رايح جاي' },
};

export const DriverMode: React.FC<DriverModeProps> = ({
  driver,
  onToggleOnline,
  onUpdateDriverLocation,
  onUpdateDriverRadius,
  openRequests,
  activeDriverTrip,
  orderMessages = [],
  settings,
  transactions,
  lastReceipt,
  onClearReceipt,
  onAcceptAtPassengerPrice,
  onSendCounterOffer,
  onUpdateTripStatus,
  onConfirmCaptainEnRoute,
  onCaptainCancelTrip,
  onVerifyDeliveryOtpAndComplete,
  onFailDeliveryAndReturn,
  onSendChat,
  onMarkChatRead,
  submittedOfferRequestIds,
  supportThreads = [],
  supportMessagesByThreadId = {},
  onSendSupportMessage,
  onMarkSupportThreadRead,
  onUpdateSupportThreadTopic,
  onRefreshRequests,
  isRefreshingRequests = false,
  requestsFetchError = null,
  otherVehicleOpenCount = 0,
  onSignOut,
  soundEnabled = true,
  onToggleSound,
  incomingOrderAlert = null,
  onDismissIncomingAlert,
  onSubmitCaptainRating,
  riderRatingStatsByPhone = {},
}) => {
  const currentDriver = driver;
  const [feedScope, setFeedScope] = useState<'all' | 'nearby'>('all');
  const [counterOfferByReq, setCounterOfferByReq] = useState<Record<string, number>>({});
  const [expandedCounterReq, setExpandedCounterReq] = useState<string | null>(null);
  const [counterError, setCounterError] = useState<string | null>(null);
  const [completingTripId, setCompletingTripId] = useState<string | null>(null);
  const [showChat, setShowChat] = useState(false);
  const [showSupportChat, setShowSupportChat] = useState(false);
  const [showDriverMenu, setShowDriverMenu] = useState(false);
  const [showWalletHistoryModal, setShowWalletHistoryModal] = useState(false);
  const [walletHistoryFilter, setWalletHistoryFilter] = useState<'all' | 'credits' | 'debits'>('all');
  const [captainRatingStars, setCaptainRatingStars] = useState(5);
  const [captainRatingNote, setCaptainRatingNote] = useState('');

  useEffect(() => {
    setCaptainRatingStars(5);
    setCaptainRatingNote('');
  }, [lastReceipt?.tripId]);

  const normDriverPhone = normalizePhoneInput(currentDriver.phone || '');
  const captainSupportThreads = useMemo(
    () =>
      supportThreads.filter(
        (t) =>
          t.userRole === 'captain' &&
          (t.userId === currentDriver.id ||
            (Boolean(normDriverPhone) &&
              normalizePhoneInput(t.userPhone) === normDriverPhone))
      ),
    [supportThreads, currentDriver.id, normDriverPhone]
  );

  const unreadSupportCount = useMemo(
    () =>
      captainSupportThreads.reduce((sum, t) => sum + (t.unreadForUser || 0), 0),
    [captainSupportThreads]
  );

  const unreadRiderMessagesCount = useMemo(
    () => orderMessages.filter((m) => m.senderRole === 'rider' && !m.isRead).length,
    [orderMessages]
  );

  const handleMarkActiveTripChatRead = useCallback(() => {
    if (activeDriverTrip?.id) {
      onMarkChatRead?.(activeDriverTrip.id);
    }
  }, [activeDriverTrip?.id, onMarkChatRead]);

  const handleMarkSupportRead = useCallback(
    (threadId: string) => {
      onMarkSupportThreadRead?.(threadId);
    },
    [onMarkSupportThreadRead]
  );

  // Captain Active Location, Live GPS & Proximity Radius State
  const matchRadiusKm =
    currentDriver.searchRadiusKm ?? settings.captainMatchRadiusKm ?? 10;
  const captainCoords = useMemo(
    () => resolveCaptainCoordinates(currentDriver),
    [currentDriver]
  );
  const captainZonesInCenter = useMemo(
    () => getZonesByCenterId(captainCoords.centerId),
    [captainCoords.centerId]
  );
  const [showCaptainMapPicker, setShowCaptainMapPicker] = useState(false);
  const [showLocationPanel, setShowLocationPanel] = useState(false);
  const [isLocatingCaptainGps, setIsLocatingCaptainGps] = useState(false);
  const [captainGpsFocusNonce, setCaptainGpsFocusNonce] = useState(0);
  const [captainFocusTarget, setCaptainFocusTarget] = useState<{
    lat: number;
    lng: number;
    nonce: number;
    zoom?: number;
  } | null>(null);
  const captainFocusNonceRef = useRef(0);
  const [liveCaptainGpsCoords, setLiveCaptainGpsCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [captainLocationNotice, setCaptainLocationNotice] = useState<string | null>(null);
  const [showCaptainMapsInput, setShowCaptainMapsInput] = useState(false);
  const [captainMapsLinkInput, setCaptainMapsLinkInput] = useState('');
  const [captainMapsLinkError, setCaptainMapsLinkError] = useState<string | null>(null);
  const [isResolvingCaptainMapsLink, setIsResolvingCaptainMapsLink] = useState(false);
  const [captainOsrmRoute, setCaptainOsrmRoute] = useState<{
    key: string;
    distanceKm: number;
    estimatedMinutes: number;
    geometry: [number, number][];
    source: 'osrm' | 'haversine';
  } | null>(null);

  const onUpdateLocationRef = useRef(onUpdateDriverLocation);
  onUpdateLocationRef.current = onUpdateDriverLocation;
  const onRefreshRequestsRef = useRef(onRefreshRequests);
  onRefreshRequestsRef.current = onRefreshRequests;
  const currentDriverIdRef = useRef(currentDriver.id);
  currentDriverIdRef.current = currentDriver.id;

  useEffect(() => {
    onRefreshRequestsRef.current?.();
  }, []);

  const { nearbyCount, visibleRequests } = useMemo(() => {
    const items = openRequests.map((req) => ({
      req,
      proximity: evaluateCaptainProximity(currentDriver, req, matchRadiusKm),
    }));
    const inRadiusCount = items.filter((item) => item.proximity.eligible).length;
    const filtered =
      feedScope === 'nearby'
        ? items.filter((item) => item.proximity.eligible).map((item) => item.req)
        : openRequests;
    return {
      nearbyCount: inRadiusCount,
      visibleRequests: filtered,
    };
  }, [openRequests, currentDriver, matchRadiusKm, feedScope]);
  const captainGpsSeqRef = useRef(0);
  const captainGpsAbortRef = useRef<AbortController | null>(null);
  const bestCaptainGpsRef = useRef<{ accuracy: number; time: number }>({
    accuracy: Infinity,
    time: 0,
  });
  const lastGpsSyncRef = useRef<{ time: number; lat: number; lng: number }>({
    time: 0,
    lat: 0,
    lng: 0,
  });

  const hasActiveDriverTrip = Boolean(
    activeDriverTrip &&
      activeDriverTrip.status !== 'completed' &&
      activeDriverTrip.status !== 'delivered' &&
      activeDriverTrip.status !== 'returned' &&
      activeDriverTrip.status !== 'cancelled'
  );

  // Continuously update Captain's live (lat, lng) in Supabase while is_online = true OR active trip in progress
  useEffect(() => {
    if (!currentDriver.isOnline && !hasActiveDriverTrip) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        if (!isValidCoordinatePair(latitude, longitude)) return;

        const acc =
          typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0
            ? accuracy
            : Infinity;
        const best = bestCaptainGpsRef.current;
        if (best.accuracy <= 150 && Date.now() - best.time < 120000 && acc > 250) {
          return;
        }
        if (acc <= best.accuracy || Date.now() - best.time >= 120000) {
          bestCaptainGpsRef.current = { accuracy: acc, time: Date.now() };
        }

        setLiveCaptainGpsCoords({ lat: latitude, lng: longitude });
        if (!isWithinKafrElSheikh(latitude, longitude)) return;

        const now = Date.now();
        const prev = lastGpsSyncRef.current;
        const movedKm =
          prev.lat && prev.lng ? haversineKm(prev.lat, prev.lng, latitude, longitude) : Infinity;

        if (now - prev.time < 8000 && movedKm < 0.03) return;
        lastGpsSyncRef.current = { time: now, lat: latitude, lng: longitude };

        const resolved = await reverseGeocodeKfs(latitude, longitude, 'gps');
        onUpdateLocationRef.current(
          currentDriverIdRef.current,
          {
            zoneId: resolved.id,
            zoneName: resolved.name,
            centerName: resolved.centerName,
            lat: latitude,
            lng: longitude,
          },
          { silent: true }
        );
      },
      () => {
        // Fallback: captain can use manual "تحديد مكاني على الخريطة" or Google Maps link if GPS is disabled
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
      captainGpsAbortRef.current?.abort();
    };
  }, [currentDriver.isOnline, currentDriver.id, hasActiveDriverTrip]);

  // Delivery OTP & Return states
  const [otpInput, setOtpInput] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [showFailReturnBox, setShowFailReturnBox] = useState(false);
  const [failReason, setFailReason] = useState('المستلم لا يرد على الهاتف');
  const [returnFee, setReturnFee] = useState(15);

  // 4-Digit Trip Security PIN & Captain Cancel & 3-Min Movement Timer
  const [tripPinInput, setTripPinInput] = useState('');
  const [tripPinError, setTripPinError] = useState<string | null>(null);
  const [bypassTripPinForTest, setBypassTripPinForTest] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReasonCategory, setCancelReasonCategory] = useState<
    'no_valid_reason' | 'emergency_or_rider_unreachable'
  >('no_valid_reason');
  const [cancelNotes, setCancelNotes] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setTripPinInput('');
    setTripPinError(null);
    setCompletingTripId(null);
    setShowCancelModal(false);
    setCancelError(null);
    setCancelNotes('');
  }, [activeDriverTrip?.id, activeDriverTrip?.status]);

  useEffect(() => {
    if (
      !activeDriverTrip ||
      activeDriverTrip.status !== 'driver_assigned' ||
      activeDriverTrip.captainEnRouteConfirmed
    ) {
      return;
    }
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [
    activeDriverTrip?.id,
    activeDriverTrip?.status,
    activeDriverTrip?.captainEnRouteConfirmed,
  ]);

  // Wallet Top-Up Modal (Dynamic Admin-Configured Vodafone Cash / InstaPay)
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState<number>(100);
  const [topUpReference, setTopUpReference] = useState<string>('');
  const [copiedPhone, setCopiedPhone] = useState<'vodafone' | 'instapay' | null>(null);

  const vodafoneNumber = (settings.vodafoneCashNumber || '01022628521').trim();
  const instapayNumber = (settings.instapayNumber || vodafoneNumber || '01022628521').trim();
  const sameCollectionNumber = vodafoneNumber === instapayNumber;

  const handleCopyCollectionNumber = async (
    value: string,
    target: 'vodafone' | 'instapay'
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedPhone(target);
      setTimeout(() => setCopiedPhone(null), 2500);
    } catch {
      setCopiedPhone(target);
      setTimeout(() => setCopiedPhone(null), 2500);
    }
  };

  const isWalletInsufficient = isDriverWalletBlocked(
    currentDriver.walletBalance,
    settings.minWalletLimit
  );
  const isSuspended = currentDriver.status === 'suspended';
  const isBlocked = isWalletInsufficient || isSuspended;

  const driverAllTx = useMemo(
    () => transactions.filter((tx) => tx.driverId === currentDriver.id),
    [transactions, currentDriver.id]
  );
  const driverRecentTx = driverAllTx.slice(0, 5);
  const filteredWalletHistoryTx = useMemo(() => {
    if (walletHistoryFilter === 'credits') {
      return driverAllTx.filter((tx) => tx.amount >= 0);
    }
    if (walletHistoryFilter === 'debits') {
      return driverAllTx.filter((tx) => tx.amount < 0);
    }
    return driverAllTx;
  }, [driverAllTx, walletHistoryFilter]);
  const walletLedgerSummary = useMemo(() => {
    let totalCredits = 0;
    let totalDebits = 0;
    for (const tx of driverAllTx) {
      if (tx.amount >= 0) totalCredits += tx.amount;
      else totalDebits += Math.abs(tx.amount);
    }
    return {
      totalCredits: Math.round(totalCredits * 100) / 100,
      totalDebits: Math.round(totalDebits * 100) / 100,
    };
  }, [driverAllTx]);

  const getCounterValue = (req: RideRequest) => {
    return counterOfferByReq[req.id] ?? req.offeredFare + 5;
  };

  const adjustCounterValue = (req: RideRequest, increment: number) => {
    const base = counterOfferByReq[req.id] ?? req.offeredFare;
    setCounterError(null);
    setCounterOfferByReq((prev) => ({
      ...prev,
      [req.id]: Math.max(10, base + increment),
    }));
  };

  const currentVehicleOpt = getVehicleOption(currentDriver.vehicleType);

  const handleCaptainZoneNodeSelect = (node: KfsZoneNode) => {
    setCaptainLocationNotice(null);
    onUpdateDriverLocation(currentDriver.id, {
      zoneId: node.zone_id,
      zoneName: node.name_ar,
      centerName: node.center_name_ar,
      lat: node.lat,
      lng: node.lng,
    });
    setShowCaptainMapPicker(false);
  };

  const handleCaptainMapPinSelect = (
    place: KfsPlaceSuggestion,
    _target: 'pickup' | 'dropoff' | 'captain'
  ) => {
    setCaptainLocationNotice(null);
    onUpdateDriverLocation(currentDriver.id, {
      zoneId: place.id,
      zoneName: place.name,
      centerName: place.centerName,
      lat: place.lat,
      lng: place.lng,
    });
  };

  const handleCaptainCenterChange = (nextCenterId: string) => {
    setCaptainLocationNotice(null);
    const centerObj = KFS_ADMIN_CENTERS_VECTOR.find((c) => c.center_id === nextCenterId);
    const zones = getZonesByCenterId(nextCenterId);
    const primary = zones[0];
    if (primary) {
      onUpdateDriverLocation(currentDriver.id, {
        zoneId: primary.zone_id,
        zoneName: primary.name_ar,
        centerName: centerObj?.short_ar || primary.center_name_ar,
        lat: primary.lat,
        lng: primary.lng,
      });
    } else if (centerObj) {
      onUpdateDriverLocation(currentDriver.id, {
        zoneId: centerObj.center_id,
        zoneName: centerObj.short_ar,
        centerName: centerObj.short_ar,
        lat: centerObj.center_lat,
        lng: centerObj.center_lng,
      });
    }
  };

  const handleCaptainVillageChange = (nextZoneId: string) => {
    const zone = captainZonesInCenter.find((z) => z.zone_id === nextZoneId);
    if (zone) {
      handleCaptainZoneNodeSelect(zone);
    }
  };

  const handleCaptainGps = async () => {
    captainGpsAbortRef.current?.abort();
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    captainGpsAbortRef.current = controller;

    setCaptainLocationNotice(null);
    setIsLocatingCaptainGps(true);
    const reqSeq = ++captainGpsSeqRef.current;

    try {
      const gpsResult = await captureAccurateGpsPosition({
        signal: controller?.signal,
      });
      if (captainGpsSeqRef.current !== reqSeq) return;

      const { lat: latitude, lng: longitude, accuracy, isWeakAccuracy } = gpsResult;
      bestCaptainGpsRef.current = { accuracy, time: Date.now() };

      const immediate = buildImmediateLocalPlace(latitude, longitude, 'gps');
      setLiveCaptainGpsCoords({ lat: latitude, lng: longitude });
      setCaptainGpsFocusNonce((n) => n + 1);
      onUpdateDriverLocation(currentDriver.id, {
        zoneId: immediate.id,
        zoneName: immediate.name,
        centerName: immediate.centerName,
        lat: latitude,
        lng: longitude,
      });

      if (!isWithinKafrElSheikh(latitude, longitude)) {
        setCaptainLocationNotice(
          'تم تحديد موقعك الفعلي على الخريطة (تنبيه: موقعك خارج حدود كفر الشيخ).'
        );
      } else if (isWeakAccuracy) {
        setCaptainLocationNotice(
          'دقة إشارة الموقع ضعيفة نسبياً — يمكنك تحريك الدبوس أو لصق رابط Google Maps.'
        );
      }

      const resolved = await reverseGeocodeKfs(latitude, longitude, 'gps');
      if (captainGpsSeqRef.current !== reqSeq) return;
      onUpdateDriverLocation(currentDriver.id, {
        zoneId: resolved.id,
        zoneName: resolved.name,
        centerName: resolved.centerName,
        lat: latitude,
        lng: longitude,
      });
    } catch (err) {
      if (captainGpsSeqRef.current !== reqSeq) return;
      if (err instanceof Error && err.message === 'GPS_ABORTED') return;
      setCaptainLocationNotice(GPS_UNAVAILABLE_MESSAGE);
    } finally {
      if (captainGpsSeqRef.current === reqSeq) {
        setIsLocatingCaptainGps(false);
      }
    }
  };

  const handleApplyCaptainGoogleMapsLink = async () => {
    setCaptainMapsLinkError(null);
    setIsResolvingCaptainMapsLink(true);
    try {
      const parsed = await resolveGoogleMapsLocationInput(captainMapsLinkInput);
      if (!parsed.ok) {
        setCaptainMapsLinkError(
          parsed.error || 'تعذّر قراءة الإحداثيات من الرابط أو النص المدخل.'
        );
        return;
      }

      const lat = parsed.lat;
      const lng = parsed.lng;
      if (!isValidCoordinatePair(lat, lng)) {
        setCaptainMapsLinkError('الإحداثيات المستخرجة غير صالحة.');
        return;
      }
      captainGpsAbortRef.current?.abort();
      const reqSeq = ++captainGpsSeqRef.current;

      const immediate = buildImmediateLocalPlace(lat, lng, 'pin');
      onUpdateDriverLocation(currentDriver.id, {
        zoneId: immediate.id,
        zoneName: immediate.name,
        centerName: immediate.centerName,
        lat,
        lng,
      });
      setCaptainFocusTarget({
        lat,
        lng,
        nonce: ++captainFocusNonceRef.current,
        zoom: 17,
      });
      setCaptainMapsLinkInput('');
      setCaptainMapsLinkError(null);
      setShowCaptainMapsInput(false);

      if (!isWithinKafrElSheikh(lat, lng)) {
        setCaptainLocationNotice(
          'تم تحديد الموقع من الرابط (تنبيه: هذه الإحداثيات خارج حدود كفر الشيخ).'
        );
      } else {
        setCaptainLocationNotice(null);
      }

      const resolved = await reverseGeocodeKfs(lat, lng, 'pin');
      if (captainGpsSeqRef.current !== reqSeq) return;
      onUpdateDriverLocation(currentDriver.id, {
        zoneId: resolved.id,
        zoneName: resolved.name,
        centerName: resolved.centerName,
        lat,
        lng,
      });
    } finally {
      setIsResolvingCaptainMapsLink(false);
    }
  };

  // Active Trip Map Coordinates & OSRM Live Route from Captain Pin to Rider Pickup Pin
  const isActiveTripInProgress = Boolean(
    activeDriverTrip &&
      activeDriverTrip.status !== 'completed' &&
      activeDriverTrip.status !== 'delivered' &&
      activeDriverTrip.status !== 'returned'
  );

  const activeTripPickupPin = useMemo(() => {
    if (!isActiveTripInProgress || !activeDriverTrip) return null;
    const pCoords = resolveRequestPickupCoordinates(activeDriverTrip);
    return {
      lat: pCoords.lat,
      lng: pCoords.lng,
      label: `${getCenterById(activeDriverTrip.pickupCenterId).name} · ${
        activeDriverTrip.pickupDistrict
      }`,
    };
  }, [isActiveTripInProgress, activeDriverTrip]);

  const activeTripDropoffPin = useMemo(() => {
    if (!isActiveTripInProgress || !activeDriverTrip) return null;
    const dropCenter = getCenterById(activeDriverTrip.dropoffCenterId);
    const dropZone = findZoneNodeById(activeDriverTrip.dropoffZoneId);
    return {
      lat: activeDriverTrip.dropoffLat ?? dropZone?.lat ?? dropCenter.lat,
      lng: activeDriverTrip.dropoffLng ?? dropZone?.lng ?? dropCenter.lng,
      label: `${dropCenter.name} · ${activeDriverTrip.dropoffDistrict}`,
    };
  }, [isActiveTripInProgress, activeDriverTrip]);

  const captainRouteKey = useMemo(() => {
    if (!activeTripPickupPin) return null;
    return `${captainCoords.lat.toFixed(4)},${captainCoords.lng.toFixed(
      4
    )}->${activeTripPickupPin.lat.toFixed(4)},${activeTripPickupPin.lng.toFixed(4)}`;
  }, [captainCoords.lat, captainCoords.lng, activeTripPickupPin]);

  useEffect(() => {
    if (!activeTripPickupPin || !captainRouteKey) {
      setCaptainOsrmRoute(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const result = await fetchOsrmRoute(
        { lat: captainCoords.lat, lng: captainCoords.lng },
        { lat: activeTripPickupPin.lat, lng: activeTripPickupPin.lng },
        controller.signal
      );
      if (!controller.signal.aborted) {
        setCaptainOsrmRoute({
          key: captainRouteKey,
          ...result,
        });
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [captainCoords.lat, captainCoords.lng, activeTripPickupPin, captainRouteKey]);

  const captainPickupFallbackEst = useMemo(() => {
    if (!activeTripPickupPin) return null;
    return calculateKfsPlacesDistance(
      { lat: captainCoords.lat, lng: captainCoords.lng },
      { lat: activeTripPickupPin.lat, lng: activeTripPickupPin.lng }
    );
  }, [captainCoords.lat, captainCoords.lng, activeTripPickupPin]);

  const captainPickupRouteGeometry =
    captainOsrmRoute && captainRouteKey && captainOsrmRoute.key === captainRouteKey
      ? captainOsrmRoute.geometry
      : null;
  const captainPickupRouteSource =
    captainOsrmRoute && captainRouteKey && captainOsrmRoute.key === captainRouteKey
      ? captainOsrmRoute.source
      : 'haversine';
  const captainToPickupDistanceKm =
    captainOsrmRoute && captainRouteKey && captainOsrmRoute.key === captainRouteKey
      ? captainOsrmRoute.distanceKm
      : captainPickupFallbackEst?.distanceKm ?? null;
  const captainToPickupMinutes =
    captainOsrmRoute && captainRouteKey && captainOsrmRoute.key === captainRouteKey
      ? captainOsrmRoute.estimatedMinutes
      : captainPickupFallbackEst?.estimatedMinutes ?? null;

  const whatsappMessage = [
    `مرحباً إدارة TAWSELA، أرغب في تأكيد شحن محفظتي:`,
    `• اسم الكابتن: ${currentDriver.name}`,
    `• كود الكابتن: ${currentDriver.id}`,
    `• نوع المركبة: ${currentVehicleOpt.name}`,
    `• المبلغ المحوّل: ${topUpAmount || 0} ج.م`,
    `• رصيد المحفظة الحالي: ${currentDriver.walletBalance} ج.م`,
    topUpReference.trim() ? `• رقم العملية / ملاحظة: ${topUpReference.trim()}` : '',
    `برجاء إرفاق صورة إيصال التحويل لتأكيد الشحن.`,
  ]
    .filter(Boolean)
    .join('\n');

  const waDigits = vodafoneNumber.replace(/\D/g, '');
  const waTargetPhone = waDigits.startsWith('0') ? `2${waDigits}` : waDigits || '201022628521';
  const whatsappUrl = `https://wa.me/${waTargetPhone}?text=${encodeURIComponent(whatsappMessage)}`;

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6 flex flex-col lg:flex-row items-start justify-center gap-6">
      {/* Mobile Native Driver Shell */}
      <div className="w-full lg:w-[440px] shrink-0 bg-[#F8FAFC] sm:rounded-[28px] sm:border sm:border-slate-200 sm:shadow-xl overflow-hidden flex flex-col min-h-[calc(100vh-3.5rem)] sm:min-h-[760px] sm:max-h-[860px]">
        {/* Clean White & Lime Captain Header */}
        <div className="bg-white text-[#0F172A] p-4 space-y-3 shrink-0 border-b border-slate-200 shadow-xs">
          {/* Top Identity Row */}
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setShowDriverMenu(true)}
                aria-label="القائمة الجانبية"
                title="القائمة الجانبية"
                className="w-10 h-10 rounded-2xl bg-[#F8FAFC] hover:bg-[#B5F329]/25 border border-slate-200 text-[#0F172A] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <Menu className="w-4 h-4" />
              </button>
              <CaptainAvatar
                avatarUrl={currentDriver.avatarUrl}
                name={currentDriver.name}
                size="sm"
                tone="light"
                verified={currentDriver.docStatus === 'verified'}
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-black text-[#0F172A] truncate">
                  كابتن {currentDriver.name}
                </div>
                <div className="text-[11px] text-slate-600 font-semibold truncate">
                  {[currentVehicleOpt.shortName, currentDriver.plateNumber]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onToggleSound && (
                <button
                  type="button"
                  onClick={() => {
                    void unlockNotificationAudio();
                    onToggleSound();
                  }}
                  title={soundEnabled ? 'كتم صوت التنبيهات' : 'تفعيل رنين الطلبات'}
                  aria-label={soundEnabled ? 'كتم صوت التنبيهات' : 'تفعيل رنين الطلبات'}
                  aria-pressed={soundEnabled}
                  className={`min-h-[40px] px-2.5 py-1.5 rounded-2xl border text-[11px] font-black flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                    soundEnabled
                      ? 'bg-[#B5F329]/25 hover:bg-[#B5F329]/40 border-[#9FE01E] text-[#0F172A]'
                      : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-500'
                  }`}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 shrink-0" />
                  )}
                  <span>{soundEnabled ? 'الصوت' : 'مكتوم'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSupportChat(true)}
                title="دعم الإدارة"
                aria-label="تواصل مع الإدارة"
                className={`relative min-h-[40px] px-3 py-1.5 rounded-2xl border text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                  unreadSupportCount > 0
                    ? 'bg-[#0F172A] text-[#B5F329] border-[#B5F329]'
                    : 'bg-[#F8FAFC] hover:bg-slate-100 border-slate-200 text-[#0F172A]'
                }`}
              >
                <Headphones className="w-4 h-4 shrink-0" />
                <span>الإدارة</span>
                {unreadSupportCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#B5F329] text-[#0F172A] text-[10px] font-black font-mono-num flex items-center justify-center animate-pulse">
                    {unreadSupportCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Wallet Balance Card */}
          <div className="bg-[#F8FAFC] rounded-2xl px-4 py-3 flex items-center justify-between gap-2.5 border border-slate-200 shadow-xs">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-600 font-bold flex items-center gap-1.5">
                <span
                  className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                    isWalletInsufficient
                      ? 'bg-rose-100 text-rose-600'
                      : 'bg-[#B5F329] text-[#0F172A]'
                  }`}
                >
                  <Wallet className="w-3 h-3" />
                </span>
                <span>الرصيد المتاح</span>
                <span aria-hidden="true">·</span>
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-black ${
                    currentDriver.docStatus === 'verified'
                      ? 'bg-[#B5F329]/30 text-[#0F172A]'
                      : currentDriver.docStatus === 'rejected'
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {currentDriver.docStatus === 'verified'
                    ? 'موثق'
                    : currentDriver.docStatus === 'rejected'
                    ? 'مرفوض'
                    : 'مراجعة'}
                </span>
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span
                  className={`text-2xl font-black font-mono-num ${
                    isWalletInsufficient ? 'text-rose-600' : 'text-[#0F172A]'
                  }`}
                >
                  {currentDriver.walletBalance}{' '}
                  <span className="text-xs font-bold text-slate-600">ج.م</span>
                </span>
                <span className="text-[11px] text-slate-500 font-mono-num">
                  الحد {settings.minWalletLimit}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowWalletHistoryModal(true)}
                title="سجل حركات المحفظة"
                className="min-h-[44px] flex items-center gap-1 px-3 rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 text-[#0F172A] text-xs font-bold whitespace-nowrap cursor-pointer shadow-xs transition-colors"
              >
                <History className="w-3.5 h-3.5" />
                <span>السجل</span>
              </button>
              <button
                type="button"
                onClick={() => setShowTopUpModal(true)}
                className="min-h-[44px] flex items-center gap-1.5 px-3.5 rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-xs font-black whitespace-nowrap cursor-pointer shadow-xs transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>شحن</span>
              </button>
            </div>
          </div>

          {/* Large Primary Online / Offline Toggle Button */}
          <button
            type="button"
            disabled={isBlocked}
            onClick={() => {
              void unlockNotificationAudio();
              onToggleOnline(currentDriver.id);
            }}
            className={`w-full min-h-[50px] rounded-2xl flex items-center justify-center gap-2 text-sm font-black whitespace-nowrap transition-colors ${
              isBlocked
                ? 'bg-rose-50 text-rose-800 border border-rose-200 cursor-not-allowed'
                : currentDriver.isOnline
                ? 'bg-[#B5F329] hover:bg-[#A6E22E] text-[#0F172A] border border-[#9FE01E] cursor-pointer shadow-sm'
                : 'bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-300 cursor-pointer shadow-xs'
            }`}
          >
            <Power className="w-4 h-4 shrink-0" />
            <span>
              {isBlocked
                ? isWalletInsufficient
                  ? 'حساب مقيد — يرجى شحن الرصيد'
                  : 'حساب مقيد — مراجعة الإدارة'
                : currentDriver.isOnline
                ? 'متاح لاستقبال الطلبات'
                : 'غير متاح — اضغط للتفعيل'}
            </span>
          </button>

          {/* Compact Location & Reliability Accordion Bar */}
          {(() => {
            const penaltyPts = currentDriver.penaltyPoints ?? 0;
            const reliability = currentDriver.reliabilityScore ?? 100;
            return (
              <div className="bg-[#F8FAFC] rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <button
                  type="button"
                  onClick={() => setShowLocationPanel((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px] cursor-pointer hover:bg-slate-100/70 transition-colors"
                >
                  <div className="flex items-center gap-1.5 min-w-0 text-[#0F172A] font-bold">
                    <span className="w-5 h-5 rounded-md bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0">
                      <MapPin className="w-3 h-3" />
                    </span>
                    <span className="truncate">{captainCoords.zoneLabel}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono-num shrink-0 text-slate-700">{matchRadiusKm} كم</span>
                    <span className="text-slate-400">·</span>
                    <span
                      className={`font-mono-num shrink-0 ${
                        penaltyPts > 0 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      التزام {reliability}%
                    </span>
                  </div>
                  <span className="flex items-center gap-1 text-[#0F172A] font-black shrink-0">
                    <span>الموقع والنطاق</span>
                    {showLocationPanel ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>

                {showLocationPanel && (
                  <div className="p-3 pt-2.5 border-t border-slate-200 bg-white space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600 font-bold">
                        نقاط الجزاء:{' '}
                        <strong className="font-mono-num text-[#0F172A]">{penaltyPts}</strong>
                      </span>
                      <div className="flex items-center gap-1 shrink-0" role="group" aria-label="نطاق البحث">
                        {[5, 10, 15].map((rKm) => (
                          <button
                            key={rKm}
                            type="button"
                            onClick={() => onUpdateDriverRadius(currentDriver.id, rKm)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-black font-mono-num border transition-colors cursor-pointer ${
                              matchRadiusKm === rKm
                                ? 'bg-[#B5F329] text-[#0F172A] border-[#9FE01E]'
                                : 'bg-[#F8FAFC] text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {rKm} كم
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        aria-label="المركز الحالي للكابتن"
                        value={captainCoords.centerId}
                        onChange={(e) => handleCaptainCenterChange(e.target.value)}
                        className="w-full h-9 px-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#0F172A] text-[11px] font-bold focus:outline-none focus:border-[#0F172A]"
                      >
                        {KFS_ADMIN_CENTERS_VECTOR.map((c) => (
                          <option key={c.center_id} value={c.center_id}>
                            مركز {c.short_ar}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="القرية أو الحي الحالي للكابتن"
                        value={
                          captainZonesInCenter.some((z) => z.zone_id === captainCoords.zoneId)
                            ? captainCoords.zoneId
                            : captainZonesInCenter[0]?.zone_id || ''
                        }
                        onChange={(e) => handleCaptainVillageChange(e.target.value)}
                        className="w-full h-9 px-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#0F172A] text-[11px] font-bold focus:outline-none focus:border-[#0F172A]"
                      >
                        {captainZonesInCenter.map((z) => (
                          <option key={z.zone_id} value={z.zone_id}>
                            {z.name_ar}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={handleCaptainGps}
                        disabled={isLocatingCaptainGps}
                        className="h-9 px-2.5 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[11px] font-black text-[#0F172A] flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        {isLocatingCaptainGps ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Crosshair className="w-3.5 h-3.5" />
                        )}
                        <span>{isLocatingCaptainGps ? 'جاري التحديد...' : 'موقعي GPS'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowCaptainMapPicker((v) => !v)}
                        className={`lg:hidden h-9 px-2.5 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                          showCaptainMapPicker
                            ? 'bg-[#B5F329] text-[#0F172A] border-[#9FE01E]'
                            : 'bg-[#F8FAFC] hover:bg-slate-100 text-[#0F172A] border-slate-200'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{showCaptainMapPicker ? 'إخفاء الخريطة' : 'على الخريطة'}</span>
                      </button>
                      <div className="hidden lg:flex items-center justify-center text-[10px] font-semibold text-slate-500">
                        حدد الدبوس على الخريطة ←
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCaptainMapsLinkError(null);
                          setShowCaptainMapsInput((v) => !v);
                        }}
                        className="text-[11px] font-bold text-[#0F172A] hover:text-slate-700 flex items-center gap-1 cursor-pointer"
                      >
                        <Link2 className="w-3 h-3" />
                        <span>
                          {showCaptainMapsInput
                            ? 'إخفاء رابط Google Maps'
                            : 'أو الصق رابط Google Maps'}
                        </span>
                      </button>

                      {showCaptainMapsInput && (
                        <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-2 space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              dir="ltr"
                              value={captainMapsLinkInput}
                              onChange={(e) => {
                                setCaptainMapsLinkInput(e.target.value);
                                setCaptainMapsLinkError(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleApplyCaptainGoogleMapsLink();
                                }
                              }}
                              placeholder="https://maps.google.com/?q=31.1107,30.9388"
                              className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-slate-200 bg-white text-[11px] font-mono-num text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F172A]"
                            />
                            <button
                              type="button"
                              onClick={handleApplyCaptainGoogleMapsLink}
                              disabled={isResolvingCaptainMapsLink}
                              className="h-8 px-2.5 rounded-lg bg-[#B5F329] hover:bg-[#A6E22E] text-[#0F172A] text-[10px] font-black shrink-0 cursor-pointer flex items-center"
                            >
                              {isResolvingCaptainMapsLink ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                'تطبيق'
                              )}
                            </button>
                          </div>
                          {captainMapsLinkError && (
                            <p className="text-[10px] font-bold text-rose-600 leading-snug">
                              {captainMapsLinkError}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {captainLocationNotice && (
                      <p className="text-[11px] font-bold text-amber-700 leading-snug">
                        {captainLocationNotice}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#F8FAFC]">
          {showCaptainMapPicker && !isActiveTripInProgress && (
            <div className="lg:hidden">
              <TwsilaLiveMap
                mode="captain"
                compactMobile
                captainLocation={{
                  lat: captainCoords.lat,
                  lng: captainCoords.lng,
                  centerId: captainCoords.centerId,
                  zoneId: captainCoords.zoneId,
                  label: captainCoords.zoneLabel,
                }}
                captainRadiusKm={matchRadiusKm}
                nearbyOrders={visibleRequests}
                liveGpsCoords={liveCaptainGpsCoords}
                onPinMoveSelect={handleCaptainMapPinSelect}
                onQuickGps={handleCaptainGps}
                isLocatingGps={isLocatingCaptainGps}
                gpsFocusNonce={captainGpsFocusNonce}
                focusTarget={captainFocusTarget}
              />
            </div>
          )}

          {isActiveTripInProgress && activeDriverTrip && (
            <div className="lg:hidden">
              <TwsilaLiveMap
                mode="captain"
                compactMobile
                isActiveTrip
                captainLocation={{
                  lat: captainCoords.lat,
                  lng: captainCoords.lng,
                  centerId: captainCoords.centerId,
                  zoneId: captainCoords.zoneId,
                  label: captainCoords.zoneLabel,
                }}
                activeTripPickup={activeTripPickupPin}
                activeTripDropoff={activeTripDropoffPin}
                routeGeometry={captainPickupRouteGeometry}
                routeSource={captainPickupRouteSource}
                liveGpsCoords={liveCaptainGpsCoords}
                distanceKm={captainToPickupDistanceKm}
                estimatedMinutes={captainToPickupMinutes}
                onQuickGps={handleCaptainGps}
                isLocatingGps={isLocatingCaptainGps}
                gpsFocusNonce={captainGpsFocusNonce}
              />
            </div>
          )}
          {isWalletInsufficient && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm font-extrabold text-rose-900">
                    رصيد محفظتك غير كافٍ، يرجى شحن المحفظة لاستقبال الطلبات
                  </div>
                  <p className="text-xs text-rose-700 leading-relaxed">
                    رصيدك الحالي ({currentDriver.walletBalance} ج.م) أقل من الحد الأدنى المسموح
                    به ({settings.minWalletLimit} ج.م). حوّل على {vodafoneNumber} وأرسل الإيصال.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShowTopUpModal(true)}
                  className="h-10 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black cursor-pointer transition-colors"
                >
                  شحن المحفظة الآن
                </button>
                <button
                  type="button"
                  onClick={() => setShowSupportChat(true)}
                  className="h-10 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#0F172A] text-xs font-bold cursor-pointer transition-colors"
                >
                  مراسلة دعم الإدارة
                </button>
              </div>
            </div>
          )}

          {isSuspended && !isWalletInsufficient && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-rose-900 font-extrabold text-sm">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <span>
                  {currentDriver.accountStatus === 'suspended_review'
                    ? 'تم إيقاف الحساب للمراجعة بسبب نقاط الجزاء / الشكاوى'
                    : 'تم إيقاف حساب الكابتن مؤقتاً'}
                </span>
              </div>
              <p className="text-xs text-rose-700">
                نقاط الجزاء الحالية: {currentDriver.penaltyPoints ?? 0} · الشكاوى:{' '}
                {currentDriver.complaintsCount ?? 0}. يرجى المراجعة وتفعيل الحساب من لوحة الإدارة.
              </p>
            </div>
          )}

          {!isSuspended && currentDriver.accountStatus === 'warning' && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs">
                <div className="font-extrabold text-amber-900">
                  تنبيه التزام الكابتن ({currentDriver.penaltyPoints ?? 0} /{' '}
                  {settings.penaltySuspendThreshold ?? 50} نقطة)
                </div>
                <p className="text-amber-800 leading-relaxed">
                  يرجى التحرك فور قبول الطلب وعدم الإلغاء بدون عذر لتجنب الإيقاف التلقائي للمراجعة.
                </p>
              </div>
            </div>
          )}

          {/* Incoming New Order Alert Banner (when online + new matching order arrives) */}
          {incomingOrderAlert && currentDriver.isOnline && !isBlocked && (
            <div className="bg-[#0F172A] text-white rounded-2xl border-2 border-[#B5F329] p-4 space-y-3 shadow-lg">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-9 h-9 rounded-xl bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0 animate-bounce">
                    <BellRing className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="text-xs font-black text-[#B5F329] flex items-center gap-1.5">
                      <span>طلب جديد وارد الآن!</span>
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-bold text-slate-200">
                        {soundEnabled ? 'رنين مفعل' : 'مكتوم'}
                      </span>
                    </div>
                    <div className="text-sm font-black text-white">
                      {incomingOrderAlert.request.passengerName} · يبعد {incomingOrderAlert.distanceKm} كم
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-[#B5F329] text-[#0F172A] text-sm font-black font-mono-num shrink-0">
                  {incomingOrderAlert.request.offeredFare} ج.م
                </span>
              </div>
              <div className="text-xs text-slate-200 space-y-1 bg-slate-900/80 rounded-xl p-2.5 border border-slate-700">
                <div className="truncate">
                  من: <strong className="text-white">{incomingOrderAlert.request.pickupDistrict}</strong>
                </div>
                <div className="truncate">
                  إلى: <strong className="text-white">{incomingOrderAlert.request.dropoffDistrict}</strong>
                </div>
              </div>
              <div className="grid grid-cols-5 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const req = incomingOrderAlert.request;
                    onDismissIncomingAlert?.();
                    onAcceptAtPassengerPrice(req, currentDriver);
                  }}
                  className="col-span-3 h-10 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0F172A] text-xs font-black cursor-pointer transition-colors"
                >
                  قبول فوري ({incomingOrderAlert.request.offeredFare} ج.م)
                </button>
                <button
                  type="button"
                  onClick={() => onDismissIncomingAlert?.()}
                  className="col-span-2 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer transition-colors"
                >
                  عرض بالقائمة
                </button>
              </div>
            </div>
          )}

          {lastReceipt && (
            <div className="bg-white border-2 border-emerald-500 rounded-2xl p-4 space-y-3 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-700 font-extrabold text-sm">
                  <Receipt className="w-5 h-5" />
                  <span>إيصال تسوية المشوار #{lastReceipt.tripId}</span>
                </div>
                <button
                  type="button"
                  onClick={onClearReceipt}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  إغلاق
                </button>
              </div>

              <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <CaptainAvatar
                  avatarUrl={lastReceipt.driverAvatarUrl || currentDriver.avatarUrl}
                  name={lastReceipt.driverName || currentDriver.name}
                  size="sm"
                  tone="light"
                  verified
                />
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-900 truncate">
                    كابتن {lastReceipt.driverName || currentDriver.name}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {lastReceipt.pickupLabel} ← {lastReceipt.dropoffLabel}
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 rounded-xl p-3 space-y-2 text-xs border border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">
                    {lastReceipt.serviceType === 'delivery'
                      ? 'أجرة التوصيل المحصلة'
                      : 'إجمالي الكاش المحصّل من الراكب'}
                  </span>
                  <span className="font-extrabold text-slate-900 font-mono-num text-sm">
                    {lastReceipt.totalCashCollected} ج.م
                  </span>
                </div>
                {lastReceipt.serviceType === 'delivery' &&
                  Boolean(lastReceipt.codCollected) && (
                    <div className="flex items-center justify-between">
                      <span className="text-amber-800 font-semibold">
                        عهدة تحصيل قيمة الطرد (COD)
                      </span>
                      <span className="font-extrabold text-amber-800 font-mono-num">
                        +{lastReceipt.codCollected} ج.م
                      </span>
                    </div>
                  )}
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">
                    {lastReceipt.revenueModel === 'percentage'
                      ? `عمولة التطبيق (${lastReceipt.commissionRate}%)`
                      : 'عمولة التطبيق (اشتراك ثابت)'}
                  </span>
                  <span className="font-bold text-rose-600 font-mono-num">
                    -{lastReceipt.commissionDeducted} ج.م
                  </span>
                </div>
                <div className="border-t border-slate-200 pt-2 flex items-center justify-between">
                  <span className="font-bold text-emerald-800">صافي ربح الكابتن</span>
                  <span className="font-extrabold text-emerald-700 font-mono-num text-sm">
                    {lastReceipt.driverNetProfit} ج.م
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-slate-600">رصيد المحفظة الجديد</span>
                  <span
                    className={`font-extrabold font-mono-num ${
                      isDriverWalletBlocked(lastReceipt.newWalletBalance, settings.minWalletLimit)
                        ? 'text-rose-600'
                        : 'text-slate-900'
                    }`}
                  >
                    {lastReceipt.newWalletBalance} ج.م
                  </span>
                </div>
              </div>

              {/* Captain -> Rider Mutual Post-Trip Rating Prompt */}
              {onSubmitCaptainRating && lastReceipt.orderId && !lastReceipt.ratingSubmittedByCaptain ? (
                <div className="rounded-xl bg-[#F8FAFC] border border-[#B5F329] p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-[#0F172A]">
                      تقييم الراكب ({lastReceipt.passengerName || 'العميل'})
                    </span>
                    <span className="text-[11px] font-bold text-slate-500">1 إلى 5 نجوم</span>
                  </div>
                  <div className="flex items-center justify-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setCaptainRatingStars(star)}
                        aria-label={`تقييم الراكب ${star} نجوم`}
                        className="p-1 cursor-pointer"
                      >
                        <Star
                          className={`w-6 h-6 ${
                            star <= captainRatingStars
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    value={captainRatingNote}
                    onChange={(e) => setCaptainRatingNote(e.target.value)}
                    placeholder="أضف ملاحظة أو شكوى عن الراكب (اختياري)..."
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#0F172A]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSubmitCaptainRating({
                          orderId: lastReceipt.orderId!,
                          tripCode: lastReceipt.tripId,
                          riderName: lastReceipt.passengerName || 'الراكب',
                          riderPhone: lastReceipt.passengerPhone,
                          captainId: currentDriver.id,
                          captainName: currentDriver.name,
                          stars: captainRatingStars,
                          note: captainRatingNote,
                        });
                      }}
                      className="h-9 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0F172A] text-xs font-black cursor-pointer transition-colors"
                    >
                      إرسال تقييم الراكب
                    </button>
                    <button
                      type="button"
                      onClick={onClearReceipt}
                      className="h-9 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-bold cursor-pointer"
                    >
                      تخطي
                    </button>
                  </div>
                </div>
              ) : lastReceipt.ratingSubmittedByCaptain ? (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-black text-emerald-800 text-center">
                  ✓ تم إرسال تقييمك للراكب وحفظه للإدارة
                </div>
              ) : null}
            </div>
          )}

          {/* ACTIVE ASSIGNED RIDE OR PARCEL DELIVERY EXECUTION */}
          {activeDriverTrip &&
          activeDriverTrip.status !== 'completed' &&
          activeDriverTrip.status !== 'delivered' &&
          activeDriverTrip.status !== 'returned' &&
          activeDriverTrip.status !== 'cancelled' ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#0F172A] flex items-center gap-1.5">
                    {activeDriverTrip.serviceType === 'delivery' && (
                      <Package className="w-3.5 h-3.5 text-amber-600" />
                    )}
                    <span>
                      {activeDriverTrip.serviceType === 'delivery'
                        ? 'توصيل طرد نشط'
                        : 'مشوار نشط الآن'}
                    </span>
                  </div>
                  <h2 className="text-base font-black text-[#0F172A] mt-0.5 truncate">
                    {activeDriverTrip.serviceType === 'delivery'
                      ? `المرسل: ${activeDriverTrip.passengerName}`
                      : activeDriverTrip.passengerName}
                  </h2>
                </div>
                <div className="px-3.5 py-2 rounded-2xl bg-[#F8FAFC] border border-slate-200 shadow-xs text-left shrink-0">
                  <div className="text-[10px] text-slate-500 font-bold">الأجرة</div>
                  <div className="text-lg font-black text-[#0F172A] font-mono-num flex items-baseline gap-1">
                    <span className="px-1.5 py-0.5 rounded-lg bg-[#B5F329] text-[#0F172A]">
                      {activeDriverTrip.finalFare ?? activeDriverTrip.offeredFare}
                    </span>
                    <span className="text-[11px] font-bold">ج.م</span>
                  </div>
                </div>
              </div>

              {/* Clean Step-by-Step Progress Bar */}
              {activeDriverTrip.serviceType !== 'delivery' && (() => {
                const stepIdx =
                  activeDriverTrip.status === 'driver_assigned'
                    ? 0
                    : activeDriverTrip.status === 'arrived'
                    ? 1
                    : 2;
                const steps = ['وصلت للراكب', 'بدء المشوار', 'إنهاء واستلام الكاش'];
                return (
                  <div className="grid grid-cols-3 gap-1.5 bg-[#F8FAFC] p-1.5 rounded-2xl border border-slate-200">
                    {steps.map((label, idx) => (
                      <div
                        key={label}
                        className={`py-1.5 px-2 rounded-xl text-center text-[10px] font-black transition-colors ${
                          idx === stepIdx
                            ? 'bg-[#B5F329] text-[#0F172A] shadow-xs'
                            : idx < stepIdx
                            ? 'bg-[#B5F329]/25 text-[#0F172A]'
                            : 'text-slate-400'
                        }`}
                      >
                        {idx + 1}. {label}
                      </div>
                    ))}
                  </div>
                );
              })()}

              {activeDriverTrip.serviceType === 'delivery' && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1.5">
                  <div className="font-extrabold text-amber-950 flex items-center justify-between gap-2">
                    <span>{activeDriverTrip.parcelSummary || 'طرد / أمانة'}</span>
                    {activeDriverTrip.codEnabled && activeDriverTrip.codAmount ? (
                      <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-mono-num font-black">
                        COD: {activeDriverTrip.codAmount} ج.م
                      </span>
                    ) : null}
                  </div>
                  <div className="text-amber-900">
                    المستلم: <strong>{activeDriverTrip.recipientName || '—'}</strong>
                    {activeDriverTrip.recipientPhone && (
                      <span className="font-mono-num"> · {activeDriverTrip.recipientPhone}</span>
                    )}
                  </div>
                  <div className="text-[11px] text-amber-800">
                    دفع أجرة التوصيل:{' '}
                    {activeDriverTrip.feePayer === 'recipient' ? 'على المستلم' : 'على المرسل'}
                  </div>
                </div>
              )}

              <div className="bg-slate-50 rounded-xl p-3 space-y-2 border border-slate-100 text-xs">
                <div className="flex items-start gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 mt-1 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900">
                      {getCenterById(activeDriverTrip.pickupCenterId).name} ·{' '}
                      {activeDriverTrip.pickupDistrict}
                    </div>
                    <div className="text-slate-600">{activeDriverTrip.pickupLandmark}</div>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <MapPin className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900">
                      {getCenterById(activeDriverTrip.dropoffCenterId).name} ·{' '}
                      {activeDriverTrip.dropoffDistrict}
                    </div>
                    <div className="text-slate-600">{activeDriverTrip.dropoffLandmark}</div>
                  </div>
                </div>
                <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between text-slate-600 font-mono-num">
                  <span>المسافة: {activeDriverTrip.distanceKm} كم</span>
                  <span>الوقت: {activeDriverTrip.estimatedMinutes} دقيقة</span>
                </div>
              </div>

              {activeDriverTrip.notes && (
                <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2">
                  ملاحظة: {activeDriverTrip.notes}
                </div>
              )}

              {/* Payment Method, Cash Change & Trip Preferences Badges */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-extrabold border ${
                    activeDriverTrip.paymentMethod === 'instapay_vodafone'
                      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  }`}
                >
                  <Banknote className="w-3.5 h-3.5" />
                  <span>
                    {activeDriverTrip.paymentMethod === 'instapay_vodafone'
                      ? 'إنستاباي / فودافون كاش'
                      : 'الدفع كاش'}
                  </span>
                </span>
                {activeDriverTrip.paymentMethod !== 'instapay_vodafone' &&
                  activeDriverTrip.cashChangePreference && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 font-bold">
                      {activeDriverTrip.cashChangePreference === 'exact_change'
                        ? 'معاه فكة'
                        : 'محتاج فكة (100/200)'}
                    </span>
                  )}
                {(activeDriverTrip.tripPreferences || []).map((pref) => (
                  <span
                    key={pref}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#B5F329]/20 text-[#0B1220] border border-[#B5F329]/50 font-extrabold"
                  >
                    {pref === 'ac' && <Snowflake className="w-3 h-3 text-sky-700" />}
                    {pref === 'luggage' && <Briefcase className="w-3 h-3 text-amber-700" />}
                    {pref === 'large_parcel' && <Package className="w-3 h-3 text-amber-700" />}
                    {pref === 'round_trip' && <Repeat className="w-3 h-3 text-emerald-700" />}
                    <span>{PREFERENCE_BADGE_MAP[pref]?.label || pref}</span>
                  </span>
                ))}
              </div>

              {/* 3-Minute Movement Countdown & En-Route Confirmation */}
              {activeDriverTrip.status === 'driver_assigned' &&
                (() => {
                  const parsedAssignedAt = activeDriverTrip.assignedAt
                    ? Date.parse(activeDriverTrip.assignedAt)
                    : NaN;
                  const assignedAtMs = Number.isFinite(parsedAssignedAt)
                    ? parsedAssignedAt
                    : nowMs;
                  const elapsedSec = Math.max(0, Math.floor((nowMs - assignedAtMs) / 1000));
                  const remainingSec = Math.max(0, 180 - elapsedSec);
                  const mins = Math.floor(remainingSec / 60);
                  const secs = remainingSec % 60;
                  const formatted = `${mins}:${String(secs).padStart(2, '0')}`;

                  if (activeDriverTrip.captainEnRouteConfirmed) {
                    return (
                      <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs font-extrabold text-emerald-800">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>تم تأكيد بدء التحرك نحو نقطة الالتقاء</span>
                      </div>
                    );
                  }

                  return (
                    <div
                      className={`p-3 rounded-xl border space-y-2 ${
                        activeDriverTrip.noMovementWarned || remainingSec <= 45
                          ? 'bg-rose-50 border-rose-300'
                          : 'bg-amber-50 border-amber-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-extrabold flex items-center gap-1.5 ${
                            activeDriverTrip.noMovementWarned || remainingSec <= 45
                              ? 'text-rose-900'
                              : 'text-amber-900'
                          }`}
                        >
                          <Clock className="w-4 h-4 shrink-0" />
                          <span>
                            {activeDriverTrip.noMovementWarned
                              ? 'تحذير: لم تتحرك خلال 3 دقائق — جاري إعادة فتح الطلب!'
                              : 'مهلة بدء التحرك نحو الراكب'}
                          </span>
                        </span>
                        <span
                          dir="ltr"
                          className={`px-2 py-0.5 rounded-lg font-mono-num font-black text-xs ${
                            activeDriverTrip.noMovementWarned || remainingSec <= 45
                              ? 'bg-rose-600 text-white'
                              : 'bg-amber-200 text-amber-950'
                          }`}
                        >
                          {formatted}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onConfirmCaptainEnRoute?.(activeDriverTrip.id)}
                        className="w-full h-10 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>بدأت التحرك نحو الراكب</span>
                      </button>
                    </div>
                  );
                })()}

              {/* Execution buttons split cleanly by Ride vs Parcel Delivery */}
              {activeDriverTrip.serviceType === 'delivery' ? (
                <div className="space-y-2.5">
                  {activeDriverTrip.status === 'driver_assigned' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'arrived_pickup')}
                      className="w-full min-h-[48px] rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-sm font-black cursor-pointer shadow-xs transition-colors"
                    >
                      وصلت لموقع استلام الطرد
                    </button>
                  )}

                  {activeDriverTrip.status === 'arrived_pickup' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'picked_up')}
                      className="w-full min-h-[48px] rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-sm font-black cursor-pointer shadow-xs transition-colors"
                    >
                      تأكيد استلام الطرد من المرسل
                    </button>
                  )}

                  {activeDriverTrip.status === 'picked_up' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'in_transit')}
                      className="w-full min-h-[48px] rounded-2xl bg-amber-400 hover:bg-amber-300 text-[#0F172A] text-sm font-black cursor-pointer transition-colors"
                    >
                      بدأت التوصيل في الطريق للمستلم
                    </button>
                  )}

                  {activeDriverTrip.status === 'in_transit' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'arrived_dropoff')}
                      className="w-full min-h-[48px] rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-sm font-black cursor-pointer shadow-xs transition-colors"
                    >
                      وصلت للمستلم (طلب كود التسليم OTP)
                    </button>
                  )}

                  {activeDriverTrip.status === 'arrived_dropoff' && (
                    <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-[#0F172A] space-y-3 shadow-xs">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold flex items-center gap-1.5 text-[#0F172A]">
                          <span className="w-6 h-6 rounded-lg bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0">
                            <KeyRound className="w-3.5 h-3.5" />
                          </span>
                          <span>أدخل كود تأكيد المستلم (4 أرقام)</span>
                        </span>
                        {activeDriverTrip.otpCode && (
                          <span className="text-[10px] text-slate-500 font-mono-num">
                            (كود التجربة: {activeDriverTrip.otpCode})
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={4}
                          value={otpInput}
                          onChange={(e) => {
                            setOtpInput(e.target.value.replace(/\D/g, ''));
                            setOtpError(null);
                          }}
                          placeholder="0000"
                          className="w-28 h-11 text-center text-lg font-mono-num font-black tracking-widest rounded-xl bg-white border border-slate-300 text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const res = onVerifyDeliveryOtpAndComplete(
                              activeDriverTrip.id,
                              otpInput
                            );
                            if (!res.ok) {
                              setOtpError(res.error || 'كود التسليم غير صحيح');
                            } else {
                              setOtpInput('');
                              setOtpError(null);
                            }
                          }}
                          className="flex-1 h-11 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-xs font-black cursor-pointer"
                        >
                          تأكيد التسليم والتحصيل
                        </button>
                      </div>

                      {otpError && (
                        <p className="text-xs font-bold text-rose-600">{otpError}</p>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowFailReturnBox((v) => !v)}
                        className="w-full h-9 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>تعذر التسليم / بدء إرجاع الطرد</span>
                      </button>

                      {showFailReturnBox && (
                        <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-2 text-xs">
                          <select
                            value={failReason}
                            onChange={(e) => setFailReason(e.target.value)}
                            className="w-full h-9 px-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-[#0F172A] text-xs"
                          >
                            <option value="المستلم لا يرد على الهاتف">المستلم لا يرد على الهاتف</option>
                            <option value="رفض المستلم استلام الطرد">رفض المستلم استلام الطرد</option>
                            <option value="العنوان غير دقيق / تعذر الوصول">العنوان غير دقيق / تعذر الوصول</option>
                          </select>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-600 font-bold">رسوم الإرجاع (ج.م):</span>
                            <input
                              type="number"
                              min={0}
                              step={5}
                              value={returnFee}
                              onChange={(e) =>
                                setReturnFee(Math.max(0, Number(e.target.value) || 0))
                              }
                              className="w-24 h-8 px-2 text-center rounded-lg bg-[#F8FAFC] border border-slate-200 text-[#0F172A] font-mono-num font-bold"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onFailDeliveryAndReturn(activeDriverTrip.id, failReason, returnFee);
                              setShowFailReturnBox(false);
                            }}
                            className="w-full h-9 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                          >
                            تأكيد تعذر التسليم وإرجاع الطرد
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {activeDriverTrip.status === 'failed_delivery' && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2 text-xs">
                      <div className="font-extrabold text-rose-900">
                        الطرد في حالة مرتجع ({activeDriverTrip.failReason})
                      </div>
                      <button
                        type="button"
                        onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'returned')}
                        className="w-full h-11 rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] font-black cursor-pointer"
                      >
                        تأكيد تسليم المرتجع للمرسل ({activeDriverTrip.returnFee ?? 10} ج.م)
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeDriverTrip.status === 'driver_assigned' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'arrived')}
                      className="w-full min-h-[50px] rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-sm font-black cursor-pointer shadow-xs transition-colors"
                    >
                      وصلت للراكب
                    </button>
                  )}

                  {activeDriverTrip.status === 'arrived' && (
                    <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-[#0F172A] space-y-3 shadow-xs">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold flex items-center gap-1.5 text-[#0F172A]">
                          <span className="w-6 h-6 rounded-lg bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0">
                            <KeyRound className="w-3.5 h-3.5" />
                          </span>
                          <span>كود أمان المشوار من الراكب (4 أرقام)</span>
                        </span>
                        {activeDriverTrip.tripPin && (
                          <span className="text-[10px] text-slate-500 font-mono-num">
                            ({activeDriverTrip.tripPin})
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          disabled={bypassTripPinForTest}
                          value={tripPinInput}
                          onChange={(e) => {
                            setTripPinInput(e.target.value.replace(/\D/g, ''));
                            setTripPinError(null);
                          }}
                          placeholder="0000"
                          className="w-28 h-12 text-center text-lg font-mono-num font-black tracking-widest rounded-2xl bg-white border border-slate-300 text-[#0F172A] focus:outline-none focus:border-[#0F172A] disabled:opacity-50"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const expected = activeDriverTrip.tripPin || '';
                            if (
                              !bypassTripPinForTest &&
                              expected &&
                              tripPinInput.trim() !== expected
                            ) {
                              setTripPinError(
                                'كود الأمان غير صحيح — اطلب الـ 4 أرقام الظاهرة لدى الراكب.'
                              );
                              return;
                            }
                            setTripPinError(null);
                            onUpdateTripStatus(activeDriverTrip.id, 'in_progress');
                          }}
                          className="flex-1 min-h-[48px] rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-sm font-black cursor-pointer transition-colors"
                        >
                          بدء المشوار
                        </button>
                      </div>

                      <label className="flex items-center gap-2 text-[11px] text-slate-600 font-semibold cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={bypassTripPinForTest}
                          onChange={(e) => {
                            setBypassTripPinForTest(e.target.checked);
                            setTripPinError(null);
                          }}
                          className="rounded border-slate-300 accent-[#65A30D]"
                        />
                        <span>بدء سريع بدون إدخال الكود</span>
                      </label>

                      {tripPinError && (
                        <p className="text-xs font-bold text-rose-600">{tripPinError}</p>
                      )}
                    </div>
                  )}

                  {activeDriverTrip.status === 'in_progress' && (
                    <button
                      type="button"
                      disabled={completingTripId === activeDriverTrip.id}
                      onClick={() => {
                        setCompletingTripId(activeDriverTrip.id);
                        onUpdateTripStatus(activeDriverTrip.id, 'completed');
                      }}
                      className={`w-full min-h-[52px] rounded-2xl text-sm font-black border transition-colors ${
                        completingTripId === activeDriverTrip.id
                          ? 'bg-[#B5F329]/60 border-[#B5F329] text-[#0F172A] cursor-not-allowed'
                          : 'bg-[#B5F329] hover:bg-[#A6E22E] border-[#9FE01E] text-[#0F172A] cursor-pointer shadow-sm'
                      }`}
                    >
                      {completingTripId === activeDriverTrip.id
                        ? 'جاري تسوية المشوار...'
                        : `إنهاء المشوار واستلام الكاش (${
                            activeDriverTrip.finalFare ?? activeDriverTrip.offeredFare
                          } ج.م)`}
                    </button>
                  )}
                </div>
              )}

              {(activeDriverTrip.status === 'driver_assigned' ||
                activeDriverTrip.status === 'arrived' ||
                activeDriverTrip.status === 'arrived_pickup') && (
                <button
                  type="button"
                  onClick={() => {
                    setCancelError(null);
                    setShowCancelModal(true);
                  }}
                  className="w-full h-10 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-extrabold cursor-pointer transition-colors"
                >
                  إلغاء الرحلة وإعادة فتح الطلب
                </button>
              )}

              {/* Rider Quick Contact (Call / WhatsApp / In-App Chat) — automatically hidden when finished or cancelled */}
              {!['completed', 'delivered', 'returned', 'cancelled', 'failed_delivery'].includes(
                activeDriverTrip.status
              ) &&
                (() => {
                  const riderNormPhone = normalizePhoneInput(activeDriverTrip.passengerPhone || '');
                  const riderTelDigits =
                    riderNormPhone || (activeDriverTrip.passengerPhone || '').replace(/\D/g, '');
                  const hasValidRiderPhone = riderTelDigits.length >= 8;
                  const isRiderPhoneHidden =
                    activeDriverTrip.hidePhoneNumber === true || !hasValidRiderPhone;
                  const totalMsgs = Math.max(
                    orderMessages.length,
                    activeDriverTrip.chatMessages.length
                  );
                  const riderWa = riderTelDigits.startsWith('0')
                    ? `2${riderTelDigits}`
                    : riderTelDigits;

                return (
                  <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
                    {unreadRiderMessagesCount > 0 && !showChat && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowChat(true);
                          handleMarkActiveTripChatRead();
                        }}
                        className="w-full px-3.5 py-2.5 rounded-2xl bg-[#0F172A] text-white border-2 border-[#B5F329] flex items-center justify-between gap-2 text-xs font-black cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <MessageSquare className="w-4 h-4 text-[#B5F329] shrink-0 animate-bounce" />
                          <span className="truncate">
                            رسالة جديدة من الراكب ({unreadRiderMessagesCount})
                          </span>
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-[#B5F329] text-[#0F172A] text-[10px] shrink-0">
                          فتح والرد
                        </span>
                      </button>
                    )}

                    {isRiderPhoneHidden ? (
                      <div className="space-y-2">
                        <div className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-center gap-2 text-xs font-bold text-slate-700">
                          <EyeOff className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>رقم الراكب مخفي لحماية الخصوصية</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setShowChat(true);
                            handleMarkActiveTripChatRead();
                          }}
                          className="w-full min-h-[48px] rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          <MessageSquare className="w-4 h-4" />
                          <span>مراسلة الراكب (شات)</span>
                          {unreadRiderMessagesCount > 0 ? (
                            <span className="px-1.5 py-0.2 rounded-full bg-white text-[#0F172A] border border-[#0F172A]/20 text-[10px] font-mono-num animate-pulse">
                              {unreadRiderMessagesCount}
                            </span>
                          ) : totalMsgs > 0 ? (
                            <span className="text-[10px] font-mono-num opacity-80">
                              ({totalMsgs})
                            </span>
                          ) : null}
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-2">
                        <a
                          href={`tel:${riderTelDigits}`}
                          className="min-h-[46px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                        >
                          <Phone className="w-4 h-4" />
                          <span>اتصال بالراكب</span>
                        </a>
                        <a
                          href={`https://wa.me/${riderWa}?text=${encodeURIComponent(
                            `مرحباً ${activeDriverTrip.passengerName}، أنا كابتن ${currentDriver.name} بخصوص طلبك على TAWSELA #${activeDriverTrip.id}`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[46px] rounded-2xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-black flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>واتساب</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setShowChat(true);
                            handleMarkActiveTripChatRead();
                          }}
                          className="min-h-[46px] rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <MessageSquare className="w-4 h-4" />
                          <span>شات</span>
                          {unreadRiderMessagesCount > 0 ? (
                            <span className="px-1.5 py-0.2 rounded-full bg-white text-[#0F172A] border border-[#0F172A]/20 text-[10px] font-mono-num animate-pulse">
                              {unreadRiderMessagesCount}
                            </span>
                          ) : totalMsgs > 0 ? (
                            <span className="text-[10px] font-mono-num opacity-80">
                              ({totalMsgs})
                            </span>
                          ) : null}
                        </button>
                      </div>
                    )}

                    <TripChatDrawer
                      isOpen={showChat}
                      onClose={() => setShowChat(false)}
                      orderId={activeDriverTrip.id}
                      viewerRole="captain"
                      counterpartName={activeDriverTrip.passengerName}
                      hidePhoneNumber={isRiderPhoneHidden}
                      orderMessages={orderMessages}
                      legacyChatMessages={activeDriverTrip.chatMessages}
                      onSendMessage={(text, quickTag) =>
                        onSendChat(activeDriverTrip.id, text, 'driver', quickTag)
                      }
                      onMarkRead={handleMarkActiveTripChatRead}
                    />

                    <button
                      type="button"
                      onClick={() => setShowSupportChat(true)}
                      className="w-full min-h-[42px] px-3 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0F172A] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Headphones className="w-4 h-4 text-[#0F172A]" />
                      <span>دعم الإدارة بخصوص الرحلة #{activeDriverTrip.id}</span>
                      {unreadSupportCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#B5F329] text-[#0F172A] text-[10px] font-black font-mono-num">
                          {unreadSupportCount}
                        </span>
                      )}
                    </button>
                  </div>
                );
              })()}
            </div>
          ) : (
            /* AVAILABLE RIDE REQUESTS FEED */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-sm font-black text-[#0F172A]">
                    الطلبات المتاحة ({visibleRequests.length})
                  </h2>
                  {!currentDriver.isOnline && !isBlocked && (
                    <span className="text-[11px] font-bold text-amber-700">
                      · وضع الاستقبال متوقف
                    </span>
                  )}
                </div>

                {onRefreshRequests && (
                  <button
                    type="button"
                    onClick={onRefreshRequests}
                    disabled={isRefreshingRequests}
                    className="h-9 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-[#0F172A] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors shrink-0 shadow-xs"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[#0F172A] ${
                        isRefreshingRequests ? 'animate-spin' : ''
                      }`}
                    />
                    <span>{isRefreshingRequests ? 'جاري التحديث...' : 'تحديث'}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5 bg-white border border-slate-200 p-1 rounded-2xl shadow-xs">
                <button
                  type="button"
                  onClick={() => setFeedScope('all')}
                  className={`h-9 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                    feedScope === 'all'
                      ? 'bg-[#B5F329] text-[#0F172A] border border-[#9FE01E] shadow-xs'
                      : 'text-slate-600 hover:bg-[#F8FAFC]'
                  }`}
                >
                  كل طلبات المحافظة ({openRequests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFeedScope('nearby')}
                  className={`h-9 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                    feedScope === 'nearby'
                      ? 'bg-[#B5F329] text-[#0F172A] border border-[#9FE01E] shadow-xs'
                      : 'text-slate-600 hover:bg-[#F8FAFC]'
                  }`}
                >
                  في نطاقي · {matchRadiusKm} كم ({nearbyCount})
                </button>
              </div>

              {requestsFetchError && (
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-extrabold text-rose-900">
                        تعذر جلب الطلبات من قاعدة البيانات
                      </div>
                      <p className="text-[11px] font-semibold text-rose-700 break-words">
                        {requestsFetchError}
                      </p>
                    </div>
                  </div>
                  {onRefreshRequests && (
                    <button
                      type="button"
                      onClick={onRefreshRequests}
                      disabled={isRefreshingRequests}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      إعادة المحاولة
                    </button>
                  )}
                </div>
              )}

              {!currentDriver.isOnline && !isBlocked ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3">
                  <Power className="w-9 h-9 text-slate-400 mx-auto" />
                  <div className="text-sm font-black text-[#0B1220]">
                    أنت غير متاح حالياً
                  </div>
                  <p className="text-xs text-slate-500">
                    اضغط على زر «غير متاح — اضغط للتفعيل» بالأعلى لبدء استقبال طلبات الركاب.
                  </p>
                </div>
              ) : visibleRequests.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3">
                  <Clock className="w-8 h-8 text-slate-400 mx-auto" />
                  <div className="text-sm font-black text-[#0B1220]">
                    {feedScope === 'nearby' && openRequests.length > 0
                      ? `لا توجد طلبات ضمن ${matchRadiusKm} كم من ${captainCoords.zoneLabel}`
                      : `لا توجد طلبات متاحة حالياً لفئة ${currentVehicleOpt.shortName}`}
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {feedScope === 'nearby' && openRequests.length > 0
                      ? `يوجد ${openRequests.length} طلب متاح في مراكز أخرى بمحافظة كفر الشيخ لفئة «${currentVehicleOpt.shortName}».`
                      : otherVehicleOpenCount > 0
                      ? `يوجد حالياً ${otherVehicleOpenCount} طلب مفتوح لمركبات أخرى (لا تطابق فئة مركبتك «${currentVehicleOpt.shortName}»).`
                      : `يتم عرض طلبات «${currentVehicleOpt.shortName}» تلقائياً فور إنشائها من الركاب.`}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {feedScope === 'nearby' && openRequests.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFeedScope('all')}
                        className="h-10 px-4 rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-xs font-black cursor-pointer shadow-xs"
                      >
                        عرض كل طلبات المحافظة ({openRequests.length})
                      </button>
                    )}
                    {onRefreshRequests && (
                      <button
                        type="button"
                        onClick={onRefreshRequests}
                        disabled={isRefreshingRequests}
                        className="h-10 px-4 rounded-2xl bg-[#F8FAFC] hover:bg-slate-200 border border-slate-200 text-[#0B1220] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            isRefreshingRequests ? 'animate-spin' : ''
                          }`}
                        />
                        <span>تحديث الطلبات الآن</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                visibleRequests.map((req) => {
                  const pickupCenter = KFS_CENTERS.find((c) => c.id === req.pickupCenterId) || KFS_CENTERS[0];
                  const dropoffCenter = KFS_CENTERS.find((c) => c.id === req.dropoffCenterId) || KFS_CENTERS[0];
                  const proximity = evaluateCaptainProximity(
                    currentDriver,
                    req,
                    matchRadiusKm
                  );
                  const alreadyOffered = submittedOfferRequestIds.includes(req.id);
                  const isCounterOpen = expandedCounterReq === req.id;
                  const counterVal = getCounterValue(req);
                  const reqVehicle = getVehicleOption(req.vehicleType);
                  const isToktokIntercityBlocked =
                    currentDriver.vehicleType === 'toktok' && req.tripScope === 'intercity';
                  const prefLabels = (req.tripPreferences || []).map(
                    (pref) => PREFERENCE_BADGE_MAP[pref]?.label || pref
                  );

                  return (
                    <div
                      key={req.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5 shadow-xs"
                    >
                      {/* Clean Card Header: Passenger + Prominent Proposed Price */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {req.serviceType === 'delivery' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 text-[10px] font-black">
                                <Package className="w-3 h-3" />
                                <span>طرد</span>
                              </span>
                            )}
                            <span className="text-sm font-black text-[#0B1220] flex items-center gap-1.5">
                              <User className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              <span className="truncate">{req.passengerName}</span>
                            </span>
                            {(() => {
                              const phoneKey = normalizePhoneInput(req.passengerPhone || '');
                              const liveStat = phoneKey ? riderRatingStatsByPhone[phoneKey] : undefined;
                              const avgDisplay = liveStat ? liveStat.avg : req.passengerRating;
                              return (
                                <span className="text-xs font-bold text-amber-600 font-mono-num flex items-center gap-0.5 shrink-0">
                                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                  {avgDisplay}
                                  {liveStat && (
                                    <span className="text-[10px] text-slate-400">({liveStat.count})</span>
                                  )}
                                </span>
                              );
                            })()}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-600 flex-wrap font-semibold">
                            <span className="inline-flex items-center gap-1 text-[#0B1220] font-bold">
                              <VehicleIcon type={req.vehicleType} className="w-3.5 h-3.5" />
                              {reqVehicle.shortName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {req.paymentMethod === 'instapay_vodafone'
                                ? 'إنستاباي / فودافون كاش'
                                : 'كاش'}
                            </span>
                            {req.paymentMethod !== 'instapay_vodafone' && req.cashChangePreference && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {req.cashChangePreference === 'exact_change'
                                    ? 'معاه فكة'
                                    : 'محتاج فكة'}
                                </span>
                              </>
                            )}
                            {prefLabels.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#0B1220]">{prefLabels.join(' · ')}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="px-3.5 py-2 rounded-2xl bg-[#F8FAFC] border border-slate-200 shadow-xs text-left shrink-0">
                          <div className="text-[10px] text-slate-500 font-bold flex items-center justify-end gap-1">
                            <span className="w-2 h-2 rounded-full bg-[#B5F329] inline-block shrink-0" />
                            <span>السعر المقترح</span>
                          </div>
                          <div className="text-xl font-black text-[#0F172A] font-mono-num leading-tight mt-0.5">
                            {req.offeredFare} <span className="text-[11px] font-bold text-slate-600">ج.م</span>
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono-num">
                            العادل {req.fairPrice} ج.م
                          </div>
                        </div>
                      </div>

                      {req.serviceType === 'delivery' && req.parcelSummary && (
                        <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-950">
                          {req.parcelSummary} · المستلم: {req.recipientName}
                          {req.codEnabled && req.codAmount ? ` · COD ${req.codAmount} ج.م` : ''}
                        </div>
                      )}

                      {/* 4 Core Details Block: Pickup, Dropoff, Distance */}
                      <div className="bg-[#F8FAFC] rounded-2xl p-3.5 space-y-2.5 border border-slate-200/80 text-xs">
                        <div className="flex items-start gap-2.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#B5F329] ring-2 ring-slate-300 mt-1 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[10px] font-bold text-slate-500">نقطة الانطلاق</div>
                            <div className="font-black text-[#0F172A]">
                              {pickupCenter.name} · {req.pickupDistrict}
                            </div>
                            {req.pickupLandmark && (
                              <div className="text-[11px] text-slate-500">{req.pickupLandmark}</div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-start gap-2.5">
                          <MapPin className="w-4 h-4 text-[#0F172A] mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[10px] font-bold text-slate-500">الوجهة</div>
                            <div className="font-black text-[#0F172A]">
                              {dropoffCenter.name} · {req.dropoffDistrict}
                            </div>
                            {req.dropoffLandmark && (
                              <div className="text-[11px] text-slate-500">{req.dropoffLandmark}</div>
                            )}
                          </div>
                        </div>
                        <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                          <span className="font-mono-num">
                            المسافة: <strong className="text-[#0F172A]">{req.distanceKm} كم</strong>
                          </span>
                          <span className="font-mono-num text-[#0F172A]">
                            يبعد عنك {proximity.distanceKm} كم ·{' '}
                            {proximity.sameCenter
                              ? 'نفس المركز'
                              : proximity.eligible
                              ? 'في نطاقك'
                              : pickupCenter.name}
                          </span>
                        </div>
                      </div>

                      {req.notes && (
                        <div className="text-[11px] text-slate-600 px-1">ملاحظة: {req.notes}</div>
                      )}

                      {isToktokIntercityBlocked ? (
                        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
                          مشوار سفر بين المراكز — غير متاح لفئة التوكتوك
                        </div>
                      ) : alreadyOffered ? (
                        <div className="p-3 rounded-2xl bg-[#B5F329]/20 border border-[#B5F329] flex items-center gap-2 text-xs font-black text-[#0F172A]">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>تم إرسال عرضك للراكب — بانتظار قراره</span>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="grid grid-cols-5 gap-2">
                            <button
                              type="button"
                              disabled={isBlocked}
                              onClick={() => onAcceptAtPassengerPrice(req, currentDriver)}
                              className={`col-span-3 min-h-[48px] rounded-2xl border text-xs sm:text-sm font-black transition-colors ${
                                isBlocked
                                  ? 'bg-slate-200 border-slate-200 text-slate-400 cursor-not-allowed'
                                  : 'bg-[#B5F329] hover:bg-[#A6E22E] border-[#9FE01E] text-[#0F172A] cursor-pointer shadow-xs'
                              }`}
                            >
                              قبول المشوار ({req.offeredFare} ج.م)
                            </button>
                            <button
                              type="button"
                              disabled={isBlocked}
                              onClick={() =>
                                setExpandedCounterReq(isCounterOpen ? null : req.id)
                              }
                              className={`col-span-2 min-h-[48px] rounded-2xl border text-xs font-extrabold transition-colors ${
                                isBlocked
                                  ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                  : isCounterOpen
                                  ? 'bg-[#B5F329]/25 text-[#0F172A] border-[#B5F329] cursor-pointer'
                                  : 'bg-[#F8FAFC] border-slate-200 text-[#0F172A] hover:bg-slate-100 cursor-pointer'
                              }`}
                            >
                              عرض سعر آخر
                            </button>
                          </div>

                          {isCounterOpen && !isBlocked && (
                            <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor={`counter-input-${req.id}`}
                                  className="text-xs font-bold text-[#0F172A]"
                                >
                                  سعرك المقترح (ج.م):
                                </label>
                                <input
                                  id={`counter-input-${req.id}`}
                                  type="number"
                                  min={10}
                                  step={1}
                                  value={counterVal}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const val = raw === '' ? 0 : parseInt(raw, 10);
                                    const safeVal = Number.isNaN(val) ? 0 : Math.max(0, val);
                                    setCounterOfferByReq((prev) => ({ ...prev, [req.id]: safeVal }));
                                    if (safeVal >= 10) setCounterError(null);
                                  }}
                                  className="w-24 h-10 px-2 text-center rounded-xl bg-white border border-slate-300 text-sm font-black font-mono-num text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                                />
                              </div>
                              <div className="grid grid-cols-3 gap-1.5">
                                {[5, 10, 15].map((inc) => (
                                  <button
                                    key={inc}
                                    type="button"
                                    onClick={() => adjustCounterValue(req, inc)}
                                    className="h-9 rounded-xl bg-white border border-slate-200 hover:border-[#0F172A] text-xs font-extrabold font-mono-num text-[#0F172A] cursor-pointer"
                                  >
                                    +{inc} ج.م
                                  </button>
                                ))}
                              </div>
                              {counterError && (
                                <p className="text-[11px] font-bold text-rose-600">{counterError}</p>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (!Number.isFinite(counterVal) || counterVal < 10) {
                                    setCounterError('يجب أن يكون العرض 10 ج.م على الأقل.');
                                    return;
                                  }
                                  setCounterError(null);
                                  onSendCounterOffer(req, currentDriver, Math.round(counterVal));
                                  setExpandedCounterReq(null);
                                }}
                                className="w-full h-11 rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-xs font-black cursor-pointer shadow-xs"
                              >
                                إرسال العرض ({counterVal} ج.م)
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Desktop Companion Panel */}
      <aside className="hidden lg:flex flex-1 max-w-xl flex-col gap-5">
        {isActiveTripInProgress && activeDriverTrip ? (
          <TwsilaLiveMap
            mode="captain"
            isActiveTrip
            captainLocation={{
              lat: captainCoords.lat,
              lng: captainCoords.lng,
              centerId: captainCoords.centerId,
              zoneId: captainCoords.zoneId,
              label: captainCoords.zoneLabel,
            }}
            activeTripPickup={activeTripPickupPin}
            activeTripDropoff={activeTripDropoffPin}
            routeGeometry={captainPickupRouteGeometry}
            routeSource={captainPickupRouteSource}
            liveGpsCoords={liveCaptainGpsCoords}
            distanceKm={captainToPickupDistanceKm}
            estimatedMinutes={captainToPickupMinutes}
            onQuickGps={handleCaptainGps}
            isLocatingGps={isLocatingCaptainGps}
            gpsFocusNonce={captainGpsFocusNonce}
          />
        ) : (
          <>
            <TwsilaLiveMap
              mode="captain"
              captainLocation={{
                lat: captainCoords.lat,
                lng: captainCoords.lng,
                centerId: captainCoords.centerId,
                zoneId: captainCoords.zoneId,
                label: captainCoords.zoneLabel,
              }}
              captainRadiusKm={matchRadiusKm}
              nearbyOrders={visibleRequests}
              liveGpsCoords={liveCaptainGpsCoords}
              onPinMoveSelect={handleCaptainMapPinSelect}
              onQuickGps={handleCaptainGps}
              isLocatingGps={isLocatingCaptainGps}
              gpsFocusNonce={captainGpsFocusNonce}
              focusTarget={captainFocusTarget}
            />

            <div className="bg-white text-[#0F172A] rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0">
                    <Navigation className="w-4 h-4" />
                  </span>
                  <h2 className="text-base font-black text-[#0F172A]">ملف الكابتن والمركبة</h2>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs font-mono-num text-[#0F172A] font-bold">
                  <span className="text-amber-500">★</span> {currentDriver.rating} ({currentDriver.ratingCount} تقييم)
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200">
                  <div className="text-[11px] text-slate-500 font-semibold">الفئة والموديل</div>
                  <div className="text-xs font-black text-[#0F172A] mt-0.5 truncate">
                    {[currentVehicleOpt.shortName, currentDriver.carModel]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200">
                  <div className="text-[11px] text-slate-500 font-semibold">نسبة الالتزام</div>
                  <div className="text-sm font-black font-mono-num text-emerald-700 mt-0.5">
                    {currentDriver.reliabilityScore ?? 100}% ({currentDriver.penaltyPoints ?? 0} جزاء)
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200">
                  <div className="text-[11px] text-slate-500 font-semibold">عهدة التحصيل (COD)</div>
                  <div className="text-xs font-extrabold font-mono-num text-amber-700 mt-0.5">
                    {currentDriver.codCashHeld ?? 0} / {currentDriver.codCashLimit ?? 2000} ج.م
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200">
                  <div className="text-[11px] text-slate-500 font-semibold">الطلبات المكتملة</div>
                  <div className="text-sm font-black font-mono-num text-[#0F172A] mt-0.5">
                    {currentDriver.completedTrips}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-slate-900">
              آخر حركات محفظة كابتن {currentDriver.name.split(' ')[0]}
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowWalletHistoryModal(true)}
                className="text-xs font-bold text-slate-700 hover:underline cursor-pointer"
              >
                عرض السجل الكامل ({driverAllTx.length})
              </button>
              <button
                type="button"
                onClick={() => setShowTopUpModal(true)}
                className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                + شحن
              </button>
            </div>
          </div>

          {driverRecentTx.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              لا توجد حركات مالية مسجلة لهذا الكابتن بعد.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {driverRecentTx.map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 truncate">{tx.label}</div>
                    <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                      {tx.dateTime} · {tx.methodOrRef}
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <div
                      className={`font-extrabold font-mono-num ${
                        tx.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} ج.م
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      الرصيد: {tx.balanceAfter} ج.م
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* Driver Wallet Top-Up Modal */}
      {showTopUpModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#B5F329] text-[#0F172A] flex items-center justify-center">
                  <Wallet className="w-4 h-4" />
                </div>
                <h3 className="text-base font-black text-[#0F172A]">
                  شحن رصيد المحفظة
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTopUpModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Official Transfer Number Card */}
            <div className="bg-[#F8FAFC] text-[#0F172A] rounded-2xl p-4 space-y-2.5 border border-slate-200 shadow-xs">
              <div className="text-xs text-slate-600 font-semibold">
                حوّل مبلغ الشحن عبر فودافون كاش أو إنستاباي على {sameCollectionNumber ? 'الرقم الرسمي' : 'الأرقام الرسمية'}:
              </div>
              <div className="flex items-center justify-between gap-2 bg-white rounded-2xl px-3.5 py-2.5 border border-slate-200">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500 font-semibold">
                    {sameCollectionNumber ? 'فودافون كاش / إنستاباي' : 'فودافون كاش'}
                  </div>
                  <div
                    dir="ltr"
                    className="text-lg font-black font-mono-num tracking-wide text-[#0F172A] truncate"
                  >
                    {vodafoneNumber}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyCollectionNumber(vodafoneNumber, 'vodafone')}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black border cursor-pointer transition-colors shrink-0 ${
                    copiedPhone === 'vodafone'
                      ? 'bg-[#B5F329] text-[#0F172A] border-[#9FE01E]'
                      : 'bg-[#F8FAFC] hover:bg-slate-100 text-[#0F172A] border-slate-200'
                  }`}
                >
                  {copiedPhone === 'vodafone' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ الرقم</span>
                    </>
                  )}
                </button>
              </div>

              {!sameCollectionNumber && (
                <div className="flex items-center justify-between gap-2 bg-white rounded-2xl px-3.5 py-2.5 border border-slate-200">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 font-semibold">إنستاباي (InstaPay)</div>
                    <div
                      dir="ltr"
                      className="text-lg font-black font-mono-num tracking-wide text-[#0F172A] truncate"
                    >
                      {instapayNumber}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCollectionNumber(instapayNumber, 'instapay')}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black border cursor-pointer transition-colors shrink-0 ${
                      copiedPhone === 'instapay'
                        ? 'bg-[#B5F329] text-[#0F172A] border-[#9FE01E]'
                        : 'bg-[#F8FAFC] hover:bg-slate-100 text-[#0F172A] border-slate-200'
                    }`}
                  >
                    {copiedPhone === 'instapay' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>تم النسخ</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>نسخ</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Top-Up Amount Selection */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#0F172A]">
                اختر مبلغ الشحن (ج.م)
              </label>
              <div className="grid grid-cols-4 gap-2">
                {[50, 100, 150, 200].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setTopUpAmount(amt)}
                    className={`h-10 rounded-xl border text-xs font-black font-mono-num cursor-pointer transition-colors ${
                      topUpAmount === amt
                        ? 'bg-[#B5F329] text-[#0F172A] border-[#9FE01E] shadow-xs'
                        : 'bg-[#F8FAFC] border-slate-200 text-[#0F172A] hover:bg-slate-100'
                    }`}
                  >
                    {amt} ج.م
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={10}
                step={5}
                value={topUpAmount}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  setTopUpAmount(Number.isFinite(raw) ? Math.max(0, raw) : 0);
                }}
                placeholder="أو أدخل مبلغاً مخصصاً..."
                className="w-full h-11 px-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] font-mono-num font-black text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
              />
              {topUpAmount < 10 && (
                <p className="text-[11px] font-bold text-rose-600">
                  الحد الأدنى لمبلغ الشحن هو 10 ج.م.
                </p>
              )}
            </div>

            {/* Optional Transfer Reference */}
            <div className="space-y-1.5">
              <label
                htmlFor="topup-ref-input"
                className="block text-xs font-bold text-[#0F172A]"
              >
                رقم العملية أو ملاحظة (اختياري)
              </label>
              <input
                id="topup-ref-input"
                type="text"
                value={topUpReference}
                onChange={(e) => setTopUpReference(e.target.value)}
                placeholder="مثال: آخر 4 أرقام من رقم التحويل..."
                className="w-full h-10 px-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
              />
            </div>

            {/* WhatsApp Proof Button */}
            <div className="space-y-2 pt-1">
              {topUpAmount >= 10 ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] border border-[#9FE01E] text-[#0F172A] text-sm font-black flex items-center justify-center gap-2 transition-colors shadow-xs"
                >
                  <MessageCircle className="w-5 h-5" />
                  <span>إرسال إيصال التحويل عبر واتساب</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="w-full min-h-[48px] rounded-2xl bg-slate-200 text-slate-400 text-sm font-black flex items-center justify-center gap-2 cursor-not-allowed"
                >
                  <MessageCircle className="w-5 h-5" />
                  <span>أدخل مبلغاً صحيحاً (10 ج.م فأكثر)</span>
                </button>
              )}
              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                أرسل صورة الإيصال على رقم {vodafoneNumber} ليتم تفعيل الرصيد فوراً.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Captain Cancel Trip & Penalty Warning Modal */}
      {showCancelModal && activeDriverTrip && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-600" />
                <h3 className="text-base font-extrabold text-slate-900">
                  إلغاء الرحلة #{activeDriverTrip.id}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <label
                className={`block p-3 rounded-xl border cursor-pointer transition-colors ${
                  cancelReasonCategory === 'no_valid_reason'
                    ? 'bg-rose-50 border-rose-400 text-rose-950'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 font-extrabold">
                  <input
                    type="radio"
                    name="captainCancelReason"
                    checked={cancelReasonCategory === 'no_valid_reason'}
                    onChange={() => {
                      setCancelReasonCategory('no_valid_reason');
                      setCancelError(null);
                    }}
                    className="accent-rose-600"
                  />
                  <span>إلغاء بدون عذر قهري / تغيير رأي</span>
                </div>
                <p className="text-[11px] text-rose-700 mt-1 mr-5">
                  سيتم خصم{' '}
                  <strong className="font-mono-num">
                    {settings.unjustifiedCancelPenaltyPoints ?? 10} نقاط
                  </strong>{' '}
                  من تقييم التزامك فوراً وإعادة فتح الطلب للراكب مجاناً.
                </p>
              </label>

              <label
                className={`block p-3 rounded-xl border cursor-pointer transition-colors ${
                  cancelReasonCategory === 'emergency_or_rider_unreachable'
                    ? 'bg-amber-50 border-amber-400 text-amber-950'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 font-extrabold">
                  <input
                    type="radio"
                    name="captainCancelReason"
                    checked={cancelReasonCategory === 'emergency_or_rider_unreachable'}
                    onChange={() => {
                      setCancelReasonCategory('emergency_or_rider_unreachable');
                      setCancelError(null);
                    }}
                    className="accent-amber-600"
                  />
                  <span>الراكب لا يرد / عطل طارئ في المركبة</span>
                </div>
                <p className="text-[11px] text-amber-800 mt-1 mr-5">
                  يتطلب كتابة السبب بوضوح لتجنب خصم النقاط (تُراجع من الإدارة).
                </p>
              </label>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  توضيح السبب {cancelReasonCategory === 'emergency_or_rider_unreachable' ? '(إجباري)' : '(اختياري)'}
                </label>
                <textarea
                  rows={2}
                  value={cancelNotes}
                  onChange={(e) => {
                    setCancelNotes(e.target.value);
                    setCancelError(null);
                  }}
                  placeholder="اكتب السبب باختصار..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-slate-900"
                />
              </div>

              {cancelError && (
                <p className="text-xs font-bold text-rose-600">{cancelError}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (
                    cancelReasonCategory === 'emergency_or_rider_unreachable' &&
                    cancelNotes.trim().length < 5
                  ) {
                    setCancelError('يرجى كتابة سبب واضح لا يقل عن 5 أحرف.');
                    return;
                  }
                  onCaptainCancelTrip?.(
                    activeDriverTrip.id,
                    currentDriver.id,
                    cancelReasonCategory,
                    cancelNotes.trim()
                  );
                  setShowCancelModal(false);
                }}
                className="h-11 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                تأكيد الإلغاء وإعادة الفتح
              </button>
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="h-11 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                تراجع والالتزام بالرحلة
              </button>
            </div>
          </div>
        </div>
      )}

      {onSendSupportMessage && (
        <SupportChatModal
          isOpen={showSupportChat}
          onClose={() => setShowSupportChat(false)}
          userRole="captain"
          userId={currentDriver.id}
          userName={currentDriver.name}
          userPhone={currentDriver.phone}
          activeOrderId={activeDriverTrip?.id}
          threads={captainSupportThreads}
          messagesByThreadId={supportMessagesByThreadId}
          onSendMessage={onSendSupportMessage}
          onMarkThreadRead={handleMarkSupportRead}
          onUpdateThreadTopic={onUpdateSupportThreadTopic}
        />
      )}

      {/* Captain RTL Slide-Over Sidebar Drawer */}
      {showDriverMenu && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex"
          onClick={() => setShowDriverMenu(false)}
        >
          <div
            className="w-80 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col justify-between border-l border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="bg-white text-[#0F172A] p-5 space-y-3 border-b border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 rounded-xl bg-[#B5F329] text-[#0F172A] text-xs font-black">
                    حساب الكابتن — TAWSELA
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowDriverMenu(false)}
                    aria-label="إغلاق القائمة"
                    className="p-1.5 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0F172A] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-3">
                  <CaptainAvatar
                    avatarUrl={currentDriver.avatarUrl}
                    name={currentDriver.name}
                    size="md"
                    tone="light"
                    verified={currentDriver.docStatus === 'verified'}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-black text-[#0F172A] truncate">
                      كابتن {currentDriver.name}
                    </div>
                    <div dir="ltr" className="text-[11px] font-mono-num text-slate-500 text-right">
                      {currentDriver.phone}
                    </div>
                    <div className="text-[11px] text-emerald-700 font-bold">
                      {[currentVehicleOpt.shortName, currentDriver.plateNumber]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-4 space-y-2">
                <div className="px-3.5 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-600">رصيد المحفظة</span>
                  <span className="font-black font-mono-num text-[#0F172A]">
                    {currentDriver.walletBalance} ج.م
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowDriverMenu(false);
                    setShowWalletHistoryModal(true);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 flex items-center justify-between text-xs font-bold text-[#0F172A] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <History className="w-4 h-4 text-[#0F172A]" />
                    <span>سجل حركات المحفظة والعمولات</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 text-[#0F172A] text-[10px] font-black font-mono-num">
                    {driverAllTx.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowDriverMenu(false);
                    setShowTopUpModal(true);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 flex items-center justify-between text-xs font-bold text-[#0F172A] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-[#0F172A]" />
                    <span>شحن المحفظة (فودافون / إنستاباي)</span>
                  </span>
                </button>

                {onSendSupportMessage && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowDriverMenu(false);
                      setShowSupportChat(true);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 flex items-center justify-between text-xs font-bold text-[#0F172A] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Headphones className="w-4 h-4 text-[#0F172A]" />
                      <span>دعم الإدارة</span>
                    </span>
                    {unreadSupportCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#B5F329] text-[#0F172A] text-[10px] font-black font-mono-num">
                        {unreadSupportCount}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>

            {onSignOut && (
              <div className="p-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowDriverMenu(false);
                    onSignOut();
                  }}
                  className="w-full h-11 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تسجيل الخروج</span>
                </button>
              </div>
            )}
          </div>
          <div className="flex-1" />
        </div>
      )}
      {showWalletHistoryModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowWalletHistoryModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full max-h-[88vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#B5F329] text-[#0F172A] flex items-center justify-center">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-[#0F172A]">
                    سجل حركات المحفظة والعمولات
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    كابتن {currentDriver.name} · الرصيد الحالي: {currentDriver.walletBalance} ج.م
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWalletHistoryModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-[#F8FAFC] border-b border-slate-200 space-y-2.5">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-white rounded-xl p-2 border border-slate-200">
                  <div className="text-[10px] text-slate-500 font-bold">إجمالي الشحن/المكافآت</div>
                  <div className="text-xs font-black font-mono-num text-emerald-700 mt-0.5">
                    +{walletLedgerSummary.totalCredits} ج.م
                  </div>
                </div>
                <div className="bg-white rounded-xl p-2 border border-slate-200">
                  <div className="text-[10px] text-slate-500 font-bold">إجمالي العمولات</div>
                  <div className="text-xs font-black font-mono-num text-rose-600 mt-0.5">
                    -{walletLedgerSummary.totalDebits} ج.م
                  </div>
                </div>
                <div className="bg-white rounded-xl p-2 border border-slate-200">
                  <div className="text-[10px] text-slate-500 font-bold">الرصيد الحالي</div>
                  <div className="text-xs font-black font-mono-num text-[#0F172A] mt-0.5">
                    {currentDriver.walletBalance} ج.م
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'all' as const, label: `الكل (${driverAllTx.length})` },
                  { id: 'credits' as const, label: 'شحن ومكافآت' },
                  { id: 'debits' as const, label: 'خصم العمولات' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setWalletHistoryFilter(f.id)}
                    className={`h-8 rounded-xl text-[11px] font-black transition-colors cursor-pointer ${
                      walletHistoryFilter === f.id
                        ? 'bg-[#0F172A] text-[#B5F329]'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-3 space-y-1">
              {filteredWalletHistoryTx.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  لا توجد حركات مالية مطابقة في سجل المحفظة.
                </div>
              ) : (
                filteredWalletHistoryTx.map((tx) => {
                  const typeLabel =
                    tx.type === 'commission_deduction'
                      ? 'خصم عمولة'
                      : tx.type === 'welcome_bonus'
                      ? 'مكافأة'
                      : tx.type === 'subscription_fee'
                      ? 'رسوم اشتراك'
                      : 'شحن رصيد';
                  return (
                    <div key={tx.id} className="py-2.5 px-1 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                              tx.amount >= 0
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {typeLabel}
                          </span>
                          <span className="font-bold text-slate-900">{tx.label}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          {tx.dateTime} · المرجع/الرحلة: {tx.methodOrRef}
                        </div>
                        {tx.note && (
                          <div className="text-[11px] text-slate-500">{tx.note}</div>
                        )}
                      </div>
                      <div className="text-left shrink-0">
                        <div
                          className={`font-black font-mono-num text-sm ${
                            tx.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} ج.م
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          الرصيد: {tx.balanceAfter} ج.م
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
