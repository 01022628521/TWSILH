import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Banknote,
  CheckCircle2,
  Clock,
  Crosshair,
  KeyRound,
  Loader2,
  MapPin,
  MessageSquare,
  Minus,
  Package,
  Phone,
  Plus,
  Route,
  Search,
  Send,
  ShieldAlert,
  Star,
  X,
} from 'lucide-react';
import { getCenterById, getVehicleOption } from '../data/kfsLocations';
import {
  KfsPlaceSuggestion,
  calculateKfsPlacesDistance,
  calculateTieredInDriveFare,
  isWithinKafrElSheikh,
  resolveCustomTypedLocation,
  reverseGeocodeKfs,
  searchLocalKfsPlaces,
} from '../data/kfsPlaces';
import { KfsZoneNode, zoneNodeToPlaceSuggestion } from '../data/kfsVectorZones';
import {
  Driver,
  DriverOffer,
  FeePayer,
  PassengerProfile,
  PlatformSettings,
  RideRequest,
  ServiceType,
  TripScope,
  TripStatus,
  VehicleType,
} from '../types';
import { KafrElSheikhVectorMap } from './KafrElSheikhVectorMap';
import { VehicleIcon } from './VehicleIcon';

interface PassengerModeProps {
  activeRequest: RideRequest | null;
  offers: DriverOffer[];
  drivers: Driver[];
  settings: PlatformSettings;
  passengerProfile?: PassengerProfile;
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
  }) => void;
  onUpdateOfferedFare: (newFare: number) => void;
  onCancelRequest: () => void;
  onAcceptOffer: (offer: DriverOffer) => void;
  onDeclineOffer: (offerId: string) => void;
  onAdvanceTripStatus: (nextStatus: TripStatus) => void;
  onSendChat: (text: string, sender: 'passenger' | 'driver') => void;
  onSubmitRating: (stars: number, comment: string) => void;
  onSkipRating: () => void;
  onSwitchToDriver: () => void;
  onTriggerSOS: (request: RideRequest) => void;
}

const VEHICLE_SELECTOR_CARDS: {
  id: VehicleType;
  label: string;
  tagline: string;
  startingHint: string;
}[] = [
  {
    id: 'motorcycle',
    label: 'موتوسيكل',
    tagline: 'أسرع وأوفر',
    startingHint: 'من 10 ج.م',
  },
  {
    id: 'toktok',
    label: 'توكتوك',
    tagline: 'للمشاوير الداخلية السريعة',
    startingHint: 'من 15 ج.م',
  },
  {
    id: 'car',
    label: 'سيارة',
    tagline: 'مريحة للمسافات والطلبات',
    startingHint: 'من 25 ج.م',
  },
];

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
  offers,
  drivers,
  passengerProfile,
  onCreateRequest,
  onUpdateOfferedFare,
  onCancelRequest,
  onAcceptOffer,
  onDeclineOffer,
  onAdvanceTripStatus,
  onSendChat,
  onSubmitRating,
  onSkipRating,
  onSwitchToDriver,
  onTriggerSOS,
}) => {
  // Core 1-screen Booking State
  const [serviceType, setServiceType] = useState<ServiceType>('ride');
  const [vehicleType, setVehicleType] = useState<VehicleType>('motorcycle');

  const [pickupPlace, setPickupPlace] = useState<KfsPlaceSuggestion | null>(null);
  const [dropoffPlace, setDropoffPlace] = useState<KfsPlaceSuggestion | null>(null);
  const [pickupQuery, setPickupQuery] = useState<string>('');
  const [dropoffQuery, setDropoffQuery] = useState<string>('');
  const [activeField, setActiveField] = useState<'pickup' | 'dropoff' | null>(null);

  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [mapSelectionTarget, setMapSelectionTarget] = useState<'pickup' | 'dropoff'>('pickup');
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  const [customFare, setCustomFare] = useState<number | null>(null);
  const [fareError, setFareError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>('');

  // Optional Parcel / Delivery Fields (when switched to طرد)
  const [parcelSummary, setParcelSummary] = useState<string>('');
  const [recipientName, setRecipientName] = useState<string>('');
  const [recipientPhone, setRecipientPhone] = useState<string>('');
  const [codEnabled, setCodEnabled] = useState<boolean>(false);
  const [codAmount, setCodAmount] = useState<number>(250);
  const [feePayer, setFeePayer] = useState<FeePayer>('sender');
  const [parcelError, setParcelError] = useState<string | null>(null);

  // Active Trip Controls
  const [completingTripId, setCompletingTripId] = useState<string | null>(null);
  const [showChat, setShowChat] = useState(false);
  const [chatText, setChatText] = useState('');
  const [showSOSModal, setShowSOSModal] = useState(false);
  const [sosSent, setSosSent] = useState(false);
  const [showCallToast, setShowCallToast] = useState(false);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const pickupInputRef = useRef<HTMLInputElement | null>(null);
  const dropoffInputRef = useRef<HTMLInputElement | null>(null);

  // Close autocomplete dropdown on outside tap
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

  // Instant 100% Offline Fuzzy Search across built-in Kafr El Sheikh dataset
  const activeQuery =
    activeField === 'pickup'
      ? pickupQuery
      : activeField === 'dropoff'
      ? dropoffQuery
      : '';

  const activeSuggestions = useMemo(() => {
    if (!activeField) return [];
    return searchLocalKfsPlaces(activeQuery, 9);
  }, [activeField, activeQuery]);

  // Effective locations: explicit selection OR seamless resolution of ANY free-text typed address
  const effectivePickupPlace = useMemo<KfsPlaceSuggestion | null>(() => {
    if (pickupPlace) return pickupPlace;
    if (pickupQuery.trim().length < 2) return null;
    return resolveCustomTypedLocation(pickupQuery, {
      anchor: dropoffPlace,
    });
  }, [pickupPlace, pickupQuery, dropoffPlace]);

  const effectiveDropoffPlace = useMemo<KfsPlaceSuggestion | null>(() => {
    if (dropoffPlace) return dropoffPlace;
    if (dropoffQuery.trim().length < 2) return null;
    return resolveCustomTypedLocation(dropoffQuery, {
      anchor: effectivePickupPlace,
    });
  }, [dropoffPlace, dropoffQuery, effectivePickupPlace]);

  const routeEstimate = useMemo(() => {
    if (!effectivePickupPlace || !effectiveDropoffPlace) return null;
    return calculateKfsPlacesDistance(effectivePickupPlace, effectiveDropoffPlace);
  }, [effectivePickupPlace, effectiveDropoffPlace]);

  const recommendedFare = useMemo(() => {
    if (!routeEstimate) return null;
    return calculateTieredInDriveFare(routeEstimate.distanceKm, vehicleType);
  }, [routeEstimate, vehicleType]);

  const vehiclePricesPreview = useMemo(() => {
    if (!routeEstimate) return null;
    return {
      motorcycle: calculateTieredInDriveFare(routeEstimate.distanceKm, 'motorcycle'),
      toktok: calculateTieredInDriveFare(routeEstimate.distanceKm, 'toktok'),
      car: calculateTieredInDriveFare(routeEstimate.distanceKm, 'car'),
    };
  }, [routeEstimate]);

  const effectiveFare =
    customFare !== null
      ? customFare
      : recommendedFare ?? (vehicleType === 'motorcycle' ? 10 : vehicleType === 'toktok' ? 15 : 25);

  const bothLocationsSelected = Boolean(
    effectivePickupPlace && effectiveDropoffPlace && routeEstimate
  );

  const handleSelectSuggestion = (place: KfsPlaceSuggestion) => {
    if (activeField === 'pickup') {
      setPickupPlace(place);
      setPickupQuery(place.name);
      if (!effectiveDropoffPlace) {
        setActiveField('dropoff');
        setTimeout(() => dropoffInputRef.current?.focus(), 20);
      } else {
        setActiveField(null);
      }
    } else if (activeField === 'dropoff') {
      setDropoffPlace(place);
      setDropoffQuery(place.name);
      setActiveField(null);
    }
    setCustomFare(null);
    setLocationNotice(null);
    setFareError(null);
  };

  const handleConfirmCustomTypedText = () => {
    if (activeField === 'pickup') {
      const resolved = resolveCustomTypedLocation(pickupQuery, {
        anchor: dropoffPlace,
      });
      if (!resolved) return;
      setPickupPlace(resolved);
      setPickupQuery(resolved.name);
      if (!effectiveDropoffPlace) {
        setActiveField('dropoff');
        setMapSelectionTarget('dropoff');
        setTimeout(() => dropoffInputRef.current?.focus(), 20);
      } else {
        setActiveField(null);
      }
    } else if (activeField === 'dropoff') {
      const resolved = resolveCustomTypedLocation(dropoffQuery, {
        anchor: effectivePickupPlace,
      });
      if (!resolved) return;
      setDropoffPlace(resolved);
      setDropoffQuery(resolved.name);
      setActiveField(null);
    }
    setCustomFare(null);
    setLocationNotice(null);
    setFareError(null);
  };

  const handleUseCurrentLocation = () => {
    setLocationNotice(null);
    setIsLocatingGps(true);

    const handleGpsUnavailable = (customMessage?: string) => {
      setIsLocatingGps(false);
      setMapSelectionTarget('pickup');
      setActiveField('pickup');
      setLocationNotice(
        customMessage ||
          'تعذر تحديد GPS تلقائياً — اختر مركزك وقريتك من خريطة كفر الشيخ أو اكتب منطقتك يدوياً (مثل: الحامول - حامول العرب)'
      );
      setTimeout(() => pickupInputRef.current?.focus(), 30);
    };

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      handleGpsUnavailable();
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        if (!isWithinKafrElSheikh(latitude, longitude)) {
          handleGpsUnavailable(
            'موقعك الحالي خارج نطاق كفر الشيخ — اختر مركزك وقريتك من خريطة كفر الشيخ أو اكتب منطقتك يدوياً'
          );
          return;
        }
        const resolved = await reverseGeocodeKfs(latitude, longitude, 'gps');
        setPickupPlace(resolved);
        setPickupQuery(resolved.name);
        setCustomFare(null);
        setIsLocatingGps(false);
        setLocationNotice(null);
        if (!effectiveDropoffPlace) {
          setMapSelectionTarget('dropoff');
          setActiveField('dropoff');
          setTimeout(() => dropoffInputRef.current?.focus(), 20);
        }
      },
      () => {
        handleGpsUnavailable();
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleVectorZoneSelect = (
    node: KfsZoneNode,
    target: 'pickup' | 'dropoff' | 'captain'
  ) => {
    if (target === 'captain') return;
    const place = zoneNodeToPlaceSuggestion(node);
    if (target === 'pickup') {
      setPickupPlace(place);
      setPickupQuery(place.name);
      if (!effectiveDropoffPlace) {
        setMapSelectionTarget('dropoff');
      }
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
    const prevPickup = pickupPlace;
    const prevPickupQuery = pickupQuery;
    setPickupPlace(dropoffPlace);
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

  const handleSubmitRide = (e: React.FormEvent) => {
    e.preventDefault();
    const finalPickup = effectivePickupPlace;
    const finalDropoff = effectiveDropoffPlace;

    if (!finalPickup || !finalDropoff || !routeEstimate || recommendedFare === null) {
      setLocationNotice('اكتب أو اختر نقطتي الانطلاق (من) والوجهة (إلى) أولاً.');
      if (!finalPickup) {
        setActiveField('pickup');
        pickupInputRef.current?.focus();
      } else {
        setActiveField('dropoff');
        dropoffInputRef.current?.focus();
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

    onCreateRequest({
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
      notes: notes.trim() || 'الدفع كاش',
      distanceKm: routeEstimate.distanceKm,
      estimatedMinutes: routeEstimate.estimatedMinutes,
      fairPrice: recommendedFare,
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
  };

  const handleSendChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText.trim(), 'passenger');
    setChatText('');
  };

  const isBidding = Boolean(activeRequest && activeRequest.status === 'bidding');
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

  const currentStepIdx = activeRequest
    ? activeTimelineSteps.findIndex((s) => s.status === activeRequest.status)
    : -1;

  // Map points fallback during active bidding/trip or live custom typing
  const mapPickup = useMemo<KfsPlaceSuggestion | null>(() => {
    if (effectivePickupPlace) return effectivePickupPlace;
    if (!activeRequest) return null;
    const c = getCenterById(activeRequest.pickupCenterId);
    return {
      id: 'active_p',
      name: activeRequest.pickupDistrict,
      subtitle: c.name,
      centerId: c.id,
      centerName: c.name,
      category: 'landmark',
      lat: c.lat,
      lng: c.lng,
      keywords: [],
      source: 'local',
    };
  }, [effectivePickupPlace, activeRequest]);

  const mapDropoff = useMemo<KfsPlaceSuggestion | null>(() => {
    if (effectiveDropoffPlace) return effectiveDropoffPlace;
    if (!activeRequest) return null;
    const c = getCenterById(activeRequest.dropoffCenterId);
    return {
      id: 'active_d',
      name: activeRequest.dropoffDistrict,
      subtitle: c.name,
      centerId: c.id,
      centerName: c.name,
      category: 'landmark',
      lat: c.lat,
      lng: c.lng,
      keywords: [],
      source: 'local',
    };
  }, [effectiveDropoffPlace, activeRequest]);

  const onlineDrivers = useMemo(
    () => drivers.filter((d) => d.status === 'active' && d.isOnline),
    [drivers]
  );

  return (
    <div className="max-w-7xl mx-auto px-0 lg:px-6 py-0 lg:py-5">
      <div className="flex flex-col lg:grid lg:grid-cols-12 lg:gap-6 items-stretch">
        {/* Mobile Interactive Kafr El Sheikh Vector Map */}
        <div className="lg:hidden relative">
          <KafrElSheikhVectorMap
            mode="rider"
            pickup={mapPickup}
            dropoff={mapDropoff}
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
            compactMobile
            selectionTarget={mapSelectionTarget}
            onChangeSelectionTarget={setMapSelectionTarget}
            onSelectZoneNode={handleVectorZoneSelect}
            onQuickGps={handleUseCurrentLocation}
            isLocatingGps={isLocatingGps}
          />
        </div>

        {/* Bottom Sheet (Mobile) / Primary Booking Column (Desktop) */}
        <section
          aria-label="حجز مشوار وعروض الكباتن"
          className="relative z-10 -mt-6 lg:mt-0 lg:col-span-5 bg-white rounded-t-[28px] lg:rounded-[28px] border-t lg:border border-slate-200 shadow-[0_-10px_35px_rgba(15,23,42,0.12)] lg:shadow-xl flex flex-col overflow-hidden"
        >
          {/* Grab Handle (Mobile) */}
          <div className="lg:hidden pt-3 pb-1 flex justify-center shrink-0">
            <div className="w-11 h-1.5 rounded-full bg-slate-300" />
          </div>

          {/* Crisp Sheet Header */}
          <div className="px-4 sm:px-5 pt-2 lg:pt-5 pb-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-lg font-black text-[#0B0F19] tracking-tight truncate">
                {isBidding
                  ? 'عروض الكباتن القريبة'
                  : isActiveTrip
                  ? isDeliveryActive
                    ? `متابعة الطرد #${activeRequest?.id}`
                    : `رحلتك الحالية #${activeRequest?.id}`
                  : passengerProfile?.name
                  ? `رايح فين يا ${passengerProfile.name.split(' ')[0]}؟`
                  : 'رايح فين في كفر الشيخ؟'}
              </h1>
              <p className="text-xs font-medium text-slate-500 mt-0.5 truncate">
                {isBidding
                  ? `${offers.length} عروض متاحة الآن · اختر السعر والكابتن الأنسب`
                  : isActiveTrip
                  ? 'تتبع مباشر لحالة الطلب والتواصل مع الكابتن'
                  : 'حدد السعر اللي يناسبك واتفق مع الكابتن فوراً'}
              </p>
            </div>

            {!activeRequest ? (
              /* Clean Segmented Mode Switcher: Ride vs Parcel */
              <div className="flex items-center p-1 bg-slate-100 rounded-xl shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setServiceType('ride');
                    setParcelError(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                    serviceType === 'ride'
                      ? 'bg-[#0B0F19] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  مشوار
                </button>
                <button
                  type="button"
                  onClick={() => setServiceType('delivery')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                    serviceType === 'delivery'
                      ? 'bg-[#0B0F19] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  طرد
                </button>
              </div>
            ) : isActiveTrip ? (
              <button
                type="button"
                onClick={() => {
                  setSosSent(false);
                  setShowSOSModal(true);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>طوارئ</span>
              </button>
            ) : null}
          </div>

          {/* Sheet Body */}
          <div className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto">
            {/* =================================================================
                SCREEN 1: STREAMLINED 1-SCREEN BOOKING FLOW
               ================================================================= */}
            {!activeRequest && (
              <form onSubmit={handleSubmitRide} className="space-y-4">
                {/* 1. Horizontal Vehicle Type Selector */}
                <div className="grid grid-cols-3 gap-2">
                  {VEHICLE_SELECTOR_CARDS.map((card) => {
                    const selected = vehicleType === card.id;
                    const estForCard = vehiclePricesPreview?.[card.id];
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => handleVehicleSelect(card.id)}
                        className={`p-2.5 rounded-2xl text-right transition-all flex flex-col justify-between min-h-[100px] cursor-pointer ${
                          selected
                            ? 'border-2 border-[#A6E22E] bg-[#A6E22E]/15 shadow-xs'
                            : 'border border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                              selected
                                ? 'bg-[#A6E22E] text-[#0B0F19]'
                                : 'bg-slate-100 text-slate-800'
                            }`}
                          >
                            <VehicleIcon type={card.id} className="w-4 h-4" />
                          </span>
                          <span className="text-[11px] font-black font-mono-num text-[#0B0F19] whitespace-nowrap">
                            {estForCard ? `${estForCard} ج.م` : card.startingHint}
                          </span>
                        </div>
                        <div className="mt-2">
                          <div className="text-xs font-black text-[#0B0F19] leading-tight">
                            {card.label}
                          </div>
                          <div className="text-[10px] font-medium text-slate-600 mt-0.5 leading-snug line-clamp-2">
                            {card.tagline}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* 2. Two Simple Location Inputs ("من" and "إلى") with Kafr El Sheikh Autocomplete */}
                <div ref={searchContainerRef} className="relative space-y-2.5">
                  <div className="bg-slate-50/90 rounded-2xl border border-slate-200 p-2.5 space-y-2 relative">
                    {/* Input 1: Pickup ("من") */}
                    <div className="flex items-center gap-2 bg-white rounded-xl border border-slate-200 focus-within:border-[#0B0F19] px-3 min-h-[48px] transition-colors">
                      <span className="w-3 h-3 rounded-full bg-[#A6E22E] border-2 border-[#0B0F19] shrink-0" />
                      <div className="flex-1 min-w-0">
                        <label htmlFor="pickup-search" className="sr-only">
                          من (نقطة الانطلاق)
                        </label>
                        <input
                          ref={pickupInputRef}
                          id="pickup-search"
                          type="text"
                          value={pickupQuery}
                          onFocus={() => {
                            setActiveField('pickup');
                            setMapSelectionTarget('pickup');
                          }}
                          onChange={(e) => {
                            setPickupQuery(e.target.value);
                            setPickupPlace(null);
                            setActiveField('pickup');
                            setMapSelectionTarget('pickup');
                            setCustomFare(null);
                            setLocationNotice(null);
                          }}
                          placeholder="من (اكتب قريتك/شارعك مثل: الحامول - حامول العرب)..."
                          className="w-full h-11 bg-transparent text-sm font-bold text-[#0B0F19] placeholder:text-slate-400 placeholder:font-medium focus:outline-none"
                        />
                      </div>
                      {pickupQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setPickupQuery('');
                            setPickupPlace(null);
                            setActiveField('pickup');
                            setCustomFare(null);
                          }}
                          aria-label="مسح نقطة الانطلاق"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveField(null);
                          setMapSelectionTarget('pickup');
                        }}
                        title="حدد نقطة الانطلاق من خريطة كفر الشيخ"
                        className={`min-h-[36px] px-2 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
                          mapSelectionTarget === 'pickup'
                            ? 'bg-[#0B0F19] text-[#A6E22E]'
                            : 'bg-slate-100 hover:bg-slate-200 text-[#0B0F19]'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">على الخريطة</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleUseCurrentLocation}
                        disabled={isLocatingGps}
                        title="تحديد موقعي الحالي"
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#A6E22E]/25 hover:bg-[#A6E22E]/40 text-[#0B0F19] text-[11px] font-black flex items-center gap-1 shrink-0 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        {isLocatingGps ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Crosshair className="w-3.5 h-3.5" />
                        )}
                        <span>موقعي الحالي</span>
                      </button>
                    </div>

                    {/* Quick Swap Button */}
                    <div className="flex items-center justify-end pl-1 -my-1 relative z-10">
                      <button
                        type="button"
                        onClick={handleSwapLocations}
                        aria-label="تبديل نقطة الانطلاق والوجهة"
                        title="تبديل"
                        className="min-h-[36px] px-2.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 shadow-xs text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <ArrowUpDown className="w-3.5 h-3.5" />
                        <span>تبديل</span>
                      </button>
                    </div>

                    {/* Input 2: Dropoff ("إلى") */}
                    <div className="flex items-center gap-2 bg-white rounded-xl border border-slate-200 focus-within:border-[#0B0F19] px-3 min-h-[48px] transition-colors">
                      <MapPin className="w-4 h-4 text-[#0B0F19] shrink-0" />
                      <div className="flex-1 min-w-0">
                        <label htmlFor="dropoff-search" className="sr-only">
                          إلى (الوجهة)
                        </label>
                        <input
                          ref={dropoffInputRef}
                          id="dropoff-search"
                          type="text"
                          value={dropoffQuery}
                          onFocus={() => {
                            setActiveField('dropoff');
                            setMapSelectionTarget('dropoff');
                          }}
                          onChange={(e) => {
                            setDropoffQuery(e.target.value);
                            setDropoffPlace(null);
                            setActiveField('dropoff');
                            setMapSelectionTarget('dropoff');
                            setCustomFare(null);
                          }}
                          placeholder="إلى (اكتب وجهتك أو القرية في كفر الشيخ)..."
                          className="w-full h-11 bg-transparent text-sm font-bold text-[#0B0F19] placeholder:text-slate-400 placeholder:font-medium focus:outline-none"
                        />
                      </div>
                      {dropoffQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setDropoffQuery('');
                            setDropoffPlace(null);
                            setActiveField('dropoff');
                            setCustomFare(null);
                          }}
                          aria-label="مسح الوجهة"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveField(null);
                          setMapSelectionTarget('dropoff');
                        }}
                        title="حدد الوجهة من خريطة كفر الشيخ"
                        className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
                          mapSelectionTarget === 'dropoff'
                            ? 'bg-[#0B0F19] text-[#A6E22E]'
                            : 'bg-slate-100 hover:bg-slate-200 text-[#0B0F19]'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>حدد على الخريطة</span>
                      </button>
                    </div>
                  </div>

                  {/* Autocomplete Dropdown (Bounded to Kafr El Sheikh + Free-Text Custom Address Always Allowed) */}
                  {activeField && (
                    <div className="rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden divide-y divide-slate-100 max-h-64 overflow-y-auto z-30">
                      <div className="px-3.5 py-2 bg-slate-50 flex items-center justify-between text-[11px] font-bold text-slate-600">
                        <span className="flex items-center gap-1.5">
                          <Search className="w-3.5 h-3.5 text-slate-500" />
                          <span>
                            {activeQuery.trim()
                              ? `نتائج البحث داخل كفر الشيخ لـ "${activeQuery.trim()}"`
                              : activeField === 'pickup'
                              ? 'أماكن ومعالم شائعة للانطلاق في كفر الشيخ'
                              : 'وجهات ومعالم مشهورة في كفر الشيخ'}
                          </span>
                        </span>
                        <span className="text-[10px] font-bold text-slate-500">
                          قاعدة بيانات محلية
                        </span>
                      </div>

                      {activeQuery.trim().length >= 2 && (
                        <button
                          type="button"
                          onClick={handleConfirmCustomTypedText}
                          className="w-full px-3.5 py-2.5 bg-[#A6E22E]/15 hover:bg-[#A6E22E]/30 text-right flex items-center gap-3 transition-colors cursor-pointer"
                        >
                          <span className="w-8 h-8 rounded-xl bg-[#0B0F19] text-[#A6E22E] flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-4 h-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-black text-[#0B0F19] truncate">
                              اعتماد العنوان المكتوب: «{activeQuery.trim()}»
                            </div>
                            <div className="text-xs text-slate-600 truncate mt-0.5">
                              استخدام هذا العنوان يدوياً مباشرة (أو اضغط على الخريطة لتثبيت الدبوس)
                            </div>
                          </div>
                        </button>
                      )}

                      {activeSuggestions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectSuggestion(item)}
                          className="w-full px-3.5 py-3 min-h-[52px] text-right hover:bg-[#A6E22E]/15 active:bg-[#A6E22E]/25 flex items-center gap-3 transition-colors cursor-pointer"
                        >
                          <span className="w-8 h-8 rounded-xl bg-slate-100 text-[#0B0F19] flex items-center justify-center shrink-0">
                            <MapPin className="w-4 h-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-extrabold text-[#0B0F19] truncate">
                              {item.name}
                            </div>
                            <div className="text-xs text-slate-500 truncate mt-0.5">
                              {item.subtitle}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {locationNotice && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-bold text-amber-900 leading-relaxed">
                      {locationNotice}
                    </div>
                  )}
                </div>

                {/* Optional Parcel Details (only when rider taps طرد) */}
                {serviceType === 'delivery' && (
                  <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-extrabold text-[#0B0F19]">
                      <span className="flex items-center gap-1.5">
                        <Package className="w-4 h-4" />
                        <span>بيانات الطرد والمستلم</span>
                      </span>
                      <span className="text-[11px] font-bold text-slate-500">
                        تأكيد تسليم OTP
                      </span>
                    </div>
                    <input
                      type="text"
                      value={parcelSummary}
                      onChange={(e) => {
                        setParcelSummary(e.target.value);
                        setParcelError(null);
                      }}
                      placeholder="وصف الطرد (مستندات، طلب متجر، علبة...)"
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0B0F19] focus:outline-none focus:border-[#0B0F19]"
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
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0B0F19] focus:outline-none focus:border-[#0B0F19]"
                      />
                      <input
                        type="tel"
                        value={recipientPhone}
                        onChange={(e) => setRecipientPhone(e.target.value)}
                        placeholder="موبايل المستلم"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono-num text-[#0B0F19] focus:outline-none focus:border-[#0B0F19]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setFeePayer('sender')}
                        className={`h-9 rounded-xl font-bold border cursor-pointer ${
                          feePayer === 'sender'
                            ? 'bg-[#0B0F19] text-white border-[#0B0F19]'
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
                            ? 'bg-[#0B0F19] text-white border-[#0B0F19]'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        الأجرة على المستلم
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label className="flex items-center gap-2 text-xs font-bold text-[#0B0F19] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={codEnabled}
                          onChange={(e) => setCodEnabled(e.target.checked)}
                          className="w-4 h-4 accent-[#0B0F19]"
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
                          className="w-28 h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-black font-mono-num text-[#0B0F19]"
                        />
                      )}
                    </div>
                    {parcelError && (
                      <p className="text-xs font-bold text-rose-600">{parcelError}</p>
                    )}
                  </div>
                )}

                {/* 3. Automatic Fare Calculation & inDrive-Style Offer Box */}
                {bothLocationsSelected && routeEstimate && recommendedFare !== null ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
                    {/* Distance, ETA & Fair Price Header */}
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 text-xs">
                      <div className="flex items-center gap-2 font-bold text-slate-700 font-mono-num">
                        <span className="flex items-center gap-1 text-[#0B0F19]">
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

                    {/* Interactive -5 / Price / +5 Box */}
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => adjustFare(-5)}
                        aria-label="تخفيض 5 ج.م"
                        className="min-w-[58px] h-12 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 active:scale-95 flex items-center justify-center gap-0.5 font-black text-[#0B0F19] cursor-pointer transition-transform"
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
                          className="w-full h-12 text-center text-2xl font-black font-mono-num text-[#0B0F19] bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0B0F19]"
                        />
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-slate-500 pointer-events-none">
                          ج.م
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => adjustFare(5)}
                        aria-label="زيادة 5 ج.م"
                        className="min-w-[58px] h-12 rounded-xl border border-[#A6E22E] bg-[#A6E22E]/25 hover:bg-[#A6E22E]/40 active:scale-95 flex items-center justify-center gap-0.5 font-black text-[#0B0F19] cursor-pointer transition-transform"
                      >
                        <Plus className="w-4 h-4" />
                        <span className="text-sm font-mono-num">5</span>
                      </button>
                    </div>

                    <p className="text-xs font-semibold text-slate-600 text-center">
                      السعر المقترح بناءً على المسافة — يمكنك تعديله قبل إرسال الطلب
                    </p>

                    {fareError && (
                      <p className="text-xs font-bold text-rose-600 text-center">
                        {fareError}
                      </p>
                    )}

                    {/* Optional Compact Note */}
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="ملاحظة للكابتن (اختياري، مثل: أمام البوابة أو الدفع كاش)..."
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-medium text-[#0B0F19] placeholder:text-slate-400 focus:outline-none focus:border-[#0B0F19]"
                    />
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center space-y-1">
                    <div className="text-xs font-extrabold text-[#0B0F19]">
                      اختر نقطة الانطلاق (من) والوجهة (إلى)
                    </div>
                    <p className="text-xs text-slate-500">
                      سيظهر تلقائياً حساب المسافة والوقت والسعر المقترح للمركبة المختارة.
                    </p>
                  </div>
                )}

                {/* Prominent Full-Width Primary CTA Button */}
                <button
                  type="submit"
                  className={`w-full h-14 rounded-2xl font-black text-base transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    bothLocationsSelected
                      ? 'bg-[#A6E22E] hover:bg-[#97d61d] active:scale-[0.99] text-[#0B0F19] shadow-lg shadow-[#A6E22E]/30'
                      : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                  }`}
                >
                  <span>
                    {bothLocationsSelected
                      ? `اطلب كابتن الآن (${effectiveFare} ج.م)`
                      : 'حدد من وإلى لطلب كابتن'}
                  </span>
                </button>
              </form>
            )}

            {/* =================================================================
                SCREEN 2: LIVE CAPTAIN OFFERS VIEW (inDrive Bidding Sheet)
               ================================================================= */}
            {isBidding && activeRequest && (
              <div className="space-y-4">
                {/* Active Request Summary & Quick Fare Adjustment */}
                <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3.5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                        <VehicleIcon type={activeRequest.vehicleType} className="w-4 h-4 text-[#0B0F19]" />
                        <span>{getVehicleOption(activeRequest.vehicleType).shortName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{activeRequest.distanceKm} كم</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{activeRequest.estimatedMinutes} دقيقة</span>
                      </div>
                      <div className="text-sm font-black text-[#0B0F19] truncate">
                        {activeRequest.pickupDistrict} ← {activeRequest.dropoffDistrict}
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
                  <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700">سعرك المعروض:</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateOfferedFare(Math.max(10, activeRequest.offeredFare - 5))
                        }
                        className="min-w-[42px] h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-black font-mono-num text-[#0B0F19] cursor-pointer"
                      >
                        -5
                      </button>
                      <span className="px-3.5 h-9 rounded-xl bg-[#0B0F19] text-white text-sm font-black font-mono-num flex items-center">
                        {activeRequest.offeredFare} ج.م
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateOfferedFare(activeRequest.offeredFare + 5)}
                        className="min-w-[42px] h-9 rounded-xl bg-[#A6E22E] hover:bg-[#97d61d] text-xs font-black font-mono-num text-[#0B0F19] cursor-pointer"
                      >
                        +5
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live Captain Offer Cards */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-extrabold text-[#0B0F19]">
                      عروض الكباتن الواردة ({offers.length})
                    </h2>
                    <button
                      type="button"
                      onClick={onSwitchToDriver}
                      className="text-xs font-bold text-[#4D7805] hover:underline cursor-pointer"
                    >
                      محاكاة عرض من واجهة الكابتن ←
                    </button>
                  </div>

                  {offers.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
                      <Clock className="w-8 h-8 text-slate-400 mx-auto" />
                      <div className="text-sm font-black text-[#0B0F19]">
                        جاري انتظار عروض جديدة من الكباتن...
                      </div>
                      <p className="text-xs text-slate-500">
                        يمكنك زيادة السعر بـ +5 ج.م لتسريع استجابة الكباتن القريبين.
                      </p>
                    </div>
                  ) : (
                    offers.map((offer) => {
                      const diff = offer.proposedFare - activeRequest.offeredFare;
                      return (
                        <div
                          key={offer.id}
                          className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs hover:border-slate-300 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div className="w-11 h-11 rounded-2xl bg-[#0B0F19] text-[#A6E22E] flex items-center justify-center font-black text-base shrink-0">
                                {offer.driverName.charAt(0)}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-black text-[#0B0F19] truncate">
                                  كابتن {offer.driverName}
                                </div>
                                <div className="text-xs text-slate-600 mt-0.5 truncate">
                                  {offer.carModel} · لوحة {offer.plateNumber}
                                </div>
                                <div className="flex items-center gap-2 text-xs text-slate-600 mt-1 font-mono-num">
                                  <span className="flex items-center gap-0.5 font-extrabold text-amber-600">
                                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                    {offer.rating}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-bold text-[#0B0F19]">
                                    يصل خلال {offer.etaMinutes} دقائق
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="text-left shrink-0">
                              <div className="text-xl font-black text-[#0B0F19] font-mono-num">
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
                              className="col-span-2 min-h-[44px] rounded-xl bg-[#A6E22E] hover:bg-[#97d61d] text-[#0B0F19] text-sm font-black cursor-pointer transition-colors"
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

            {/* =================================================================
                SCREEN 3: ACTIVE TRIP / DELIVERY TRACKING & RATING
               ================================================================= */}
            {isActiveTrip && activeRequest && activeRequest.assignedOffer && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#4D7805]">
                      {isDeliveryActive ? 'حالة توصيل الطرد' : 'حالة المشوار الحالي'}
                    </span>
                    <span className="text-sm font-black text-[#0B0F19] font-mono-num">
                      {activeRequest.finalFare ?? activeRequest.assignedOffer.proposedFare} ج.م
                      (كاش)
                    </span>
                  </div>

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
                      <div className="p-3 rounded-xl bg-[#0B0F19] text-white flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <KeyRound className="w-4 h-4 text-[#A6E22E] shrink-0" />
                          <span>كود تأكيد التسليم السري:</span>
                        </div>
                        <span className="font-mono-num text-lg font-black tracking-widest text-[#A6E22E]">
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
                        className="w-full h-10 rounded-xl bg-[#0B0F19] text-white text-xs font-bold cursor-pointer"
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
                                  ? 'bg-[#A6E22E] text-[#0B0F19]'
                                  : isCurrent
                                  ? 'bg-[#0B0F19] text-[#A6E22E] ring-4 ring-[#A6E22E]/30'
                                  : 'bg-slate-100 text-slate-400'
                              }`}
                            >
                              {isDone ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-sm font-bold ${
                                  isCurrent
                                    ? 'text-[#0B0F19]'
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

                {/* Assigned Captain Card + Chat / Call */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-[#0B0F19] text-[#A6E22E] flex items-center justify-center font-black text-lg shrink-0">
                      {activeRequest.assignedOffer.driverName.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-black text-[#0B0F19] truncate">
                        كابتن {activeRequest.assignedOffer.driverName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {activeRequest.assignedOffer.carModel} ·{' '}
                        {activeRequest.assignedOffer.carColor}
                      </div>
                      <div className="text-xs font-bold text-slate-700 mt-0.5">
                        لوحة: {activeRequest.assignedOffer.plateNumber} ·{' '}
                        <span className="text-amber-600 font-mono-num">
                          ★ {activeRequest.assignedOffer.rating}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowChat((v) => !v)}
                      className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0B0F19] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4 text-[#5D8A0A]" />
                      <span>محادثة ({activeRequest.chatMessages.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCallToast(true);
                        setTimeout(() => setShowCallToast(false), 3000);
                      }}
                      className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0B0F19] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Phone className="w-4 h-4 text-[#0B0F19]" />
                      <span>اتصال بالكابتن</span>
                    </button>
                  </div>

                  {showCallToast && (
                    <div className="p-2.5 rounded-xl bg-[#A6E22E]/20 border border-[#A6E22E] text-xs font-bold text-[#0B0F19] text-center">
                      جاري الاتصال الهاتفي بكابتن {activeRequest.assignedOffer.driverName}...
                    </div>
                  )}

                  {showChat && (
                    <div className="pt-2 border-t border-slate-100 space-y-2.5">
                      <div className="max-h-40 overflow-y-auto space-y-2 p-2 bg-slate-50 rounded-xl">
                        {activeRequest.chatMessages.length === 0 ? (
                          <p className="text-[11px] text-slate-400 text-center py-3">
                            لا توجد رسائل بعد. أرسل رسالة سريعة للكابتن.
                          </p>
                        ) : (
                          activeRequest.chatMessages.map((msg) => (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${
                                msg.sender === 'passenger' ? 'items-start' : 'items-end'
                              }`}
                            >
                              <div
                                className={`px-3 py-1.5 rounded-xl text-xs max-w-[85%] ${
                                  msg.sender === 'passenger'
                                    ? 'bg-[#0B0F19] text-white'
                                    : 'bg-white border border-slate-200 text-[#0B0F19]'
                                }`}
                              >
                                {msg.text}
                              </div>
                              <span className="text-[10px] text-slate-400 mt-0.5 font-mono-num">
                                {msg.senderName} · {msg.timestamp}
                              </span>
                            </div>
                          ))
                        )}
                      </div>

                      <form onSubmit={handleSendChatSubmit} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={chatText}
                          onChange={(e) => setChatText(e.target.value)}
                          placeholder="اكتب رسالة للكابتن..."
                          className="flex-1 h-10 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0B0F19]"
                        />
                        <button
                          type="submit"
                          aria-label="إرسال"
                          className="w-10 h-10 rounded-xl bg-[#A6E22E] text-[#0B0F19] flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      </form>
                    </div>
                  )}
                </div>

                {!isCompletedOrDelivered && activeRequest.status !== 'failed_delivery' && (
                  <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200 flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={onSwitchToDriver}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#0B0F19] text-[#A6E22E] text-xs font-black cursor-pointer whitespace-nowrap"
                    >
                      متابعة من واجهة الكابتن
                    </button>
                    {!isDeliveryActive && activeRequest.status === 'driver_assigned' && (
                      <button
                        type="button"
                        onClick={() => onAdvanceTripStatus('arrived')}
                        className="min-h-[40px] px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-[#0B0F19] cursor-pointer"
                      >
                        وصل الكابتن
                      </button>
                    )}
                    {!isDeliveryActive && activeRequest.status === 'arrived' && (
                      <button
                        type="button"
                        onClick={() => onAdvanceTripStatus('in_progress')}
                        className="min-h-[40px] px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-[#0B0F19] cursor-pointer"
                      >
                        بدأت الرحلة
                      </button>
                    )}
                    {!isDeliveryActive && activeRequest.status === 'in_progress' && (
                      <button
                        type="button"
                        disabled={completingTripId === activeRequest.id}
                        onClick={() => {
                          setCompletingTripId(activeRequest.id);
                          onAdvanceTripStatus('completed');
                        }}
                        className="min-h-[40px] px-3 rounded-xl bg-[#A6E22E] text-[#0B0F19] text-xs font-black cursor-pointer"
                      >
                        {completingTripId === activeRequest.id ? 'جاري الإنهاء...' : 'إنهاء الرحلة'}
                      </button>
                    )}
                  </div>
                )}

                {isCompletedOrDelivered && activeRequest.status !== 'returned' && (
                  <div className="bg-white rounded-2xl border-2 border-[#A6E22E] p-4 space-y-4">
                    <div className="text-center space-y-1">
                      <CheckCircle2 className="w-10 h-10 text-[#5D8A0A] mx-auto" />
                      <h3 className="text-base font-black text-[#0B0F19]">
                        {isDeliveryActive ? 'تم تسليم الطرد بنجاح!' : 'حمداً لله على السلامة!'}
                      </h3>
                      <p className="text-xs text-slate-600">
                        المبلغ النهائي:{' '}
                        <strong className="text-[#0B0F19] font-mono-num">
                          {activeRequest.finalFare ?? activeRequest.assignedOffer.proposedFare} ج.م
                        </strong>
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
                      placeholder="أضف تعليقاً عن التجربة (اختياري)..."
                      className="w-full p-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0B0F19]"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSubmitRating(ratingStars, ratingComment);
                          setRatingStars(5);
                          setRatingComment('');
                          setCompletingTripId(null);
                        }}
                        className="min-h-[44px] rounded-xl bg-[#A6E22E] text-[#0B0F19] text-sm font-black cursor-pointer"
                      >
                        إرسال التقييم
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRatingStars(5);
                          setRatingComment('');
                          setCompletingTripId(null);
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
          </div>
        </section>

        {/* Desktop Interactive Kafr El Sheikh Vector Map Column */}
        <div className="hidden lg:block lg:col-span-7">
          <KafrElSheikhVectorMap
            mode="rider"
            pickup={mapPickup}
            dropoff={mapDropoff}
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
            onSelectZoneNode={handleVectorZoneSelect}
            onQuickGps={handleUseCurrentLocation}
            isLocatingGps={isLocatingGps}
          />
        </div>
      </div>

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
              className="w-full h-10 rounded-xl bg-[#0B0F19] text-white text-xs font-bold cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
