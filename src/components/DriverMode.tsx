import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crosshair,
  KeyRound,
  Loader2,
  MapPin,
  MessageCircle,
  MessageSquare,
  Navigation,
  Package,
  Plus,
  Power,
  Receipt,
  RotateCcw,
  Send,
  Star,
  Upload,
  User,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import {
  KFS_CENTERS,
  VEHICLE_OPTIONS,
  getCenterById,
  getVehicleOption,
  isDriverWalletBlocked,
} from '../data/kfsLocations';
import { isWithinKafrElSheikh, reverseGeocodeKfs } from '../data/kfsPlaces';
import {
  KFS_ADMIN_CENTERS_VECTOR,
  KfsZoneNode,
  evaluateCaptainProximity,
  getZonesByCenterId,
  resolveCaptainCoordinates,
} from '../data/kfsVectorZones';
import { readImageFileAsDataUrl } from '../lib/gsheetsSync';
import {
  Driver,
  PlatformSettings,
  RideRequest,
  TripReceipt,
  TripStatus,
  VehicleType,
  WalletTransaction,
} from '../types';
import { KafrElSheikhVectorMap } from './KafrElSheikhVectorMap';
import { RouteSchematic } from './RouteSchematic';
import { VehicleIcon } from './VehicleIcon';

interface DriverModeProps {
  drivers: Driver[];
  selectedDriverId: string;
  onSelectDriverId: (id: string) => void;
  onToggleOnline: (driverId: string) => void;
  onUpdateDriverLocation: (
    driverId: string,
    location: {
      zoneId: string;
      zoneName: string;
      centerName: string;
      lat: number;
      lng: number;
    }
  ) => void;
  onRegisterDriver: (payload: {
    name: string;
    phone: string;
    centerName: string;
    vehicleType: VehicleType;
    carModel: string;
    plateNumber: string;
    carColor: string;
    licenseImageDataUrl?: string;
    licenseFileName?: string;
  }) => void;
  openRequests: RideRequest[];
  activeDriverTrip: RideRequest | null;
  settings: PlatformSettings;
  transactions: WalletTransaction[];
  lastReceipt: TripReceipt | null;
  onClearReceipt: () => void;
  onAcceptAtPassengerPrice: (request: RideRequest, driver: Driver) => void;
  onSendCounterOffer: (request: RideRequest, driver: Driver, proposedFare: number) => void;
  onUpdateTripStatus: (requestId: string, nextStatus: TripStatus) => void;
  onVerifyDeliveryOtpAndComplete: (
    requestId: string,
    enteredOtp: string
  ) => { ok: boolean; error?: string };
  onFailDeliveryAndReturn: (
    requestId: string,
    reason: string,
    returnFee: number
  ) => void;
  onSendChat: (requestId: string, text: string, sender: 'passenger' | 'driver') => void;
  onSwitchToAdmin: () => void;
  onSwitchToPassenger: () => void;
  onReplenishRequests: () => void;
  submittedOfferRequestIds: string[];
}

export const DriverMode: React.FC<DriverModeProps> = ({
  drivers,
  selectedDriverId,
  onSelectDriverId,
  onToggleOnline,
  onUpdateDriverLocation,
  onRegisterDriver,
  openRequests,
  activeDriverTrip,
  settings,
  transactions,
  lastReceipt,
  onClearReceipt,
  onAcceptAtPassengerPrice,
  onSendCounterOffer,
  onUpdateTripStatus,
  onVerifyDeliveryOtpAndComplete,
  onFailDeliveryAndReturn,
  onSendChat,
  onSwitchToAdmin,
  onSwitchToPassenger,
  onReplenishRequests,
  submittedOfferRequestIds,
}) => {
  const currentDriver = drivers.find((d) => d.id === selectedDriverId) || drivers[0];
  const [counterOfferByReq, setCounterOfferByReq] = useState<Record<string, number>>({});
  const [expandedCounterReq, setExpandedCounterReq] = useState<string | null>(null);
  const [counterError, setCounterError] = useState<string | null>(null);
  const [completingTripId, setCompletingTripId] = useState<string | null>(null);
  const [chatText, setChatText] = useState('');
  const [showChat, setShowChat] = useState(false);

  // Captain Active Location & Proximity Radius State
  const matchRadiusKm = settings.captainMatchRadiusKm ?? 10;
  const captainCoords = useMemo(
    () => resolveCaptainCoordinates(currentDriver),
    [currentDriver]
  );
  const captainZonesInCenter = useMemo(
    () => getZonesByCenterId(captainCoords.centerId),
    [captainCoords.centerId]
  );
  const [showCaptainMapPicker, setShowCaptainMapPicker] = useState(false);
  const [isLocatingCaptainGps, setIsLocatingCaptainGps] = useState(false);
  const [captainLocationNotice, setCaptainLocationNotice] = useState<string | null>(null);

  // Delivery OTP & Return states
  const [otpInput, setOtpInput] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [showFailReturnBox, setShowFailReturnBox] = useState(false);
  const [failReason, setFailReason] = useState('المستلم لا يرد على الهاتف');
  const [returnFee, setReturnFee] = useState(15);

  // Driver Registration Modal
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCenter, setRegCenter] = useState(KFS_CENTERS[0].name);
  const [regVehicleType, setRegVehicleType] = useState<VehicleType>('toktok');
  const [regModel, setRegModel] = useState('');
  const [regPlate, setRegPlate] = useState('');
  const [regColor, setRegColor] = useState('فضي');
  const [regLicenseDataUrl, setRegLicenseDataUrl] = useState('');
  const [regLicenseName, setRegLicenseName] = useState('');
  const [regFileError, setRegFileError] = useState<string | null>(null);

  // Wallet Top-Up Modal (01022628521)
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState<number>(100);
  const [topUpReference, setTopUpReference] = useState<string>('');
  const [copiedPhone, setCopiedPhone] = useState(false);

  const COLLECTION_NUMBER = '01022628521';

  const handleRegLicenseChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRegFileError(null);
    const res = await readImageFileAsDataUrl(file);
    if (!res.ok) {
      setRegFileError(res.error);
      return;
    }
    setRegLicenseDataUrl(res.dataUrl);
    setRegLicenseName(res.fileName);
  };

  const handleCopyCollectionNumber = async () => {
    try {
      await navigator.clipboard.writeText(COLLECTION_NUMBER);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2500);
    } catch {
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2500);
    }
  };

  const isWalletInsufficient = isDriverWalletBlocked(
    currentDriver.walletBalance,
    settings.minWalletLimit
  );
  const isSuspended = currentDriver.status === 'suspended';
  const isBlocked = isWalletInsufficient || isSuspended;

  const driverRecentTx = transactions
    .filter((tx) => tx.driverId === currentDriver.id)
    .slice(0, 5);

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

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regPhone.trim() || !regModel.trim() || !regPlate.trim()) return;
    onRegisterDriver({
      name: regName.trim(),
      phone: regPhone.trim(),
      centerName: regCenter,
      vehicleType: regVehicleType,
      carModel: regModel.trim(),
      plateNumber: regPlate.trim(),
      carColor: regColor.trim() || 'أبيض',
      licenseImageDataUrl: regLicenseDataUrl || undefined,
      licenseFileName: regLicenseName || undefined,
    });
    setShowRegisterModal(false);
    setRegName('');
    setRegPhone('');
    setRegModel('');
    setRegPlate('');
    setRegLicenseDataUrl('');
    setRegLicenseName('');
    setRegFileError(null);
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

  const handleCaptainGps = () => {
    setCaptainLocationNotice(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setCaptainLocationNotice('تعذر الوصول للـ GPS — اختر مركزك وقريتك من القائمة أو الخريطة.');
      return;
    }
    setIsLocatingCaptainGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        if (!isWithinKafrElSheikh(latitude, longitude)) {
          setIsLocatingCaptainGps(false);
          setCaptainLocationNotice('موقعك الحالي خارج نطاق محافظة كفر الشيخ — حدد منطقتك يدوياً.');
          return;
        }
        const resolved = await reverseGeocodeKfs(latitude, longitude, 'gps');
        setIsLocatingCaptainGps(false);
        onUpdateDriverLocation(currentDriver.id, {
          zoneId: resolved.id,
          zoneName: resolved.name,
          centerName: resolved.centerName,
          lat: resolved.lat,
          lng: resolved.lng,
        });
      },
      () => {
        setIsLocatingCaptainGps(false);
        setCaptainLocationNotice('تعذر تحديد GPS تلقائياً — اختر مركزك وقريتك من القائمة أو الخريطة.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const whatsappMessage = [
    `مرحباً إدارة Twsila (أحمد عبدالحميد)، أرغب في تأكيد شحن محفظتي:`,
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

  const whatsappUrl = `https://wa.me/201022628521?text=${encodeURIComponent(whatsappMessage)}`;

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6 flex flex-col lg:flex-row items-start justify-center gap-6">
      {/* Mobile Native Driver Shell */}
      <div className="w-full lg:w-[440px] shrink-0 bg-white sm:rounded-[28px] sm:border sm:border-slate-200 sm:shadow-xl overflow-hidden flex flex-col min-h-[calc(100vh-3.5rem)] sm:min-h-[760px] sm:max-h-[840px]">
        {/* Driver Top Header & Wallet */}
        <div className="bg-[#0B0F19] text-white p-4 space-y-3 shrink-0 border-b border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-lime-400 text-slate-950 flex items-center justify-center font-extrabold text-sm shrink-0">
                <VehicleIcon type={currentDriver.vehicleType} className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <label htmlFor="driver-select" className="sr-only">
                  اختر حساب الكابتن للتجربة
                </label>
                <select
                  id="driver-select"
                  value={currentDriver.id}
                  onChange={(e) => onSelectDriverId(e.target.value)}
                  className="w-full bg-slate-800 text-white text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400"
                >
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} · {getVehicleOption(d.vehicleType).shortName} ({d.walletBalance} ج.م)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowRegisterModal(true)}
              title="تسجيل كابتن جديد"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-400 cursor-pointer shrink-0"
            >
              <UserPlus className="w-4 h-4" />
            </button>

            {/* Online/Offline Switch */}
            <button
              type="button"
              disabled={isBlocked}
              onClick={() => onToggleOnline(currentDriver.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isBlocked
                  ? 'bg-rose-950 text-rose-300 border border-rose-800 cursor-not-allowed'
                  : currentDriver.isOnline
                  ? 'bg-lime-400 text-slate-950 hover:bg-lime-300'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>
                {isBlocked
                  ? 'حساب مقيد'
                  : currentDriver.isOnline
                  ? 'متاح'
                  : 'غير متاح'}
              </span>
            </button>
          </div>

          {/* Wallet Balance Bar */}
          <div className="bg-slate-900 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 border border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <Wallet
                className={`w-4 h-4 shrink-0 ${
                  isWalletInsufficient ? 'text-rose-400' : 'text-lime-400'
                }`}
              />
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400 truncate">
                  رصيد المحفظة · {currentVehicleOpt.shortName} ·{' '}
                  <span
                    className={
                      currentDriver.docStatus === 'verified'
                        ? 'text-lime-400'
                        : currentDriver.docStatus === 'rejected'
                        ? 'text-rose-400'
                        : 'text-amber-300'
                    }
                  >
                    {currentDriver.docStatus === 'verified'
                      ? 'مستند موثق'
                      : currentDriver.docStatus === 'rejected'
                      ? 'مستند مرفوض'
                      : 'مراجعة الرخصة'}
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-base font-extrabold font-mono-num ${
                      isWalletInsufficient ? 'text-rose-400' : 'text-white'
                    }`}
                  >
                    {currentDriver.walletBalance} ج.م
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono-num">
                    (الحد: {settings.minWalletLimit})
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowTopUpModal(true)}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-lime-400 hover:bg-lime-300 text-slate-950 text-xs font-black whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>شحن المحفظة</span>
            </button>
          </div>

          {/* Captain Active Zone & Proximity Selector */}
          <div className="bg-slate-900 rounded-xl p-3 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-[#A6E22E] shrink-0" />
                <span className="text-[11px] font-bold text-slate-300 truncate">
                  منطقتك: <strong className="text-white">{captainCoords.zoneLabel}</strong>
                </span>
              </div>
              <span className="text-[10px] font-black font-mono-num px-2 py-0.5 rounded-md bg-[#A6E22E]/20 text-[#A6E22E] shrink-0">
                نطاق {matchRadiusKm} كم
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label="المركز الحالي للكابتن"
                value={captainCoords.centerId}
                onChange={(e) => handleCaptainCenterChange(e.target.value)}
                className="w-full h-9 px-2 rounded-lg bg-slate-800 border border-slate-700 text-white text-[11px] font-bold focus:outline-none focus:border-[#A6E22E]"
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
                className="w-full h-9 px-2 rounded-lg bg-slate-800 border border-slate-700 text-white text-[11px] font-bold focus:outline-none focus:border-[#A6E22E]"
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
                className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-[#A6E22E] flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                {isLocatingCaptainGps ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Crosshair className="w-3.5 h-3.5" />
                )}
                <span>تحديد موقعي GPS</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCaptainMapPicker((v) => !v)}
                className={`lg:hidden h-8 px-2.5 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  showCaptainMapPicker
                    ? 'bg-[#A6E22E] text-[#0B0F19] border-[#A6E22E]'
                    : 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{showCaptainMapPicker ? 'إخفاء الخريطة' : 'اختر على الخريطة'}</span>
              </button>
              <div className="hidden lg:flex items-center justify-center text-[10px] font-semibold text-slate-400">
                أو اضغط مباشرة على الخريطة ←
              </div>
            </div>

            {captainLocationNotice && (
              <p className="text-[11px] font-bold text-amber-300 leading-snug">
                {captainLocationNotice}
              </p>
            )}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50">
          {showCaptainMapPicker && (
            <div className="lg:hidden">
              <KafrElSheikhVectorMap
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
                onSelectZoneNode={(node) => handleCaptainZoneNodeSelect(node)}
                onQuickGps={handleCaptainGps}
                isLocatingGps={isLocatingCaptainGps}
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
                    به ({settings.minWalletLimit} ج.م). حوّل على {COLLECTION_NUMBER} وأرسل الإيصال.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShowTopUpModal(true)}
                  className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  شحن المحفظة الآن
                </button>
                <button
                  type="button"
                  onClick={onSwitchToAdmin}
                  className="h-10 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  اعتماد من الإدارة
                </button>
              </div>
            </div>
          )}

          {isSuspended && !isWalletInsufficient && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-rose-900 font-extrabold text-sm">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <span>تم إيقاف حساب الكابتن مؤقتاً</span>
              </div>
              <p className="text-xs text-rose-700">
                يرجى تفعيل الحساب من جدول إدارة الكباتن في لوحة الإدارة.
              </p>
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

              <div className="text-xs text-slate-500">
                {lastReceipt.pickupLabel} ← {lastReceipt.dropoffLabel}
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
            </div>
          )}

          {/* ACTIVE ASSIGNED RIDE OR PARCEL DELIVERY EXECUTION */}
          {activeDriverTrip &&
          activeDriverTrip.status !== 'completed' &&
          activeDriverTrip.status !== 'delivered' &&
          activeDriverTrip.status !== 'returned' ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                    {activeDriverTrip.serviceType === 'delivery' && (
                      <Package className="w-3.5 h-3.5 text-amber-600" />
                    )}
                    <span>
                      {activeDriverTrip.serviceType === 'delivery'
                        ? 'توصيل طرد نشط قيد التنفيذ'
                        : 'مشوار نشط قيد التنفيذ'}
                    </span>
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900 mt-0.5">
                    {activeDriverTrip.serviceType === 'delivery'
                      ? `المرسل: ${activeDriverTrip.passengerName}`
                      : `الراكب: ${activeDriverTrip.passengerName}`}
                  </h2>
                </div>
                <div className="text-left">
                  <div className="text-xs text-slate-500">الأجرة المتفق عليها</div>
                  <div className="text-xl font-extrabold text-emerald-700 font-mono-num">
                    {activeDriverTrip.finalFare ?? activeDriverTrip.offeredFare} ج.م
                  </div>
                </div>
              </div>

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

              {/* Execution buttons split cleanly by Ride vs Parcel Delivery */}
              {activeDriverTrip.serviceType === 'delivery' ? (
                <div className="space-y-2.5">
                  {activeDriverTrip.status === 'driver_assigned' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'arrived_pickup')}
                      className="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer transition-colors"
                    >
                      وصلت لموقع استلام الطرد
                    </button>
                  )}

                  {activeDriverTrip.status === 'arrived_pickup' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'picked_up')}
                      className="w-full h-12 rounded-xl bg-lime-400 hover:bg-lime-300 text-slate-950 text-sm font-black cursor-pointer transition-colors"
                    >
                      تأكيد استلام الطرد من المرسل
                    </button>
                  )}

                  {activeDriverTrip.status === 'picked_up' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'in_transit')}
                      className="w-full h-12 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-extrabold cursor-pointer transition-colors"
                    >
                      بدأت التوصيل في الطريق للمستلم
                    </button>
                  )}

                  {activeDriverTrip.status === 'in_transit' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'arrived_dropoff')}
                      className="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 text-lime-400 text-sm font-extrabold cursor-pointer transition-colors"
                    >
                      وصلت للمستلم (طلب كود التسليم OTP)
                    </button>
                  )}

                  {activeDriverTrip.status === 'arrived_dropoff' && (
                    <div className="p-3.5 rounded-xl bg-slate-900 text-white space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold flex items-center gap-1.5 text-lime-400">
                          <KeyRound className="w-4 h-4" />
                          <span>أدخل كود تأكيد المستلم (4 أرقام)</span>
                        </span>
                        {activeDriverTrip.otpCode && (
                          <span className="text-[10px] text-slate-400 font-mono-num">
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
                          className="w-28 h-11 text-center text-lg font-mono-num font-black tracking-widest rounded-xl bg-slate-800 border border-slate-700 text-lime-400 focus:outline-none focus:border-lime-400"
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
                          className="flex-1 h-11 rounded-xl bg-lime-400 hover:bg-lime-300 text-slate-950 text-xs font-black cursor-pointer"
                        >
                          تأكيد التسليم والتحصيل
                        </button>
                      </div>

                      {otpError && (
                        <p className="text-xs font-bold text-rose-400">{otpError}</p>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowFailReturnBox((v) => !v)}
                        className="w-full h-9 rounded-lg border border-rose-500/40 bg-rose-950/40 hover:bg-rose-950 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>تعذر التسليم / بدء إرجاع الطرد</span>
                      </button>

                      {showFailReturnBox && (
                        <div className="p-2.5 rounded-xl bg-slate-800 border border-slate-700 space-y-2 text-xs">
                          <select
                            value={failReason}
                            onChange={(e) => setFailReason(e.target.value)}
                            className="w-full h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs"
                          >
                            <option value="المستلم لا يرد على الهاتف">المستلم لا يرد على الهاتف</option>
                            <option value="رفض المستلم استلام الطرد">رفض المستلم استلام الطرد</option>
                            <option value="العنوان غير دقيق / تعذر الوصول">العنوان غير دقيق / تعذر الوصول</option>
                          </select>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-300">رسوم الإرجاع (ج.م):</span>
                            <input
                              type="number"
                              min={0}
                              step={5}
                              value={returnFee}
                              onChange={(e) =>
                                setReturnFee(Math.max(0, Number(e.target.value) || 0))
                              }
                              className="w-24 h-8 px-2 text-center rounded-lg bg-slate-900 border border-slate-700 text-white font-mono-num font-bold"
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
                        className="w-full h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                      >
                        تأكيد تسليم المرتجع للمرسل ({activeDriverTrip.returnFee ?? 10} ج.م)
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {activeDriverTrip.status === 'driver_assigned' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'arrived')}
                      className="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer transition-colors"
                    >
                      وصلت للراكب (إشعار الراكب بالوصول)
                    </button>
                  )}

                  {activeDriverTrip.status === 'arrived' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTripStatus(activeDriverTrip.id, 'in_progress')}
                      className="w-full h-12 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-extrabold cursor-pointer transition-colors"
                    >
                      بدء المشوار الآن
                    </button>
                  )}

                  {activeDriverTrip.status === 'in_progress' && (
                    <button
                      type="button"
                      disabled={completingTripId === activeDriverTrip.id}
                      onClick={() => {
                        setCompletingTripId(activeDriverTrip.id);
                        onUpdateTripStatus(activeDriverTrip.id, 'completed');
                      }}
                      className={`w-full h-12 rounded-xl text-white text-sm font-extrabold transition-colors shadow-lg shadow-emerald-600/20 ${
                        completingTripId === activeDriverTrip.id
                          ? 'bg-emerald-400 cursor-not-allowed'
                          : 'bg-emerald-600 hover:bg-emerald-500 cursor-pointer'
                      }`}
                    >
                      {completingTripId === activeDriverTrip.id
                        ? 'جاري تسوية المشوار...'
                        : `إنهاء المشوار وتحصيل الكاش (${
                            activeDriverTrip.finalFare ?? activeDriverTrip.offeredFare
                          } ج.م)`}
                    </button>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowChat((v) => !v)}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  <span>محادثة الراكب ({activeDriverTrip.chatMessages.length})</span>
                </button>

                {showChat && (
                  <div className="space-y-2">
                    <div className="max-h-36 overflow-y-auto space-y-1.5 p-2 bg-slate-50 rounded-xl">
                      {activeDriverTrip.chatMessages.length === 0 ? (
                        <p className="text-[11px] text-slate-400 text-center py-2">
                          لا توجد رسائل بعد
                        </p>
                      ) : (
                        activeDriverTrip.chatMessages.map((msg) => (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${
                              msg.sender === 'driver' ? 'items-start' : 'items-end'
                            }`}
                          >
                            <div
                              className={`px-3 py-1.5 rounded-xl text-xs ${
                                msg.sender === 'driver'
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-white border border-slate-200 text-slate-800'
                              }`}
                            >
                              {msg.text}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!chatText.trim()) return;
                        onSendChat(activeDriverTrip.id, chatText.trim(), 'driver');
                        setChatText('');
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder="أرسل رسالة للراكب..."
                        className="flex-1 h-10 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-slate-900"
                      />
                      <button
                        type="submit"
                        aria-label="إرسال"
                        className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* AVAILABLE RIDE REQUESTS FEED */
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-extrabold text-slate-900">
                  طلبات قريبة في نطاقك ({openRequests.length})
                </h2>
                {!currentDriver.isOnline && !isBlocked ? (
                  <span className="text-[11px] font-bold text-amber-700">
                    أنت غير متاح حالياً
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-slate-500">
                    ضمن {matchRadiusKm} كم
                  </span>
                )}
              </div>

              {!currentDriver.isOnline && !isBlocked ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3">
                  <Power className="w-9 h-9 text-slate-400 mx-auto" />
                  <div className="text-sm font-extrabold text-slate-900">
                    وضع الاستقبال متوقف
                  </div>
                  <p className="text-xs text-slate-500">
                    قم بتفعيل زر «متاح» بالأعلى لعرض طلبات الركاب القريبة.
                  </p>
                </div>
              ) : openRequests.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3">
                  <Clock className="w-8 h-8 text-slate-400 mx-auto" />
                  <div className="text-sm font-bold text-slate-800">
                    لا توجد طلبات قريبة حالياً لفئة {currentVehicleOpt.shortName}
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    يتم عرض طلبات «{currentVehicleOpt.shortName}» القريبة من موقعك الحالي ({captainCoords.zoneLabel} · نطاق {matchRadiusKm} كم) فقط. يمكنك تغيير منطقتك من الأعلى أو تجربة طلب جديد من واجهة الراكب.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onReplenishRequests}
                      className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                    >
                      جلب طلبات جديدة
                    </button>
                    <button
                      type="button"
                      onClick={onSwitchToPassenger}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                    >
                      اطلب مشواراً من واجهة الراكب
                    </button>
                  </div>
                </div>
              ) : (
                openRequests.map((req) => {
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

                  return (
                    <div
                      key={req.id}
                      className={`bg-white rounded-2xl border p-4 space-y-3 ${
                        req.isFromPassengerMode
                          ? 'border-emerald-400 shadow-sm'
                          : 'border-slate-200'
                      }`}
                    >
                      {/* Distance from Captain Banner */}
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#A6E22E]/20 border border-[#A6E22E]/50 text-[11px] font-extrabold text-[#0B0F19]">
                        <span className="flex items-center gap-1.5 truncate">
                          <Navigation className="w-3.5 h-3.5 text-[#5D8A0A] shrink-0" />
                          <span className="truncate">
                            يبعد عنك{' '}
                            <span className="font-mono-num">{proximity.distanceKm} كم</span> ·{' '}
                            {pickupCenter.name} - {req.pickupDistrict}
                          </span>
                        </span>
                        {proximity.sameCenter && (
                          <span className="text-[10px] font-black text-[#4D7805] shrink-0">
                            نفس المركز
                          </span>
                        )}
                      </div>

                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {req.serviceType === 'delivery' && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-black">
                                <Package className="w-3 h-3" />
                                <span>طرد / أمانة</span>
                              </span>
                            )}
                            <span className="text-sm font-extrabold text-slate-900 flex items-center gap-1">
                              <User className="w-3.5 h-3.5 text-slate-500" />
                              {req.passengerName}
                            </span>
                            <span className="text-xs font-bold text-amber-600 font-mono-num flex items-center gap-0.5">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              {req.passengerRating}
                            </span>
                            {req.isFromPassengerMode && (
                              <span className="text-[11px] font-bold text-emerald-700">
                                · طلب حي
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 flex-wrap">
                            <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                              <VehicleIcon type={req.vehicleType} className="w-3.5 h-3.5" />
                              {reqVehicle.shortName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {req.tripScope === 'internal' ? 'مشوار داخلي' : 'بين المراكز'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">المشوار {req.distanceKm} كم</span>
                            {req.serviceType === 'delivery' && req.codEnabled && req.codAmount ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-0.5 font-extrabold text-amber-800 font-mono-num">
                                  <Banknote className="w-3 h-3" />
                                  COD {req.codAmount} ج.م
                                </span>
                              </>
                            ) : null}
                          </div>
                        </div>

                        <div className="text-left shrink-0">
                          <div className="text-xl font-extrabold text-emerald-700 font-mono-num">
                            {req.offeredFare} <span className="text-xs font-bold">ج.م</span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono-num">
                            العادل: {req.fairPrice} ج.م
                          </div>
                        </div>
                      </div>

                      {req.serviceType === 'delivery' && req.parcelSummary && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-950">
                          {req.parcelSummary} · المستلم: {req.recipientName}
                        </div>
                      )}

                      <div className="bg-slate-50 rounded-xl p-2.5 space-y-1.5 text-xs border border-slate-100">
                        <div className="flex items-start gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900">
                              {pickupCenter.name} · {req.pickupDistrict}
                            </span>
                            {req.pickupLandmark && (
                              <span className="text-slate-500"> — {req.pickupLandmark}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-start gap-2">
                          <MapPin className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900">
                              {dropoffCenter.name} · {req.dropoffDistrict}
                            </span>
                            {req.dropoffLandmark && (
                              <span className="text-slate-500"> — {req.dropoffLandmark}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {req.notes && (
                        <div className="text-[11px] text-slate-600">ملاحظة: {req.notes}</div>
                      )}

                      {isToktokIntercityBlocked ? (
                        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900">
                          مشوار سفر بين المراكز — غير متاح لفئة التوكتوك
                        </div>
                      ) : alreadyOffered ? (
                        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" />
                            تم إرسال عرضك للراكب
                          </span>
                          <button
                            type="button"
                            onClick={onSwitchToPassenger}
                            className="text-xs font-bold text-emerald-900 underline cursor-pointer"
                          >
                            قبول من واجهة الراكب
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={isBlocked}
                              onClick={() => onAcceptAtPassengerPrice(req, currentDriver)}
                              className={`h-11 rounded-xl text-xs font-black transition-colors ${
                                isBlocked
                                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                  : 'bg-lime-400 hover:bg-lime-300 text-slate-950 cursor-pointer'
                              }`}
                            >
                              قبول بسعر الراكب ({req.offeredFare} ج.م)
                            </button>
                            <button
                              type="button"
                              disabled={isBlocked}
                              onClick={() =>
                                setExpandedCounterReq(isCounterOpen ? null : req.id)
                              }
                              className={`h-11 rounded-xl border text-xs font-bold transition-colors ${
                                isBlocked
                                  ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                  : isCounterOpen
                                  ? 'bg-slate-900 text-white border-slate-900 cursor-pointer'
                                  : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50 cursor-pointer'
                              }`}
                            >
                              تقديم عرض سعر آخر
                            </button>
                          </div>

                          {isCounterOpen && !isBlocked && (
                            <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor={`counter-input-${req.id}`}
                                  className="text-xs font-bold text-slate-700"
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
                                  className="w-24 h-9 px-2 text-center rounded-lg bg-white border border-slate-300 text-sm font-extrabold font-mono-num text-slate-900 focus:outline-none focus:border-slate-900"
                                />
                              </div>
                              <div className="grid grid-cols-3 gap-1.5">
                                {[5, 10, 15].map((inc) => (
                                  <button
                                    key={inc}
                                    type="button"
                                    onClick={() => adjustCounterValue(req, inc)}
                                    className="h-9 rounded-lg bg-white border border-slate-300 hover:bg-amber-50 hover:border-amber-400 text-xs font-extrabold font-mono-num text-slate-900 cursor-pointer"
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
                                className="w-full h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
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
        {activeDriverTrip ? (
          <RouteSchematic
            tripScope={activeDriverTrip.tripScope}
            pickupCenterId={activeDriverTrip.pickupCenterId}
            pickupDistrict={activeDriverTrip.pickupDistrict}
            pickupLandmark={activeDriverTrip.pickupLandmark}
            dropoffCenterId={activeDriverTrip.dropoffCenterId}
            dropoffDistrict={activeDriverTrip.dropoffDistrict}
            dropoffLandmark={activeDriverTrip.dropoffLandmark}
            distanceKm={activeDriverTrip.distanceKm}
            estimatedMinutes={activeDriverTrip.estimatedMinutes}
            isActiveTrip
          />
        ) : (
          <>
            <KafrElSheikhVectorMap
              mode="captain"
              captainLocation={{
                lat: captainCoords.lat,
                lng: captainCoords.lng,
                centerId: captainCoords.centerId,
                zoneId: captainCoords.zoneId,
                label: captainCoords.zoneLabel,
              }}
              captainRadiusKm={matchRadiusKm}
              onSelectZoneNode={(node) => handleCaptainZoneNodeSelect(node)}
              onQuickGps={handleCaptainGps}
              isLocatingGps={isLocatingCaptainGps}
            />

            <div className="bg-slate-900 text-white rounded-2xl p-5 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Navigation className="w-5 h-5 text-amber-400" />
                  <h2 className="text-base font-extrabold">ملف الكابتن والمركبة</h2>
                </div>
                <span className="text-xs font-mono-num text-amber-400 font-bold">
                  ★ {currentDriver.rating} ({currentDriver.ratingCount} تقييم)
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3 pt-1">
                <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700/60">
                  <div className="text-[11px] text-slate-400">الفئة والموديل</div>
                  <div className="text-xs font-bold mt-0.5 truncate">
                    {currentVehicleOpt.shortName} · {currentDriver.carModel}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700/60">
                  <div className="text-[11px] text-slate-400">عهدة التحصيل (COD)</div>
                  <div className="text-xs font-extrabold font-mono-num text-amber-300 mt-0.5">
                    {currentDriver.codCashHeld ?? 0} / {currentDriver.codCashLimit ?? 2000} ج.م
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700/60">
                  <div className="text-[11px] text-slate-400">الطلبات المكتملة</div>
                  <div className="text-sm font-extrabold font-mono-num mt-0.5">
                    {currentDriver.completedTrips}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-900">
              آخر حركات محفظة كابتن {currentDriver.name.split(' ')[0]}
            </h3>
            <button
              type="button"
              onClick={onSwitchToAdmin}
              className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              إدارة المحفظة والعمولات ←
            </button>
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

      {/* Driver Registration Modal (3 Vehicle Categories: توكتوك / موتوسيكل / سيارة ملاكي) */}
      {showRegisterModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-extrabold text-slate-900">
                  تسجيل كابتن جديد في كفر الشيخ
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRegisterModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRegisterSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اختر فئة المركبة
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {VEHICLE_OPTIONS.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setRegVehicleType(v.id)}
                      className={`p-2.5 rounded-xl border text-center flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                        regVehicleType === v.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <VehicleIcon type={v.id} className="w-5 h-5" />
                      <span className="text-xs font-bold">{v.shortName}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">اسم الكابتن</label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="مثال: علي حسين سعد"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">رقم الموبايل</label>
                  <input
                    type="tel"
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="010..."
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  المدينة / المركز الأساسي
                </label>
                <select
                  value={regCenter}
                  onChange={(e) => setRegCenter(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                >
                  {KFS_CENTERS.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    نوع وموديل المركبة
                  </label>
                  <input
                    type="text"
                    required
                    value={regModel}
                    onChange={(e) => setRegModel(e.target.value)}
                    placeholder={
                      regVehicleType === 'toktok'
                        ? 'بجاج RE 2024'
                        : regVehicleType === 'motorcycle'
                        ? 'هوجان 250'
                        : 'شيفروليه لانوس'
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">اللون</label>
                  <input
                    type="text"
                    value={regColor}
                    onChange={(e) => setRegColor(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">رقم اللوحة</label>
                <input
                  type="text"
                  required
                  value={regPlate}
                  onChange={(e) => setRegPlate(e.target.value)}
                  placeholder="مثال: ل ط ب 314"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  صورة الرخصة أو البطاقة الشخصية (اختياري هنا / إجباري للمراجعة)
                </label>
                <label className="flex items-center justify-center gap-2 h-10 px-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer">
                  <Upload className="w-4 h-4 text-slate-600" />
                  <span className="truncate">
                    {regLicenseName ? `تم اختيار: ${regLicenseName}` : 'رفع صورة الرخصة / البطاقة'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleRegLicenseChange}
                    className="sr-only"
                  />
                </label>
                {regFileError && (
                  <p className="text-[11px] font-bold text-rose-600 mt-1">{regFileError}</p>
                )}
              </div>

              {settings.welcomeBonus > 0 && (
                <div className="p-2.5 rounded-xl bg-slate-950 text-lime-400 text-xs font-bold text-center">
                  سيحصل الكابتن الجديد على {settings.welcomeBonus} ج.م رصيد ترحيبي مجاني فور التسجيل
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="submit"
                  className="h-11 rounded-xl bg-lime-400 hover:bg-lime-300 text-slate-950 text-sm font-black cursor-pointer"
                >
                  تسجيل وتفعيل الكابتن
                </button>
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="h-11 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-sm font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Driver Wallet Top-Up Modal (Vodafone Cash / InstaPay 01022628521 + WhatsApp Proof) */}
      {showTopUpModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Wallet className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-extrabold text-slate-900">
                  شحن محفظة الكابتن
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTopUpModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Official Collection Number Card */}
            <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-2.5">
              <div className="text-xs text-slate-300 font-semibold">
                حوّل مبلغ الشحن عبر فودافون كاش أو إنستاباي على الرقم الرسمي:
              </div>
              <div className="flex items-center justify-between gap-2 bg-slate-800 rounded-xl px-3.5 py-2.5 border border-slate-700">
                <div>
                  <div className="text-[11px] text-slate-400">فودافون كاش / إنستاباي</div>
                  <div
                    dir="ltr"
                    className="text-xl font-extrabold font-mono-num tracking-wide text-emerald-400"
                  >
                    {COLLECTION_NUMBER}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCollectionNumber}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    copiedPhone
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-700 hover:bg-slate-600 text-white'
                  }`}
                >
                  {copiedPhone ? (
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
            </div>

            {/* Top-Up Amount Selection */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                اختر مبلغ الشحن (ج.م)
              </label>
              <div className="grid grid-cols-4 gap-2">
                {[50, 100, 150, 200].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setTopUpAmount(amt)}
                    className={`h-10 rounded-xl border text-xs font-extrabold font-mono-num cursor-pointer transition-colors ${
                      topUpAmount === amt
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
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
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 font-mono-num font-extrabold text-slate-900 focus:outline-none focus:border-emerald-500"
              />
              {topUpAmount < 10 && (
                <p className="text-[11px] font-bold text-rose-600">
                  الحد الأدنى لمبلغ الشحن هو 10 ج.م.
                </p>
              )}
            </div>

            {/* Optional Transfer Reference / Note */}
            <div className="space-y-1.5">
              <label
                htmlFor="topup-ref-input"
                className="block text-xs font-bold text-slate-700"
              >
                رقم العملية أو ملاحظة (اختياري)
              </label>
              <input
                id="topup-ref-input"
                type="text"
                value={topUpReference}
                onChange={(e) => setTopUpReference(e.target.value)}
                placeholder="مثال: آخر 4 أرقام من رقم التحويل أو المرجع..."
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* WhatsApp Proof Button */}
            <div className="space-y-2 pt-1">
              {topUpAmount >= 10 ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-colors"
                >
                  <MessageCircle className="w-5 h-5" />
                  <span>إرسال إيصال التحويل عبر واتساب</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="w-full h-12 rounded-xl bg-slate-200 text-slate-400 text-sm font-extrabold flex items-center justify-center gap-2 cursor-not-allowed"
                >
                  <MessageCircle className="w-5 h-5" />
                  <span>أدخل مبلغاً صحيحاً (10 ج.م فأكثر)</span>
                </button>
              )}
              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                سيتم فتح محادثة واتساب مع الإدارة برقم {COLLECTION_NUMBER} مع بياناتك جاهزة — فقط
                أرفق صورة التحويل لتقوم الإدارة بتأكيد الشحن فوراً.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
