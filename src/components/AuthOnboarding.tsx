import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  FileImage,
  ImagePlus,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  User,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { KFS_CENTERS, VEHICLE_OPTIONS, getVehicleOption } from '../data/kfsLocations';
import {
  CompressedAvatarResult,
  compressCaptainAvatarFile,
  uploadCaptainAvatarToStorage,
} from '../lib/avatarUpload';
import { readImageFileAsDataUrl } from '../lib/gsheetsSync';
import {
  AppRole,
  Driver,
  PlatformSettings,
  RegistrationApprovalRequest,
  RegistrationRole,
  StaffPermission,
  VehicleType,
} from '../types';
import { BrandLogo } from './BrandLogo';
import { CaptainAvatar } from './CaptainAvatar';
import { VehicleIcon } from './VehicleIcon';

interface AuthOnboardingProps {
  drivers: Driver[];
  settings: PlatformSettings;
  hasGsheetsConnected: boolean;
  pendingApprovalRequest?: RegistrationApprovalRequest | null;
  pendingOwnerQueueCount: number;
  onSubmitRegistration: (payload: {
    requested_role: RegistrationRole;
    full_name: string;
    phone_or_email: string;
    avatar_url?: string;
    submitted_documents_or_details: RegistrationApprovalRequest['submitted_documents_or_details'];
    customIp?: string;
  }) => void;
  onEnterApprovedAccount: (approvalRequestId: string) => void;
  onClearPendingView: () => void;
  onPassengerLogin: (payload: { name: string; phone: string }) => void;
  onExistingDriverLogin: (driverId: string) => void;
  onOwnerLogin: () => void;
}

const PERMISSION_OPTIONS: {
  id: StaffPermission;
  title: string;
  desc: string;
}[] = [
  {
    id: 'review_drivers',
    title: 'مراجعة الكباتن والرخص',
    desc: 'مراجعة مستندات التوثيق، تفعيل أو إيقاف الكباتن الجدد',
  },
  {
    id: 'orders_and_wallets',
    title: 'متابعة الطلبات والمحافظ',
    desc: 'شحن المحافظ، متابعة المشاوير، ومراجعة العمليات المالية',
  },
  {
    id: 'full_admin',
    title: 'إدارة شاملة للمنصة',
    desc: 'كامل الصلاحيات: العمولات، اللوجو، Google Sheets، والمحاسبة',
  },
];

const ROLE_AR_LABEL: Record<RegistrationRole, string> = {
  rider: 'راكب',
  captain: 'كابتن',
  admin: 'موظف / إدارة',
};

export const AuthOnboarding: React.FC<AuthOnboardingProps> = ({
  drivers,
  settings,
  hasGsheetsConnected,
  pendingApprovalRequest,
  pendingOwnerQueueCount,
  onSubmitRegistration,
  onEnterApprovedAccount,
  onClearPendingView,
  onPassengerLogin,
  onExistingDriverLogin,
  onOwnerLogin,
}) => {
  const [selectedRole, setSelectedRole] = useState<AppRole>('passenger');

  // Passenger state
  const [passengerTab, setPassengerTab] = useState<'register' | 'existing'>('register');
  const [passengerName, setPassengerName] = useState('');
  const [passengerPhone, setPassengerPhone] = useState('');
  const [passengerDistrict, setPassengerDistrict] = useState('مدينة كفر الشيخ');
  const [passengerError, setPassengerError] = useState<string | null>(null);

  // Driver state
  const [driverTab, setDriverTab] = useState<'register' | 'existing'>('register');
  const [selectedExistingDriverId, setSelectedExistingDriverId] = useState(
    drivers[0]?.id || ''
  );
  const [drvName, setDrvName] = useState('');
  const [drvPhone, setDrvPhone] = useState('');
  const [drvCenter, setDrvCenter] = useState(KFS_CENTERS[0].name);
  const [drvVehicleType, setDrvVehicleType] = useState<VehicleType>('toktok');
  const [drvModel, setDrvModel] = useState('');
  const [drvPlate, setDrvPlate] = useState('');
  const [drvColor, setDrvColor] = useState('أسود / أصفر');
  const [licenseDataUrl, setLicenseDataUrl] = useState<string>('');
  const [licenseFileName, setLicenseFileName] = useState<string>('');
  const [avatarCompressed, setAvatarCompressed] = useState<CompressedAvatarResult | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);
  const [isSubmittingAvatar, setIsSubmittingAvatar] = useState(false);
  const avatarGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const avatarCameraInputRef = useRef<HTMLInputElement | null>(null);
  const [driverError, setDriverError] = useState<string | null>(null);
  const [isReadingFile, setIsReadingFile] = useState(false);

  // Staff / Admin state
  const [staffTab, setStaffTab] = useState<'register' | 'owner'>('register');
  const [staffName, setStaffName] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [staffReason, setStaffReason] = useState('');
  const [staffPermission, setStaffPermission] = useState<StaffPermission>('review_drivers');
  const [staffError, setStaffError] = useState<string | null>(null);

  const handlePassengerRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = passengerName.trim();
    const cleanPhone = passengerPhone.trim();
    if (cleanName.length < 2) {
      setPassengerError('يرجى كتابة اسمك الكامل للمتابعة.');
      return;
    }
    if (!/^01[0125][0-9]{8}$/.test(cleanPhone) && cleanPhone.length < 10) {
      setPassengerError('يرجى إدخال رقم موبايل مصري صحيح (11 رقم).');
      return;
    }
    setPassengerError(null);
    onSubmitRegistration({
      requested_role: 'rider',
      full_name: cleanName,
      phone_or_email: cleanPhone,
      submitted_documents_or_details: {
        summary: `تسجيل راكب جديد — النطاق: ${passengerDistrict}`,
        centerName: passengerDistrict,
        notes: 'طلب تسجيل راكب جديد خاضع لمراجعة المالك',
      },
    });
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-picking same image works smoothly
    e.target.value = '';
    if (!file) return;
    setIsProcessingAvatar(true);
    setAvatarError(null);
    setDriverError(null);
    const res = await compressCaptainAvatarFile(file);
    setIsProcessingAvatar(false);
    if (!res.ok) {
      setAvatarError(res.error);
      return;
    }
    setAvatarCompressed(res);
  };

  const handleLicenseUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsReadingFile(true);
    setDriverError(null);
    const res = await readImageFileAsDataUrl(file);
    setIsReadingFile(false);
    if (!res.ok) {
      setDriverError(res.error);
      return;
    }
    setLicenseDataUrl(res.dataUrl);
    setLicenseFileName(res.fileName);
  };

  const handleDriverRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drvName.trim() || !drvPhone.trim() || !drvModel.trim() || !drvPlate.trim()) {
      setDriverError('يرجى استكمال اسم الكابتن، الموبايل، موديل المركبة، ورقم اللوحة.');
      return;
    }
    if (!avatarCompressed) {
      setAvatarError('الصورة الشخصية للكابتن إجبارية — يرجى رفع صورة واضحة أو التقاط سيلفي.');
      setDriverError('يرجى رفع صورة شخصية واضحة للكابتن قبل إرسال طلب التسجيل.');
      return;
    }
    if (!licenseDataUrl) {
      setDriverError('يرجى رفع صورة رخصة القيادة أو البطاقة الشخصية لتوثيق الحساب.');
      return;
    }
    setDriverError(null);
    setAvatarError(null);
    setIsSubmittingAvatar(true);

    const uploaded = await uploadCaptainAvatarToStorage(
      { blob: avatarCompressed.blob, dataUrl: avatarCompressed.dataUrl },
      drvPhone.trim() || drvName.trim()
    );
    setIsSubmittingAvatar(false);

    const vehicleLabel = getVehicleOption(drvVehicleType).shortName;
    onSubmitRegistration({
      requested_role: 'captain',
      full_name: drvName.trim(),
      phone_or_email: drvPhone.trim(),
      avatar_url: uploaded.avatarUrl,
      submitted_documents_or_details: {
        summary: `كابتن ${vehicleLabel} · ${drvModel.trim()} (${drvPlate.trim()}) · ${drvCenter}`,
        centerName: drvCenter,
        vehicleType: drvVehicleType,
        carModel: drvModel.trim(),
        plateNumber: drvPlate.trim(),
        carColor: drvColor.trim() || 'أبيض',
        avatarUrl: uploaded.avatarUrl,
        licenseImageDataUrl: licenseDataUrl,
        licenseFileName: licenseFileName || 'مستند_الكابتن',
      },
    });
  };

  const handleStaffRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (staffName.trim().length < 2 || staffCode.trim().length < 2) {
      setStaffError('يرجى كتابة الاسم الكامل والبريد الإلكتروني أو الهاتف.');
      return;
    }
    setStaffError(null);
    const permLabel =
      PERMISSION_OPTIONS.find((p) => p.id === staffPermission)?.title || staffPermission;
    onSubmitRegistration({
      requested_role: 'admin',
      full_name: staffName.trim(),
      phone_or_email: staffCode.trim(),
      submitted_documents_or_details: {
        summary: `طلب صلاحية إدارية (${permLabel})${staffReason.trim() ? ` — ${staffReason.trim()}` : ''}`,
        requestedPermission: staffPermission,
        notes: staffReason.trim() || 'طلب انضمام لفريق الإدارة',
      },
    });
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#0B0F19] text-white flex flex-col justify-between"
    >
      {/* Top Identity Bar */}
      <header className="border-b border-slate-800/80 bg-[#0B0F19]/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <BrandLogo logoUrl={settings.brandLogoUrl} size="md" theme="dark" />
          <div className="flex items-center gap-2 text-xs">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 font-semibold">
              محافظة كفر الشيخ · 11 مركزاً
            </span>
            {pendingOwnerQueueCount > 0 && (
              <button
                type="button"
                onClick={onOwnerLogin}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] cursor-pointer hover:bg-amber-300"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>بوابة المالك ({pendingOwnerQueueCount} طلب مراجعة)</span>
              </button>
            )}
            <span
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold border ${
                hasGsheetsConnected
                  ? 'bg-lime-400/15 text-lime-300 border-lime-400/30'
                  : 'bg-slate-900 text-slate-300 border-slate-700'
              }`}
            >
              {hasGsheetsConnected ? 'متصل بـ Google Sheets' : 'وضع محلي احتياطي'}
            </span>
          </div>
        </div>
      </header>

      {/* Main Centered Onboarding Experience */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Welcome & Role Selector Column */}
        <section className="lg:col-span-5 space-y-5 pt-1">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-lime-400">
              <Sparkles className="w-4 h-4" />
              <span>بوابة التسجيل المحمية بمراجعة المالك اليدوية</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black leading-tight tracking-tight">
              أهلاً بك في <span dir="ltr" className="text-lime-400">Twsila</span>
            </h1>
            <p className="text-sm sm:text-base font-bold text-slate-200">
              تحت إشراف: <span className="text-lime-300">إدارة أحمد عبدالحميد</span>
            </p>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              تخضع كافة طلبات التسجيل الجديدة لجميع الفئات (الراكب، الكابتن، والإدارة) لبوابة
              المراجعة والاعتماد اليدوي (<span dir="ltr" className="font-mono-num">pending_approval</span>)
              قبل تفعيل الحساب ومنح أي صلاحيات.
            </p>
          </div>

          {/* 3 Role Selector Cards */}
          <div className="grid grid-cols-3 lg:grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSelectedRole('passenger');
                if (pendingApprovalRequest) onClearPendingView();
              }}
              className={`p-3.5 rounded-2xl border text-right transition-all cursor-pointer flex flex-col lg:flex-row items-center lg:items-center justify-between gap-2 ${
                selectedRole === 'passenger' && !pendingApprovalRequest
                  ? 'bg-lime-400 text-slate-950 border-lime-300 shadow-lg shadow-lime-400/15'
                  : 'bg-slate-900/90 text-white border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex flex-col lg:flex-row items-center gap-2.5 text-center lg:text-right">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    selectedRole === 'passenger' && !pendingApprovalRequest
                      ? 'bg-slate-950 text-lime-400'
                      : 'bg-slate-800 text-lime-400'
                  }`}
                >
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-black">راكب / مرسل طرد</div>
                  <div
                    className={`hidden lg:block text-xs mt-0.5 ${
                      selectedRole === 'passenger' && !pendingApprovalRequest
                        ? 'text-slate-800 font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    سجّل طلب انضمام أو ادخل بحساب راكب معتمد
                  </div>
                </div>
              </div>
              <ArrowLeft className="hidden lg:block w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedRole('driver');
                if (pendingApprovalRequest) onClearPendingView();
              }}
              className={`p-3.5 rounded-2xl border text-right transition-all cursor-pointer flex flex-col lg:flex-row items-center lg:items-center justify-between gap-2 ${
                selectedRole === 'driver' && !pendingApprovalRequest
                  ? 'bg-lime-400 text-slate-950 border-lime-300 shadow-lg shadow-lime-400/15'
                  : 'bg-slate-900/90 text-white border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex flex-col lg:flex-row items-center gap-2.5 text-center lg:text-right">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    selectedRole === 'driver' && !pendingApprovalRequest
                      ? 'bg-slate-950 text-lime-400'
                      : 'bg-slate-800 text-lime-400'
                  }`}
                >
                  <Car className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-black">كابتن / مندوب توصيل</div>
                  <div
                    className={`hidden lg:block text-xs mt-0.5 ${
                      selectedRole === 'driver' && !pendingApprovalRequest
                        ? 'text-slate-800 font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    توكتوك، موتوسيكل، أو سيارة · رصيد ترحيبي{' '}
                    <span className="font-mono-num">{settings.welcomeBonus}</span> ج.م عند الاعتماد
                  </div>
                </div>
              </div>
              <ArrowLeft className="hidden lg:block w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedRole('admin');
                if (pendingApprovalRequest) onClearPendingView();
              }}
              className={`p-3.5 rounded-2xl border text-right transition-all cursor-pointer flex flex-col lg:flex-row items-center lg:items-center justify-between gap-2 ${
                selectedRole === 'admin' && !pendingApprovalRequest
                  ? 'bg-lime-400 text-slate-950 border-lime-300 shadow-lg shadow-lime-400/15'
                  : 'bg-slate-900/90 text-white border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex flex-col lg:flex-row items-center gap-2.5 text-center lg:text-right">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    selectedRole === 'admin' && !pendingApprovalRequest
                      ? 'bg-slate-950 text-lime-400'
                      : 'bg-slate-800 text-lime-400'
                  }`}
                >
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-black">موظف / إدارة</div>
                  <div
                    className={`hidden lg:block text-xs mt-0.5 ${
                      selectedRole === 'admin' && !pendingApprovalRequest
                        ? 'text-slate-800 font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    طلب صلاحية إدارية (تنبيه P0 للمالك) أو دخول المالك المعتمد
                  </div>
                </div>
              </div>
              <ArrowLeft className="hidden lg:block w-4 h-4 shrink-0" />
            </button>
          </div>

          {/* Pre-approved Demo Shortcuts */}
          <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>حسابات مُعتمدة مسبقاً للمعاينة:</span>
            <button
              type="button"
              onClick={() =>
                onPassengerLogin({ name: 'زائر كفر الشيخ (معتمد)', phone: '01000000000' })
              }
              className="text-lime-400 hover:text-lime-300 font-bold underline cursor-pointer"
            >
              راكب معتمد
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => drivers[0] && onExistingDriverLogin(drivers[0].id)}
              className="text-lime-400 hover:text-lime-300 font-bold underline cursor-pointer"
            >
              كابتن معتمد
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onOwnerLogin}
              className="text-amber-300 hover:text-amber-200 font-bold underline cursor-pointer"
            >
              دخول المالك (أحمد عبدالحميد)
            </button>
          </div>
        </section>

        {/* Right Form / Pending Approval Gate Card */}
        <section className="lg:col-span-7 bg-white text-slate-950 rounded-3xl p-5 sm:p-7 shadow-2xl border border-slate-200">
          {pendingApprovalRequest ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      pendingApprovalRequest.status === 'approved'
                        ? 'bg-emerald-600 text-white'
                        : pendingApprovalRequest.status === 'rejected'
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-950 text-amber-400'
                    }`}
                  >
                    {pendingApprovalRequest.status === 'approved' ? (
                      <CheckCircle2 className="w-6 h-6" />
                    ) : pendingApprovalRequest.status === 'rejected' ? (
                      <XCircle className="w-6 h-6" />
                    ) : (
                      <Lock className="w-6 h-6" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-slate-500 font-mono-num">
                      #{pendingApprovalRequest.approval_request_id} ·{' '}
                      {ROLE_AR_LABEL[pendingApprovalRequest.requested_role]}
                    </div>
                    <h2 className="text-lg sm:text-xl font-black text-slate-950">
                      {pendingApprovalRequest.status === 'approved'
                        ? 'تم اعتماد حسابك وتفعيله بواسطة المالك!'
                        : pendingApprovalRequest.status === 'rejected'
                        ? 'تم رفض طلب التسجيل'
                        : 'الحساب مقفل — بانتظار موافقة المالك اليدوية'}
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClearPendingView}
                  className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
                  aria-label="تسجيل طلب آخر"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Access Gate Status Matrix */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 font-semibold">حالة التسجيل (Status)</div>
                  <div
                    dir="ltr"
                    className={`font-mono-num font-black mt-1 ${
                      pendingApprovalRequest.status === 'approved'
                        ? 'text-emerald-700'
                        : pendingApprovalRequest.status === 'rejected'
                        ? 'text-rose-600'
                        : 'text-amber-700'
                    }`}
                  >
                    {pendingApprovalRequest.status}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 font-semibold">تفعيل الحساب (is_active)</div>
                  <div dir="ltr" className="font-mono-num font-black text-slate-900 mt-1">
                    {String(pendingApprovalRequest.is_active)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 font-semibold">الصلاحيات (privileges)</div>
                  <div dir="ltr" className="font-mono-num font-black text-slate-900 mt-1 truncate">
                    {pendingApprovalRequest.privileges.length === 0
                      ? '[] (Zero Access)'
                      : `${pendingApprovalRequest.privileges.length} granted`}
                  </div>
                </div>
              </div>

              {/* Captured Applicant Details */}
              <div className="p-4 rounded-2xl bg-slate-950 text-white space-y-2 text-xs border border-slate-800">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="font-bold text-lime-400">بيانات الطلب المُرسلة للمالك للمراجعة</span>
                  <span className="font-mono-num text-slate-400">
                    {pendingApprovalRequest.applicant_id}
                  </span>
                </div>
                {(pendingApprovalRequest.avatar_url ||
                  pendingApprovalRequest.submitted_documents_or_details.avatarUrl) && (
                  <div className="flex items-center gap-3 py-1.5 border-b border-slate-800/80">
                    <CaptainAvatar
                      avatarUrl={
                        pendingApprovalRequest.avatar_url ||
                        pendingApprovalRequest.submitted_documents_or_details.avatarUrl
                      }
                      name={pendingApprovalRequest.full_name}
                      size="lg"
                    />
                    <div>
                      <div className="text-xs font-black text-white">الصورة الشخصية المرفوعة للمراجعة</div>
                      <div className="text-[11px] text-lime-400">مرفقة مع طلب التوثيق للمالك</div>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-300">
                  <div>
                    الاسم: <strong className="text-white">{pendingApprovalRequest.full_name}</strong>
                  </div>
                  <div>
                    التواصل:{' '}
                    <strong className="text-white font-mono-num">
                      {pendingApprovalRequest.phone_or_email}
                    </strong>
                  </div>
                  <div>
                    الجهاز:{' '}
                    <span className="text-slate-400 font-mono-num">
                      {pendingApprovalRequest.device_info.slice(0, 42)}
                    </span>
                  </div>
                  <div>
                    IP:{' '}
                    <span className="text-lime-300 font-mono-num">
                      {pendingApprovalRequest.ip_address}
                    </span>
                  </div>
                </div>
                <div className="text-slate-300 pt-1">
                  التفاصيل: {pendingApprovalRequest.submitted_documents_or_details.summary}
                </div>
              </div>

              {pendingApprovalRequest.status === 'rejected' && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
                  <div className="font-black">سبب الرفض من المالك:</div>
                  <div>{pendingApprovalRequest.rejection_reason}</div>
                </div>
              )}

              {pendingApprovalRequest.status === 'pending_approval' && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5 leading-relaxed">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    تم إرسال إشعار فوري للمالك (
                    <span className="font-mono-num font-bold">
                      {pendingApprovalRequest.requested_role === 'admin'
                        ? 'P0 Critical — admin.registration.approval_required'
                        : 'P1 High — admin.user.pending_review'}
                    </span>
                    ). لا يمكن دخول التطبيق أو لوحة الإدارة إلا بعد الضغط على{' '}
                    <strong>اعتماد وتفعيل</strong> من لوحة المالك.
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                {pendingApprovalRequest.status === 'approved' ? (
                  <button
                    type="button"
                    onClick={() =>
                      onEnterApprovedAccount(pendingApprovalRequest.approval_request_id)
                    }
                    className="flex-1 h-12 rounded-2xl bg-lime-400 hover:bg-lime-300 text-slate-950 font-black text-sm cursor-pointer flex items-center justify-center gap-2"
                  >
                    <span>الدخول إلى حسابي المُفعّل الآن</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOwnerLogin}
                    className="flex-1 h-12 rounded-2xl bg-slate-950 hover:bg-slate-800 text-lime-400 font-black text-sm cursor-pointer flex items-center justify-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>فتح لوحة المالك للمراجعة والاعتماد الآن</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClearPendingView}
                  className="h-12 px-5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold text-xs cursor-pointer"
                >
                  العودة لنماذج التسجيل
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* PASSENGER FORM */}
              {selectedRole === 'passenger' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                    <div>
                      <h2 className="text-lg sm:text-xl font-black text-slate-950">
                        بوابة الراكب والمرسل — Twsila
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        يخضع كل تسجيل جديد لمراجعة وموافقة المالك اليدوية قبل التفعيل
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
                      <button
                        type="button"
                        onClick={() => setPassengerTab('register')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                          passengerTab === 'register'
                            ? 'bg-slate-950 text-lime-400'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        تسجيل جديد
                      </button>
                      <button
                        type="button"
                        onClick={() => setPassengerTab('existing')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                          passengerTab === 'existing'
                            ? 'bg-slate-950 text-lime-400'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        حساب معتمد
                      </button>
                    </div>
                  </div>

                  {passengerTab === 'register' ? (
                    <form onSubmit={handlePassengerRegisterSubmit} className="space-y-3.5">
                      <div>
                        <label
                          htmlFor="auth-passenger-name"
                          className="block text-xs font-extrabold text-slate-800 mb-1.5"
                        >
                          الاسم بالكامل
                        </label>
                        <input
                          id="auth-passenger-name"
                          type="text"
                          required
                          value={passengerName}
                          onChange={(e) => {
                            setPassengerName(e.target.value);
                            setPassengerError(null);
                          }}
                          placeholder="مثال: محمود السيد عبد الله"
                          className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold focus:outline-none focus:border-slate-950 focus:bg-white"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="auth-passenger-phone"
                            className="block text-xs font-extrabold text-slate-800 mb-1.5"
                          >
                            رقم الموبايل
                          </label>
                          <input
                            id="auth-passenger-phone"
                            type="tel"
                            required
                            value={passengerPhone}
                            onChange={(e) => {
                              setPassengerPhone(e.target.value);
                              setPassengerError(null);
                            }}
                            placeholder="01012345678"
                            dir="ltr"
                            className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono-num font-bold text-right focus:outline-none focus:border-slate-950 focus:bg-white"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="auth-passenger-center"
                            className="block text-xs font-extrabold text-slate-800 mb-1.5"
                          >
                            المركز السكني
                          </label>
                          <select
                            id="auth-passenger-center"
                            value={passengerDistrict}
                            onChange={(e) => setPassengerDistrict(e.target.value)}
                            className="w-full h-12 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                          >
                            {KFS_CENTERS.map((c) => (
                              <option key={c.id} value={c.name}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200 text-[11px] text-slate-700 font-semibold">
                        سيظل الحساب في حالة <span className="font-mono-num font-bold">pending_approval</span> حتى تتم المراجعة والاعتماد من المالك.
                      </div>

                      {passengerError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                          {passengerError}
                        </div>
                      )}

                      <button
                        type="submit"
                        className="w-full h-13 rounded-2xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-slate-950 font-black text-base shadow-lg shadow-lime-400/20 transition-all cursor-pointer flex items-center justify-center gap-2"
                      >
                        <span>إرسال طلب التسجيل لمراجعة المالك</span>
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                    </form>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-xs text-slate-600 leading-relaxed">
                        دخول سريع بحساب راكب مُعتمد مسبقاً لتجربة طلب مشوار أو توصيل طرد والتفاوض
                        مع الكباتن مباشرة:
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          onPassengerLogin({
                            name: passengerName.trim() || 'زائر كفر الشيخ (معتمد)',
                            phone: passengerPhone.trim() || '01000000000',
                          })
                        }
                        className="w-full h-12 rounded-2xl bg-slate-950 hover:bg-slate-800 text-lime-400 font-black text-sm cursor-pointer flex items-center justify-center gap-2"
                      >
                        <span>دخول بحساب الراكب المعتمد</span>
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* DRIVER FORM */}
              {selectedRole === 'driver' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                    <div>
                      <h2 className="text-lg sm:text-xl font-black text-slate-950">
                        بوابة الكابتن والمندوب — Twsila
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        يُشترط مراجعة الرخصة والاعتماد اليدوي من المالك قبل استلام الطلبات
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
                      <button
                        type="button"
                        onClick={() => setDriverTab('register')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                          driverTab === 'register'
                            ? 'bg-slate-950 text-lime-400'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        تسجيل جديد
                      </button>
                      <button
                        type="button"
                        onClick={() => setDriverTab('existing')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                          driverTab === 'existing'
                            ? 'bg-slate-950 text-lime-400'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        كابتن معتمد
                      </button>
                    </div>
                  </div>

                  {driverTab === 'existing' ? (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <label
                          htmlFor="existing-driver-select"
                          className="block text-xs font-extrabold text-slate-800"
                        >
                          اختر حساب الكابتن المعتمد
                        </label>
                        <select
                          id="existing-driver-select"
                          value={selectedExistingDriverId}
                          onChange={(e) => setSelectedExistingDriverId(e.target.value)}
                          className="w-full h-12 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900"
                        >
                          {drivers.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name} · {getVehicleOption(d.vehicleType).shortName} ({d.centerName})
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          selectedExistingDriverId && onExistingDriverLogin(selectedExistingDriverId)
                        }
                        className="w-full h-13 rounded-2xl bg-lime-400 hover:bg-lime-300 text-slate-950 font-black text-base cursor-pointer flex items-center justify-center gap-2"
                      >
                        <span>دخول إلى لوحة الكابتن المعتمد</span>
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleDriverRegisterSubmit} className="space-y-3.5">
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
                                  ? 'bg-slate-950 text-lime-400 border-slate-950'
                                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              <VehicleIcon type={v.id} className="w-5 h-5" />
                              <span className="text-xs font-extrabold">{v.shortName}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            اسم الكابتن
                          </label>
                          <input
                            type="text"
                            required
                            value={drvName}
                            onChange={(e) => setDrvName(e.target.value)}
                            placeholder="الاسم الثلاثي"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold focus:bg-white focus:outline-none focus:border-slate-950"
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
                            placeholder="010..."
                            dir="ltr"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono-num font-bold text-right focus:bg-white focus:outline-none focus:border-slate-950"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            المركز / المدينة
                          </label>
                          <select
                            value={drvCenter}
                            onChange={(e) => setDrvCenter(e.target.value)}
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                          >
                            {KFS_CENTERS.map((c) => (
                              <option key={c.id} value={c.name}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            موديل المركبة
                          </label>
                          <input
                            type="text"
                            required
                            value={drvModel}
                            onChange={(e) => setDrvModel(e.target.value)}
                            placeholder={
                              drvVehicleType === 'toktok'
                                ? 'بجاج RE 2024'
                                : drvVehicleType === 'motorcycle'
                                ? 'هوجان F250'
                                : 'نيسان صني 2023'
                            }
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold focus:bg-white focus:outline-none focus:border-slate-950"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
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
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold focus:bg-white focus:outline-none focus:border-slate-950"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            لون المركبة
                          </label>
                          <input
                            type="text"
                            value={drvColor}
                            onChange={(e) => setDrvColor(e.target.value)}
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold focus:bg-white focus:outline-none focus:border-slate-950"
                          />
                        </div>
                      </div>

                      {/* Mandatory Captain Profile Photo Picker (Gallery + Live Selfie) */}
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

                        {/* Hidden File Inputs: Gallery & Front Camera Selfie */}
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
                          <div className="p-3.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 space-y-2.5">
                            <div className="flex items-center gap-3">
                              <div className="w-12 h-12 rounded-full bg-[#0F172A] text-[#A6E22E] flex items-center justify-center shrink-0 ring-2 ring-[#A6E22E]/40">
                                {isProcessingAvatar ? (
                                  <Loader2 className="w-5 h-5 animate-spin" />
                                ) : (
                                  <User className="w-5 h-5" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-black text-slate-900">
                                  {isProcessingAvatar
                                    ? 'جاري تجهيز وضغط الصورة...'
                                    : 'رفع صورة شخصية واضحة للكابتن'}
                                </div>
                                <div className="text-[11px] text-slate-600 mt-0.5">
                                  تظهر صورتك للمالك عند المراجعة وللراكب أثناء الرحلة لزيادة الثقة والأمان.
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={isProcessingAvatar}
                                onClick={() => avatarCameraInputRef.current?.click()}
                                className="min-h-[42px] px-3 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-[#A6E22E] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <Camera className="w-4 h-4 shrink-0" />
                                <span>التقاط سيلفي</span>
                              </button>
                              <button
                                type="button"
                                disabled={isProcessingAvatar}
                                onClick={() => avatarGalleryInputRef.current?.click()}
                                className="min-h-[42px] px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-900 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <ImagePlus className="w-4 h-4 shrink-0 text-slate-700" />
                                <span>اختيار من المعرض</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="p-3 rounded-2xl border-2 border-[#A6E22E] bg-lime-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={avatarCompressed.dataUrl}
                                alt="معاينة الصورة الشخصية للكابتن"
                                className="w-16 h-16 rounded-full object-cover border-2 border-[#0F172A] shadow-sm shrink-0 bg-white"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-black text-[#0F172A] flex items-center gap-1">
                                  <CheckCircle2 className="w-4 h-4 text-[#4D7805] shrink-0" />
                                  <span>تم تجهيز الصورة الشخصية بنجاح</span>
                                </div>
                                <div className="text-[11px] font-bold text-slate-600 truncate mt-0.5 font-mono-num">
                                  {avatarCompressed.fileName} · {avatarCompressed.sizeKb} KB (600px JPEG)
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => avatarCameraInputRef.current?.click()}
                                className="px-2.5 h-9 rounded-xl bg-[#0F172A] text-[#A6E22E] text-[11px] font-black flex items-center gap-1 cursor-pointer"
                                title="تصوير سيلفي جديد"
                              >
                                <Camera className="w-3.5 h-3.5" />
                                <span>سيلفي</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => avatarGalleryInputRef.current?.click()}
                                className="px-2.5 h-9 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-900 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>تغيير الصورة</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAvatarCompressed(null);
                                  setAvatarError(null);
                                }}
                                className="p-2 rounded-xl hover:bg-white text-slate-500 cursor-pointer"
                                aria-label="حذف الصورة الشخصية"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}

                        {!avatarCompressed && !avatarError && (
                          <p className="text-[11px] font-bold text-amber-700">
                            تنبيه: يجب رفع صورتك الشخصية الواضحة لتفعيل زر إرسال طلب الكابتن.
                          </p>
                        )}
                        {avatarError && (
                          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700">
                            {avatarError}
                          </div>
                        )}
                      </div>

                      {/* Driver License / ID Upload + Live Preview */}
                      <div className="space-y-2">
                        <label className="block text-xs font-extrabold text-slate-800">
                          صورة رخصة القيادة أو البطاقة الشخصية (مطلوبة للمراجعة)
                        </label>
                        {!licenseDataUrl ? (
                          <label className="flex flex-col items-center justify-center gap-1.5 p-4 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer transition-colors text-center">
                            <Upload className="w-5 h-5 text-slate-700" />
                            <span className="text-xs font-bold text-slate-800">
                              {isReadingFile
                                ? 'جاري تجهيز الصورة...'
                                : 'اضغط لرفع صورة الرخصة أو البطاقة (PNG / JPG)'}
                            </span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleLicenseUpload}
                              className="sr-only"
                            />
                          </label>
                        ) : (
                          <div className="flex items-center gap-3 p-2.5 rounded-2xl border border-lime-500/40 bg-lime-50">
                            <img
                              src={licenseDataUrl}
                              alt="معاينة مستند الكابتن"
                              className="w-16 h-12 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1 truncate">
                                <FileImage className="w-3.5 h-3.5 text-lime-700 shrink-0" />
                                <span className="truncate">{licenseFileName}</span>
                              </div>
                              <div className="text-[11px] font-bold text-lime-800 flex items-center gap-1 mt-0.5">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>جاهز للإرسال للمالك (pending_approval)</span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setLicenseDataUrl('');
                                setLicenseFileName('');
                              }}
                              className="p-2 rounded-lg hover:bg-white text-slate-600 cursor-pointer"
                              aria-label="إزالة الصورة"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      {settings.welcomeBonus > 0 && (
                        <div className="p-2.5 rounded-xl bg-slate-950 text-lime-400 text-xs font-extrabold text-center">
                          يُصرف الرصيد الترحيبي ({settings.welcomeBonus} ج.م) فور اعتماد المالك للحساب
                        </div>
                      )}

                      {driverError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                          {driverError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={!avatarCompressed || isProcessingAvatar || isSubmittingAvatar}
                        className={`w-full h-13 rounded-2xl font-black text-base transition-all flex items-center justify-center gap-2 ${
                          !avatarCompressed || isProcessingAvatar || isSubmittingAvatar
                            ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                            : 'bg-lime-400 hover:bg-lime-300 text-slate-950 shadow-lg shadow-lime-400/20 cursor-pointer'
                        }`}
                      >
                        {isSubmittingAvatar ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span>جاري رفع الصورة وتقديم الطلب...</span>
                          </>
                        ) : !avatarCompressed ? (
                          <span>ارفع الصورة الشخصية للكابتن أولاً للمتابعة</span>
                        ) : (
                          <span>إرسال طلب الكابتن للمراجعة والاعتماد</span>
                        )}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* STAFF / ADMIN FORM */}
              {selectedRole === 'admin' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                    <div>
                      <h2 className="text-lg sm:text-xl font-black text-slate-950">
                        بوابة الإدارة والموظفين — Twsila
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        يُحظر التفعيل التلقائي لأي حساب إداري جديد ويُرسل تنبيه P0 فوري للمالك
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
                      <button
                        type="button"
                        onClick={() => setStaffTab('register')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                          staffTab === 'register'
                            ? 'bg-slate-950 text-lime-400'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        طلب صلاحية جديد
                      </button>
                      <button
                        type="button"
                        onClick={() => setStaffTab('owner')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                          staffTab === 'owner'
                            ? 'bg-slate-950 text-lime-400'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        دخول المالك
                      </button>
                    </div>
                  </div>

                  {staffTab === 'owner' ? (
                    <div className="space-y-4">
                      <div className="p-4 rounded-2xl bg-slate-950 text-white space-y-2 border border-slate-800">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-black text-lime-400">
                            حساب المالك المعتمد — أحمد عبدالحميد
                          </span>
                          <span className="px-2 py-0.5 rounded bg-lime-400 text-slate-950 text-[10px] font-black">
                            OWNER
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          يمنح الدخول بصلاحية المالك إمكانية مراجعة طلبات التسجيل المعلقة (الراكب،
                          الكابتن، والإدارة)، اعتمادها أو رفضها، مراقبة تنبيهات P0، وتشغيل مختبر
                          الإشعارات.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onOwnerLogin}
                        className="w-full h-13 rounded-2xl bg-lime-400 hover:bg-lime-300 text-slate-950 font-black text-base cursor-pointer flex items-center justify-center gap-2"
                      >
                        <ShieldCheck className="w-5 h-5" />
                        <span>فتح لوحة المالك والإدارة</span>
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleStaffRegisterSubmit} className="space-y-4">
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-900 flex items-start gap-2">
                        <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span>
                          تحذير أمني: أي تسجيل لحساب إداري جديد يدخل في{' '}
                          <span className="font-mono-num">pending_approval</span> بدون صلاحيات ويُطلق
                          تنبيه طوارئ P0 للمالك. المحاولات المتكررة تطلق إنذاراً أمنياً.
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="staff-name-input"
                            className="block text-xs font-extrabold text-slate-800 mb-1"
                          >
                            الاسم الكامل للمتقدم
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
                            placeholder="مثال: كريم مصطفى"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold focus:bg-white focus:outline-none focus:border-slate-950"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="staff-code-input"
                            className="block text-xs font-extrabold text-slate-800 mb-1"
                          >
                            الموبايل أو البريد الإلكتروني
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
                            placeholder="staff@twsilh.com أو 010..."
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold focus:bg-white focus:outline-none focus:border-slate-950"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="staff-reason-input"
                          className="block text-xs font-extrabold text-slate-800 mb-1"
                        >
                          تفاصيل الوظيفة / المرجع للمراجعة
                        </label>
                        <input
                          id="staff-reason-input"
                          type="text"
                          value={staffReason}
                          onChange={(e) => setStaffReason(e.target.value)}
                          placeholder="مثال: مشرف شيفت مسائي — فرع كفر الشيخ"
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold focus:bg-white focus:outline-none focus:border-slate-950"
                        />
                      </div>

                      <div className="space-y-2">
                        <label className="block text-xs font-extrabold text-slate-800">
                          الصلاحية المطلوبة (تُمنح فقط بعد موافقة المالك)
                        </label>
                        <div className="space-y-2">
                          {PERMISSION_OPTIONS.map((perm) => {
                            const active = staffPermission === perm.id;
                            return (
                              <button
                                key={perm.id}
                                type="button"
                                onClick={() => setStaffPermission(perm.id)}
                                className={`w-full p-3 rounded-xl border text-right flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-slate-950 text-white border-slate-950'
                                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                <div>
                                  <div className="text-xs font-black flex items-center gap-1.5">
                                    <BadgeCheck
                                      className={`w-4 h-4 ${active ? 'text-lime-400' : 'text-slate-500'}`}
                                    />
                                    <span>{perm.title}</span>
                                  </div>
                                  <div
                                    className={`text-[11px] mt-0.5 ${
                                      active ? 'text-slate-300' : 'text-slate-500'
                                    }`}
                                  >
                                    {perm.desc}
                                  </div>
                                </div>
                                <UserCheck
                                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                                    active ? 'text-lime-400' : 'text-transparent'
                                  }`}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {staffError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                          {staffError}
                        </div>
                      )}

                      <button
                        type="submit"
                        className="w-full h-13 rounded-2xl bg-lime-400 hover:bg-lime-300 text-slate-950 font-black text-base shadow-lg shadow-lime-400/20 cursor-pointer transition-all"
                      >
                        إرسال طلب الحساب الإداري لموافقة المالك (P0)
                      </button>
                    </form>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-3 px-4 text-center text-[11px] text-slate-400">
        <span dir="ltr" className="font-bold text-slate-200">
          Twsila
        </span>{' '}
        · إدارة أحمد عبدالحميد · محافظة كفر الشيخ · شحن المحافظ:{' '}
        <span dir="ltr" className="font-mono-num text-lime-400 font-bold">
          01022628521
        </span>
      </footer>
    </div>
  );
};
