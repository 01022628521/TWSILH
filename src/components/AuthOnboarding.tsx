import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  Camera,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  FileImage,
  Headphones,
  ImagePlus,
  KeyRound,
  Loader2,
  Lock,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
  User,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { KFS_CENTERS, VEHICLE_OPTIONS, getVehicleOption } from '../data/kfsLocations';
import {
  CompressedAvatarResult,
  compressCaptainAvatarFile,
  uploadCaptainAvatarToStorage,
  uploadDriverLicenseToStorage,
} from '../lib/avatarUpload';
import { isValidEgyptPhone, normalizePhoneInput } from '../lib/authSecurity';
import {
  SupabaseRealtimeStatus,
  isSupabaseConfigured,
} from '../lib/supabase';
import {
  Driver,
  PlatformSettings,
  RegisteredAccount,
  RegistrationApprovalRequest,
  VehicleType,
} from '../types';
import { BrandLogo } from './BrandLogo';
import { CaptainAvatar } from './CaptainAvatar';
import { PWAInstallButton } from './PWAInstallButton';
import { VehicleIcon } from './VehicleIcon';

interface AuthOnboardingProps {
  settings: PlatformSettings;
  realtimeStatus?: SupabaseRealtimeStatus;
  supabaseFallbackReason?: string | null;
  pendingCaptain?: Driver | null;
  pendingApprovalRequest?: RegistrationApprovalRequest | null;
  blockedAccount?: RegisteredAccount | null;
  onRiderQuickAuth: (payload: {
    name: string;
    phone: string;
    centerName?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onCaptainRegister: (payload: {
    name: string;
    phone: string;
    centerName: string;
    vehicleType: VehicleType;
    carModel: string;
    plateNumber: string;
    carColor: string;
    avatarUrl: string;
    licenseDocUrl: string;
    licenseFileName: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onCaptainPhoneLogin: (phone: string) => Promise<{ ok: boolean; error?: string }>;
  onStaffCodeLogin: (payload: {
    staffCode: string;
    name: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onLoginWithCredentials: (payload: {
    phone: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onClearPendingView: () => void;
  onOpenSupportForBlockedUser?: (user: {
    userId: string;
    userRole: 'rider' | 'captain';
    userName: string;
    userPhone: string;
  }) => void;
}

type RoleTab = 'rider' | 'captain' | 'staff';

export const AuthOnboarding: React.FC<AuthOnboardingProps> = ({
  settings,
  realtimeStatus = isSupabaseConfigured ? 'connected' : 'error',
  supabaseFallbackReason,
  pendingCaptain,
  pendingApprovalRequest,
  blockedAccount,
  onRiderQuickAuth,
  onCaptainRegister,
  onCaptainPhoneLogin,
  onStaffCodeLogin,
  onLoginWithCredentials,
  onClearPendingView,
  onOpenSupportForBlockedUser,
}) => {
  const [roleTab, setRoleTab] = useState<RoleTab>('rider');

  // Rider Quick Auth state (Name + Phone only)
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [riderCenter, setRiderCenter] = useState(KFS_CENTERS[0].name);
  const [isSubmittingRider, setIsSubmittingRider] = useState(false);
  const [riderError, setRiderError] = useState<string | null>(null);

  // Captain Mode (New registration vs Returning phone login)
  const [captainMode, setCaptainMode] = useState<'new' | 'returning'>('new');
  const [captainLoginPhone, setCaptainLoginPhone] = useState('');
  const [isCaptainLoggingIn, setIsCaptainLoggingIn] = useState(false);
  const [captainLoginError, setCaptainLoginError] = useState<string | null>(null);

  // New Captain fields
  const [drvName, setDrvName] = useState('');
  const [drvPhone, setDrvPhone] = useState('');
  const [drvCenter, setDrvCenter] = useState(KFS_CENTERS[0].name);
  const [drvVehicleType, setDrvVehicleType] = useState<VehicleType>('toktok');
  const [drvModel, setDrvModel] = useState('');
  const [drvPlate, setDrvPlate] = useState('');
  const [drvColor, setDrvColor] = useState('أسود / أصفر');
  const [avatarCompressed, setAvatarCompressed] = useState<CompressedAvatarResult | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);
  const [licenseFile, setLicenseFile] = useState<File | null>(null);
  const [licensePreviewUrl, setLicensePreviewUrl] = useState('');
  const [licenseFileName, setLicenseFileName] = useState('');
  const [isReadingLicense, setIsReadingLicense] = useState(false);
  const [isSubmittingCaptain, setIsSubmittingCaptain] = useState(false);
  const [captainRegError, setCaptainRegError] = useState<string | null>(null);

  // Staff / Employee login state
  const [staffCode, setStaffCode] = useState('');
  const [staffName, setStaffName] = useState('');
  const [isSubmittingStaff, setIsSubmittingStaff] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);

  // Secondary collapsible Owner / Supervisor PBKDF2 password login inside Staff tab
  const [showOwnerPasswordPanel, setShowOwnerPasswordPanel] = useState(false);
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showOwnerPwd, setShowOwnerPwd] = useState(false);
  const [isOwnerLoggingIn, setIsOwnerLoggingIn] = useState(false);
  const [ownerError, setOwnerError] = useState<string | null>(null);

  const avatarGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const avatarCameraInputRef = useRef<HTMLInputElement | null>(null);

  const handleRiderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = riderName.trim();
    const normalizedPhone = normalizePhoneInput(riderPhone);
    if (cleanName.length < 2) {
      setRiderError('يرجى كتابة اسمك الكريم (حرفين على الأقل).');
      return;
    }
    if (!isValidEgyptPhone(normalizedPhone)) {
      setRiderError('يرجى إدخال رقم موبايل مصري صحيح مكون من 11 رقم يبدأ بـ 01.');
      return;
    }

    setRiderError(null);
    setIsSubmittingRider(true);
    const res = await onRiderQuickAuth({
      name: cleanName,
      phone: normalizedPhone,
      centerName: riderCenter,
    });
    setIsSubmittingRider(false);
    if (!res.ok) {
      setRiderError(res.error || 'تعذر تسجيل الدخول — حاول مرة أخرى.');
    }
  };

  const handleCaptainReturningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPhone = normalizePhoneInput(captainLoginPhone);
    if (!isValidEgyptPhone(normalizedPhone)) {
      setCaptainLoginError('يرجى إدخال رقم موبايل مصري صحيح (11 رقم يبدأ بـ 01).');
      return;
    }
    setCaptainLoginError(null);
    setIsCaptainLoggingIn(true);
    const res = await onCaptainPhoneLogin(normalizedPhone);
    setIsCaptainLoggingIn(false);
    if (!res.ok) {
      setCaptainLoginError(res.error || 'رقم الموبايل غير مسجل ككابتن بعد — يمكنك التسجيل ككابتن جديد.');
    }
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsProcessingAvatar(true);
    setAvatarError(null);
    setCaptainRegError(null);
    const res = await compressCaptainAvatarFile(file);
    setIsProcessingAvatar(false);
    if (!res.ok) {
      setAvatarError(res.error);
      return;
    }
    setAvatarCompressed(res);
  };

  const handleLicenseSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsReadingLicense(true);
    setCaptainRegError(null);
    const compressed = await compressCaptainAvatarFile(file);
    setIsReadingLicense(false);
    if (!compressed.ok) {
      setCaptainRegError(compressed.error);
      return;
    }
    setLicenseFile(file);
    setLicensePreviewUrl(compressed.dataUrl);
    setLicenseFileName(compressed.fileName);
  };

  const handleCaptainRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = drvName.trim();
    const normalizedPhone = normalizePhoneInput(drvPhone);

    if (cleanName.length < 3) {
      setCaptainRegError('يرجى كتابة الاسم الثلاثي الكامل للكابتن.');
      return;
    }
    if (!isValidEgyptPhone(normalizedPhone)) {
      setCaptainRegError('يرجى إدخال رقم موبايل مصري صحيح مكون من 11 رقم.');
      return;
    }
    if (!drvModel.trim() || !drvPlate.trim()) {
      setCaptainRegError('يرجى إدخال موديل المركبة ورقم اللوحة.');
      return;
    }
    if (!avatarCompressed) {
      setAvatarError('الصورة الشخصية للكابتن إجبارية — يرجى رفع صورة واضحة أو التقاط سيلفي.');
      setCaptainRegError('يرجى رفع صورة شخصية واضحة للكابتن قبل التسجيل.');
      return;
    }
    if (!licenseFile && !licensePreviewUrl) {
      setCaptainRegError('يرجى رفع صورة رخصة القيادة أو البطاقة الشخصية (مطلوبة للتوثيق).');
      return;
    }

    setCaptainRegError(null);
    setAvatarError(null);
    setIsSubmittingCaptain(true);

    const avatarUploaded = await uploadCaptainAvatarToStorage(
      { blob: avatarCompressed.blob, dataUrl: avatarCompressed.dataUrl },
      normalizedPhone
    );

    let finalLicenseUrl = licensePreviewUrl;
    let finalLicenseName = licenseFileName || 'مستند_الكابتن';
    if (licenseFile) {
      const licUploaded = await uploadDriverLicenseToStorage(licenseFile, normalizedPhone);
      if (!licUploaded.ok) {
        setIsSubmittingCaptain(false);
        setCaptainRegError(licUploaded.error);
        return;
      }
      finalLicenseUrl = licUploaded.publicUrl;
      finalLicenseName = licUploaded.fileName;
    }

    const res = await onCaptainRegister({
      name: cleanName,
      phone: normalizedPhone,
      centerName: drvCenter,
      vehicleType: drvVehicleType,
      carModel: drvModel.trim(),
      plateNumber: drvPlate.trim(),
      carColor: drvColor.trim() || 'أسود / أصفر',
      avatarUrl: avatarUploaded.avatarUrl,
      licenseDocUrl: finalLicenseUrl,
      licenseFileName: finalLicenseName,
    });
    setIsSubmittingCaptain(false);
    if (!res.ok) {
      setCaptainRegError(res.error || 'تعذر تسجيل الكابتن، يرجى المحاولة مرة أخرى.');
    }
  };

  const handleStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = staffCode.trim();
    const cleanName = staffName.trim();
    if (cleanCode.length < 2) {
      setStaffError('يرجى إدخال كود الموظف (staff_code) الصحيح.');
      return;
    }
    if (cleanName.length < 2) {
      setStaffError('يرجى كتابة اسم الموظف المسجل.');
      return;
    }
    setStaffError(null);
    setIsSubmittingStaff(true);
    const res = await onStaffCodeLogin({ staffCode: cleanCode, name: cleanName });
    setIsSubmittingStaff(false);
    if (!res.ok) {
      setStaffError(res.error || 'بيانات الموظف غير مطابقة أو الحساب غير مفعّل.');
    }
  };

  const handleOwnerPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPhone = normalizePhoneInput(ownerPhone);
    if (!isValidEgyptPhone(normalizedPhone)) {
      setOwnerError('يرجى إدخال رقم الموبايل المسجل للمالك أو المشرف.');
      return;
    }
    if (ownerPassword.length < 4) {
      setOwnerError('يرجى إدخال كلمة المرور.');
      return;
    }
    setOwnerError(null);
    setIsOwnerLoggingIn(true);
    const res = await onLoginWithCredentials({
      phone: normalizedPhone,
      password: ownerPassword,
    });
    setIsOwnerLoggingIn(false);
    if (!res.ok) {
      setOwnerError(res.error || 'تعذر التحقق من بيانات المالك / المشرف.');
    }
  };

  // Resolve blocked/pending gate screen (pendingCaptain from Supabase drivers, blockedAccount, or pendingApprovalRequest)
  const gateStatus: 'pending_approval' | 'suspended' | 'rejected' | null = pendingCaptain
    ? pendingCaptain.status === 'suspended'
      ? 'suspended'
      : !(pendingCaptain.isVerified ?? pendingCaptain.docStatus === 'verified')
      ? 'pending_approval'
      : null
    : blockedAccount
    ? blockedAccount.status === 'approved'
      ? null
      : blockedAccount.status
    : pendingApprovalRequest
    ? pendingApprovalRequest.status === 'approved'
      ? null
      : pendingApprovalRequest.status
    : null;

  const gateDisplayName =
    pendingCaptain?.name ||
    blockedAccount?.fullName ||
    pendingApprovalRequest?.full_name ||
    '';
  const gateDisplayPhone =
    pendingCaptain?.phone ||
    blockedAccount?.phone ||
    pendingApprovalRequest?.phone_or_email ||
    '';
  const gateDisplayRole: 'rider' | 'captain' =
    pendingCaptain ||
    blockedAccount?.role === 'captain' ||
    pendingApprovalRequest?.requested_role === 'captain'
      ? 'captain'
      : 'rider';
  const gateUserId =
    pendingCaptain?.id ||
    blockedAccount?.id ||
    pendingApprovalRequest?.applicant_id ||
    gateDisplayPhone;
  const gateAvatar =
    pendingCaptain?.avatarUrl ||
    pendingApprovalRequest?.avatar_url ||
    pendingApprovalRequest?.submitted_documents_or_details.avatarUrl;
  const gateReason =
    blockedAccount?.suspensionReason ||
    blockedAccount?.rejectionReason ||
    pendingApprovalRequest?.rejection_reason;

  const isSupabaseConnected =
    realtimeStatus === 'connected' ||
    (isSupabaseConfigured && realtimeStatus !== 'error');
  const isSupabaseConnecting = realtimeStatus === 'connecting';

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#0B0F19] text-white flex flex-col justify-between"
    >
      {/* Top Header */}
      <header className="border-b border-slate-800/80 bg-[#0B0F19]/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <BrandLogo logoUrl={settings.brandLogoUrl} size="md" theme="dark" />
          <div className="flex items-center gap-2">
            <PWAInstallButton variant="compact" />
            {!isSupabaseConnected && !isSupabaseConnecting && supabaseFallbackReason && (
              <span
                title={supabaseFallbackReason}
                className="hidden sm:inline-block text-[10px] font-bold text-amber-300/90 max-w-[260px] truncate"
              >
                {supabaseFallbackReason}
              </span>
            )}
            <span
              title={
                !isSupabaseConnected && supabaseFallbackReason
                  ? supabaseFallbackReason
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black border ${
                isSupabaseConnected
                  ? 'bg-emerald-950/90 text-emerald-300 border-emerald-700/60'
                  : isSupabaseConnecting
                  ? 'bg-amber-950/80 text-amber-300 border-amber-700/60'
                  : 'bg-slate-900 text-slate-300 border-slate-700'
              }`}
            >
              <Radio className={`w-3 h-3 ${isSupabaseConnected ? 'animate-pulse text-[#A6E22E]' : ''}`} />
              <span>
                {isSupabaseConnected
                  ? 'متصل بـ Supabase'
                  : isSupabaseConnecting
                  ? 'جاري الربط بـ Supabase...'
                  : 'حفظ محلي احتياطي'}
              </span>
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
        {/* Brand Intro Column */}
        <section className="lg:col-span-5 space-y-5">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#A6E22E]/15 border border-[#A6E22E]/35 text-[#A6E22E] text-xs font-black">
              <Sparkles className="w-3.5 h-3.5" />
              <span>إدارة أحمد عبدالحميد · كفر الشيخ</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-black leading-tight tracking-tight">
              تحرك بذكاء مع{' '}
              <span dir="ltr" className="text-[#A6E22E]">
                Twsilh
              </span>
            </h1>

            <p className="text-sm text-slate-300 leading-relaxed">
              منصة المشاوير والتوصيل السريع في جميع مراكز وقرى محافظة كفر الشيخ — تفاوض مباشر على
              الأجرة، متابعة حية عبر الخريطة، ومزامنة فورية على Supabase.
            </p>
          </div>

          <div className="space-y-2.5 text-xs text-slate-300">
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#A6E22E] text-[#0F172A] flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <div className="font-black text-white">دخول فوري للراكب</div>
                <div className="text-slate-400 mt-0.5 leading-relaxed">
                  سجل بالاسم ورقم الموبايل فقط وابدأ طلب مشوارك في ثوانٍ مع عروض متعددة من الكباتن.
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-800 text-[#A6E22E] flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <div className="font-black text-white">
                  رصيد ترحيبي {settings.welcomeBonus || 20} ج.م للكابتن الجديد
                </div>
                <div className="text-slate-400 mt-0.5 leading-relaxed">
                  استقبل طلبات منطقتك، قدّم سعرك المناسب، وابدأ فور توثيق رخصتك من الإدارة.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Auth Card Column */}
        <section className="lg:col-span-7 bg-white text-[#0F172A] rounded-3xl p-5 sm:p-7 shadow-2xl border border-slate-200">
          {gateStatus ? (
            /* STATUS GATE SCREEN (pending_approval / suspended / rejected) */
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      gateStatus === 'suspended' || gateStatus === 'rejected'
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#0F172A] text-[#A6E22E]'
                    }`}
                  >
                    {gateStatus === 'rejected' ? (
                      <XCircle className="w-6 h-6" />
                    ) : gateStatus === 'suspended' ? (
                      <ShieldAlert className="w-6 h-6" />
                    ) : (
                      <Clock className="w-6 h-6" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-slate-500">
                      حساب {gateDisplayRole === 'captain' ? 'كابتن' : 'راكب'} ·{' '}
                      <span dir="ltr" className="font-mono-num">
                        {gateDisplayPhone}
                      </span>
                    </div>
                    <h2 className="text-lg sm:text-xl font-black text-[#0F172A] mt-0.5">
                      {gateStatus === 'pending_approval'
                        ? 'حسابك قيد المراجعة والتوثيق من الإدارة'
                        : gateStatus === 'suspended'
                        ? 'تم إيقاف حسابك مؤقتاً للمراجعة'
                        : 'تعذر اعتماد طلب التسجيل'}
                    </h2>
                  </div>
                </div>
              </div>

              {(gateAvatar || gateDisplayName) && (
                <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                  <CaptainAvatar avatarUrl={gateAvatar} name={gateDisplayName || 'كابتن'} size="lg" />
                  <div className="text-xs space-y-0.5 min-w-0">
                    <div className="font-black text-[#0F172A] truncate">{gateDisplayName}</div>
                    {pendingCaptain && (
                      <div className="text-slate-600 font-bold">
                        {getVehicleOption(pendingCaptain.vehicleType).shortName} ·{' '}
                        {pendingCaptain.carModel} ({pendingCaptain.plateNumber})
                      </div>
                    )}
                    <div className="text-slate-500">
                      {pendingCaptain
                        ? `رصيد ترحيبي محجوز: ${pendingCaptain.walletBalance} ج.م`
                        : 'تم إرفاق بياناتك ومستنداتك للمراجعة'}
                    </div>
                  </div>
                </div>
              )}

              {gateStatus === 'pending_approval' && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed space-y-1.5">
                  <div className="font-black flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-amber-700" />
                    <span>بانتظار توثيق المستندات (is_verified)</span>
                  </div>
                  <p>
                    أهلاً بك يا <strong>{gateDisplayName}</strong>. بمجرد مراجعة رخصتك واعتمادها من
                    فريق إدارة Twsilh، سيتم فتح لوحة الكابتن لك تلقائياً دون إعادة تسجيل.
                  </p>
                </div>
              )}

              {(gateStatus === 'suspended' || gateStatus === 'rejected') && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-950 leading-relaxed space-y-1">
                  <div className="font-black">
                    {gateStatus === 'suspended' ? 'سبب الإيقاف:' : 'سبب الرفض:'}
                  </div>
                  <p>
                    {gateReason ||
                      (gateStatus === 'suspended'
                        ? 'تم تقييد الحساب مؤقتاً بسبب نقاط الالتزام أو قرار الإدارة. يمكنك التواصل مع الدعم للمراجعة.'
                        : 'يرجى مراجعة البيانات والمستندات والتواصل مع دعم الإدارة.')}
                  </p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                {onOpenSupportForBlockedUser && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenSupportForBlockedUser({
                        userId: gateUserId,
                        userRole: gateDisplayRole,
                        userName: gateDisplayName || 'مستخدم Twsilh',
                        userPhone: gateDisplayPhone,
                      })
                    }
                    className="flex-1 min-h-[48px] rounded-2xl bg-[#0F172A] hover:bg-slate-800 text-[#A6E22E] font-black text-sm cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Headphones className="w-4 h-4" />
                    <span>مراسلة دعم الإدارة</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClearPendingView}
                  className="flex-1 min-h-[48px] rounded-2xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-900 font-extrabold text-sm cursor-pointer"
                >
                  العودة لشاشة الدخول
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* inDrive 3-Role Selector ("راكب" | "كابتن" | "موظف") */}
              <div className="grid grid-cols-3 gap-1.5 p-1.5 bg-[#0F172A] rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setRoleTab('rider');
                    setRiderError(null);
                  }}
                  className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    roleTab === 'rider'
                      ? 'bg-[#A6E22E] text-[#0F172A] shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <User className="w-4 h-4 shrink-0" />
                  <span>راكب</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoleTab('captain');
                    setCaptainRegError(null);
                    setCaptainLoginError(null);
                  }}
                  className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    roleTab === 'captain'
                      ? 'bg-[#A6E22E] text-[#0F172A] shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Car className="w-4 h-4 shrink-0" />
                  <span>كابتن</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoleTab('staff');
                    setStaffError(null);
                    setOwnerError(null);
                  }}
                  className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    roleTab === 'staff'
                      ? 'bg-[#A6E22E] text-[#0F172A] shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Briefcase className="w-4 h-4 shrink-0" />
                  <span>موظف</span>
                </button>
              </div>

              {/* TAB 1: RIDER (Name + Phone only) */}
              {roleTab === 'rider' && (
                <form onSubmit={handleRiderSubmit} className="space-y-4">
                  <div>
                    <h2 className="text-lg font-black text-[#0F172A]">
                      دخول سريع للراكب
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      أدخل اسمك ورقم موبايلك فقط لطلب مشوارك فوراً في كفر الشيخ
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="rider-name-input"
                      className="block text-xs font-extrabold text-slate-800 mb-1.5"
                    >
                      الاسم
                    </label>
                    <input
                      id="rider-name-input"
                      type="text"
                      required
                      value={riderName}
                      onChange={(e) => {
                        setRiderName(e.target.value);
                        setRiderError(null);
                      }}
                      placeholder="مثال: أحمد محمد"
                      className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-bold focus:outline-none focus:border-[#0F172A] focus:bg-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="rider-phone-input"
                      className="block text-xs font-extrabold text-slate-800 mb-1.5"
                    >
                      رقم الموبايل
                    </label>
                    <input
                      id="rider-phone-input"
                      type="tel"
                      required
                      value={riderPhone}
                      onChange={(e) => {
                        setRiderPhone(e.target.value);
                        setRiderError(null);
                      }}
                      placeholder="01012345678"
                      dir="ltr"
                      autoComplete="tel"
                      className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-mono-num font-bold text-right focus:outline-none focus:border-[#0F172A] focus:bg-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="rider-center-select"
                      className="block text-xs font-extrabold text-slate-800 mb-1.5"
                    >
                      المركز / المنطقة
                    </label>
                    <select
                      id="rider-center-select"
                      value={riderCenter}
                      onChange={(e) => setRiderCenter(e.target.value)}
                      className="w-full h-12 px-3 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-bold focus:outline-none focus:border-[#0F172A] focus:bg-white"
                    >
                      {KFS_CENTERS.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {riderError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                      {riderError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmittingRider}
                    className="w-full min-h-[52px] rounded-2xl bg-[#A6E22E] hover:bg-[#95cf22] text-[#0F172A] font-black text-base shadow-lg shadow-[#A6E22E]/25 transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    {isSubmittingRider ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>جاري تسجيل الدخول...</span>
                      </>
                    ) : (
                      <>
                        <span>ابدأ مشوارك الآن</span>
                        <ArrowLeft className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* TAB 2: CAPTAIN (New Registration or Returning Phone Login) */}
              {roleTab === 'captain' && (
                <div className="space-y-4">
                  {/* Sub-toggle: New Captain vs Returning Captain */}
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F4F6F5] rounded-xl border border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setCaptainMode('new');
                        setCaptainLoginError(null);
                      }}
                      className={`min-h-[40px] rounded-lg text-xs font-black transition-all cursor-pointer ${
                        captainMode === 'new'
                          ? 'bg-[#0F172A] text-[#A6E22E]'
                          : 'text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      كابتن جديد
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCaptainMode('returning');
                        setCaptainRegError(null);
                      }}
                      className={`min-h-[40px] rounded-lg text-xs font-black transition-all cursor-pointer ${
                        captainMode === 'returning'
                          ? 'bg-[#0F172A] text-[#A6E22E]'
                          : 'text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      دخول كابتن مسجل برقم الموبايل
                    </button>
                  </div>

                  {captainMode === 'returning' ? (
                    <form onSubmit={handleCaptainReturningSubmit} className="space-y-4">
                      <div>
                        <h2 className="text-lg font-black text-[#0F172A]">
                          دخول الكابتن المسجل
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          أدخل رقم الموبايل المسجل به للتحقق من حالة التوثيق ودخول لوحة الطلبات
                        </p>
                      </div>

                      <div>
                        <label
                          htmlFor="captain-login-phone"
                          className="block text-xs font-extrabold text-slate-800 mb-1.5"
                        >
                          رقم الموبايل
                        </label>
                        <input
                          id="captain-login-phone"
                          type="tel"
                          required
                          value={captainLoginPhone}
                          onChange={(e) => {
                            setCaptainLoginPhone(e.target.value);
                            setCaptainLoginError(null);
                          }}
                          placeholder="01012345678"
                          dir="ltr"
                          autoComplete="tel"
                          className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-mono-num font-bold text-right focus:outline-none focus:border-[#0F172A] focus:bg-white"
                        />
                      </div>

                      {captainLoginError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                          {captainLoginError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isCaptainLoggingIn}
                        className="w-full min-h-[52px] rounded-2xl bg-[#A6E22E] hover:bg-[#95cf22] text-[#0F172A] font-black text-base shadow-lg shadow-[#A6E22E]/25 transition-all cursor-pointer flex items-center justify-center gap-2"
                      >
                        {isCaptainLoggingIn ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span>جاري التحقق من حساب الكابتن...</span>
                          </>
                        ) : (
                          <>
                            <span>دخول لوحة الكابتن</span>
                            <ArrowLeft className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleCaptainRegisterSubmit} className="space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h2 className="text-lg font-black text-[#0F172A]">
                            تسجيل كابتن جديد
                          </h2>
                          <p className="text-xs text-slate-500">
                            رصيد ترحيبي فوري{' '}
                            <strong className="text-[#4D7805]">
                              {settings.welcomeBonus || 20} ج.م
                            </strong>{' '}
                            عند التوثيق
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-[#0F172A] text-[#A6E22E] text-[11px] font-black shrink-0">
                          +{settings.welcomeBonus || 20} ج.م
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            الاسم الثلاثي الكامل
                          </label>
                          <input
                            type="text"
                            required
                            value={drvName}
                            onChange={(e) => setDrvName(e.target.value)}
                            placeholder="مثال: محمود السيد عبد الله"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-bold focus:bg-white focus:outline-none focus:border-[#0F172A]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            رقم الموبايل
                          </label>
                          <input
                            type="tel"
                            required
                            value={drvPhone}
                            onChange={(e) => setDrvPhone(e.target.value)}
                            placeholder="01012345678"
                            dir="ltr"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-mono-num font-bold text-right focus:bg-white focus:outline-none focus:border-[#0F172A]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-extrabold text-slate-800 mb-1.5">
                          نوع المركبة
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {VEHICLE_OPTIONS.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => setDrvVehicleType(v.id)}
                              className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                                drvVehicleType === v.id
                                  ? 'bg-[#0F172A] text-[#A6E22E] border-[#0F172A]'
                                  : 'bg-[#F4F6F5] text-slate-800 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              <VehicleIcon type={v.id} className="w-7 h-5" />
                              <span className="text-xs font-extrabold">{v.shortName}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            موديل المركبة
                          </label>
                          <input
                            type="text"
                            required
                            value={drvModel}
                            onChange={(e) => setDrvModel(e.target.value)}
                            placeholder="بجاج RE / صني"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-semibold focus:bg-white focus:outline-none focus:border-[#0F172A]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            رقم اللوحة
                          </label>
                          <input
                            type="text"
                            required
                            value={drvPlate}
                            onChange={(e) => setDrvPlate(e.target.value)}
                            placeholder="ك ف ش 841"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-bold focus:bg-white focus:outline-none focus:border-[#0F172A]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            المركز
                          </label>
                          <select
                            value={drvCenter}
                            onChange={(e) => setDrvCenter(e.target.value)}
                            className="w-full h-11 px-2.5 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-bold"
                          >
                            {KFS_CENTERS.map((c) => (
                              <option key={c.id} value={c.name}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-extrabold text-slate-800 mb-1">
                          لون المركبة
                        </label>
                        <input
                          type="text"
                          value={drvColor}
                          onChange={(e) => setDrvColor(e.target.value)}
                          placeholder="أسود / أصفر"
                          className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-semibold focus:bg-white focus:outline-none focus:border-[#0F172A]"
                        />
                      </div>

                      {/* Mandatory Captain Profile Photo Picker */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="block text-xs font-extrabold text-slate-800">
                            الصورة الشخصية للكابتن{' '}
                            <span className="text-rose-600 font-black">(إجبارية)</span>
                          </label>
                          <span className="text-[11px] font-bold text-slate-500">
                            JPG / PNG / WEBP · حتى 5MB
                          </span>
                        </div>

                        <input
                          ref={avatarGalleryInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleAvatarSelected}
                          className="sr-only"
                        />
                        <input
                          ref={avatarCameraInputRef}
                          type="file"
                          accept="image/*"
                          capture="user"
                          onChange={handleAvatarSelected}
                          className="sr-only"
                        />

                        {!avatarCompressed ? (
                          <div className="p-3 rounded-2xl border-2 border-dashed border-slate-300 bg-[#F4F6F5] space-y-2">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-[#0F172A] text-[#A6E22E] flex items-center justify-center shrink-0">
                                {isProcessingAvatar ? (
                                  <Loader2 className="w-5 h-5 animate-spin" />
                                ) : (
                                  <User className="w-5 h-5" />
                                )}
                              </div>
                              <div className="text-xs">
                                <div className="font-black text-[#0F172A]">
                                  {isProcessingAvatar
                                    ? 'جاري تجهيز الصورة...'
                                    : 'رفع صورة شخصية واضحة للكابتن'}
                                </div>
                                <div className="text-[11px] text-slate-600">
                                  ترفع مباشرة إلى باكت twsilh-assets وتظهر للراكب.
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={isProcessingAvatar}
                                onClick={() => avatarCameraInputRef.current?.click()}
                                className="min-h-[44px] px-3 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-[#A6E22E] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Camera className="w-4 h-4" />
                                <span>التقاط سيلفي</span>
                              </button>
                              <button
                                type="button"
                                disabled={isProcessingAvatar}
                                onClick={() => avatarGalleryInputRef.current?.click()}
                                className="min-h-[44px] px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-[#0F172A] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <ImagePlus className="w-4 h-4" />
                                <span>اختيار من المعرض</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="p-3 rounded-2xl border-2 border-[#A6E22E] bg-lime-50/70 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={avatarCompressed.dataUrl}
                                alt="معاينة الصورة الشخصية"
                                className="w-12 h-12 rounded-full object-cover border-2 border-[#0F172A] shrink-0 bg-white"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-black text-[#0F172A] flex items-center gap-1">
                                  <CheckCircle2 className="w-4 h-4 text-[#4D7805] shrink-0" />
                                  <span>تم تجهيز الصورة</span>
                                </div>
                                <div className="text-[11px] text-slate-600 truncate font-mono-num">
                                  {avatarCompressed.sizeKb} KB
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => avatarGalleryInputRef.current?.click()}
                                className="px-2.5 h-9 rounded-xl bg-white border border-slate-300 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>تغيير</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setAvatarCompressed(null)}
                                className="p-2 rounded-xl hover:bg-white text-slate-500 cursor-pointer"
                                aria-label="حذف الصورة"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}

                        {avatarError && (
                          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700">
                            {avatarError}
                          </div>
                        )}
                      </div>

                      {/* Mandatory Driver License / ID Upload to twsilh-assets */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-extrabold text-slate-800">
                          صورة رخصة القيادة أو البطاقة الشخصية{' '}
                          <span className="text-rose-600 font-black">(إجبارية)</span>
                        </label>
                        {!licensePreviewUrl ? (
                          <label className="flex flex-col items-center justify-center gap-1.5 p-3.5 rounded-2xl border-2 border-dashed border-slate-300 bg-[#F4F6F5] hover:bg-slate-100 cursor-pointer text-center">
                            <Upload className="w-5 h-5 text-slate-700" />
                            <span className="text-xs font-bold text-slate-800">
                              {isReadingLicense
                                ? 'جاري ضغط وتجهيز المستند...'
                                : 'اضغط لرفع صورة الرخصة أو البطاقة (PNG / JPG / WEBP)'}
                            </span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleLicenseSelected}
                              className="sr-only"
                            />
                          </label>
                        ) : (
                          <div className="flex items-center gap-3 p-2.5 rounded-2xl border border-[#A6E22E] bg-lime-50">
                            <img
                              src={licensePreviewUrl}
                              alt="معاينة الرخصة"
                              className="w-14 h-11 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-extrabold text-[#0F172A] flex items-center gap-1 truncate">
                                <FileImage className="w-3.5 h-3.5 text-[#4D7805] shrink-0" />
                                <span className="truncate">{licenseFileName}</span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setLicenseFile(null);
                                setLicensePreviewUrl('');
                                setLicenseFileName('');
                              }}
                              className="p-2 rounded-lg hover:bg-white text-slate-600 cursor-pointer"
                              aria-label="حذف صورة الرخصة"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      {captainRegError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                          {captainRegError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={
                          isSubmittingCaptain ||
                          !avatarCompressed ||
                          !licensePreviewUrl ||
                          isProcessingAvatar ||
                          isReadingLicense
                        }
                        className={`w-full min-h-[52px] rounded-2xl font-black text-base transition-all flex items-center justify-center gap-2 ${
                          isSubmittingCaptain ||
                          !avatarCompressed ||
                          !licensePreviewUrl ||
                          isProcessingAvatar ||
                          isReadingLicense
                            ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                            : 'bg-[#A6E22E] hover:bg-[#95cf22] text-[#0F172A] shadow-lg shadow-[#A6E22E]/25 cursor-pointer'
                        }`}
                      >
                        {isSubmittingCaptain ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span>جاري الرفع والتسجيل على Supabase...</span>
                          </>
                        ) : (
                          <>
                            <BadgeCheck className="w-5 h-5" />
                            <span>تسجيل كابتن وإرسال المستندات للتوثيق</span>
                          </>
                        )}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* TAB 3: STAFF (staff_code + name verified against Supabase staff, plus secondary Owner password toggle) */}
              {roleTab === 'staff' && (
                <div className="space-y-4">
                  <form onSubmit={handleStaffSubmit} className="space-y-4">
                    <div>
                      <h2 className="text-lg font-black text-[#0F172A]">
                        بوابة الموظفين والإدارة
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        أدخل كود الموظف (staff_code) واسمك المسجل في جدول الموظفين للدخول للوحة الإدارة
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="staff-code-input"
                        className="block text-xs font-extrabold text-slate-800 mb-1.5"
                      >
                        كود الموظف (staff_code)
                      </label>
                      <input
                        id="staff-code-input"
                        type="text"
                        required
                        value={staffCode}
                        onChange={(e) => {
                          setStaffCode(e.target.value);
                          setStaffError(null);
                        }}
                        placeholder="أدخل كود الموظف المعتمد"
                        dir="ltr"
                        className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-mono-num font-bold text-right focus:outline-none focus:border-[#0F172A] focus:bg-white"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="staff-name-input"
                        className="block text-xs font-extrabold text-slate-800 mb-1.5"
                      >
                        اسم الموظف
                      </label>
                      <input
                        id="staff-name-input"
                        type="text"
                        required
                        value={staffName}
                        onChange={(e) => {
                          setStaffName(e.target.value);
                          setStaffError(null);
                        }}
                        placeholder="الاسم المسجل للموظف"
                        className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-bold focus:outline-none focus:border-[#0F172A] focus:bg-white"
                      />
                    </div>

                    {staffError && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                        {staffError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmittingStaff}
                      className="w-full min-h-[52px] rounded-2xl bg-[#A6E22E] hover:bg-[#95cf22] text-[#0F172A] font-black text-base shadow-lg shadow-[#A6E22E]/25 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      {isSubmittingStaff ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          <span>جاري التحقق من كود الموظف...</span>
                        </>
                      ) : (
                        <>
                          <span>دخول لوحة الإدارة</span>
                          <ArrowLeft className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </form>

                  {/* Secondary Collapsible Owner / Supervisor PBKDF2 Password Toggle */}
                  <div className="border-t border-slate-200 pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setShowOwnerPasswordPanel((prev) => !prev);
                        setOwnerError(null);
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-extrabold text-slate-700 flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-[#0F172A]" />
                        <span>دخول المالك / المشرف بكلمة المرور</span>
                      </span>
                      {showOwnerPasswordPanel ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>

                    {showOwnerPasswordPanel && (
                      <form
                        onSubmit={handleOwnerPasswordSubmit}
                        className="mt-3 p-3.5 rounded-2xl bg-[#F4F6F5] border border-slate-200 space-y-3"
                      >
                        <div>
                          <label
                            htmlFor="owner-phone-input"
                            className="block text-[11px] font-extrabold text-slate-700 mb-1"
                          >
                            رقم موبايل المالك / المشرف
                          </label>
                          <input
                            id="owner-phone-input"
                            type="tel"
                            required
                            value={ownerPhone}
                            onChange={(e) => {
                              setOwnerPhone(e.target.value);
                              setOwnerError(null);
                            }}
                            placeholder="010••••••••"
                            dir="ltr"
                            autoComplete="tel"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono-num font-bold text-right focus:outline-none focus:border-[#0F172A]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="owner-password-input"
                            className="block text-[11px] font-extrabold text-slate-700 mb-1"
                          >
                            كلمة المرور
                          </label>
                          <div className="relative">
                            <input
                              id="owner-password-input"
                              type={showOwnerPwd ? 'text' : 'password'}
                              required
                              value={ownerPassword}
                              onChange={(e) => {
                                setOwnerPassword(e.target.value);
                                setOwnerError(null);
                              }}
                              placeholder="••••••••"
                              dir="ltr"
                              autoComplete="current-password"
                              className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-right focus:outline-none focus:border-[#0F172A]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowOwnerPwd((v) => !v)}
                              aria-label={showOwnerPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              {showOwnerPwd ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {ownerError && (
                          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700">
                            {ownerError}
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={isOwnerLoggingIn}
                          className="w-full min-h-[44px] rounded-xl bg-[#0F172A] hover:bg-slate-800 text-[#A6E22E] font-black text-xs cursor-pointer flex items-center justify-center gap-2"
                        >
                          {isOwnerLoggingIn ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>جاري التحقق...</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>دخول الإدارة بكلمة المرور</span>
                            </>
                          )}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-3.5 px-4 text-center text-[11px] text-slate-400">
        <span dir="ltr" className="font-bold text-[#A6E22E]">
          Twsilh
        </span>{' '}
        · إدارة أحمد عبدالحميد · خدمة المشاوير وتوصيل الطلبات في محافظة كفر الشيخ
      </footer>
    </div>
  );
};
