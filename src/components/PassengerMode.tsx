import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  Minus,
  Phone,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import {
  KFS_CENTERS,
  VEHICLE_OPTIONS,
  calculateKfsFairPrice,
  estimateKfsRoute,
  getCenterById,
  getVehicleOption,
  isDriverWalletBlocked,
} from '../data/kfsLocations';
import {
  Driver,
  DriverOffer,
  PlatformSettings,
  RideRequest,
  TripScope,
  TripStatus,
  VehicleType,
} from '../types';
import { RouteSchematic } from './RouteSchematic';
import { VehicleIcon } from './VehicleIcon';

interface PassengerModeProps {
  activeRequest: RideRequest | null;
  offers: DriverOffer[];
  drivers: Driver[];
  settings: PlatformSettings;
  onCreateRequest: (payload: {
    tripScope: TripScope;
    pickupCenterId: string;
    pickupDistrict: string;
    pickupLandmark: string;
    dropoffCenterId: string;
    dropoffDistrict: string;
    dropoffLandmark: string;
    vehicleType: VehicleType;
    offeredFare: number;
    notes: string;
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
}

const PASSENGER_QUICK_NOTES = ['الدفع كاش', 'معايا شنط', 'أمام البوابة', 'توصيل أمانة'];

const TRIP_STEPS: { status: TripStatus; label: string; desc: string }[] = [
  { status: 'driver_assigned', label: 'الكابتن في الطريق إليك', desc: 'يرجى التواجد عند نقطة الانطلاق المحددة' },
  { status: 'arrived', label: 'الكابتن وصل نقطة الانطلاق', desc: 'الكابتن في انتظارك بالخارج' },
  { status: 'in_progress', label: 'الرحلة جارية', desc: 'نتمنى لك رحلة آمنة ومريحة في كفر الشيخ' },
  { status: 'completed', label: 'تم الوصول - الدفع كاش', desc: 'تم إتمام الرحلة بنجاح' },
];

export const PassengerMode: React.FC<PassengerModeProps> = ({
  activeRequest,
  offers,
  drivers,
  settings,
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
}) => {
  const [tripScope, setTripScope] = useState<TripScope>('internal');
  const [vehicleType, setVehicleType] = useState<VehicleType>('toktok');
  const [toktokWarning, setToktokWarning] = useState<string | null>(null);

  const [pickupCenterId, setPickupCenterId] = useState<string>('kfs_city');
  const [pickupDistrict, setPickupDistrict] = useState<string>(
    'جامعة كفر الشيخ (البوابة الرئيسية / المستشفى الجامعي)'
  );
  const [pickupLandmark, setPickupLandmark] = useState<string>('أمام البوابة الرئيسية');

  const [dropoffCenterId, setDropoffCenterId] = useState<string>('kfs_city');
  const [dropoffDistrict, setDropoffDistrict] = useState<string>('موقف كفر الشيخ العمومي');
  const [dropoffLandmark, setDropoffLandmark] = useState<string>('أمام المدخل الرئيسي');

  const [notes, setNotes] = useState<string>('الدفع كاش');

  const pickupCenter = getCenterById(pickupCenterId);
  const effectiveDropoffCenterId = tripScope === 'internal' ? pickupCenterId : dropoffCenterId;
  const dropoffCenter = getCenterById(effectiveDropoffCenterId);

  const routeEst = useMemo(
    () =>
      estimateKfsRoute({
        tripScope,
        pickupCenterId,
        pickupDistrict,
        dropoffCenterId: effectiveDropoffCenterId,
        dropoffDistrict,
      }),
    [tripScope, pickupCenterId, pickupDistrict, effectiveDropoffCenterId, dropoffDistrict]
  );

  const fairPrice = useMemo(
    () => calculateKfsFairPrice(routeEst.distanceKm, vehicleType, tripScope),
    [routeEst.distanceKm, vehicleType, tripScope]
  );

  const [customFare, setCustomFare] = useState<number | null>(null);
  const [fareError, setFareError] = useState<string | null>(null);
  const [completingTripId, setCompletingTripId] = useState<string | null>(null);
  const effectiveFare = customFare !== null ? customFare : fairPrice;

  // Modals & Drawers during active trip
  const [showChat, setShowChat] = useState(false);
  const [chatText, setChatText] = useState('');
  const [showSOSModal, setShowSOSModal] = useState(false);
  const [showCallToast, setShowCallToast] = useState(false);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  const selectedVehicle = getVehicleOption(vehicleType);

  const handleScopeChange = (nextScope: TripScope) => {
    setTripScope(nextScope);
    setCustomFare(null);
    if (nextScope === 'intercity') {
      if (dropoffCenterId === pickupCenterId) {
        const altCenter = KFS_CENTERS.find((c) => c.id !== pickupCenterId) || KFS_CENTERS[1];
        setDropoffCenterId(altCenter.id);
        setDropoffDistrict(altCenter.districts[0]);
        setDropoffLandmark('');
      }
      if (vehicleType === 'toktok') {
        setVehicleType('car');
        setToktokWarning(
          'التوكتوك مخصص للمشاوير الداخلية فقط، وتم التحويل إلى سيارة ملاكي للسفر بين المراكز.'
        );
      }
    } else {
      setToktokWarning(null);
      setDropoffCenterId(pickupCenterId);
      const secondDistrict = pickupCenter.districts[1] || pickupCenter.districts[0];
      if (!pickupCenter.districts.includes(dropoffDistrict)) {
        setDropoffDistrict(secondDistrict);
      }
    }
  };

  const handleVehicleChange = (next: VehicleType) => {
    if (next === 'toktok' && tripScope === 'intercity') {
      setToktokWarning(
        'التوكتوك غير مسموح به على الطرق السريعة بين مراكز المحافظة. اختر سيارة ملاكي أو موتوسيكل.'
      );
      return;
    }
    setToktokWarning(null);
    setVehicleType(next);
    setCustomFare(null);
  };

  const handlePickupCenterChange = (nextCenterId: string) => {
    setPickupCenterId(nextCenterId);
    const c = getCenterById(nextCenterId);
    setPickupDistrict(c.districts[0]);
    setPickupLandmark('');
    if (tripScope === 'internal') {
      setDropoffCenterId(nextCenterId);
      setDropoffDistrict(c.districts[1] || c.districts[0]);
      setDropoffLandmark('');
    }
    setCustomFare(null);
  };

  const handleDropoffCenterChange = (nextCenterId: string) => {
    setDropoffCenterId(nextCenterId);
    const c = getCenterById(nextCenterId);
    setDropoffDistrict(c.districts[0]);
    setDropoffLandmark('');
    setCustomFare(null);
  };

  const handleSwapLocations = () => {
    const prevCenter = pickupCenterId;
    const prevDist = pickupDistrict;
    const prevLm = pickupLandmark;

    if (tripScope === 'intercity') {
      setPickupCenterId(effectiveDropoffCenterId);
    }
    setPickupDistrict(dropoffDistrict);
    setPickupLandmark(dropoffLandmark);

    if (tripScope === 'intercity') {
      setDropoffCenterId(prevCenter);
    }
    setDropoffDistrict(prevDist);
    setDropoffLandmark(prevLm);
    setCustomFare(null);
  };

  const adjustFare = (delta: number) => {
    const minAllowed = vehicleType === 'toktok' ? 10 : vehicleType === 'motorcycle' ? 10 : 20;
    const baseFare = Number.isFinite(effectiveFare) ? effectiveFare : fairPrice;
    const next = Math.max(minAllowed, baseFare + delta);
    setCustomFare(next);
    setFareError(null);
  };

  const handleSubmitRide = (e: React.FormEvent) => {
    e.preventDefault();
    if (vehicleType === 'toktok' && tripScope === 'intercity') {
      setToktokWarning('يرجى اختيار سيارة ملاكي أو موتوسيكل للسفر بين المراكز.');
      return;
    }
    if (!Number.isFinite(effectiveFare) || effectiveFare < 10) {
      setFareError('يجب أن يكون السعر المقترح 10 ج.م على الأقل.');
      return;
    }
    setFareError(null);
    onCreateRequest({
      tripScope,
      pickupCenterId,
      pickupDistrict,
      pickupLandmark: pickupLandmark.trim() || pickupDistrict,
      dropoffCenterId: effectiveDropoffCenterId,
      dropoffDistrict,
      dropoffLandmark: dropoffLandmark.trim() || dropoffDistrict,
      vehicleType,
      offeredFare: Math.round(effectiveFare),
      notes: notes.trim(),
    });
  };

  const fareEvaluation = useMemo(() => {
    const ratio = effectiveFare / fairPrice;
    if (ratio < 0.85) {
      return {
        label: 'أقل من السعر المقترح — قد يتأخر قبول الكباتن',
        color: 'text-amber-600',
      };
    }
    if (ratio > 1.15) {
      return {
        label: 'سعر ممتاز — ستحصل على عروض فورية',
        color: 'text-emerald-600',
      };
    }
    return {
      label: 'سعر عادل ومناسب جداً للعرف المحلي في كفر الشيخ',
      color: 'text-emerald-700',
    };
  }, [effectiveFare, fairPrice]);

  const handleSendChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText.trim(), 'passenger');
    setChatText('');
  };

  const isBidding = activeRequest && activeRequest.status === 'bidding';
  const isActiveTrip =
    activeRequest &&
    ['driver_assigned', 'arrived', 'in_progress', 'completed'].includes(activeRequest.status);

  const currentStepIdx = activeRequest
    ? TRIP_STEPS.findIndex((s) => s.status === activeRequest.status)
    : -1;

  const onlineCompatibleDriversCount = drivers.filter(
    (d) =>
      d.status === 'active' &&
      d.isOnline &&
      !isDriverWalletBlocked(d.walletBalance, settings.minWalletLimit) &&
      d.vehicleType === (activeRequest?.vehicleType || vehicleType)
  ).length;

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6 flex flex-col lg:flex-row items-start justify-center gap-6">
      {/* Mobile Native App Shell */}
      <div className="w-full lg:w-[440px] shrink-0 bg-white sm:rounded-[28px] sm:border sm:border-slate-200 sm:shadow-xl overflow-hidden flex flex-col min-h-[calc(100vh-3.5rem)] sm:min-h-[760px] sm:max-h-[840px]">
        {/* Mobile App Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div>
            <h1 className="text-base font-bold leading-snug">
              {isBidding
                ? 'عروض الكباتن المتاحة'
                : isActiveTrip
                ? 'متابعة الرحلة المباشرة'
                : 'اطلب مشوارك في كفر الشيخ'}
            </h1>
            <p className="text-xs text-slate-300 mt-0.5">
              {isBidding
                ? `اختر الكابتن الأنسب · ${offers.length} عروض متاحة`
                : isActiveTrip
                ? `رحلة رقم #${activeRequest.id}`
                : 'توكتوك · موتوسيكل · سيارة ملاكي بالتفاوض المباشر'}
            </p>
          </div>
          {isActiveTrip && (
            <button
              type="button"
              onClick={() => setShowSOSModal(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>طوارئ SOS</span>
            </button>
          )}
        </div>

        {/* Scrollable Mobile Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50/70">
          {/* SCREEN 1: TRIP REQUEST FORM */}
          {!activeRequest && (
            <form onSubmit={handleSubmitRide} className="space-y-4">
              {/* Trip Scope Toggle: Internal vs Intercity */}
              <div className="p-1 bg-slate-200/80 rounded-xl grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => handleScopeChange('internal')}
                  className={`py-2 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tripScope === 'internal'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  داخل نفس المدينة (مشوار داخلي)
                </button>
                <button
                  type="button"
                  onClick={() => handleScopeChange('intercity')}
                  className={`py-2 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tripScope === 'intercity'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  بين مراكز المحافظة (سفر)
                </button>
              </div>

              {/* 3 Kafr El-Sheikh Vehicle Categories */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  اختر نوع المركبة
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {VEHICLE_OPTIONS.map((v) => {
                    const selected = vehicleType === v.id;
                    const disabledForIntercity = tripScope === 'intercity' && !v.allowIntercity;
                    const estPrice = calculateKfsFairPrice(
                      routeEst.distanceKm,
                      v.id,
                      tripScope
                    );

                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => handleVehicleChange(v.id)}
                        className={`p-2.5 rounded-xl border text-right transition-all flex flex-col justify-between min-h-[92px] ${
                          disabledForIntercity
                            ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-75'
                            : selected
                            ? 'bg-slate-900 text-white border-slate-900 shadow-sm cursor-pointer'
                            : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <VehicleIcon
                            type={v.id}
                            className={`w-5 h-5 shrink-0 ${
                              disabledForIntercity
                                ? 'text-slate-400'
                                : selected
                                ? 'text-emerald-400'
                                : 'text-slate-700'
                            }`}
                          />
                          <span
                            className={`text-xs font-bold font-mono-num ${
                              disabledForIntercity
                                ? 'text-slate-400'
                                : selected
                                ? 'text-emerald-400'
                                : 'text-emerald-700'
                            }`}
                          >
                            {disabledForIntercity ? 'داخلي' : `~${estPrice} ج.م`}
                          </span>
                        </div>
                        <div className="mt-2">
                          <div className="text-xs font-extrabold leading-tight">{v.name}</div>
                          <div
                            className={`text-[10px] mt-0.5 leading-tight ${
                              disabledForIntercity
                                ? 'text-rose-500 font-semibold'
                                : selected
                                ? 'text-slate-300'
                                : 'text-slate-500'
                            }`}
                          >
                            {disabledForIntercity ? 'غير متاح للسفر' : v.bestFor}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {toktokWarning && (
                  <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{toktokWarning}</span>
                  </div>
                )}
              </div>

              {/* Kafr El-Sheikh 2-Level Location Selector */}
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3">
                {/* Pickup */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="pickup-center"
                      className="text-xs font-bold text-slate-700 flex items-center gap-1.5"
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                      {tripScope === 'internal'
                        ? 'المدينة / المركز ونقطة الانطلاق'
                        : 'مركز ومنطقة الانطلاق (من)'}
                    </label>
                    <button
                      type="button"
                      onClick={handleSwapLocations}
                      className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-100 cursor-pointer"
                    >
                      <ArrowUpDown className="w-3 h-3" />
                      <span>تبديل</span>
                    </button>
                  </div>

                  {/* Level 1: Center */}
                  <select
                    id="pickup-center"
                    value={pickupCenterId}
                    onChange={(e) => handlePickupCenterChange(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900 focus:outline-none focus:border-emerald-500"
                  >
                    {KFS_CENTERS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  {/* Level 2: District / Landmark Dropdown */}
                  <select
                    aria-label="الحي أو نقطة العلام للانطلاق"
                    value={pickupDistrict}
                    onChange={(e) => {
                      setPickupDistrict(e.target.value);
                      setCustomFare(null);
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-emerald-500"
                  >
                    {pickupCenter.districts.map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                  </select>

                  {/* Custom Street / Landmark Input */}
                  <input
                    type="text"
                    value={pickupLandmark}
                    onChange={(e) => setPickupLandmark(e.target.value)}
                    placeholder="اكتب اسم الشارع أو علامة مميزة بجوارك..."
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="border-t border-slate-100" />

                {/* Dropoff */}
                <div className="space-y-2">
                  <label
                    htmlFor="dropoff-center"
                    className="text-xs font-bold text-slate-700 flex items-center gap-1.5"
                  >
                    <MapPin className="w-3.5 h-3.5 text-amber-500" />
                    {tripScope === 'internal'
                      ? `وجهة الوصول داخل ${pickupCenter.name}`
                      : 'مركز ومنطقة الوصول (إلى)'}
                  </label>

                  {/* Level 1: Center (only changeable in intercity mode) */}
                  {tripScope === 'intercity' && (
                    <select
                      id="dropoff-center"
                      value={effectiveDropoffCenterId}
                      onChange={(e) => handleDropoffCenterChange(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900 focus:outline-none focus:border-emerald-500"
                    >
                      {KFS_CENTERS.filter((c) => c.id !== pickupCenterId).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {/* Level 2: District / Landmark Dropdown */}
                  <select
                    aria-label="الحي أو نقطة العلام للوصول"
                    value={dropoffDistrict}
                    onChange={(e) => {
                      setDropoffDistrict(e.target.value);
                      setCustomFare(null);
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-emerald-500"
                  >
                    {dropoffCenter.districts.map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={dropoffLandmark}
                    onChange={(e) => setDropoffLandmark(e.target.value)}
                    placeholder="اكتب اسم الشارع أو علامة مميزة للوصول..."
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Estimated Distance & Fair Price Estimator Strip */}
              <div className="bg-slate-900 text-white rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] text-slate-300">المسافة والوقت التقديري</div>
                  <div className="text-sm font-bold font-mono-num mt-0.5">
                    {routeEst.distanceKm} كم · {routeEst.estimatedMinutes} دقيقة
                  </div>
                </div>
                <div className="text-left">
                  <div className="text-[11px] text-slate-300">السعر المقترح العادل</div>
                  <div className="text-base font-extrabold text-lime-400 font-mono-num mt-0.5">
                    {fairPrice} ج.م
                  </div>
                </div>
              </div>

              {/* Offer Your Fare (inDrive style) */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label htmlFor="fare-input" className="text-xs font-bold text-slate-800">
                    اقترح سعرك للمشوار (ج.م)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomFare(fairPrice);
                      setFareError(null);
                    }}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    استخدام السعر العادل ({fairPrice})
                  </button>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => adjustFare(-5)}
                    aria-label="تخفيض 5 جنيه"
                    className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 active:scale-95 flex items-center justify-center font-bold text-slate-800 cursor-pointer shrink-0 transition-transform"
                  >
                    <Minus className="w-4 h-4 ml-0.5" />
                    <span className="text-xs font-mono-num">5</span>
                  </button>

                  <div className="relative flex-1">
                    <input
                      id="fare-input"
                      type="number"
                      min={10}
                      step={5}
                      value={effectiveFare}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const val = raw === '' ? 0 : parseInt(raw, 10);
                        const safeVal = Number.isNaN(val) ? 0 : Math.max(0, val);
                        setCustomFare(safeVal);
                        if (safeVal >= 10) setFareError(null);
                      }}
                      className="w-full h-12 text-center text-2xl font-extrabold font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500 pointer-events-none">
                      ج.م
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => adjustFare(5)}
                    aria-label="زيادة 5 جنيه"
                    className="w-12 h-12 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 active:scale-95 flex items-center justify-center font-bold text-emerald-800 cursor-pointer shrink-0 transition-transform"
                  >
                    <Plus className="w-4 h-4 ml-0.5" />
                    <span className="text-xs font-mono-num">5</span>
                  </button>
                </div>

                {fareError ? (
                  <p className="text-xs font-bold text-rose-600">{fareError}</p>
                ) : (
                  <p className={`text-xs font-semibold ${fareEvaluation.color}`}>
                    {fareEvaluation.label}
                  </p>
                )}

                {/* Notes */}
                <div className="pt-1 space-y-2">
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="ملاحظات للكابتن (اختياري)..."
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {PASSENGER_QUICK_NOTES.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          setNotes((prev) =>
                            prev.includes(tag) ? prev : prev ? `${prev} · ${tag}` : tag
                          )
                        }
                        className="text-[11px] px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer transition-colors"
                      >
                        + {tag}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Submit CTA */}
              <button
                type="submit"
                className="w-full h-13 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-bold text-base shadow-lg shadow-emerald-600/20 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <span>اطلب رحلة الآن ({selectedVehicle.shortName})</span>
                <span className="font-mono-num text-emerald-100 text-sm">
                  {effectiveFare} ج.م
                </span>
              </button>
            </form>
          )}

          {/* SCREEN 2: LIVE BIDDING / OFFERS */}
          {isBidding && activeRequest && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <VehicleIcon type={activeRequest.vehicleType} className="w-3.5 h-3.5" />
                      <span>{getVehicleOption(activeRequest.vehicleType).name}</span>
                      <span>·</span>
                      <span className="font-mono-num">{activeRequest.distanceKm} كم</span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {activeRequest.pickupDistrict} ← {activeRequest.dropoffDistrict}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {getCenterById(activeRequest.pickupCenterId).name}
                      {activeRequest.tripScope === 'intercity'
                        ? ` ← ${getCenterById(activeRequest.dropoffCenterId).name}`
                        : ' (مشوار داخلي)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onCancelRequest}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 shrink-0 cursor-pointer"
                  >
                    إلغاء الطلب
                  </button>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">عرضك الحالي:</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateOfferedFare(Math.max(10, activeRequest.offeredFare - 5))
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold font-mono-num cursor-pointer"
                    >
                      -5
                    </button>
                    <span className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-extrabold font-mono-num">
                      {activeRequest.offeredFare} ج.م
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateOfferedFare(activeRequest.offeredFare + 5)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-xs font-bold font-mono-num cursor-pointer"
                    >
                      +5
                    </button>
                  </div>
                </div>
              </div>

              {/* Offers List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-bold text-slate-700">
                    عروض الكباتن ({offers.length})
                  </h2>
                  <button
                    type="button"
                    onClick={onSwitchToDriver}
                    className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                  >
                    أرسل عرضاً من واجهة الكابتن ←
                  </button>
                </div>

                {offers.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
                    <Clock className="w-8 h-8 text-slate-400 mx-auto" />
                    <div className="text-sm font-bold text-slate-800">
                      في انتظار عروض جديدة من الكباتن
                    </div>
                    <p className="text-xs text-slate-500">
                      يمكنك رفع السعر بـ +5 ج.م أو الانتقال لواجهة الكابتن لتقديم عرض حي.
                    </p>
                  </div>
                ) : (
                  offers.map((offer) => {
                    const diff = offer.proposedFare - activeRequest.offeredFare;
                    return (
                      <div
                        key={offer.id}
                        className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 transition-all hover:border-slate-300"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-extrabold text-slate-900 truncate">
                                كابتن {offer.driverName}
                              </span>
                              {offer.source === 'live_driver' && (
                                <span className="text-[11px] font-bold text-amber-700">
                                  · عرض حي من الكابتن
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 truncate">
                              {offer.carModel} ({offer.carColor}) · لوحة {offer.plateNumber}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-slate-600 mt-1">
                              <span className="flex items-center gap-0.5 font-bold text-amber-600 font-mono-num">
                                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                {offer.rating}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num">{offer.totalTrips} مشوار</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-slate-800 font-mono-num">
                                يصل خلال {offer.etaMinutes} دقائق
                              </span>
                            </div>
                          </div>

                          <div className="text-left shrink-0">
                            <div className="text-xl font-extrabold text-slate-900 font-mono-num">
                              {offer.proposedFare} <span className="text-xs font-bold">ج.م</span>
                            </div>
                            <div
                              className={`text-[11px] font-bold mt-0.5 ${
                                diff <= 0 ? 'text-emerald-600' : 'text-amber-600'
                              }`}
                            >
                              {diff <= 0 ? 'وافق على سعرك' : `+${diff} ج.م زيادة`}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => onAcceptOffer(offer)}
                            className="col-span-2 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer transition-colors"
                          >
                            قبول العرض
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeclineOffer(offer.id)}
                            className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-700 text-sm font-semibold cursor-pointer transition-colors"
                          >
                            رفض
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* SCREEN 3: ACTIVE TRIP & RATING */}
          {isActiveTrip && activeRequest && activeRequest.assignedOffer && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-700">حالة المشوار الحالي</span>
                  <span className="text-sm font-extrabold text-emerald-700 font-mono-num">
                    {activeRequest.finalFare ?? activeRequest.assignedOffer.proposedFare} ج.م (كاش)
                  </span>
                </div>

                <div className="space-y-2.5 pt-1">
                  {TRIP_STEPS.map((step, idx) => {
                    const isDone = idx < currentStepIdx;
                    const isCurrent = idx === currentStepIdx;
                    return (
                      <div key={step.status} className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                            isDone
                              ? 'bg-emerald-600 text-white'
                              : isCurrent
                              ? 'bg-slate-900 text-lime-400 ring-4 ring-emerald-100'
                              : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {isDone ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-sm font-bold ${
                              isCurrent
                                ? 'text-slate-900'
                                : isDone
                                ? 'text-emerald-700'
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
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center font-extrabold text-lg shrink-0">
                    {activeRequest.assignedOffer.driverName.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 truncate">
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
                    className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4 text-emerald-600" />
                    <span>محادثة الكابتن ({activeRequest.chatMessages.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCallToast(true);
                      setTimeout(() => setShowCallToast(false), 3000);
                    }}
                    className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Phone className="w-4 h-4 text-slate-700" />
                    <span>اتصال بالكابتن</span>
                  </button>
                </div>

                {showCallToast && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 text-center">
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
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-white border border-slate-200 text-slate-800'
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

                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                      {['أنا عند البوابة', 'وصلت فين يا كابتن؟', 'تمام في انتظارك'].map(
                        (quick) => (
                          <button
                            key={quick}
                            type="button"
                            onClick={() => onSendChat(quick, 'passenger')}
                            className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {quick}
                          </button>
                        )
                      )}
                    </div>

                    <form onSubmit={handleSendChatSubmit} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder="اكتب رسالة للكابتن..."
                        className="flex-1 h-10 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="submit"
                        aria-label="إرسال"
                        className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {activeRequest.status !== 'completed' && (
                <div className="bg-slate-100 rounded-2xl p-3.5 border border-slate-200 space-y-2">
                  <div className="text-[11px] font-bold text-slate-600">
                    تنفيذ خطوات المشوار يتم من واجهة الكابتن (أو عبر المحاكاة السريعة):
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onSwitchToDriver}
                      className="flex-1 h-10 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer transition-colors"
                    >
                      انتقل لواجهة الكابتن للتنفيذ
                    </button>
                    {activeRequest.status === 'driver_assigned' && (
                      <button
                        type="button"
                        onClick={() => onAdvanceTripStatus('arrived')}
                        className="h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800 cursor-pointer"
                      >
                        تحديث: وصل
                      </button>
                    )}
                    {activeRequest.status === 'arrived' && (
                      <button
                        type="button"
                        onClick={() => onAdvanceTripStatus('in_progress')}
                        className="h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800 cursor-pointer"
                      >
                        تحديث: بدأت
                      </button>
                    )}
                    {activeRequest.status === 'in_progress' && (
                      <button
                        type="button"
                        disabled={completingTripId === activeRequest.id}
                        onClick={() => {
                          setCompletingTripId(activeRequest.id);
                          onAdvanceTripStatus('completed');
                        }}
                        className={`h-10 px-3 rounded-xl text-white text-xs font-bold transition-colors ${
                          completingTripId === activeRequest.id
                            ? 'bg-emerald-400 cursor-not-allowed'
                            : 'bg-emerald-600 hover:bg-emerald-500 cursor-pointer'
                        }`}
                      >
                        {completingTripId === activeRequest.id ? 'جاري الإنهاء...' : 'إنهاء الرحلة'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {activeRequest.status === 'completed' && (
                <div className="bg-white rounded-2xl border-2 border-emerald-500 p-4 space-y-4">
                  <div className="text-center space-y-1">
                    <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                    <h3 className="text-base font-extrabold text-slate-900">
                      حمداً لله على السلامة!
                    </h3>
                    <p className="text-xs text-slate-500">
                      المبلغ المطلوب دفعه كاش للكابتن:{' '}
                      <strong className="text-slate-900 font-mono-num">
                        {activeRequest.finalFare ?? activeRequest.assignedOffer.proposedFare} ج.م
                      </strong>
                    </p>
                  </div>

                  <div className="space-y-2 text-center">
                    <div className="text-xs font-bold text-slate-700">قيّم تجربتك مع الكابتن</div>
                    <div className="flex items-center justify-center gap-2">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRatingStars(star)}
                          className="p-1.5 cursor-pointer transition-transform hover:scale-110"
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
                  </div>

                  <textarea
                    rows={2}
                    value={ratingComment}
                    onChange={(e) => setRatingComment(e.target.value)}
                    placeholder="أضف تعليقاً عن الرحلة (اختياري)..."
                    className="w-full p-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-500"
                  />

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSubmitRating(ratingStars, ratingComment);
                        setRatingStars(5);
                        setRatingComment('');
                        setCompletingTripId(null);
                      }}
                      className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer"
                    >
                      إرسال التقييم والعودة للرئيسية
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRatingStars(5);
                        setRatingComment('');
                        setCompletingTripId(null);
                        onSkipRating();
                      }}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      تخطي التقييم والعودة للرئيسية
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Desktop Companion Panel */}
      <aside className="hidden lg:flex flex-1 max-w-xl flex-col gap-5">
        <RouteSchematic
          tripScope={activeRequest?.tripScope || tripScope}
          pickupCenterId={activeRequest?.pickupCenterId || pickupCenterId}
          pickupDistrict={activeRequest?.pickupDistrict || pickupDistrict}
          pickupLandmark={activeRequest?.pickupLandmark || pickupLandmark}
          dropoffCenterId={activeRequest?.dropoffCenterId || effectiveDropoffCenterId}
          dropoffDistrict={activeRequest?.dropoffDistrict || dropoffDistrict}
          dropoffLandmark={activeRequest?.dropoffLandmark || dropoffLandmark}
          distanceKm={activeRequest?.distanceKm || routeEst.distanceKm}
          estimatedMinutes={activeRequest?.estimatedMinutes || routeEst.estimatedMinutes}
          isActiveTrip={Boolean(isActiveTrip)}
        />

        {/* Kafr El-Sheikh Fair Pricing Matrix Breakdown */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-900">
              مصفوفة التسعير المحلي في كفر الشيخ
            </h2>
            <span className="text-xs font-semibold text-emerald-700">
              تسعير واقعي بدون خرائط مدفوعة
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-xs text-slate-500">المسافة التقديرية</div>
              <div className="text-lg font-extrabold text-slate-900 font-mono-num mt-0.5">
                {activeRequest?.distanceKm || routeEst.distanceKm} كم
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-xs text-slate-500">السعر العادل</div>
              <div className="text-lg font-extrabold text-emerald-700 font-mono-num mt-0.5">
                {activeRequest?.fairPrice || fairPrice} ج.م
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-xs text-slate-500">الكباتن المتاحون</div>
              <div className="text-lg font-extrabold text-slate-900 font-mono-num mt-0.5">
                {onlineCompatibleDriversCount} كابتن
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-600 pt-2 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">توكتوك (داخلي فقط)</span>
              <span className="font-mono-num font-bold">10 – 25 ج.م</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">موتوسيكل (داخلي / مراكز)</span>
              <span className="font-mono-num font-bold">يبدأ من 15 ج.م</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">سيارة ملاكي (داخلي / بين المراكز)</span>
              <span className="font-mono-num font-bold">25 ج.م داخلي · 70–250 ج.م سفر</span>
            </div>
          </div>
        </div>

        {/* Live Ecosystem Sync Info */}
        <div className="bg-slate-900 text-slate-100 rounded-2xl p-5 space-y-3 border border-slate-800">
          <div className="flex items-center gap-2 text-amber-400 text-sm font-bold">
            <Sparkles className="w-4 h-4" />
            <span>شبكة مراكز محافظة كفر الشيخ (11 مركزاً ومدينة)</span>
          </div>
          <ul className="text-xs text-slate-300 space-y-2 leading-relaxed">
            <li className="flex items-start gap-2">
              <UserCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                التغطية تشمل مدينة كفر الشيخ، دسوق، بيلا، الحامول، بلطيم ومصيف بلطيم، سيدي سالم،
                قلين، فوه، مطوبس، الرياض، وسيدي غازي.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                كل طلب تنشئه يظهر فوراً في <strong>واجهة الكابتن</strong>، وعند إنهاء المشوار
                تُخصم عمولة المنصة ({settings.commissionRate}%) تلقائياً في{' '}
                <strong>لوحة تحكم الإدارة والمحاسبة</strong>.
              </span>
            </li>
          </ul>
        </div>
      </aside>

      {/* SOS Safety Modal */}
      {showSOSModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-600 font-extrabold">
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
              بيانات مشوارك في كفر الشيخ موثقة. في حالة الطوارئ تواصل مباشرة مع الجهات المختصة:
            </p>
            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between font-bold text-rose-900">
                <span>شرطة النجدة المصرية</span>
                <span className="font-mono-num text-base">122</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between font-bold text-slate-900">
                <span>هيئة الإسعاف المصرية</span>
                <span className="font-mono-num text-base">123</span>
              </div>
              {activeRequest?.assignedOffer && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 space-y-1">
                  <div>الكابتن: {activeRequest.assignedOffer.driverName}</div>
                  <div>المركبة: {activeRequest.assignedOffer.carModel}</div>
                  <div>رقم اللوحة: {activeRequest.assignedOffer.plateNumber}</div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowSOSModal(false)}
              className="w-full h-11 rounded-xl bg-slate-900 text-white text-sm font-bold cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
