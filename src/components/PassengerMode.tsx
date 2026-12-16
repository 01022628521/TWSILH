import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Banknote,
  Bell,
  Briefcase,
  CheckCircle2,
  ClipboardList,
  Clock,
  Crosshair,
  Eye,
  EyeOff,
  Headphones,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Minus,
  Navigation,
  Package,
  Phone,
  Plus,
  Repeat,
  Route,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Star,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { getCenterById, getVehicleOption } from '../data/kfsLocations';
import {
  KfsPlaceSuggestion,
  buildImmediateLocalPlace,
  calculateKfsPlacesDistance,
  calculateTieredInDriveFare,
  fetchOsrmRoute,
  isWithinKafrElSheikh,
  resolveCustomTypedLocation,
  reverseGeocodeKfs,
  searchFreeLiveKfsPlaces,
  searchLocalKfsPlaces,
} from '../data/kfsPlaces';
import { normalizePhoneInput } from '../lib/authSecurity';
import {
  GPS_UNAVAILABLE_MESSAGE,
  captureAccurateGpsPosition,
  isValidCoordinatePair,
  resolveGoogleMapsLocationInput,
} from '../lib/locationUtils';
import { RIDE_SEARCH_TIMEOUT_MS, getRideCreatedAtMs } from '../lib/supabaseSync';
import { SupabaseRealtimeStatus } from '../lib/supabase';
import {
  CashChangePreference,
  CompletedTrip,
  Driver,
  DriverOffer,
  FeePayer,
  OrderMessage,
  OrderPaymentMethod,
  PassengerProfile,
  PlatformSettings,
  RideRequest,
  RiderComplaintCategory,
  ServiceType,
  SupportMessage,
  SupportThread,
  SupportUserRole,
  TripPreferenceTag,
  TripScope,
  TripStatus,
  VehicleType,
} from '../types';
import { BrandLogo } from './BrandLogo';
import { CaptainAvatar } from './CaptainAvatar';
import { PWAInstallButton } from './PWAInstallButton';
import { SupportChatModal } from './SupportChatModal';
import { TripChatDrawer } from './TripChatDrawer';
import { TwsilaLiveMap } from './TwsilaLiveMap';
import { VehicleIcon } from './VehicleIcon';

interface PassengerModeProps {
  activeRequest: RideRequest | null;
  expiredRequest?: RideRequest | null;
  onReorderExpiredRequest?: (
    req: RideRequest
  ) => Promise<{ ok: boolean; error?: string } | void> | void;
  onDismissExpiredRequest?: () => void;
  offers: DriverOffer[];
  drivers: Driver[];
  completedTrips?: CompletedTrip[];
  settings: PlatformSettings;
  passengerProfile?: PassengerProfile;
  orderMessages?: OrderMessage[];
  onSignOut?: () => void;
  realtimeStatus?: SupabaseRealtimeStatus;
  supabaseFallbackReason?: string | null;
  hasGsheetsConnected?: boolean;
  brandLogoUrl?: string;
  unreadNotificationsCount?: number;
  hasCriticalUnread?: boolean;
  onOpenNotifications?: () => void;
  onCreateRequest: (payload: {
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
  }) => Promise<{ ok: boolean; error?: string } | void> | void;
  onUpdateOfferedFare: (newFare: number) => void;
  onCancelRequest: () => void;
  onAcceptOffer: (offer: DriverOffer) => void;
  onDeclineOffer: (offerId: string) => void;
  onAdvanceTripStatus: (nextStatus: TripStatus) => void;
  onTogglePhonePrivacy?: (requestId: string) => void;
  onUpdateDefaultPhonePrivacy?: (hidePhone: boolean) => void;
  onSendChat: (text: string, sender: 'passenger' | 'driver', quickTag?: string) => void;
  onMarkChatRead?: (requestId: string) => void;
  onSubmitRating: (stars: number, comment: string) => void;
  onSkipRating: () => void;
  onTriggerSOS: (request: RideRequest) => void;
  onSubmitComplaint?: (payload: {
    orderId: string;
    captainId: string;
    captainName: string;
    category: RiderComplaintCategory;
    details: string;
  }) => void;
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
}

const TRIP_STEPS: { status: TripStatus; label: string; desc: string }[] = [
  { status: 'driver_assigned', label: 'الكابتن في الطريق إليك', desc: 'يرجى التواجد عند نقطة الانطلاق المحددة' },
  { status: 'arrived', label: 'الكابتن وصل نقطة الانطلاق', desc: 'الكابتن في انتظارك بالخارج' },
  { status: 'in_progress', label: 'الرحلة جارية', desc: 'نتمنى لك رحلة آمنة ومريحة في كفر الشيخ' },
  { status: 'completed', label: 'تم الوصول - الدفع كاش', desc: 'تم إتمام الرحلة بنجاح' },
];

const DELIVERY_STEPS: { status: TripStatus; label: string; desc: string }[] = [
  { status: 'driver_assigned', label: 'تم تعيين المندوب', desc: 'المندوب في طريقه لاستلام الطرد' },
  { status: 'arrived_pickup', label: 'وصل لنقطة الاستلام', desc: 'المندوب عند المرسل لاستلام الأمانة' },
  { status: 'picked_up', label: 'تم استلام الطرد', desc: 'الطرد في عهدة الكابتن الآن' },
  { status: 'in_transit', label: 'في الطريق للمستلم', desc: 'جاري التوصيل لوجهة المستلم' },
  { status: 'arrived_dropoff', label: 'وصل للمستلم (تأكيد OTP)', desc: 'سلّم الكود السري للكابتن عند الاستلام' },
  { status: 'delivered', label: 'تم التسليم بنجاح', desc: 'تم إتمام تسليم الطرد وتسوية التحصيل' },
];

export const PassengerMode: React.FC<PassengerModeProps> = ({
  activeRequest,
  expiredRequest,
  onReorderExpiredRequest,
  onDismissExpiredRequest,
  offers,
  drivers,
  completedTrips = [],
  settings,
  passengerProfile,
  orderMessages = [],
  onSignOut,
  realtimeStatus = 'connecting',
  supabaseFallbackReason,
  hasGsheetsConnected = false,
  brandLogoUrl,
  unreadNotificationsCount = 0,
  hasCriticalUnread = false,
  onOpenNotifications,
  onCreateRequest,
  onUpdateOfferedFare,
  onCancelRequest,
  onAcceptOffer,
  onDeclineOffer,
  onTogglePhonePrivacy,
  onUpdateDefaultPhonePrivacy,
  onSendChat,
  onMarkChatRead,
  onSubmitRating,
  onSkipRating,
  onTriggerSOS,
  onSubmitComplaint,
  supportThreads = [],
  supportMessagesByThreadId = {},
  onSendSupportMessage,
  onMarkSupportThreadRead,
  onUpdateSupportThreadTopic,
}) => {
  // Navigation & Drawer UI State
  const [riderTab, setRiderTab] = useState<'trip' | 'orders'>('trip');
  const [showSideMenu, setShowSideMenu] = useState(false);
  const [showDestinationSheet, setShowDestinationSheet] = useState(false);
  const [mapPickBanner, setMapPickBanner] = useState<'pickup' | 'dropoff' | null>(null);
  const [showSupportChat, setShowSupportChat] = useState(false);
  const [isSubmittingRide, setIsSubmittingRide] = useState(false);
  const [isReorderingExpired, setIsReorderingExpired] = useState(false);
  const [confirmCancelAssignedTrip, setConfirmCancelAssignedTrip] = useState(false);
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());

  // Booking & Vehicle State
  const [serviceType, setServiceType] = useState<ServiceType>('ride');
  const [vehicleType, setVehicleType] = useState<VehicleType>('car');
  const [hidePhoneNumber, setHidePhoneNumber] = useState<boolean>(
    passengerProfile?.defaultHidePhoneNumber ?? false
  );
  const [swapSpinCount, setSwapSpinCount] = useState(0);

  // Location & GPS State
  const [pickupPlace, setPickupPlace] = useState<KfsPlaceSuggestion | null>(null);
  const [pickupCoords, setPickupCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [dropoffPlace, setDropoffPlace] = useState<KfsPlaceSuggestion | null>(null);
  const [pickupQuery, setPickupQuery] = useState<string>('');
  const [dropoffQuery, setDropoffQuery] = useState<string>('');
  const [activeField, setActiveField] = useState<'pickup' | 'dropoff' | null>(null);

  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [gpsFocusNonce, setGpsFocusNonce] = useState(0);
  const [mapFocusTarget, setMapFocusTarget] = useState<{
    lat: number;
    lng: number;
    nonce: number;
    zoom?: number;
  } | null>(null);
  const searchFocusNonceRef = useRef(0);
  const [liveGpsCoords, setLiveGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [liveSearchResults, setLiveSearchResults] = useState<KfsPlaceSuggestion[]>([]);
  const [isSearchingPhoton, setIsSearchingPhoton] = useState(false);
  const [osrmRoute, setOsrmRoute] = useState<{
    key: string;
    distanceKm: number;
    estimatedMinutes: number;
    geometry: [number, number][];
    source: 'osrm' | 'haversine';
  } | null>(null);
  const [mapSelectionTarget, setMapSelectionTarget] = useState<'pickup' | 'dropoff'>('pickup');
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [showGpsMapsInput, setShowGpsMapsInput] = useState(false);
  const [mapsLinkInput, setMapsLinkInput] = useState('');
  const [mapsLinkTarget, setMapsLinkTarget] = useState<'pickup' | 'dropoff'>('pickup');
  const [mapsLinkError, setMapsLinkError] = useState<string | null>(null);
  const [isResolvingMapsLink, setIsResolvingMapsLink] = useState(false);

  // Fare & Trip Preferences
  const [customFare, setCustomFare] = useState<number | null>(null);
  const [fareError, setFareError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>('');
  const [tripPreferences, setTripPreferences] = useState<TripPreferenceTag[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>('cash');
  const [cashChangePreference, setCashChangePreference] =
    useState<CashChangePreference>('exact_change');

  // Optional Parcel / Delivery Fields
  const [parcelSummary, setParcelSummary] = useState<string>('');
  const [recipientName, setRecipientName] = useState<string>('');
  const [recipientPhone, setRecipientPhone] = useState<string>('');
  const [codEnabled, setCodEnabled] = useState<boolean>(false);
  const [codAmount, setCodAmount] = useState<number>(250);
  const [feePayer, setFeePayer] = useState<FeePayer>('sender');
  const [parcelError, setParcelError] = useState<string | null>(null);

  // Active Trip Controls & Complaint Modal
  const [showChat, setShowChat] = useState(false);
  const [showSOSModal, setShowSOSModal] = useState(false);
  const [sosSent, setSosSent] = useState(false);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [showComplaintModal, setShowComplaintModal] = useState(false);
  const [complaintCategory, setComplaintCategory] =
    useState<RiderComplaintCategory>('تأخر أو عدم التزام');
  const [complaintDetails, setComplaintDetails] = useState('');
  const [complaintSentOrderId, setComplaintSentOrderId] = useState<string | null>(null);

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const pickupInputRef = useRef<HTMLInputElement | null>(null);
  const dropoffInputRef = useRef<HTMLInputElement | null>(null);
  const blurTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gpsRequestSeqRef = useRef(0);
  const gpsAbortControllerRef = useRef<AbortController | null>(null);
  const bestBackgroundGpsRef = useRef<{ accuracy: number; time: number }>({
    accuracy: Infinity,
    time: 0,
  });
  const hasAutoLocatedRef = useRef(false);
  const promptedRatingOrderIdRef = useRef<string | null>(null);

  const unreadCaptainMessagesCount = useMemo(
    () =>
      orderMessages.filter((m) => m.senderRole === 'captain' && !m.isRead).length,
    [orderMessages]
  );

  const totalChatMessagesCount = Math.max(
    orderMessages.length,
    activeRequest?.chatMessages.length ?? 0
  );

  const riderNormPhone = normalizePhoneInput(passengerProfile?.phone || '');
  const riderSupportUserId = riderNormPhone || 'guest-rider';
  const riderSupportUserName = passengerProfile?.name || 'راكب TAWSELA';
  const riderSupportUserPhone = riderNormPhone || passengerProfile?.phone || '';

  const riderSupportThreads = useMemo(
    () =>
      supportThreads.filter((t) => {
        if (t.userRole !== 'rider') return false;
        if (!riderNormPhone) return t.userId === 'guest-rider';
        return (
          t.userId === riderSupportUserId ||
          normalizePhoneInput(t.userId) === riderNormPhone ||
          normalizePhoneInput(t.userPhone) === riderNormPhone
        );
      }),
    [supportThreads, riderSupportUserId, riderNormPhone]
  );

  const unreadSupportCount = useMemo(
    () =>
      riderSupportThreads.reduce((sum, t) => sum + (t.unreadForUser || 0), 0),
    [riderSupportThreads]
  );

  const handleMarkActiveTripChatRead = useCallback(() => {
    if (activeRequest?.id) {
      onMarkChatRead?.(activeRequest.id);
    }
  }, [activeRequest?.id, onMarkChatRead]);

  const handleMarkSupportRead = useCallback(
    (threadId: string) => {
      onMarkSupportThreadRead?.(threadId);
    },
    [onMarkSupportThreadRead]
  );

  const totalCompletedSpend = useMemo(
    () =>
      completedTrips.reduce(
        (sum, t) => sum + (Number.isFinite(t.finalFare) ? t.finalFare : 0),
        0
      ),
    [completedTrips]
  );

  // Close autocomplete dropdown on outside tap inside destination sheet
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setActiveField(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  // Live background GPS watchPosition (100% free browser Geolocation API)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        if (!isValidCoordinatePair(latitude, longitude)) return;
        const acc =
          typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0
            ? accuracy
            : Infinity;
        const best = bestBackgroundGpsRef.current;
        if (best.accuracy <= 150 && Date.now() - best.time < 120000 && acc > 250) {
          return;
        }
        if (acc <= best.accuracy || Date.now() - best.time >= 120000) {
          bestBackgroundGpsRef.current = { accuracy: acc, time: Date.now() };
        }
        setLiveGpsCoords({
          lat: latitude,
          lng: longitude,
        });
      },
      () => {
        // Silent ignore when permission not granted yet
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
    return () => {
      navigator.geolocation.clearWatch(watchId);
      gpsAbortControllerRef.current?.abort();
      if (blurTimeoutRef.current) {
        clearTimeout(blurTimeoutRef.current);
      }
    };
  }, []);

  // Instant Local + Live Nominatim Geocoding Search bounded to Kafr El Sheikh
  const activeQuery =
    activeField === 'pickup'
      ? pickupQuery
      : activeField === 'dropoff'
      ? dropoffQuery
      : '';
  const trimmedActiveQuery = activeQuery.trim();
  const showSuggestionsDropdown = Boolean(activeField && trimmedActiveQuery.length >= 1);

  useEffect(() => {
    if (!activeField || trimmedActiveQuery.length < 2) {
      setLiveSearchResults([]);
      setIsSearchingPhoton(false);
      return;
    }

    setLiveSearchResults([]);
    const controller = new AbortController();
    setIsSearchingPhoton(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchFreeLiveKfsPlaces(trimmedActiveQuery, controller.signal);
        if (!controller.signal.aborted) {
          setLiveSearchResults(results);
        }
      } catch {
        // Keep local hits on abort/network error
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingPhoton(false);
        }
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [activeField, trimmedActiveQuery]);

  const activeSuggestions = useMemo(() => {
    if (!activeField || trimmedActiveQuery.length < 1) return [];
    const localHits = searchLocalKfsPlaces(trimmedActiveQuery, 8);
    if (trimmedActiveQuery.length < 2 || liveSearchResults.length === 0) {
      return localHits;
    }
    const seen = new Set(localHits.map((h) => h.id));
    const merged = [...localHits];
    for (const item of liveSearchResults) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged.slice(0, 12);
  }, [activeField, trimmedActiveQuery, liveSearchResults]);

  // Effective locations: explicit selection OR seamless resolution of ANY free-text typed address
  const effectivePickupPlace = useMemo<KfsPlaceSuggestion | null>(() => {
    if (pickupPlace) return pickupPlace;
    if (pickupQuery.trim().length < 2) return null;
    return resolveCustomTypedLocation(pickupQuery, {
      anchor: dropoffPlace,
      liveResults: liveSearchResults,
    });
  }, [pickupPlace, pickupQuery, dropoffPlace, liveSearchResults]);

  const effectiveDropoffPlace = useMemo<KfsPlaceSuggestion | null>(() => {
    if (dropoffPlace) return dropoffPlace;
    if (dropoffQuery.trim().length < 2) return null;
    return resolveCustomTypedLocation(dropoffQuery, {
      anchor: effectivePickupPlace,
      liveResults: liveSearchResults,
    });
  }, [dropoffPlace, dropoffQuery, effectivePickupPlace, liveSearchResults]);

  const currentPairKey = useMemo(() => {
    if (!effectivePickupPlace || !effectiveDropoffPlace) return null;
    return `${effectivePickupPlace.lat.toFixed(5)},${effectivePickupPlace.lng.toFixed(
      5
    )}->${effectiveDropoffPlace.lat.toFixed(5)},${effectiveDropoffPlace.lng.toFixed(5)}`;
  }, [effectivePickupPlace, effectiveDropoffPlace]);

  const routeEstimate = useMemo(() => {
    if (!effectivePickupPlace || !effectiveDropoffPlace) return null;
    if (osrmRoute && currentPairKey && osrmRoute.key === currentPairKey) {
      return {
        distanceKm: osrmRoute.distanceKm,
        estimatedMinutes: osrmRoute.estimatedMinutes,
      };
    }
    return calculateKfsPlacesDistance(effectivePickupPlace, effectiveDropoffPlace);
  }, [effectivePickupPlace, effectiveDropoffPlace, osrmRoute, currentPairKey]);

  const recommendedFare = useMemo(() => {
    if (!routeEstimate) return null;
    return calculateTieredInDriveFare(routeEstimate.distanceKm, vehicleType, {
      serviceType,
      vehiclePricing: settings.vehiclePricing,
    });
  }, [routeEstimate, vehicleType, serviceType, settings.vehiclePricing]);

  const vehiclePricesPreview = useMemo(() => {
    if (!routeEstimate) return null;
    return {
      motorcycle: calculateTieredInDriveFare(routeEstimate.distanceKm, 'motorcycle', {
        serviceType: 'ride',
        vehiclePricing: settings.vehiclePricing,
      }),
      toktok: calculateTieredInDriveFare(routeEstimate.distanceKm, 'toktok', {
        serviceType: 'ride',
        vehiclePricing: settings.vehiclePricing,
      }),
      car: calculateTieredInDriveFare(routeEstimate.distanceKm, 'car', {
        serviceType: 'ride',
        vehiclePricing: settings.vehiclePricing,
      }),
      delivery: calculateTieredInDriveFare(routeEstimate.distanceKm, vehicleType, {
        serviceType: 'delivery',
        vehiclePricing: settings.vehiclePricing,
      }),
    };
  }, [routeEstimate, vehicleType, settings.vehiclePricing]);

  const fallbackVehicleBase =
    settings.vehiclePricing?.[serviceType === 'delivery' ? 'delivery' : vehicleType]?.baseFare ??
    (vehicleType === 'motorcycle' ? 15 : vehicleType === 'toktok' ? 20 : 30);

  const effectiveFare =
    customFare !== null
      ? customFare
      : recommendedFare ?? fallbackVehicleBase;

  const bothLocationsSelected = Boolean(
    effectivePickupPlace && effectiveDropoffPlace && routeEstimate
  );

  const handleUseCurrentLocation = async () => {
    gpsAbortControllerRef.current?.abort();
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    gpsAbortControllerRef.current = controller;

    setLocationNotice(null);
    setFareError(null);
    setIsLocatingGps(true);
    const reqSeq = ++gpsRequestSeqRef.current;

    try {
      const gpsResult = await captureAccurateGpsPosition({
        signal: controller?.signal,
      });
      if (gpsRequestSeqRef.current !== reqSeq) return;

      const { lat: latitude, lng: longitude, accuracy, isWeakAccuracy } = gpsResult;
      bestBackgroundGpsRef.current = { accuracy, time: Date.now() };

      // Sync real captured GPS coordinates, pickupCoords, pin marker, and map zoom-17
      const immediatePlace = buildImmediateLocalPlace(latitude, longitude, 'gps');
      setLiveGpsCoords({ lat: latitude, lng: longitude });
      setPickupCoords({ lat: latitude, lng: longitude });
      setPickupPlace(immediatePlace);
      setPickupQuery(immediatePlace.name);
      setActiveField(null);
      setMapSelectionTarget('pickup');
      setCustomFare(null);
      setGpsFocusNonce((n) => n + 1);

      if (!isWithinKafrElSheikh(latitude, longitude)) {
        setLocationNotice(
          'تم تحديد موقعك الفعلي على الخريطة بدقة (تنبيه: موقعك الحالي خارج حدود محافظة كفر الشيخ).'
        );
      } else if (isWeakAccuracy) {
        setLocationNotice(
          'تم التقاط أقرب إشارة موقع متاحة بدقة محدودة — يمكنك تحريك الدبوس أو لصق رابط Google Maps لضبط مكانك بدقة.'
        );
      } else {
        setLocationNotice(null);
      }

      // Reverse-geocode exact coordinates in Arabic (Nominatim zoom=18)
      const resolved = await reverseGeocodeKfs(latitude, longitude, 'gps');
      if (gpsRequestSeqRef.current !== reqSeq) return;
      const exactPlace: KfsPlaceSuggestion = {
        ...resolved,
        lat: latitude,
        lng: longitude,
      };
      setPickupPlace(exactPlace);
      setPickupCoords({ lat: latitude, lng: longitude });
      setPickupQuery(exactPlace.name);
    } catch (err) {
      if (gpsRequestSeqRef.current !== reqSeq) return;
      if (err instanceof Error && err.message === 'GPS_ABORTED') return;
      setMapSelectionTarget('pickup');
      setLocationNotice(GPS_UNAVAILABLE_MESSAGE);
    } finally {
      if (gpsRequestSeqRef.current === reqSeq) {
        setIsLocatingGps(false);
      }
    }
  };

  const handleApplyGoogleMapsLink = async () => {
    setMapsLinkError(null);
    setIsResolvingMapsLink(true);
    const target = mapsLinkTarget;
    try {
      const parsed = await resolveGoogleMapsLocationInput(mapsLinkInput);
      if (!parsed.ok) {
        setMapsLinkError(
          parsed.error || 'تعذّر قراءة الإحداثيات من الرابط أو النص المدخل.'
        );
        return;
      }

      const lat = parsed.lat;
      const lng = parsed.lng;
      if (!isValidCoordinatePair(lat, lng)) {
        setMapsLinkError('الإحداثيات المستخرجة غير صالحة.');
        return;
      }
      gpsAbortControllerRef.current?.abort();
      const reqSeq = ++gpsRequestSeqRef.current;

      const immediate = buildImmediateLocalPlace(lat, lng, 'pin');
      if (target === 'pickup') {
        setPickupPlace(immediate);
        setPickupCoords({ lat, lng });
        setPickupQuery(immediate.name);
      } else {
        setDropoffPlace(immediate);
        setDropoffQuery(immediate.name);
      }

      setMapSelectionTarget(target);
      setMapFocusTarget({
        lat,
        lng,
        nonce: ++searchFocusNonceRef.current,
        zoom: 17,
      });
      setActiveField(null);
      setCustomFare(null);
      setFareError(null);
      setMapsLinkError(null);
      setMapsLinkInput('');
      setShowGpsMapsInput(false);

      if (!isWithinKafrElSheikh(lat, lng)) {
        setLocationNotice(
          'تم تحديد الموقع من الرابط (تنبيه: هذه الإحداثيات خارج حدود محافظة كفر الشيخ).'
        );
      } else {
        setLocationNotice(null);
      }

      const resolved = await reverseGeocodeKfs(lat, lng, 'pin');
      if (gpsRequestSeqRef.current !== reqSeq) return;
      const exactPlace: KfsPlaceSuggestion = {
        ...resolved,
        lat,
        lng,
      };
      if (target === 'pickup') {
        setPickupPlace(exactPlace);
        setPickupCoords({ lat, lng });
        setPickupQuery(exactPlace.name);
      } else {
        setDropoffPlace(exactPlace);
        setDropoffQuery(exactPlace.name);
      }
    } finally {
      setIsResolvingMapsLink(false);
    }
  };

  // Trigger high-precision GPS automatically on first Rider Home Screen open
  useEffect(() => {
    if (hasAutoLocatedRef.current) return;
    hasAutoLocatedRef.current = true;
    if (!activeRequest && !pickupPlace) {
      handleUseCurrentLocation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveCustomPickupLabel = (
    customLabel: string,
    centerCoords?: { lat: number; lng: number }
  ) => {
    const trimmed = customLabel.trim();
    if (!trimmed) return;
    const base =
      effectivePickupPlace ||
      (centerCoords && isValidCoordinatePair(centerCoords.lat, centerCoords.lng)
        ? buildImmediateLocalPlace(centerCoords.lat, centerCoords.lng, 'pin')
        : liveGpsCoords && isValidCoordinatePair(liveGpsCoords.lat, liveGpsCoords.lng)
        ? buildImmediateLocalPlace(liveGpsCoords.lat, liveGpsCoords.lng, 'pin')
        : null);

    if (!base) {
      setPickupQuery(trimmed);
      setLocationNotice('حرّك الخريطة أو اضغط «موقعي» لتثبيت الإحداثيات بدقة.');
      return;
    }

    const updated: KfsPlaceSuggestion = {
      ...base,
      name: trimmed,
      subtitle: base.centerName ? `${trimmed} · ${base.centerName}` : base.subtitle,
      source: 'custom',
    };
    setPickupPlace(updated);
    setPickupCoords({ lat: updated.lat, lng: updated.lng });
    setPickupQuery(trimmed);
  };

  const handleSelectSuggestion = (place: KfsPlaceSuggestion) => {
    if (blurTimeoutRef.current) {
      clearTimeout(blurTimeoutRef.current);
      blurTimeoutRef.current = null;
    }
    gpsRequestSeqRef.current += 1;
    setMapFocusTarget({
      lat: place.lat,
      lng: place.lng,
      nonce: ++searchFocusNonceRef.current,
    });
    if (activeField === 'pickup') {
      setPickupPlace(place);
      setPickupCoords({ lat: place.lat, lng: place.lng });
      setPickupQuery(place.name);
      setActiveField(null);
      if (!effectiveDropoffPlace && !dropoffQuery.trim()) {
        setTimeout(() => dropoffInputRef.current?.focus(), 20);
      }
    } else if (activeField === 'dropoff') {
      setDropoffPlace(place);
      setDropoffQuery(place.name);
      setActiveField(null);
    } else {
      setActiveField(null);
    }
    setCustomFare(null);
    setLocationNotice(null);
    setFareError(null);
  };

  const handleConfirmCustomTypedText = () => {
    if (blurTimeoutRef.current) {
      clearTimeout(blurTimeoutRef.current);
      blurTimeoutRef.current = null;
    }
    gpsRequestSeqRef.current += 1;
    if (activeField === 'pickup') {
      const resolved = resolveCustomTypedLocation(pickupQuery, {
        anchor: dropoffPlace,
        liveResults: liveSearchResults,
      });
      if (!resolved) return;
      setPickupPlace(resolved);
      setPickupCoords({ lat: resolved.lat, lng: resolved.lng });
      setPickupQuery(resolved.name);
      setMapFocusTarget({
        lat: resolved.lat,
        lng: resolved.lng,
        nonce: ++searchFocusNonceRef.current,
      });
      setActiveField(null);
      if (!effectiveDropoffPlace && !dropoffQuery.trim()) {
        setMapSelectionTarget('dropoff');
        setTimeout(() => dropoffInputRef.current?.focus(), 20);
      }
    } else if (activeField === 'dropoff') {
      const resolved = resolveCustomTypedLocation(dropoffQuery, {
        anchor: effectivePickupPlace,
        liveResults: liveSearchResults,
      });
      if (!resolved) return;
      setDropoffPlace(resolved);
      setDropoffQuery(resolved.name);
      setMapFocusTarget({
        lat: resolved.lat,
        lng: resolved.lng,
        nonce: ++searchFocusNonceRef.current,
      });
      setActiveField(null);
    }
    setCustomFare(null);
    setLocationNotice(null);
    setFareError(null);
  };

  const handleMapPinMoveSelect = (
    place: KfsPlaceSuggestion,
    target: 'pickup' | 'dropoff' | 'captain'
  ) => {
    if (target === 'captain') return;
    gpsRequestSeqRef.current += 1;
    if (target === 'pickup') {
      setPickupPlace(place);
      setPickupCoords({ lat: place.lat, lng: place.lng });
      setPickupQuery(place.name);
    } else {
      setDropoffPlace(place);
      setDropoffQuery(place.name);
    }
    setActiveField(null);
    setCustomFare(null);
    setLocationNotice(null);
    setFareError(null);
  };

  const handleSwapLocations = () => {
    gpsRequestSeqRef.current += 1;
    setSwapSpinCount((c) => c + 1);
    const prevPickup = pickupPlace;
    const prevPickupQuery = pickupQuery;
    setPickupPlace(dropoffPlace);
    setPickupCoords(dropoffPlace ? { lat: dropoffPlace.lat, lng: dropoffPlace.lng } : null);
    setPickupQuery(dropoffQuery);
    setDropoffPlace(prevPickup);
    setDropoffQuery(prevPickupQuery);
    setCustomFare(null);
  };

  const handleVehicleSelect = (next: VehicleType) => {
    setVehicleType(next);
    setCustomFare(null);
    setFareError(null);
  };

  const adjustFare = (delta: number) => {
    const base = Number.isFinite(effectiveFare) ? effectiveFare : recommendedFare ?? 15;
    const next = Math.max(10, base + delta);
    setCustomFare(next);
    setFareError(null);
  };

  const openBookingSheet = (opts: {
    service?: ServiceType;
    vehicle?: VehicleType;
    focusTarget?: 'pickup' | 'dropoff';
  }) => {
    if (opts.service) {
      setServiceType(opts.service);
      setParcelError(null);
    }
    if (opts.vehicle) {
      setVehicleType(opts.vehicle);
      setCustomFare(null);
    }
    setMapPickBanner(null);
    setShowDestinationSheet(true);
    const focus = opts.focusTarget ?? 'dropoff';
    setActiveField(focus);
    setMapSelectionTarget(focus);
    setTimeout(() => {
      if (focus === 'pickup') pickupInputRef.current?.focus();
      else dropoffInputRef.current?.focus();
    }, 60);
  };

  const handleSubmitRide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRide) return;

    const finalPickup = effectivePickupPlace;
    const finalDropoff = effectiveDropoffPlace;

    if (!finalPickup || !finalDropoff || !routeEstimate || recommendedFare === null) {
      setShowDestinationSheet(true);
      setLocationNotice('اكتب أو اختر نقطتي الانطلاق (من) والوجهة (إلى) أولاً.');
      if (!finalPickup) {
        setActiveField('pickup');
        setTimeout(() => pickupInputRef.current?.focus(), 60);
      } else {
        setActiveField('dropoff');
        setTimeout(() => dropoffInputRef.current?.focus(), 60);
      }
      return;
    }

    if (serviceType === 'delivery') {
      if (!parcelSummary.trim()) {
        setParcelError('يرجى كتابة وصف مختصر للطرد أو الأمانة.');
        return;
      }
      if (!recipientName.trim()) {
        setParcelError('يرجى إدخال اسم المستلم.');
        return;
      }
      if (codEnabled && (!Number.isFinite(codAmount) || codAmount <= 0)) {
        setParcelError('يرجى إدخال قيمة التحصيل (COD) بشكل صحيح.');
        return;
      }
    }
    setParcelError(null);

    if (!Number.isFinite(effectiveFare) || effectiveFare < 10) {
      setFareError('الحد الأدنى للسعر 10 ج.م.');
      return;
    }
    setFareError(null);

    const tripScope: TripScope =
      finalPickup.centerId === finalDropoff.centerId ? 'internal' : 'intercity';

    setIsSubmittingRide(true);
    try {
      const res = await onCreateRequest({
        serviceType,
        tripScope,
        pickupCenterId: finalPickup.centerId,
        pickupDistrict: finalPickup.name,
        pickupLandmark: finalPickup.subtitle,
        pickupZoneId: finalPickup.id,
        pickupLat: finalPickup.lat,
        pickupLng: finalPickup.lng,
        dropoffCenterId: finalDropoff.centerId,
        dropoffDistrict: finalDropoff.name,
        dropoffLandmark: finalDropoff.subtitle,
        dropoffZoneId: finalDropoff.id,
        dropoffLat: finalDropoff.lat,
        dropoffLng: finalDropoff.lng,
        vehicleType,
        offeredFare: Math.round(effectiveFare),
        notes:
          notes.trim() ||
          (paymentMethod === 'instapay_vodafone'
            ? 'الدفع إنستاباي / فودافون كاش'
            : cashChangePreference === 'needs_change'
            ? 'الدفع كاش · محتاج فكة (100/200)'
            : 'الدفع كاش · معايا فكة'),
        distanceKm: routeEstimate.distanceKm,
        estimatedMinutes: routeEstimate.estimatedMinutes,
        fairPrice: recommendedFare,
        hidePhoneNumber,
        tripPreferences,
        paymentMethod,
        cashChangePreference: paymentMethod === 'cash' ? cashChangePreference : undefined,
        ...(serviceType === 'delivery'
          ? {
              parcelSummary: parcelSummary.trim(),
              recipientName: recipientName.trim(),
              recipientPhone: recipientPhone.trim() || undefined,
              codEnabled,
              codAmount: codEnabled ? Math.round(codAmount) : 0,
              feePayer,
            }
          : {}),
      });

      if (res && typeof res === 'object' && 'ok' in res && res.ok === false) {
        setFareError(
          res.error || 'تعذر حفظ الطلب في قاعدة البيانات — تأكد من الاتصال وحاول مرة أخرى.'
        );
        return;
      }

      setShowDestinationSheet(false);
      setMapPickBanner(null);
      setRiderTab('orders');
    } finally {
      setIsSubmittingRide(false);
    }
  };

  const isBidding = Boolean(activeRequest && activeRequest.status === 'bidding');

  useEffect(() => {
    if (!isBidding || !activeRequest) return;
    setNowTickMs(Date.now());
    const timer = setInterval(() => {
      setNowTickMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [isBidding, activeRequest?.id]);

  const remainingSearchText = useMemo(() => {
    if (!isBidding || !activeRequest) return null;
    const createdMs = getRideCreatedAtMs(activeRequest);
    if (createdMs === null || !Number.isFinite(createdMs)) return null;
    const remMs = Math.max(0, createdMs + RIDE_SEARCH_TIMEOUT_MS - nowTickMs);
    const totalSec = Math.ceil(remMs / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [isBidding, activeRequest, nowTickMs]);

  const isDeliveryActive = activeRequest?.serviceType === 'delivery';
  const activeTimelineSteps = isDeliveryActive ? DELIVERY_STEPS : TRIP_STEPS;
  const isCompletedOrDelivered =
    activeRequest?.status === 'completed' ||
    activeRequest?.status === 'delivered' ||
    activeRequest?.status === 'returned';
  const isActiveTrip = Boolean(
    activeRequest &&
      [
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
      ].includes(activeRequest.status)
  );

  const isOngoingAcceptedTrip = Boolean(
    isActiveTrip &&
      !isCompletedOrDelivered &&
      activeRequest?.status !== 'cancelled' &&
      activeRequest?.status !== 'failed_delivery'
  );

  useEffect(() => {
    if (
      isCompletedOrDelivered &&
      activeRequest &&
      activeRequest.status !== 'returned' &&
      !activeRequest.ratingSubmitted &&
      promptedRatingOrderIdRef.current !== activeRequest.id
    ) {
      promptedRatingOrderIdRef.current = activeRequest.id;
      setRiderTab('orders');
    }
  }, [isCompletedOrDelivered, activeRequest]);

  const assignedCaptainInfo = useMemo(() => {
    if (!activeRequest) return null;
    const drvId = activeRequest.assignedDriverId || activeRequest.assignedOffer?.driverId;
    const drv = drvId ? drivers.find((d) => d.id === drvId) : undefined;
    if (activeRequest.assignedOffer) {
      return {
        ...activeRequest.assignedOffer,
        driverPhone: activeRequest.assignedOffer.driverPhone || drv?.phone || '',
        rating: drv?.rating ?? activeRequest.assignedOffer.rating,
      };
    }
    if (!activeRequest.assignedDriverId) return null;
    return {
      id: `ASSIGNED-${activeRequest.id}`,
      requestId: activeRequest.id,
      driverId: activeRequest.assignedDriverId,
      driverName: drv?.name || 'الكابتن',
      driverPhone: drv?.phone || '',
      vehicleType: activeRequest.vehicleType,
      carModel: drv?.carModel || 'مركبة معتمدة',
      plateNumber: drv?.plateNumber || '—',
      carColor: drv?.carColor || '—',
      rating: drv?.rating ?? 5,
      etaMinutes: 5,
      proposedFare: activeRequest.finalFare ?? activeRequest.offeredFare,
      avatarUrl: drv?.avatarUrl,
      source: 'live_driver' as const,
      status: 'accepted' as const,
    };
  }, [activeRequest, drivers]);

  const captainPhoneNorm = normalizePhoneInput(assignedCaptainInfo?.driverPhone || '');
  const captainTelHref = captainPhoneNorm ? `tel:${captainPhoneNorm}` : '';
  const captainWaDigits = captainPhoneNorm
    ? captainPhoneNorm.startsWith('0')
      ? `2${captainPhoneNorm}`
      : captainPhoneNorm
    : '';
  const captainWaHref = captainWaDigits
    ? `https://wa.me/${captainWaDigits}?text=${encodeURIComponent(
        `مرحباً كابتن ${assignedCaptainInfo?.driverName || ''}، بخصوص طلب TAWSELA #${
          activeRequest?.id || ''
        }`
      )}`
    : '';

  const currentStepIdx = activeRequest
    ? activeTimelineSteps.findIndex((s) => s.status === activeRequest.status)
    : -1;

  // Map points fallback during active bidding/trip or live custom typing
  const mapPickup = useMemo<KfsPlaceSuggestion | null>(() => {
    if (effectivePickupPlace) {
      if (pickupPlace && pickupCoords) {
        return {
          ...effectivePickupPlace,
          lat: pickupCoords.lat,
          lng: pickupCoords.lng,
        };
      }
      return effectivePickupPlace;
    }
    if (!activeRequest) return null;
    const c = getCenterById(activeRequest.pickupCenterId);
    return {
      id: activeRequest.pickupZoneId || 'active_p',
      name: activeRequest.pickupDistrict,
      subtitle: activeRequest.pickupLandmark || c.name,
      centerId: c.id,
      centerName: c.name,
      category: 'landmark',
      lat: activeRequest.pickupLat ?? c.lat,
      lng: activeRequest.pickupLng ?? c.lng,
      keywords: [],
      source: 'local',
    };
  }, [effectivePickupPlace, pickupPlace, pickupCoords, activeRequest]);

  const mapDropoff = useMemo<KfsPlaceSuggestion | null>(() => {
    if (effectiveDropoffPlace) return effectiveDropoffPlace;
    if (!activeRequest) return null;
    const c = getCenterById(activeRequest.dropoffCenterId);
    return {
      id: activeRequest.dropoffZoneId || 'active_d',
      name: activeRequest.dropoffDistrict,
      subtitle: activeRequest.dropoffLandmark || c.name,
      centerId: c.id,
      centerName: c.name,
      category: 'landmark',
      lat: activeRequest.dropoffLat ?? c.lat,
      lng: activeRequest.dropoffLng ?? c.lng,
      keywords: [],
      source: 'local',
    };
  }, [effectiveDropoffPlace, activeRequest]);

  const mapRouteKey = useMemo(() => {
    if (!mapPickup || !mapDropoff) return null;
    return `${mapPickup.lat.toFixed(5)},${mapPickup.lng.toFixed(
      5
    )}->${mapDropoff.lat.toFixed(5)},${mapDropoff.lng.toFixed(5)}`;
  }, [mapPickup, mapDropoff]);

  // Fetch real driving road polyline + distance + ETA via free OSRM API
  useEffect(() => {
    if (!mapPickup || !mapDropoff || !mapRouteKey) {
      setOsrmRoute(null);
      return;
    }

    const isSamePoint =
      Math.abs(mapPickup.lat - mapDropoff.lat) < 0.0001 &&
      Math.abs(mapPickup.lng - mapDropoff.lng) < 0.0001;
    if (isSamePoint) {
      setOsrmRoute(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const result = await fetchOsrmRoute(mapPickup, mapDropoff, controller.signal);
      if (!controller.signal.aborted) {
        setOsrmRoute({
          key: mapRouteKey,
          ...result,
        });
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mapPickup, mapDropoff, mapRouteKey]);

  const activeRouteGeometry =
    osrmRoute && mapRouteKey && osrmRoute.key === mapRouteKey ? osrmRoute.geometry : null;
  const activeRouteSource =
    osrmRoute && mapRouteKey && osrmRoute.key === mapRouteKey ? osrmRoute.source : 'haversine';

  const onlineDrivers = useMemo(
    () =>
      drivers.filter(
        (d) =>
          d.status === 'active' &&
          d.isOnline &&
          (d.isVerified ?? d.docStatus === 'verified') &&
          d.docStatus !== 'pending_review' &&
          d.docStatus !== 'rejected'
      ),
    [drivers]
  );

  const renderExpiredRequestBanner = () => {
    if (!expiredRequest || activeRequest) return null;
    return (
      <div className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-3.5 space-y-2.5 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-black text-amber-950">
                انتهى وقت البحث (10 دقائق) — تم إلغاء الطلب تلقائياً
              </div>
              <p className="text-[11px] font-bold text-amber-900 mt-0.5 leading-relaxed">
                لم يقبل أي كابتن طلبك ({expiredRequest.pickupDistrict} ←{' '}
                {expiredRequest.dropoffDistrict}) خلال 10 دقائق. يمكنك إعادة الطلب الآن بضغطة واحدة.
              </p>
            </div>
          </div>
          {onDismissExpiredRequest && (
            <button
              type="button"
              onClick={onDismissExpiredRequest}
              aria-label="إغلاق التنبيه"
              className="w-7 h-7 rounded-lg bg-amber-200/70 hover:bg-amber-300/80 text-amber-950 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {onReorderExpiredRequest && (
          <button
            type="button"
            disabled={isReorderingExpired}
            onClick={async () => {
              setIsReorderingExpired(true);
              try {
                const res = await onReorderExpiredRequest(expiredRequest);
                if (!res || res.ok !== false) {
                  setRiderTab('orders');
                }
              } finally {
                setIsReorderingExpired(false);
              }
            }}
            className="w-full h-10 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-[#B5F329] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {isReorderingExpired ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Repeat className="w-3.5 h-3.5" />
            )}
            <span>
              {isReorderingExpired
                ? 'جاري إعادة إرسال الطلب...'
                : `إعادة الطلب الآن (${expiredRequest.offeredFare} ج.م)`}
            </span>
          </button>
        )}
      </div>
    );
  };

  const connectionBadge =
    realtimeStatus === 'connected'
      ? {
          label: 'متصل',
          dotClass: 'bg-[#B5F329]',
          badgeClass: 'bg-[#0F172A]/95 text-[#B5F329] border-[#B5F329]/40',
        }
      : realtimeStatus === 'connecting'
      ? {
          label: 'جاري الربط...',
          dotClass: 'bg-sky-400 animate-pulse',
          badgeClass: 'bg-[#0F172A]/95 text-sky-300 border-sky-500/40',
        }
      : {
          label: 'غير متصل',
          dotClass: 'bg-rose-400',
          badgeClass: 'bg-[#0F172A]/95 text-rose-300 border-rose-500/40',
        };

  const allowCenterPinDrag =
    !activeRequest &&
    (mapPickBanner !== null || (!effectiveDropoffPlace && !showDestinationSheet));

  return (
    <div dir="rtl" className="relative w-full flex-1 min-h-0 h-full overflow-hidden bg-slate-100">
      {/* =====================================================================
          TAB 1 ("الرحلة"): FULL-SCREEN inDrive RIDER MAP + BOTTOM WHITE CARD
         ===================================================================== */}
      {riderTab === 'trip' ? (
        <div className="relative w-full h-full flex flex-col justify-between">
          {/* Full-Screen Live Map Canvas */}
          <div className="absolute inset-0 z-0">
            <TwsilaLiveMap
              mode="rider"
              inDriveFullScreen
              pickup={mapPickup}
              dropoff={mapDropoff}
              routeGeometry={activeRouteGeometry}
              routeSource={activeRouteSource}
              liveGpsCoords={liveGpsCoords}
              distanceKm={activeRequest?.distanceKm ?? routeEstimate?.distanceKm ?? null}
              estimatedMinutes={
                activeRequest?.estimatedMinutes ?? routeEstimate?.estimatedMinutes ?? null
              }
              estimatedFare={
                !activeRequest && bothLocationsSelected
                  ? Math.round(effectiveFare)
                  : activeRequest?.offeredFare ?? null
              }
              onlineDrivers={onlineDrivers}
              isBidding={isBidding}
              isActiveTrip={isActiveTrip}
              selectionTarget={mapSelectionTarget}
              onChangeSelectionTarget={setMapSelectionTarget}
              onPinMoveSelect={handleMapPinMoveSelect}
              onSaveCustomPickupLabel={handleSaveCustomPickupLabel}
              onQuickGps={handleUseCurrentLocation}
              isLocatingGps={isLocatingGps}
              gpsFocusNonce={gpsFocusNonce}
              focusTarget={mapFocusTarget}
              allowPinDrag={allowCenterPinDrag}
            />
          </div>

          {/* Top Floating Corner Controls: Hamburger Menu + Supabase Status + Notifications */}
          <div className="relative z-20 px-3 pt-3 flex items-center justify-between gap-2 pointer-events-none">
            <div className="flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={() => setShowSideMenu(true)}
                aria-label="فتح القائمة الجانبية"
                title="القائمة الجانبية"
                className="w-11 h-11 rounded-2xl bg-white/95 hover:bg-white border border-slate-200 text-[#0F172A] shadow-[0_6px_20px_rgba(15,23,42,0.16)] flex items-center justify-center cursor-pointer transition-colors"
              >
                <Menu className="w-5 h-5" />
              </button>

              <span
                title={supabaseFallbackReason || undefined}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black border shadow-lg backdrop-blur-md ${connectionBadge.badgeClass}`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${connectionBadge.dotClass}`} />
                <span>{connectionBadge.label}</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 pointer-events-auto">
              {onSendSupportMessage && (
                <button
                  type="button"
                  onClick={() => setShowSupportChat(true)}
                  aria-label="تواصل مع الإدارة"
                  title="الدعم الفني وإدارة TAWSELA"
                  className={`relative h-11 px-3 rounded-2xl border shadow-[0_6px_20px_rgba(15,23,42,0.16)] text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors ${
                    unreadSupportCount > 0
                      ? 'bg-[#0F172A] text-[#B5F329] border-[#B5F329]'
                      : 'bg-white/95 hover:bg-white text-[#0F172A] border-slate-200'
                  }`}
                >
                  <Headphones className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">الإدارة</span>
                  {unreadSupportCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#B5F329] text-[#0F172A] border border-[#0F172A] text-[10px] font-black font-mono-num flex items-center justify-center animate-pulse">
                      {unreadSupportCount}
                    </span>
                  )}
                </button>
              )}

              {isActiveTrip && (
                <button
                  type="button"
                  onClick={() => {
                    setSosSent(false);
                    setShowSOSModal(true);
                  }}
                  className="twsila-sos-pulse h-11 px-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 shadow-lg cursor-pointer"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>SOS</span>
                </button>
              )}

              {onOpenNotifications && (
                <button
                  type="button"
                  onClick={onOpenNotifications}
                  aria-label="الإشعارات"
                  title="مركز الإشعارات"
                  className={`relative w-11 h-11 rounded-2xl border shadow-[0_6px_20px_rgba(15,23,42,0.16)] flex items-center justify-center cursor-pointer transition-colors ${
                    hasCriticalUnread
                      ? 'bg-rose-600 text-white border-rose-500'
                      : 'bg-white/95 hover:bg-white text-[#0F172A] border-slate-200'
                  }`}
                >
                  <Bell
                    className={`w-5 h-5 ${
                      unreadNotificationsCount > 0 ? 'twsila-bell-shake' : ''
                    }`}
                  />
                  {unreadNotificationsCount > 0 && (
                    <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B5F329] text-[#0F172A] border border-[#0F172A] text-[10px] font-black font-mono-num flex items-center justify-center">
                      {unreadNotificationsCount}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>

          {unreadSupportCount > 0 && onSendSupportMessage && !showSupportChat && (
            <div className="relative z-20 px-3 pt-2 pointer-events-auto max-w-xl mx-auto">
              <button
                type="button"
                onClick={() => setShowSupportChat(true)}
                className="w-full px-3.5 py-2 rounded-2xl bg-[#0F172A] text-white border border-[#B5F329] shadow-lg flex items-center justify-between gap-2 text-xs font-black cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Headphones className="w-4 h-4 text-[#B5F329] shrink-0" />
                  <span className="truncate">
                    رد جديد من الإدارة ({unreadSupportCount}) — اضغط لفتح المحادثة
                  </span>
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-[#B5F329] text-[#0F172A] text-[10px] shrink-0">
                  فتح
                </span>
              </button>
            </div>
          )}

          {/* Map-Pin Confirmation Bar when rider taps "تحديد من/إلى على الخريطة" */}
          {mapPickBanner && !activeRequest ? (
            <div className="relative z-20 px-4 pb-24">
              <div className="max-w-lg mx-auto rounded-[24px] bg-white border border-slate-200 shadow-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-black text-[#4D7805]">
                      {mapPickBanner === 'pickup'
                        ? 'حرّك الخريطة لتثبيت نقطة الانطلاق'
                        : 'حرّك الخريطة لتثبيت وجهة الوصول'}
                    </div>
                    <div className="text-xs font-black text-[#0F172A] truncate mt-0.5">
                      {mapPickBanner === 'pickup'
                        ? effectivePickupPlace?.name || 'جاري تحديد نقطة الانطلاق...'
                        : effectiveDropoffPlace?.name || 'حرّك الدبوس فوق وجهتك'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setMapsLinkTarget(mapPickBanner);
                        setMapsLinkError(null);
                        setShowGpsMapsInput(true);
                        setMapPickBanner(null);
                        setShowDestinationSheet(true);
                      }}
                      className="h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-[11px] font-black flex items-center gap-1 cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>رابط Google Maps</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMapPickBanner(null);
                        setShowDestinationSheet(true);
                      }}
                      className="h-10 px-4 rounded-xl bg-[#B5F329] hover:bg-[#a6e61a] text-[#0F172A] text-xs font-black shrink-0 cursor-pointer"
                    >
                      تأكيد النقطة
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Simplified Clean White Bottom Card above Floating Nav Bar */
            <div className="relative z-20 mt-auto">
              <div className="max-w-xl mx-auto rounded-t-[28px] bg-white border-t border-slate-200/90 shadow-[0_-12px_40px_rgba(15,23,42,0.16)] px-4 pt-3 pb-[88px] space-y-3">
                {/* Subtle Sheet Handle */}
                <div className="flex justify-center">
                  <div className="w-10 h-1 rounded-full bg-slate-300" />
                </div>

                {locationNotice && !activeRequest && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-bold text-amber-900 space-y-1.5">
                    <div>{locationNotice}</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleUseCurrentLocation}
                        disabled={isLocatingGps}
                        className="h-7 px-2.5 rounded-lg bg-amber-200/80 hover:bg-amber-300/80 text-amber-950 text-[10px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Crosshair className="w-3 h-3" />
                        <span>إعادة محاولة GPS</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMapsLinkTarget('pickup');
                          setMapsLinkError(null);
                          setShowGpsMapsInput(true);
                          setShowDestinationSheet(true);
                        }}
                        className="h-7 px-2.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-[#0F172A] text-[10px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Link2 className="w-3 h-3" />
                        <span>لصق رابط Google Maps</span>
                      </button>
                    </div>
                  </div>
                )}

                {activeRequest ? (
                  /* Compact Active Order Jump Card when Rider views Map Tab */
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-black text-[#4D7805] flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-[#B5F329] border border-[#0F172A] animate-pulse" />
                          <span>
                            {isBidding
                              ? `جاري البحث عن كباتن (${offers.length} عرض)`
                              : assignedCaptainInfo
                              ? `كابتن ${assignedCaptainInfo.driverName}`
                              : 'طلب نشط'}
                          </span>
                        </div>
                        <div className="text-sm font-black text-[#0F172A] truncate mt-0.5">
                          {activeRequest.pickupDistrict} ← {activeRequest.dropoffDistrict}
                        </div>
                      </div>
                      <span className="px-3 py-1.5 rounded-xl bg-[#0F172A] text-[#B5F329] text-sm font-black font-mono-num shrink-0">
                        {activeRequest.finalFare ?? activeRequest.offeredFare} ج.م
                      </span>
                    </div>

                    {isOngoingAcceptedTrip && assignedCaptainInfo ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setRiderTab('orders')}
                            className="h-11 rounded-2xl bg-[#B5F329] hover:bg-[#a6e61a] text-[#0F172A] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <ClipboardList className="w-4 h-4" />
                            <span>متابعة الرحلة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowChat(true);
                              handleMarkActiveTripChatRead();
                            }}
                            className={`relative h-11 rounded-2xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-colors border ${
                              unreadCaptainMessagesCount > 0
                                ? 'bg-[#0F172A] text-[#B5F329] border-[#B5F329]'
                                : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-800'
                            }`}
                          >
                            <MessageSquare className="w-4 h-4" />
                            <span>شات الكابتن</span>
                            {unreadCaptainMessagesCount > 0 ? (
                              <span className="px-1.5 py-0.5 rounded-full bg-[#B5F329] text-[#0F172A] text-[10px] font-black font-mono-num animate-pulse">
                                {unreadCaptainMessagesCount}
                              </span>
                            ) : totalChatMessagesCount > 0 ? (
                              <span className="text-[10px] font-mono-num opacity-80">
                                ({totalChatMessagesCount})
                              </span>
                            ) : null}
                          </button>
                        </div>
                        {captainTelHref && (
                          <div className="grid grid-cols-2 gap-2">
                            <a
                              href={captainTelHref}
                              className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <Phone className="w-3.5 h-3.5" />
                              <span>اتصال بالكابتن</span>
                            </a>
                            <a
                              href={captainWaHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-10 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-black flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>واتساب الكابتن</span>
                            </a>
                          </div>
                        )}
                      </div>
                    ) : isCompletedOrDelivered && activeRequest.status !== 'returned' ? (
                      <button
                        type="button"
                        onClick={() => setRiderTab('orders')}
                        className="w-full h-12 rounded-2xl bg-[#B5F329] hover:bg-[#a6e61a] text-[#0F172A] text-sm font-black flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <Star className="w-4 h-4 fill-[#0F172A]" />
                        <span>انتهت الرحلة — قيّم الكابتن الآن</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRiderTab('orders')}
                        className="w-full h-12 rounded-2xl bg-[#B5F329] hover:bg-[#a6e61a] text-[#0F172A] text-sm font-black flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <ClipboardList className="w-4 h-4" />
                        <span>
                          {isBidding
                            ? offers.length > 0
                              ? `عرض عروض الكباتن (${offers.length})`
                              : 'متابعة البحث والعروض في طلباتي'
                            : 'متابعة الرحلة والتواصل مع الكابتن'}
                        </span>
                      </button>
                    )}
                  </div>
                ) : (
                  /* Rider Home Screen Card (inDrive Style): 1 Big Search Button + 3 Quick Service Cards */
                  <>
                    {renderExpiredRequestBanner()}
                    {/* أ) Primary Search Button: "ما وجهتك وكم التكلفة؟" */}
                    <button
                      type="button"
                      onClick={() => openBookingSheet({ focusTarget: 'dropoff' })}
                      className="w-full rounded-2xl bg-[#F4F6F5] hover:bg-[#EAEEEC] active:scale-[0.99] border border-[#E2E8E4] px-3.5 py-3 flex items-center justify-between gap-3 text-right cursor-pointer transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-15 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 p-1">
                          <VehicleIcon type={vehicleType} className="w-13 h-10" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm sm:text-base font-black text-[#0F172A] truncate">
                            {bothLocationsSelected && effectiveDropoffPlace
                              ? `إلى: ${effectiveDropoffPlace.name}`
                              : 'ما وجهتك وكم التكلفة؟'}
                          </div>
                          <div className="text-[11px] font-bold text-slate-500 truncate mt-0.5">
                            {bothLocationsSelected && routeEstimate
                              ? `${routeEstimate.distanceKm} كم · ${routeEstimate.estimatedMinutes} دقيقة · ${Math.round(
                                  effectiveFare
                                )} ج.م`
                              : 'اختر الوجهة ونوع المركبة واقترح السعر المناسب'}
                          </div>
                        </div>
                      </div>
                      <span className="w-10 h-10 rounded-xl bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0 shadow-xs">
                        <ArrowLeft className="w-4 h-4" />
                      </span>
                    </button>

                    {/* ب) Quick 1-Tap Service Grid: سيارة · توك توك · موتوسيكل · طرد */}
                    <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          openBookingSheet({
                            service: 'ride',
                            vehicle: 'car',
                            focusTarget: 'dropoff',
                          })
                        }
                        className="rounded-2xl bg-[#F4F6F5] hover:bg-[#B5F329]/20 border border-[#E2E8E4] hover:border-[#B5F329] px-1.5 py-2.5 sm:p-3 flex flex-col items-center justify-between gap-1.5 text-center cursor-pointer transition-colors min-h-[104px] sm:min-h-[116px]"
                      >
                        <div className="w-full h-14 sm:h-16 flex items-center justify-center">
                          <VehicleIcon type="car" className="w-full max-w-[78px] sm:max-w-[94px] h-14 sm:h-16" />
                        </div>
                        <span className="text-[11px] font-black text-[#0F172A] leading-tight">
                          سيارة ملاكي
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          openBookingSheet({
                            service: 'ride',
                            vehicle: 'toktok',
                            focusTarget: 'dropoff',
                          })
                        }
                        className="rounded-2xl bg-[#F4F6F5] hover:bg-[#B5F329]/20 border border-[#E2E8E4] hover:border-[#B5F329] px-1.5 py-2.5 sm:p-3 flex flex-col items-center justify-between gap-1.5 text-center cursor-pointer transition-colors min-h-[104px] sm:min-h-[116px]"
                      >
                        <div className="w-full h-14 sm:h-16 flex items-center justify-center">
                          <VehicleIcon type="toktok" className="w-16 h-14 sm:w-20 sm:h-16" />
                        </div>
                        <span className="text-[11px] font-black text-[#0F172A] leading-tight">
                          توك توك
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          openBookingSheet({
                            service: 'ride',
                            vehicle: 'motorcycle',
                            focusTarget: 'dropoff',
                          })
                        }
                        className="rounded-2xl bg-[#F4F6F5] hover:bg-[#B5F329]/20 border border-[#E2E8E4] hover:border-[#B5F329] px-1.5 py-2.5 sm:p-3 flex flex-col items-center justify-between gap-1.5 text-center cursor-pointer transition-colors min-h-[104px] sm:min-h-[116px]"
                      >
                        <div className="w-full h-14 sm:h-16 flex items-center justify-center">
                          <VehicleIcon type="motorcycle" className="w-16 h-14 sm:w-20 sm:h-16" />
                        </div>
                        <span className="text-[11px] font-black text-[#0F172A] leading-tight">
                          موتوسيكل
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          openBookingSheet({
                            service: 'delivery',
                            vehicle: 'motorcycle',
                            focusTarget: 'dropoff',
                          })
                        }
                        className="rounded-2xl bg-[#F4F6F5] hover:bg-[#B5F329]/20 border border-[#E2E8E4] hover:border-[#B5F329] px-1.5 py-2.5 sm:p-3 flex flex-col items-center justify-between gap-1.5 text-center cursor-pointer transition-colors min-h-[104px] sm:min-h-[116px]"
                      >
                        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white border border-slate-200 flex items-center justify-center my-auto">
                          <Package className="w-6 h-6 sm:w-7 sm:h-7 text-[#0F172A]" />
                        </div>
                        <span className="text-[11px] font-black text-[#0F172A] leading-tight">
                          توصيل طرد
                        </span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* =====================================================================
           TAB 2 ("طلباتي"): ACTIVE OFFERS, TRACKING & TRIP HISTORY
           ===================================================================== */
        <div className="w-full h-full overflow-y-auto bg-slate-50 pb-28">
          {/* Top Sticky Orders Bar */}
          <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-3">
            <div className="max-w-2xl mx-auto flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowSideMenu(true)}
                  aria-label="القائمة الجانبية"
                  className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <h1 className="text-base font-black text-[#0F172A] truncate">
                    {isBidding
                      ? 'عروض الكباتن القريبة'
                      : isActiveTrip && activeRequest
                      ? isDeliveryActive
                        ? `متابعة الطرد #${activeRequest.id}`
                        : `رحلتك الحالية #${activeRequest.id}`
                      : 'طلباتي وسجل الرحلات'}
                  </h1>
                  <p className="text-[11px] font-medium text-slate-500 truncate">
                    {isBidding
                      ? `${offers.length} عروض متاحة · قارن واقبل الأنسب`
                      : isActiveTrip
                      ? 'متابعة مباشرة والتواصل مع الكابتن'
                      : 'رحلاتك وطلبات التوصيل السابقة في كفر الشيخ'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSupportChat(true)}
                  className="relative h-10 px-3 rounded-xl bg-[#0F172A] text-[#B5F329] text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Headphones className="w-4 h-4" />
                  <span className="hidden sm:inline">الدعم</span>
                  {unreadSupportCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#B5F329] text-[#0F172A] text-[10px] font-mono-num">
                      {unreadSupportCount}
                    </span>
                  )}
                </button>
                {onOpenNotifications && (
                  <button
                    type="button"
                    onClick={onOpenNotifications}
                    aria-label="الإشعارات"
                    className="relative w-10 h-10 rounded-xl bg-slate-100 text-[#0F172A] flex items-center justify-center cursor-pointer"
                  >
                    <Bell className="w-4 h-4" />
                    {unreadNotificationsCount > 0 && (
                      <span className="absolute -top-1 -left-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#B5F329] text-[#0F172A] text-[9px] font-black font-mono-num flex items-center justify-center">
                        {unreadNotificationsCount}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>
          </header>

          <div className="max-w-2xl mx-auto p-4 space-y-4">
            {renderExpiredRequestBanner()}
            {/* LIVE BIDDING VIEW */}
            {isBidding && activeRequest && (
              <div className="space-y-4">
                {activeRequest.autoReopenedReason === 'captain_no_movement_3m' && (
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-950 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      لم يتحرك الكابتن السابق خلال 3 دقائق — تم إعادة فتح طلبك تلقائياً للبحث عن كابتن آخر مجاناً بدون أي رسوم إلغاء.
                    </span>
                  </div>
                )}
                {activeRequest.autoReopenedReason === 'captain_cancelled' && (
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-950 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      اعتذر الكابتن السابق عن الطلب — طلبك مفتوح الآن مجاناً لاستقبال عروض كباتن كفر الشيخ.
                    </span>
                  </div>
                )}

                {/* Searching for Captains Concentric Radar Banner */}
                <div className="bg-[#0F172A] text-white rounded-2xl p-3.5 border border-[#B5F329]/40 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative w-10 h-10 flex items-center justify-center shrink-0">
                      <span className="twsila-radar-wave absolute inset-0 rounded-full border-2 border-[#B5F329]" />
                      <span className="twsila-radar-wave-delayed absolute inset-0 rounded-full border border-[#B5F329]" />
                      <span className="relative w-4 h-4 rounded-md bg-[#B5F329]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-black text-[#B5F329] truncate flex items-center gap-2 flex-wrap">
                        <span>جاري مسح الكباتن القريبين في كفر الشيخ...</span>
                        {remainingSearchText && (
                          <span className="px-2 py-0.5 rounded-lg bg-white/10 text-white font-mono-num text-[10px]">
                            متبقي {remainingSearchText}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-300 truncate mt-0.5">
                        {activeRequest.hidePhoneNumber ?? true
                          ? 'رقمك مخفي — التواصل مع الكابتن عبر الشات فقط'
                          : 'رقمك مرئي للكابتن بعد القبول'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTogglePhonePrivacy?.(activeRequest.id)}
                    className="min-h-[36px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-[#B5F329] flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {(activeRequest.hidePhoneNumber ?? true) ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    <span>{(activeRequest.hidePhoneNumber ?? true) ? 'مخفي' : 'مرئي'}</span>
                  </button>
                </div>

                {/* Active Request Summary & Quick Fare Adjustment */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                        <VehicleIcon type={activeRequest.vehicleType} className="w-5 h-5" />
                        <span>{getVehicleOption(activeRequest.vehicleType).shortName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{activeRequest.distanceKm} كم</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{activeRequest.estimatedMinutes} دقيقة</span>
                      </div>
                      <div className="text-sm font-black text-[#0F172A] truncate">
                        {activeRequest.pickupDistrict} ← {activeRequest.dropoffDistrict}
                      </div>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        <span className="px-2 py-0.5 rounded-md bg-[#0F172A] text-[#B5F329] text-[10px] font-bold">
                          {activeRequest.paymentMethod === 'instapay_vodafone'
                            ? 'إنستاباي / فودافون كاش'
                            : activeRequest.cashChangePreference === 'needs_change'
                            ? 'كاش (محتاج فكة)'
                            : 'كاش (معايا فكة)'}
                        </span>
                        {activeRequest.tripPreferences?.map((pref) => (
                          <span
                            key={pref}
                            className="px-2 py-0.5 rounded-md bg-[#B5F329]/25 text-[#0F172A] text-[10px] font-bold"
                          >
                            {pref === 'ac'
                              ? 'تكييف'
                              : pref === 'luggage'
                              ? 'معايا شنط'
                              : pref === 'large_parcel'
                              ? 'طرد كبير'
                              : 'رايح جاي'}
                          </span>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onCancelRequest}
                      className="min-h-[38px] px-3 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-bold shrink-0 cursor-pointer transition-colors"
                    >
                      إلغاء الطلب
                    </button>
                  </div>

                  {/* Quick Counter-Offer Adjuster */}
                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700">سعرك المعروض:</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateOfferedFare(Math.max(10, activeRequest.offeredFare - 5))
                        }
                        className="min-w-[42px] h-9 rounded-xl bg-slate-100 border border-slate-200 hover:bg-slate-200 text-xs font-black font-mono-num text-[#0F172A] cursor-pointer"
                      >
                        -5
                      </button>
                      <span className="px-3.5 h-9 rounded-xl bg-[#0F172A] text-white text-sm font-black font-mono-num flex items-center">
                        {activeRequest.offeredFare} ج.م
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateOfferedFare(activeRequest.offeredFare + 5)}
                        className="min-w-[42px] h-9 rounded-xl bg-[#B5F329] hover:bg-[#a6e61a] text-xs font-black font-mono-num text-[#0F172A] cursor-pointer"
                      >
                        +5
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live Captain Offer Cards */}
                <div className="space-y-2.5">
                  <h2 className="text-xs font-black text-[#0F172A] px-1">
                    عروض الكباتن الواردة ({offers.length})
                  </h2>

                  {offers.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
                      <Clock className="w-8 h-8 text-slate-400 mx-auto" />
                      <div className="text-sm font-black text-[#0F172A]">
                        جاري انتظار عروض جديدة من الكباتن...
                      </div>
                      <p className="text-xs text-slate-500">
                        يمكنك زيادة السعر بـ +5 ج.م لتسريع استجابة الكباتن القريبين.
                      </p>
                    </div>
                  ) : (
                    offers.map((offer) => {
                      const diff = offer.proposedFare - activeRequest.offeredFare;
                      const offerAvatarUrl =
                        offer.avatarUrl ||
                        drivers.find((d) => d.id === offer.driverId)?.avatarUrl;
                      return (
                        <div
                          key={offer.id}
                          className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs hover:border-slate-300 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <CaptainAvatar
                                avatarUrl={offerAvatarUrl}
                                name={offer.driverName}
                                size="md"
                                verified
                              />
                              <div className="min-w-0">
                                <div className="text-sm font-black text-[#0F172A] truncate">
                                  كابتن {offer.driverName}
                                </div>
                                <div className="text-xs text-slate-600 mt-0.5 truncate">
                                  {offer.carModel || 'مركبة معتمدة'}
                                  {offer.plateNumber ? ` · لوحة ${offer.plateNumber}` : ''}
                                </div>
                                <div className="flex items-center gap-2 text-xs text-slate-600 mt-1 font-mono-num">
                                  <span className="flex items-center gap-0.5 font-extrabold text-amber-600">
                                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                    {offer.rating}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-bold text-[#0F172A]">
                                    يصل خلال {offer.etaMinutes} دقائق
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="text-left shrink-0">
                              <div className="text-xl font-black text-[#0F172A] font-mono-num">
                                {offer.proposedFare}{' '}
                                <span className="text-xs font-bold">ج.م</span>
                              </div>
                              <div
                                className={`text-[11px] font-bold mt-0.5 ${
                                  diff <= 0 ? 'text-[#4D7805]' : 'text-amber-700'
                                }`}
                              >
                                {diff <= 0 ? 'نفس سعرك' : `+${diff} ج.م`}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => onAcceptOffer(offer)}
                              className="col-span-2 min-h-[44px] rounded-xl bg-[#B5F329] hover:bg-[#a6e61a] text-[#0F172A] text-sm font-black cursor-pointer transition-colors"
                            >
                              قبول
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeclineOffer(offer.id)}
                              className="min-h-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold cursor-pointer transition-colors"
                            >
                              تجاهل
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ACTIVE TRIP / DELIVERY TRACKING VIEW */}
            {isActiveTrip && activeRequest && assignedCaptainInfo && (
              <div className="space-y-4">
                {unreadCaptainMessagesCount > 0 && !showChat && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowChat(true);
                      handleMarkActiveTripChatRead();
                    }}
                    className="w-full px-4 py-3 rounded-2xl bg-[#0F172A] text-white border-2 border-[#B5F329] shadow-md flex items-center justify-between gap-2 text-xs font-black cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <MessageSquare className="w-4 h-4 text-[#B5F329] shrink-0 animate-bounce" />
                      <span className="truncate">
                        رسالة جديدة من كابتن {assignedCaptainInfo.driverName} ({unreadCaptainMessagesCount})
                      </span>
                    </span>
                    <span className="px-2.5 py-1 rounded-xl bg-[#B5F329] text-[#0F172A] text-[11px] shrink-0">
                      فتح الشات والرد
                    </span>
                  </button>
                )}

                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#4D7805]">
                      {isDeliveryActive ? 'حالة توصيل الطرد' : 'حالة المشوار الحالي'}
                    </span>
                    <span className="text-sm font-black text-[#0F172A] font-mono-num">
                      {activeRequest.finalFare ?? assignedCaptainInfo.proposedFare} ج.م (
                      {activeRequest.paymentMethod === 'instapay_vodafone'
                        ? 'إنستاباي / فودافون كاش'
                        : 'كاش'}
                      )
                    </span>
                  </div>

                  {/* 4-Digit Trip Security PIN */}
                  {activeRequest.tripPin &&
                    !isCompletedOrDelivered &&
                    activeRequest.status !== 'failed_delivery' && (
                      <div className="p-3 rounded-xl bg-[#0F172A] text-white border border-[#B5F329]/40 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-black text-[#B5F329]">
                            <KeyRound className="w-4 h-4 shrink-0" />
                            <span>كود أمان بدء الرحلة (PIN)</span>
                          </div>
                          <div className="text-[10px] text-slate-300 mt-0.5">
                            أعطِ هذا الكود للكابتن عند الركوب لتأكيد بدء الرحلة بأمان
                          </div>
                        </div>
                        <span className="font-mono-num text-xl font-black tracking-widest px-3 py-1 rounded-lg bg-[#B5F329] text-[#0F172A] shrink-0">
                          {activeRequest.tripPin}
                        </span>
                      </div>
                    )}

                  {isDeliveryActive && activeRequest.parcelSummary && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
                      <div className="font-extrabold text-amber-950">
                        الطرد: {activeRequest.parcelSummary}
                      </div>
                      <div className="text-amber-900 flex items-center justify-between flex-wrap gap-1">
                        <span>المستلم: {activeRequest.recipientName}</span>
                        {activeRequest.codEnabled && activeRequest.codAmount ? (
                          <span className="font-mono-num font-black">
                            COD: {activeRequest.codAmount} ج.م
                          </span>
                        ) : (
                          <span>بدون تحصيل COD</span>
                        )}
                      </div>
                    </div>
                  )}

                  {isDeliveryActive &&
                    activeRequest.otpCode &&
                    !isCompletedOrDelivered &&
                    activeRequest.status !== 'failed_delivery' && (
                      <div className="p-3 rounded-xl bg-[#0F172A] text-white flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <KeyRound className="w-4 h-4 text-[#B5F329] shrink-0" />
                          <span>كود تأكيد التسليم السري (للمستلم):</span>
                        </div>
                        <span className="font-mono-num text-lg font-black tracking-widest text-[#B5F329]">
                          {activeRequest.otpCode}
                        </span>
                      </div>
                    )}

                  {activeRequest.status === 'failed_delivery' ||
                  activeRequest.status === 'returned' ? (
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                      <div className="text-xs font-extrabold text-rose-900">
                        {activeRequest.status === 'returned'
                          ? 'تم إرجاع الطرد للمرسل وإغلاق الطلب'
                          : 'تعذر التسليم — جاري إرجاع الطرد للمرسل'}
                      </div>
                      <p className="text-[11px] text-rose-700">
                        السبب: {activeRequest.failReason || 'تعذر الوصول للمستلم'} · رسوم الإرجاع:{' '}
                        {activeRequest.returnFee ?? 10} ج.م
                      </p>
                      <button
                        type="button"
                        onClick={onSkipRating}
                        className="w-full h-10 rounded-xl bg-[#0F172A] text-white text-xs font-bold cursor-pointer"
                      >
                        إنهاء والعودة للرئيسية
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      {activeTimelineSteps.map((step, idx) => {
                        const isDone = idx < currentStepIdx;
                        const isCurrent = idx === currentStepIdx;
                        return (
                          <div key={step.status} className="flex items-start gap-3">
                            <div
                              className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                isDone
                                  ? 'bg-[#B5F329] text-[#0F172A]'
                                  : isCurrent
                                  ? 'bg-[#0F172A] text-[#B5F329] ring-4 ring-[#B5F329]/30'
                                  : 'bg-slate-100 text-slate-400'
                              }`}
                            >
                              {isDone ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-sm font-bold ${
                                  isCurrent
                                    ? 'text-[#0F172A]'
                                    : isDone
                                    ? 'text-[#4D7805]'
                                    : 'text-slate-400'
                                }`}
                              >
                                {step.label}
                              </div>
                              {isCurrent && (
                                <p className="text-xs text-slate-500 mt-0.5">{step.desc}</p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Assigned Captain Card + Chat + Call + SOS + WhatsApp Share + Complaint */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <CaptainAvatar
                      avatarUrl={
                        assignedCaptainInfo.avatarUrl ||
                        drivers.find((d) => d.id === assignedCaptainInfo.driverId)
                          ?.avatarUrl
                      }
                      name={assignedCaptainInfo.driverName}
                      size="lg"
                      verified
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-black text-[#0F172A] truncate">
                        كابتن {assignedCaptainInfo.driverName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {[assignedCaptainInfo.carModel, assignedCaptainInfo.carColor]
                          .filter((v) => v && v !== '—')
                          .join(' · ') || 'مركبة معتمدة'}
                      </div>
                      <div className="text-xs font-bold text-slate-700 mt-0.5">
                        {assignedCaptainInfo.plateNumber && assignedCaptainInfo.plateNumber !== '—'
                          ? `لوحة: ${assignedCaptainInfo.plateNumber} · `
                          : ''}
                        <span className="text-amber-600 font-mono-num">
                          ★ {assignedCaptainInfo.rating}
                        </span>
                      </div>
                    </div>
                    {!isCompletedOrDelivered && activeRequest.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSosSent(false);
                          setShowSOSModal(true);
                        }}
                        className="twsila-sos-pulse min-h-[38px] px-3 rounded-xl bg-rose-600 text-white text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>SOS</span>
                      </button>
                    )}
                  </div>

                  {/* Direct Contact & Mid-Ride Privacy (hidden automatically when trip is completed or cancelled) */}
                  {!isCompletedOrDelivered &&
                    activeRequest.status !== 'cancelled' &&
                    activeRequest.status !== 'failed_delivery' && (
                      <>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={activeRequest.hidePhoneNumber ?? false}
                          onClick={() => onTogglePhonePrivacy?.(activeRequest.id)}
                          className={`w-full min-h-[42px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold transition-colors cursor-pointer ${
                            (activeRequest.hidePhoneNumber ?? false)
                              ? 'bg-[#0F172A] text-white border-[#B5F329]/60'
                              : 'bg-slate-50 text-[#0F172A] border-slate-200'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            {(activeRequest.hidePhoneNumber ?? false) ? (
                              <ShieldCheck className="w-4 h-4 text-[#B5F329] shrink-0" />
                            ) : (
                              <Eye className="w-4 h-4 text-slate-600 shrink-0" />
                            )}
                            <span className="truncate">
                              {(activeRequest.hidePhoneNumber ?? false)
                                ? 'رقمي مخفي عن الكابتن (شات فقط)'
                                : 'رقمي ظاهر للكابتن (اتصال + واتساب + شات)'}
                            </span>
                          </span>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-[#B5F329] text-[#0F172A] shrink-0">
                            تغيير
                          </span>
                        </button>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setShowChat(true);
                              handleMarkActiveTripChatRead();
                            }}
                            className="relative min-h-[44px] rounded-xl bg-[#B5F329] hover:bg-[#a6e61a] text-[#0F172A] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors"
                          >
                            <MessageSquare className="w-4 h-4" />
                            <span>محادثة الكابتن</span>
                            {unreadCaptainMessagesCount > 0 ? (
                              <span className="px-1.5 py-0.2 rounded-full bg-[#0F172A] text-[#B5F329] text-[10px] font-mono-num animate-pulse">
                                {unreadCaptainMessagesCount}
                              </span>
                            ) : totalChatMessagesCount > 0 ? (
                              <span className="text-[10px] font-mono-num opacity-80">
                                ({totalChatMessagesCount})
                              </span>
                            ) : null}
                          </button>
                          {captainTelHref ? (
                            <a
                              href={captainTelHref}
                              className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                            >
                              <Phone className="w-4 h-4" />
                              <span>اتصال هاتفي مباشر</span>
                            </a>
                          ) : (
                            <span className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-100 text-slate-400 text-xs font-bold flex items-center justify-center gap-1.5">
                              <Phone className="w-4 h-4" />
                              <span>رقم الكابتن غير متاح</span>
                            </span>
                          )}
                          {captainWaHref ? (
                            <a
                              href={captainWaHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[44px] rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                            >
                              <MessageSquare className="w-4 h-4" />
                              <span>واتساب الكابتن</span>
                            </a>
                          ) : (
                            <span className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-100 text-slate-400 text-xs font-bold flex items-center justify-center gap-1.5">
                              <MessageSquare className="w-4 h-4" />
                              <span>واتساب غير متاح</span>
                            </span>
                          )}
                        </div>
                      </>
                    )}

                  {/* Share Trip on WhatsApp + Report Complaint */}
                  {(() => {
                    const currentStatusLabel =
                      activeTimelineSteps[currentStepIdx]?.label || 'الرحلة نشطة';
                    const fareDisplay =
                      activeRequest.finalFare ?? assignedCaptainInfo.proposedFare;
                    const basePath = import.meta.env.BASE_URL || '/';
                    const tripLink =
                      typeof window !== 'undefined'
                        ? `${window.location.origin}${basePath}?trip=${encodeURIComponent(activeRequest.id)}`
                        : `https://01022628521.github.io/TWSILH/?trip=${encodeURIComponent(activeRequest.id)}`;
                    const waText = [
                      `🚗 متابعة رحلتي على TAWSELA (${activeRequest.id})`,
                      `👤 الكابتن: ${assignedCaptainInfo.driverName}`,
                      `🚘 المركبة: ${assignedCaptainInfo.carModel || 'مركبة معتمدة'}${
                        assignedCaptainInfo.plateNumber && assignedCaptainInfo.plateNumber !== '—'
                          ? ` · لوحة: ${assignedCaptainInfo.plateNumber}`
                          : ''
                      }`,
                      `📍 من: ${activeRequest.pickupDistrict}`,
                      `🏁 إلى: ${activeRequest.dropoffDistrict}`,
                      `📌 الحالة الآن: ${currentStatusLabel}`,
                      `💵 الأجرة المتفق عليها: ${fareDisplay} ج.م`,
                      `🔗 رابط المتابعة: ${tripLink}`,
                    ].join('\n');
                    const waHref = `https://wa.me/?text=${encodeURIComponent(waText)}`;
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {!isCompletedOrDelivered && activeRequest.status !== 'cancelled' && (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>مشاركة الرحلة على واتساب</span>
                          </a>
                        )}
                        {onSubmitComplaint && (
                          <button
                            type="button"
                            onClick={() => setShowComplaintModal(true)}
                            disabled={complaintSentOrderId === activeRequest.id}
                            className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                              complaintSentOrderId === activeRequest.id
                                ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-default'
                                : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700 cursor-pointer'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>
                              {complaintSentOrderId === activeRequest.id
                                ? 'تم إرسال الشكوى للإدارة ✓'
                                : 'تقديم شكوى ضد الكابتن'}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })()}

                  {(activeRequest.status === 'driver_assigned' ||
                    activeRequest.status === 'arrived' ||
                    activeRequest.status === 'arrived_pickup') && (
                    <div className="pt-2 border-t border-slate-100">
                      {!confirmCancelAssignedTrip ? (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelAssignedTrip(true)}
                          className="w-full min-h-[40px] px-3 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer transition-colors"
                        >
                          إلغاء الطلب
                        </button>
                      ) : (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                          <div className="text-xs font-black text-rose-900 text-center">
                            هل تريد بالتأكيد إلغاء هذا الطلب قبل بدء الرحلة؟
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmCancelAssignedTrip(false);
                                onCancelRequest();
                              }}
                              className="min-h-[38px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer transition-colors"
                            >
                              تأكيد الإلغاء
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelAssignedTrip(false)}
                              className="min-h-[38px] rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-[#0F172A] text-xs font-bold cursor-pointer transition-colors"
                            >
                              تراجع
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {isCompletedOrDelivered && activeRequest.status !== 'returned' && (
                  <div className="bg-white rounded-2xl border-2 border-[#B5F329] p-4 space-y-4">
                    <div className="text-center space-y-1">
                      <CheckCircle2 className="w-10 h-10 text-[#5D8A0A] mx-auto" />
                      <h3 className="text-base font-black text-[#0F172A]">
                        {isDeliveryActive ? 'تم تسليم الطرد بنجاح!' : 'حمداً لله على السلامة!'}
                      </h3>
                      <p className="text-xs text-slate-600">
                        المبلغ النهائي:{' '}
                        <strong className="text-[#0F172A] font-mono-num">
                          {activeRequest.finalFare ?? assignedCaptainInfo.proposedFare} ج.م
                        </strong>
                      </p>
                      <p className="text-[11px] font-bold text-slate-500">
                        قيّم الكابتن ({assignedCaptainInfo.driverName}) من 1 إلى 5 نجوم
                      </p>
                    </div>

                    <div className="flex items-center justify-center gap-2">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRatingStars(star)}
                          className="p-1.5 cursor-pointer"
                          aria-label={`تقييم ${star} نجوم`}
                        >
                          <Star
                            className={`w-7 h-7 ${
                              star <= ratingStars
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>

                    <textarea
                      rows={2}
                      value={ratingComment}
                      onChange={(e) => setRatingComment(e.target.value)}
                      placeholder="أضف ملاحظة أو شكوى اختيارية حول الكابتن أو الرحلة..."
                      className="w-full p-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0F172A]"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSubmitRating(ratingStars, ratingComment);
                          setRatingStars(5);
                          setRatingComment('');
                        }}
                        className="min-h-[44px] rounded-xl bg-[#B5F329] text-[#0F172A] text-sm font-black cursor-pointer"
                      >
                        إرسال التقييم
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRatingStars(5);
                          setRatingComment('');
                          onSkipRating();
                        }}
                        className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        تخطي
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TRIP HISTORY LIST */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-black text-[#0F172A]">
                  سجل طلباتي ({completedTrips.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setRiderTab('trip')}
                  className="text-xs font-black text-[#4D7805] hover:underline cursor-pointer"
                >
                  + طلب مشوار جديد
                </button>
              </div>

              {completedTrips.length === 0 ? (
                <div className="rounded-2xl bg-white border border-slate-200 p-6 text-center space-y-2.5">
                  <ClipboardList className="w-8 h-8 text-slate-400 mx-auto" />
                  <div className="text-sm font-black text-[#0F172A]">
                    لا توجد رحلات مكتملة بعد
                  </div>
                  <p className="text-xs text-slate-500">
                    ستظهر هنا تفاصيل مشاويرك وطرودك في كفر الشيخ بمجرد اكتمالها.
                  </p>
                  {!activeRequest && (
                    <button
                      type="button"
                      onClick={() => setRiderTab('trip')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#B5F329] text-[#0F172A] text-xs font-black cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>اطلب رحلتك الأولى</span>
                    </button>
                  )}
                </div>
              ) : (
                completedTrips.slice(0, 15).map((trip) => (
                  <div
                    key={trip.id}
                    className="rounded-2xl bg-white border border-slate-200 p-3.5 flex items-center justify-between gap-3 shadow-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-11 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                        <VehicleIcon type={trip.vehicleType} className="w-10 h-8" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-black text-[#0F172A] truncate">
                          {trip.pickupLabel} ← {trip.dropoffLabel}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span>كابتن {trip.driverName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{trip.distanceKm} كم</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{trip.dateTime}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <div className="text-sm font-black text-[#0F172A] font-mono-num">
                        {trip.finalFare} ج.م
                      </div>
                      <div className="text-[10px] font-bold text-[#4D7805]">
                        {trip.serviceType === 'delivery' ? 'طرد' : 'مشوار'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          FLOATING 2-TAB BOTTOM NAVIGATION BAR ("الرحلة" · "طلباتي")
         ===================================================================== */}
      <div className="fixed bottom-3 inset-x-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[340px] z-30 pointer-events-none">
        <nav
          aria-label="تنقل الراكب"
          className="pointer-events-auto rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-[0_10px_32px_rgba(15,23,42,0.18)] p-1.5 grid grid-cols-2 gap-1.5"
        >
          <button
            type="button"
            onClick={() => setRiderTab('trip')}
            className={`min-h-[48px] rounded-xl flex items-center justify-center gap-2 text-xs font-black cursor-pointer transition-all ${
              riderTab === 'trip'
                ? 'bg-[#B5F329] text-[#0F172A] shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]'
            }`}
          >
            <Navigation className="w-4 h-4" />
            <span>الرحلة</span>
          </button>

          <button
            type="button"
            onClick={() => setRiderTab('orders')}
            className={`relative min-h-[48px] rounded-xl flex items-center justify-center gap-2 text-xs font-black cursor-pointer transition-all ${
              riderTab === 'orders'
                ? 'bg-[#B5F329] text-[#0F172A] shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>طلباتي</span>
            {(offers.length > 0 || activeRequest) && (
              <span
                className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black font-mono-num flex items-center justify-center ${
                  riderTab === 'orders'
                    ? 'bg-[#0F172A] text-[#B5F329]'
                    : 'bg-[#0F172A] text-[#B5F329]'
                }`}
              >
                {offers.length > 0 ? offers.length : 1}
              </span>
            )}
          </button>
        </nav>
      </div>

      {/* =====================================================================
          DESTINATION, VEHICLE & FARE NEGOTIATION MODAL SHEET
         ===================================================================== */}
      {showDestinationSheet && !activeRequest && (
        <div className="fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSubmitRide}
            className="w-full sm:max-w-lg max-h-[90dvh] rounded-t-[28px] sm:rounded-[28px] bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h2 className="text-base font-black text-[#0F172A]">
                  ما وجهتك وكم التكلفة؟
                </h2>
                <p className="text-[11px] font-medium text-slate-500">
                  اختر نوع المركبة، حدد الوجهة واقترح السعر المناسب في كفر الشيخ
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowDestinationSheet(false);
                  setActiveField(null);
                }}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div ref={searchContainerRef} className="p-4 space-y-3.5 overflow-y-auto flex-1">
              {/* 4-Option Service & Vehicle Bar (سيارة · توك توك · موتوسيكل · توصيل طرد) */}
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'car', label: 'سيارة', service: 'ride' as ServiceType },
                    { id: 'toktok', label: 'توك توك', service: 'ride' as ServiceType },
                    { id: 'motorcycle', label: 'موتوسيكل', service: 'ride' as ServiceType },
                  ] as const
                ).map((item) => {
                  const selected = serviceType === 'ride' && vehicleType === item.id;
                  const price = vehiclePricesPreview?.[item.id];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setServiceType('ride');
                        handleVehicleSelect(item.id);
                      }}
                      className={`rounded-2xl p-2 border flex flex-col items-center justify-between gap-1 cursor-pointer transition-all ${
                        selected
                          ? 'bg-[#B5F329]/20 border-2 border-[#0F172A] shadow-xs'
                          : 'bg-[#F4F6F5] border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <VehicleIcon type={item.id} className="w-16 h-12 sm:w-18 sm:h-14" />
                      <span className="text-[11px] font-black text-[#0F172A] leading-tight">
                        {item.label}
                      </span>
                      {price && (
                        <span className="text-[10px] font-black font-mono-num text-[#4D7805]">
                          {price} ج.م
                        </span>
                      )}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setServiceType('delivery');
                    setParcelError(null);
                    if (vehicleType === 'car') {
                      handleVehicleSelect('motorcycle');
                    }
                  }}
                  className={`rounded-2xl p-2 border flex flex-col items-center justify-between gap-1 cursor-pointer transition-all ${
                    serviceType === 'delivery'
                      ? 'bg-[#0F172A] text-[#B5F329] border-2 border-[#0F172A]'
                      : 'bg-[#F4F6F5] text-[#0F172A] border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                      serviceType === 'delivery'
                        ? 'bg-[#B5F329] text-[#0F172A]'
                        : 'bg-white border border-slate-200 text-[#0F172A]'
                    }`}
                  >
                    <Package className="w-4 h-4" />
                  </div>
                  <span className="text-[11px] font-black leading-tight">توصيل طرد</span>
                  {vehiclePricesPreview && (
                    <span className="text-[10px] font-black font-mono-num">
                      {vehiclePricesPreview.delivery} ج.م
                    </span>
                  )}
                </button>
              </div>

              {/* Delivery Vehicle Sub-selector when Delivery active */}
              {serviceType === 'delivery' && (
                <div className="flex items-center gap-1.5 bg-[#F4F6F5] p-1.5 rounded-xl border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-600 px-1.5 shrink-0">
                    وسيلة التوصيل:
                  </span>
                  {(['motorcycle', 'toktok', 'car'] as VehicleType[]).map((vt) => (
                    <button
                      key={vt}
                      type="button"
                      onClick={() => handleVehicleSelect(vt)}
                      className={`flex-1 h-8 rounded-lg text-[11px] font-black cursor-pointer ${
                        vehicleType === vt
                          ? 'bg-[#B5F329] text-[#0F172A]'
                          : 'bg-white text-slate-700'
                      }`}
                    >
                      {getVehicleOption(vt).shortName}
                    </button>
                  ))}
                </div>
              )}

              {/* Pickup & Dropoff Inputs */}
              <div className="space-y-2 relative">
                {/* Input 1: Pickup */}
                <div className="flex items-center gap-2 bg-[#F4F6F5] rounded-2xl border border-slate-200 focus-within:border-[#0F172A] focus-within:bg-white px-3 min-h-[48px]">
                  <span className="w-3 h-3 rounded-full bg-[#B5F329] border-2 border-[#0F172A] shrink-0" />
                  <input
                    ref={pickupInputRef}
                    id="pickup-search"
                    type="text"
                    value={pickupQuery}
                    onFocus={() => {
                      if (blurTimeoutRef.current) {
                        clearTimeout(blurTimeoutRef.current);
                        blurTimeoutRef.current = null;
                      }
                      setActiveField('pickup');
                      setMapSelectionTarget('pickup');
                    }}
                    onBlur={() => {
                      if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
                      blurTimeoutRef.current = setTimeout(() => {
                        setActiveField((prev) => (prev === 'pickup' ? null : prev));
                      }, 120);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setActiveField(null);
                      }
                    }}
                    onChange={(e) => {
                      gpsRequestSeqRef.current += 1;
                      setPickupQuery(e.target.value);
                      setPickupPlace(null);
                      setPickupCoords(null);
                      setActiveField('pickup');
                      setMapSelectionTarget('pickup');
                      setCustomFare(null);
                      setLocationNotice(null);
                    }}
                    placeholder="من (نقطة الانطلاق)..."
                    className="flex-1 min-w-0 h-11 bg-transparent text-xs sm:text-sm font-bold text-[#0F172A] placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleUseCurrentLocation}
                    title="حدد موقعي (GPS)"
                    className="h-8 px-2 rounded-lg bg-[#B5F329] text-[#0F172A] text-[10px] font-black flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {isLocatingGps ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Crosshair className="w-3 h-3" />
                    )}
                    <span>موقعي</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveField(null);
                      setMapSelectionTarget('pickup');
                      setShowDestinationSheet(false);
                      setMapPickBanner('pickup');
                    }}
                    className="h-8 px-2 rounded-lg bg-white border border-slate-200 text-[#0F172A] text-[10px] font-black flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>الخريطة</span>
                  </button>
                </div>

                {/* Swap Button */}
                <div className="flex items-center justify-end pl-2 -my-1.5 relative z-10">
                  <button
                    type="button"
                    onClick={handleSwapLocations}
                    aria-label="تبديل نقطة الانطلاق والوجهة"
                    className="h-7 px-2.5 rounded-lg bg-white border border-slate-200 hover:border-[#B5F329] shadow-xs text-[11px] font-bold text-[#0F172A] flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowUpDown
                      className="w-3 h-3 transition-transform duration-300"
                      style={{ transform: `rotate(${swapSpinCount * 180}deg)` }}
                    />
                    <span>تبديل</span>
                  </button>
                </div>

                {/* Input 2: Dropoff */}
                <div className="flex items-center gap-2 bg-[#F4F6F5] rounded-2xl border border-slate-200 focus-within:border-[#0F172A] focus-within:bg-white px-3 min-h-[48px]">
                  <MapPin className="w-4 h-4 text-[#0F172A] shrink-0" />
                  <input
                    ref={dropoffInputRef}
                    id="dropoff-search"
                    type="text"
                    value={dropoffQuery}
                    onFocus={() => {
                      if (blurTimeoutRef.current) {
                        clearTimeout(blurTimeoutRef.current);
                        blurTimeoutRef.current = null;
                      }
                      setActiveField('dropoff');
                      setMapSelectionTarget('dropoff');
                    }}
                    onBlur={() => {
                      if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
                      blurTimeoutRef.current = setTimeout(() => {
                        setActiveField((prev) => (prev === 'dropoff' ? null : prev));
                      }, 120);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setActiveField(null);
                      }
                    }}
                    onChange={(e) => {
                      setDropoffQuery(e.target.value);
                      setDropoffPlace(null);
                      setActiveField('dropoff');
                      setMapSelectionTarget('dropoff');
                      setCustomFare(null);
                    }}
                    placeholder="إلى (الوجهة في كفر الشيخ)..."
                    className="flex-1 min-w-0 h-11 bg-transparent text-xs sm:text-sm font-bold text-[#0F172A] placeholder:text-slate-400 focus:outline-none"
                  />
                  {dropoffQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setDropoffQuery('');
                        setDropoffPlace(null);
                        setActiveField('dropoff');
                        setCustomFare(null);
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveField(null);
                      setMapSelectionTarget('dropoff');
                      setShowDestinationSheet(false);
                      setMapPickBanner('dropoff');
                    }}
                    className="h-8 px-2 rounded-lg bg-white border border-slate-200 text-[#0F172A] text-[10px] font-black flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>الخريطة</span>
                  </button>
                </div>

                {locationNotice && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-bold text-amber-900">
                    {locationNotice}
                  </div>
                )}

                {/* Collapsible Google Maps Link / Coordinates Input */}
                <div className="pt-0.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMapsLinkTarget(activeField || mapSelectionTarget || 'pickup');
                        setMapsLinkError(null);
                        setShowGpsMapsInput((v) => !v);
                      }}
                      className="text-[11px] font-black text-[#4D7805] hover:text-[#0F172A] flex items-center gap-1 cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>
                        {showGpsMapsInput
                          ? 'إخفاء لصق رابط Google Maps'
                          : 'أو الصق رابط Google Maps / إحداثيات (lat,lng)'}
                      </span>
                    </button>
                  </div>

                  {showGpsMapsInput && (
                    <div className="rounded-2xl bg-[#F4F6F5] border border-slate-200 p-2.5 space-y-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-black text-slate-600 shrink-0">
                          تحديد:
                        </span>
                        <button
                          type="button"
                          onClick={() => setMapsLinkTarget('pickup')}
                          className={`h-7 px-2.5 rounded-lg text-[10px] font-black cursor-pointer transition-colors ${
                            mapsLinkTarget === 'pickup'
                              ? 'bg-[#B5F329] text-[#0F172A] border border-[#0F172A]/20'
                              : 'bg-white text-slate-600 border border-slate-200'
                          }`}
                        >
                          نقطة الانطلاق (من)
                        </button>
                        <button
                          type="button"
                          onClick={() => setMapsLinkTarget('dropoff')}
                          className={`h-7 px-2.5 rounded-lg text-[10px] font-black cursor-pointer transition-colors ${
                            mapsLinkTarget === 'dropoff'
                              ? 'bg-[#0F172A] text-[#B5F329]'
                              : 'bg-white text-slate-600 border border-slate-200'
                          }`}
                        >
                          الوجهة (إلى)
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          dir="ltr"
                          value={mapsLinkInput}
                          onChange={(e) => {
                            setMapsLinkInput(e.target.value);
                            setMapsLinkError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleApplyGoogleMapsLink();
                            }
                          }}
                          placeholder="https://maps.google.com/?q=31.1107,30.9388"
                          className="flex-1 min-w-0 h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-mono-num text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F172A]"
                        />
                        <button
                          type="button"
                          onClick={handleApplyGoogleMapsLink}
                          disabled={isResolvingMapsLink}
                          className="h-9 px-3 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-[#B5F329] text-[11px] font-black flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          {isResolvingMapsLink ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <span>تطبيق</span>
                          )}
                        </button>
                      </div>

                      {mapsLinkError && (
                        <p className="text-[11px] font-bold text-rose-600 leading-snug">
                          {mapsLinkError}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Autocomplete Suggestions (Hidden by default until user types >= 1 char or focuses a populated field) */}
              {showSuggestionsDropdown && activeField && (
                <div
                  onMouseDown={(e) => e.preventDefault()}
                  className="rounded-2xl border border-slate-200 bg-white shadow-lg overflow-hidden divide-y divide-slate-100 max-h-52 overflow-y-auto"
                >
                  {activeSuggestions.length > 0 ? (
                    <>
                      <div className="px-3 py-1.5 bg-slate-50 flex items-center justify-between text-[11px] font-bold text-slate-600">
                        <span className="flex items-center gap-1">
                          <Search className="w-3 h-3" />
                          <span>نتائج البحث لـ «{trimmedActiveQuery}»</span>
                        </span>
                        {isSearchingPhoton && <Loader2 className="w-3 h-3 animate-spin" />}
                      </div>

                      {trimmedActiveQuery.length >= 2 && (
                        <button
                          type="button"
                          onClick={handleConfirmCustomTypedText}
                          className="w-full px-3 py-2.5 bg-[#B5F329]/20 hover:bg-[#B5F329]/35 text-right flex items-center gap-2.5 cursor-pointer"
                        >
                          <span className="w-7 h-7 rounded-lg bg-[#0F172A] text-[#B5F329] flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-4 h-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-black text-[#0F172A] truncate">
                              اعتماد العنوان: «{trimmedActiveQuery}»
                            </div>
                          </div>
                        </button>
                      )}

                      {activeSuggestions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectSuggestion(item)}
                          className="w-full px-3 py-2.5 text-right hover:bg-[#B5F329]/15 flex items-center gap-2.5 cursor-pointer"
                        >
                          <span className="w-7 h-7 rounded-lg bg-slate-100 text-[#0F172A] flex items-center justify-center shrink-0">
                            <MapPin className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold text-[#0F172A] truncate">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {item.subtitle}
                            </div>
                          </div>
                        </button>
                      ))}
                    </>
                  ) : isSearchingPhoton ? (
                    <div className="px-3 py-2.5 flex items-center gap-2 text-[11px] font-bold text-slate-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F172A] shrink-0" />
                      <span>جاري البحث عن أماكن مطابقة...</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const target = activeField;
                        setActiveField(null);
                        setMapSelectionTarget(target);
                        setShowDestinationSheet(false);
                        setMapPickBanner(target);
                      }}
                      className="w-full px-3 py-2.5 text-right hover:bg-slate-50 flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600 cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#4D7805] shrink-0" />
                        <span>لا توجد نتائج مطابقة، يمكنك الاختيار من الخريطة</span>
                      </span>
                      <span className="text-[10px] font-black text-[#0F172A] underline shrink-0">
                        فتح الخريطة
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Negotiable Fare Box */}
              {bothLocationsSelected && routeEstimate && recommendedFare !== null && (
                <div className="bg-[#F4F6F5] rounded-2xl border border-[#E2E8E4] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80 text-xs">
                    <div className="flex items-center gap-2 font-bold text-slate-700 font-mono-num">
                      <span className="flex items-center gap-1 text-[#0F172A]">
                        <Route className="w-3.5 h-3.5 text-[#5D8A0A]" />
                        {routeEstimate.distanceKm} كم
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        {routeEstimate.estimatedMinutes} دقيقة
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setCustomFare(recommendedFare);
                        setFareError(null);
                      }}
                      className="text-xs font-extrabold text-[#4D7805] hover:underline cursor-pointer"
                    >
                      السعر المقترح: {recommendedFare} ج.م
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => adjustFare(-5)}
                      aria-label="تخفيض 5 ج.م"
                      className="min-w-[54px] h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 active:scale-95 flex items-center justify-center gap-0.5 font-black text-[#0F172A] cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                      <span className="text-sm font-mono-num">5</span>
                    </button>

                    <div className="relative flex-1">
                      <input
                        id="indrive-fare-input"
                        type="number"
                        min={10}
                        step={5}
                        value={effectiveFare}
                        onChange={(e) => {
                          const val = parseInt(e.target.value || '0', 10);
                          setCustomFare(Number.isNaN(val) ? 0 : Math.max(0, val));
                          setFareError(null);
                        }}
                        className="w-full h-11 text-center text-xl font-black font-mono-num text-[#0F172A] bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#0F172A]"
                      />
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-slate-500 pointer-events-none">
                        ج.م
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => adjustFare(5)}
                      aria-label="زيادة 5 ج.م"
                      className="min-w-[54px] h-11 rounded-xl border border-[#7DB514] bg-[#B5F329] hover:bg-[#a6e61a] active:scale-95 flex items-center justify-center gap-0.5 font-black text-[#0F172A] cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span className="text-sm font-mono-num">5</span>
                    </button>
                  </div>

                  {fareError && (
                    <p className="text-xs font-bold text-rose-600 text-center">{fareError}</p>
                  )}

                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="ملاحظة أو علامة مميزة للكابتن (اختياري)..."
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F172A]"
                  />
                </div>
              )}

              {/* Optional Parcel Details */}
              {serviceType === 'delivery' && (
                <div className="bg-[#F4F6F5] rounded-2xl border border-[#E2E8E4] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-extrabold text-[#0F172A]">
                    <span className="flex items-center gap-1.5">
                      <Package className="w-4 h-4" />
                      <span>بيانات الطرد والمستلم</span>
                    </span>
                    <span className="text-[11px] font-bold text-slate-500">تأكيد تسليم OTP</span>
                  </div>
                  <input
                    type="text"
                    value={parcelSummary}
                    onChange={(e) => {
                      setParcelSummary(e.target.value);
                      setParcelError(null);
                    }}
                    placeholder="وصف الطرد (مستندات، طلب متجر، علبة...)"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={recipientName}
                      onChange={(e) => {
                        setRecipientName(e.target.value);
                        setParcelError(null);
                      }}
                      placeholder="اسم المستلم"
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                    />
                    <input
                      type="tel"
                      value={recipientPhone}
                      onChange={(e) => setRecipientPhone(e.target.value)}
                      placeholder="موبايل المستلم"
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono-num text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setFeePayer('sender')}
                      className={`h-9 rounded-xl font-bold border cursor-pointer ${
                        feePayer === 'sender'
                          ? 'bg-[#0F172A] text-white border-[#0F172A]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      الأجرة على المرسل
                    </button>
                    <button
                      type="button"
                      onClick={() => setFeePayer('recipient')}
                      className={`h-9 rounded-xl font-bold border cursor-pointer ${
                        feePayer === 'recipient'
                          ? 'bg-[#0F172A] text-white border-[#0F172A]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      الأجرة على المستلم
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <label className="flex items-center gap-2 text-xs font-bold text-[#0F172A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={codEnabled}
                        onChange={(e) => setCodEnabled(e.target.checked)}
                        className="w-4 h-4 accent-[#0F172A]"
                      />
                      <Banknote className="w-4 h-4 text-slate-700" />
                      <span>تحصيل مبلغ (COD)</span>
                    </label>
                    {codEnabled && (
                      <input
                        type="number"
                        min={1}
                        value={codAmount}
                        onChange={(e) =>
                          setCodAmount(Math.max(0, Number(e.target.value) || 0))
                        }
                        className="w-28 h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-black font-mono-num text-[#0F172A]"
                      />
                    )}
                  </div>
                  {parcelError && (
                    <p className="text-xs font-bold text-rose-600">{parcelError}</p>
                  )}
                </div>
              )}

              {/* Trip Preferences & Payment Options */}
              <div className="bg-[#F4F6F5] rounded-2xl border border-[#E2E8E4] p-3 space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'ac', label: 'تكييف', Icon: Snowflake },
                      { id: 'luggage', label: 'معايا شنط', Icon: Briefcase },
                      { id: 'large_parcel', label: 'طرد كبير', Icon: Package },
                      { id: 'round_trip', label: 'رايح جاي', Icon: Repeat },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const active = tripPreferences.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() =>
                          setTripPreferences((prev) =>
                            prev.includes(id)
                              ? prev.filter((item) => item !== id)
                              : [...prev, id]
                          )
                        }
                        className={`min-h-[32px] px-2.5 py-1 rounded-xl border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#B5F329] text-[#0F172A] border-[#7DB514] font-black'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                      paymentMethod === 'cash'
                        ? 'bg-[#B5F329] text-[#0F172A] border-[#7DB514]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <Banknote className="w-4 h-4" />
                    <span>كاش</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('instapay_vodafone')}
                    className={`min-h-[36px] px-2.5 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                      paymentMethod === 'instapay_vodafone'
                        ? 'bg-[#B5F329] text-[#0F172A] border-[#7DB514]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <Wallet className="w-4 h-4" />
                    <span>إنستاباي / فودافون كاش</span>
                  </button>
                </div>

                {paymentMethod === 'cash' && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCashChangePreference('exact_change')}
                      className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        cashChangePreference === 'exact_change'
                          ? 'bg-[#B5F329] text-[#0F172A] border-[#7DB514] font-black'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      معايا فكة
                    </button>
                    <button
                      type="button"
                      onClick={() => setCashChangePreference('needs_change')}
                      className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        cashChangePreference === 'needs_change'
                          ? 'bg-[#B5F329] text-[#0F172A] border-[#7DB514] font-black'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      محتاج فكة (100 / 200 ج.م)
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer CTA */}
            <div className="p-4 border-t border-slate-100 bg-white shrink-0 space-y-2">
              {fareError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{fareError}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={isSubmittingRide}
                className={`w-full h-13 rounded-2xl font-black text-sm sm:text-base transition-all flex items-center justify-center gap-2 ${
                  isSubmittingRide
                    ? 'bg-slate-200 text-slate-500 cursor-wait'
                    : bothLocationsSelected
                    ? 'bg-[#B5F329] hover:bg-[#a6e61a] text-[#0F172A] shadow-lg shadow-[#B5F329]/30 cursor-pointer'
                    : 'bg-[#0F172A] hover:bg-slate-800 text-[#B5F329] cursor-pointer'
                }`}
              >
                {isSubmittingRide && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {isSubmittingRide
                    ? 'جاري إرسال وحفظ الطلب...'
                    : bothLocationsSelected
                    ? serviceType === 'delivery'
                      ? `إرسال طلب التوصيل (${Math.round(effectiveFare)} ج.م)`
                      : `اطلب ${getVehicleOption(vehicleType).shortName} الآن (${Math.round(
                          effectiveFare
                        )} ج.م)`
                    : 'حدد وجهتك لبدء الطلب'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          HAMBURGER SIDE DRAWER (PROFILE, WALLET, PRIVACY, SUPPORT, SIGN OUT)
         ===================================================================== */}
      {showSideMenu && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex justify-start">
          <div className="w-[86%] max-w-xs h-full bg-white shadow-2xl flex flex-col justify-between overflow-y-auto">
            <div className="p-4 space-y-4">
              {/* Drawer Top Brand + Close */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <BrandLogo logoUrl={brandLogoUrl} size="sm" theme="light" />
                <button
                  type="button"
                  onClick={() => setShowSideMenu(false)}
                  aria-label="إغلاق القائمة"
                  className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Rider Profile Card */}
              <div className="rounded-2xl bg-[#0F172A] text-white p-4 space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0">
                    <User className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black truncate">
                      {passengerProfile?.name || 'راكب TAWSELA'}
                    </div>
                    <div className="text-xs font-mono-num text-slate-300 truncate" dir="ltr">
                      {passengerProfile?.phone || 'حساب راكب كفر الشيخ'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-800 text-slate-300">
                  <span>إدارة أحمد عبدالحميد</span>
                  <span className="font-bold text-[#B5F329]">كفر الشيخ</span>
                </div>
              </div>

              {/* Wallet & Payment Preference Card */}
              <div className="rounded-2xl bg-[#F4F6F5] border border-[#E2E8E4] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-[#0F172A] flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-[#4D7805]" />
                    <span>المحفظة والمدفوعات</span>
                  </span>
                  <span className="text-xs font-black font-mono-num text-[#0F172A]">
                    {completedTrips.length} رحلة
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 flex items-center justify-between">
                  <span>إجمالي المشاوير المسجلة</span>
                  <span className="font-mono-num font-black text-[#0F172A]">
                    {totalCompletedSpend} ج.م
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`h-8 rounded-lg text-[11px] font-black cursor-pointer ${
                      paymentMethod === 'cash'
                        ? 'bg-[#B5F329] text-[#0F172A]'
                        : 'bg-white text-slate-600 border border-slate-200'
                    }`}
                  >
                    كاش
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('instapay_vodafone')}
                    className={`h-8 rounded-lg text-[11px] font-black cursor-pointer ${
                      paymentMethod === 'instapay_vodafone'
                        ? 'bg-[#B5F329] text-[#0F172A]'
                        : 'bg-white text-slate-600 border border-slate-200'
                    }`}
                  >
                    إنستاباي / كاش محفظة
                  </button>
                </div>
              </div>

              {/* Drawer Actions List */}
              <div className="space-y-1.5">
                <PWAInstallButton variant="drawer" />
                <button
                  type="button"
                  onClick={() => {
                    if (activeRequest && onTogglePhonePrivacy) {
                      onTogglePhonePrivacy(activeRequest.id);
                    } else {
                      const next = !hidePhoneNumber;
                      setHidePhoneNumber(next);
                      onUpdateDefaultPhonePrivacy?.(next);
                    }
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-between text-xs font-bold text-[#0F172A] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {(activeRequest ? activeRequest.hidePhoneNumber ?? true : hidePhoneNumber) ? (
                      <EyeOff className="w-4 h-4 text-[#4D7805]" />
                    ) : (
                      <Eye className="w-4 h-4 text-slate-600" />
                    )}
                    <span>إخفاء رقم الهاتف عن الكابتن</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-[#B5F329] text-[#0F172A] text-[10px] font-black">
                    {(activeRequest ? activeRequest.hidePhoneNumber ?? true : hidePhoneNumber)
                      ? 'مفعل'
                      : 'معطل'}
                  </span>
                </button>

                {onOpenNotifications && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSideMenu(false);
                      onOpenNotifications();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-between text-xs font-bold text-[#0F172A] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Bell className="w-4 h-4" />
                      <span>الإشعارات الفورية</span>
                    </span>
                    {unreadNotificationsCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#B5F329] text-[#0F172A] text-[10px] font-black font-mono-num">
                        {unreadNotificationsCount}
                      </span>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowSideMenu(false);
                    setShowSupportChat(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-between text-xs font-bold text-[#0F172A] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Headphones className="w-4 h-4" />
                    <span>تواصل مع الإدارة والدعم</span>
                  </span>
                  {unreadSupportCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#B5F329] text-[#0F172A] text-[10px] font-black font-mono-num">
                      {unreadSupportCount}
                    </span>
                  )}
                </button>

                <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-600">
                  <span>حالة المزامنة</span>
                  <span className="text-[#0F172A] font-black">{connectionBadge.label}</span>
                </div>
              </div>
            </div>

            {/* Sign Out Button */}
            {onSignOut && (
              <div className="p-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowSideMenu(false);
                    onSignOut();
                  }}
                  className="w-full h-11 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تسجيل الخروج</span>
                </button>
              </div>
            )}
          </div>
          <div className="flex-1" onClick={() => setShowSideMenu(false)} />
        </div>
      )}

      {/* SOS Safety Modal */}
      {showSOSModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-600 font-black">
                <ShieldAlert className="w-5 h-5" />
                <span>مركز الأمان والطوارئ SOS</span>
              </div>
              <button
                type="button"
                onClick={() => setShowSOSModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              بيانات رحلتك في كفر الشيخ موثقة. في حالة الطوارئ تواصل مباشرة مع الجهات المختصة:
            </p>
            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between font-bold text-rose-900">
                <span>شرطة النجدة</span>
                <span className="font-mono-num text-base">122</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between font-bold text-slate-900">
                <span>الإسعاف</span>
                <span className="font-mono-num text-base">123</span>
              </div>
            </div>
            {activeRequest && (
              <button
                type="button"
                disabled={sosSent}
                onClick={() => {
                  onTriggerSOS(activeRequest);
                  setSosSent(true);
                }}
                className={`w-full h-11 rounded-xl text-sm font-black transition-colors ${
                  sosSent
                    ? 'bg-emerald-600 text-white cursor-default'
                    : 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer'
                }`}
              >
                {sosSent
                  ? 'تم إرسال بلاغ الطوارئ العاجل P0 للإدارة ✓'
                  : 'إرسال استغاثة فورية لغرفة العمليات (P0 SOS)'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSOSModal(false)}
              className="w-full h-10 rounded-xl bg-[#0F172A] text-white text-xs font-bold cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}

      {/* Rider Complaint Modal */}
      {showComplaintModal && activeRequest && assignedCaptainInfo && onSubmitComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-700 font-black text-sm">
                <AlertTriangle className="w-5 h-5" />
                <span>تقديم شكوى عن الرحلة #{activeRequest.id}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowComplaintModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              الكابتن:{' '}
              <strong className="text-[#0F172A]">{assignedCaptainInfo.driverName}</strong>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#0F172A] block">سبب الشكوى</label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    'تأخر أو عدم التزام',
                    'طلب فلوس زيادة عن المتفق',
                    'سلوك غير لائق',
                    'إلغاء بدون سبب',
                    'مشكلة في الطرد',
                  ] as RiderComplaintCategory[]
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setComplaintCategory(cat)}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors ${
                      complaintCategory === cat
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[#0F172A] block">تفاصيل إضافية</label>
              <textarea
                rows={3}
                value={complaintDetails}
                onChange={(e) => setComplaintDetails(e.target.value)}
                placeholder="اكتب ما حدث ليتم مراجعته فوراً من إدارة TAWSELA..."
                className="w-full p-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0F172A]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onSubmitComplaint({
                    orderId: activeRequest.id,
                    captainId:
                      activeRequest.assignedDriverId || assignedCaptainInfo.driverId,
                    captainName: assignedCaptainInfo.driverName,
                    category: complaintCategory,
                    details: complaintDetails,
                  });
                  setComplaintSentOrderId(activeRequest.id);
                  setComplaintDetails('');
                  setShowComplaintModal(false);
                }}
                className="h-10 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                إرسال الشكوى للإدارة
              </button>
              <button
                type="button"
                onClick={() => setShowComplaintModal(false)}
                className="h-10 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {isActiveTrip && activeRequest && assignedCaptainInfo && (
        <TripChatDrawer
          isOpen={showChat}
          onClose={() => setShowChat(false)}
          orderId={activeRequest.id}
          viewerRole="rider"
          counterpartName={assignedCaptainInfo.driverName}
          hidePhoneNumber={activeRequest.hidePhoneNumber ?? true}
          orderMessages={orderMessages}
          legacyChatMessages={activeRequest.chatMessages}
          onSendMessage={(text, quickTag) =>
            onSendChat(text, 'passenger', quickTag)
          }
          onMarkRead={handleMarkActiveTripChatRead}
        />
      )}

      {onSendSupportMessage && (
        <SupportChatModal
          isOpen={showSupportChat}
          onClose={() => setShowSupportChat(false)}
          userRole="rider"
          userId={riderSupportUserId}
          userName={riderSupportUserName}
          userPhone={riderSupportUserPhone}
          activeOrderId={activeRequest?.id}
          threads={riderSupportThreads}
          messagesByThreadId={supportMessagesByThreadId}
          onSendMessage={onSendSupportMessage}
          onMarkThreadRead={handleMarkSupportRead}
          onUpdateThreadTopic={onUpdateSupportThreadTopic}
        />
      )}
    </div>
  );
};
