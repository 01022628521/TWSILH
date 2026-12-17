import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileImage,
  FileText,
  Headphones,
  ImagePlus,
  KeyRound,
  Loader2,
  Lock,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  User,
  UserPlus,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { KFS_CENTERS, VEHICLE_OPTIONS, getVehicleOption } from '../data/kfsLocations';
import {
  CompressedAvatarResult,
  compressCaptainAvatarFile,
  uploadCaptainAvatarToStorage,
  uploadCaptainDocumentToStorage,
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
  onRiderLogin: (payload: {
    phone: string;
    password: string;
    termsAccepted?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onRiderRegister: (payload: {
    name: string;
    phone: string;
    password: string;
    centerName?: string;
    termsAccepted?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onCaptainLogin: (payload: {
    phone: string;
    password: string;
    termsAccepted?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onCaptainRegister: (payload: {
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
  }) => Promise<{ ok: boolean; error?: string }>;
  onStaffLogin: (payload: {
    phone: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onRequestPasswordResetOtp?: (phone: string) => Promise<{ ok: boolean; error?: string }>;
  onVerifyPasswordResetOtp?: (
    phone: string,
    otpCode: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onCompletePasswordResetWithOtp?: (payload: {
    phone: string;
    otpCode: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; error?: string; role?: 'rider' | 'captain' | 'admin' | 'owner' }>;
  onClearPendingView: () => void;
  onRefreshApprovalStatus?: () => Promise<void> | void;
  onOpenSupportForBlockedUser?: (user: {
    userId: string;
    userRole: 'rider' | 'captain';
    userName: string;
    userPhone: string;
  }) => void;
}

type RoleTab = 'rider' | 'captain' | 'staff';
type AuthSubMode = 'login' | 'register';

export const AuthOnboarding: React.FC<AuthOnboardingProps> = ({
  settings,
  realtimeStatus = isSupabaseConfigured ? 'connecting' : 'error',
  supabaseFallbackReason,
  pendingCaptain,
  pendingApprovalRequest,
  blockedAccount,
  onRiderLogin,
  onRiderRegister,
  onCaptainLogin,
  onCaptainRegister,
  onStaffLogin,
  onRequestPasswordResetOtp,
  onVerifyPasswordResetOtp,
  onCompletePasswordResetWithOtp,
  onClearPendingView,
  onRefreshApprovalStatus,
  onOpenSupportForBlockedUser,
}) => {
  const [roleTab, setRoleTab] = useState<RoleTab>('rider');
  const [checkingApproval, setCheckingApproval] = useState(false);

  // Rider Login vs New Account state
  const [riderMode, setRiderMode] = useState<AuthSubMode>('login');
  const [riderLoginPhone, setRiderLoginPhone] = useState('');
  const [riderLoginPwd, setRiderLoginPwd] = useState('');
  const [showRiderLoginPwd, setShowRiderLoginPwd] = useState(false);

  const [riderName, setRiderName] = useState('');
  const [riderRegPhone, setRiderRegPhone] = useState('');
  const [riderRegPwd, setRiderRegPwd] = useState('');
  const [showRiderRegPwd, setShowRiderRegPwd] = useState(false);
  const [riderCenter, setRiderCenter] = useState(KFS_CENTERS[0].name);
  const [isSubmittingRider, setIsSubmittingRider] = useState(false);
  const [riderError, setRiderError] = useState<string | null>(null);

  // Captain Login vs New Account state
  const [captainMode, setCaptainMode] = useState<AuthSubMode>('login');
  const [captainLoginPhone, setCaptainLoginPhone] = useState('');
  const [captainLoginPwd, setCaptainLoginPwd] = useState('');
  const [showCaptainLoginPwd, setShowCaptainLoginPwd] = useState(false);
  const [isCaptainLoggingIn, setIsCaptainLoggingIn] = useState(false);
  const [captainLoginError, setCaptainLoginError] = useState<string | null>(null);

  // New Captain fields
  const [drvName, setDrvName] = useState('');
  const [drvPhone, setDrvPhone] = useState('');
  const [drvPassword, setDrvPassword] = useState('');
  const [showDrvRegPwd, setShowDrvRegPwd] = useState(false);
  const [drvCenter, setDrvCenter] = useState(KFS_CENTERS[0].name);
  const [drvVehicleType, setDrvVehicleType] = useState<VehicleType>('toktok');
  const [drvModel, setDrvModel] = useState('');
  const [drvPlate, setDrvPlate] = useState('');
  const [drvColor, setDrvColor] = useState('');
  const [avatarCompressed, setAvatarCompressed] = useState<CompressedAvatarResult | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);
  const [idFrontFile, setIdFrontFile] = useState<File | null>(null);
  const [idFrontPreviewUrl, setIdFrontPreviewUrl] = useState('');
  const [idFrontFileName, setIdFrontFileName] = useState('');
  const [isReadingIdFront, setIsReadingIdFront] = useState(false);
  const [idBackFile, setIdBackFile] = useState<File | null>(null);
  const [idBackPreviewUrl, setIdBackPreviewUrl] = useState('');
  const [idBackFileName, setIdBackFileName] = useState('');
  const [isReadingIdBack, setIsReadingIdBack] = useState(false);
  const [licenseFile, setLicenseFile] = useState<File | null>(null);
  const [licensePreviewUrl, setLicensePreviewUrl] = useState('');
  const [licenseFileName, setLicenseFileName] = useState('');
  const [isReadingLicense, setIsReadingLicense] = useState(false);
  const [isSubmittingCaptain, setIsSubmittingCaptain] = useState(false);
  const [captainRegError, setCaptainRegError] = useState<string | null>(null);

  // Staff / Admin Login state (Login only — unlocked via 5 consecutive taps on TAWSELA logo/title)
  const [staffPhone, setStaffPhone] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPwd, setShowStaffPwd] = useState(false);
  const [isSubmittingStaff, setIsSubmittingStaff] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [staffUnlockNotice, setStaffUnlockNotice] = useState(false);
  const brandTapCountRef = useRef(0);
  const brandLastTapAtRef = useRef(0);
  const staffNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (staffNoticeTimerRef.current) {
        clearTimeout(staffNoticeTimerRef.current);
      }
    };
  }, []);

  const handleBrandSecretStaffTap = () => {
    const now = Date.now();
    if (now - brandLastTapAtRef.current > 2500) {
      brandTapCountRef.current = 0;
    }
    brandLastTapAtRef.current = now;
    brandTapCountRef.current += 1;

    if (brandTapCountRef.current >= 5) {
      brandTapCountRef.current = 0;
      setRoleTab('staff');
      setStaffError(null);
      setStaffUnlockNotice(true);
      if (staffNoticeTimerRef.current) {
        clearTimeout(staffNoticeTimerRef.current);
      }
      staffNoticeTimerRef.current = setTimeout(() => {
        setStaffUnlockNotice(false);
      }, 3200);
    }
  };

  // Mandatory Terms & Conditions + Disclaimer consent state (Rider & Captain Login/Register)
  const [riderLoginTermsAccepted, setRiderLoginTermsAccepted] = useState(false);
  const [riderRegTermsAccepted, setRiderRegTermsAccepted] = useState(false);
  const [captainLoginTermsAccepted, setCaptainLoginTermsAccepted] = useState(false);
  const [captainRegTermsAccepted, setCaptainRegTermsAccepted] = useState(false);
  const [termsModalSource, setTermsModalSource] = useState<
    'rider_login' | 'rider_register' | 'captain_login' | 'captain_register' | null
  >(null);

  const TERMS_CONSENT_REQUIRED_MSG =
    'يجب الموافقة على الشروط والأحكام وإخلاء المسؤولية للمتابعة';

  const handleAcceptTermsFromModal = () => {
    if (termsModalSource === 'rider_login') {
      setRiderLoginTermsAccepted(true);
      setRiderError((prev) => (prev === TERMS_CONSENT_REQUIRED_MSG ? null : prev));
    } else if (termsModalSource === 'rider_register') {
      setRiderRegTermsAccepted(true);
      setRiderError((prev) => (prev === TERMS_CONSENT_REQUIRED_MSG ? null : prev));
    } else if (termsModalSource === 'captain_login') {
      setCaptainLoginTermsAccepted(true);
      setCaptainLoginError((prev) => (prev === TERMS_CONSENT_REQUIRED_MSG ? null : prev));
    } else if (termsModalSource === 'captain_register') {
      setCaptainRegTermsAccepted(true);
      setCaptainRegError((prev) => (prev === TERMS_CONSENT_REQUIRED_MSG ? null : prev));
    }
    setTermsModalSource(null);
  };

  // Forgot Password Modal state (3-step WhatsApp OTP flow)
  const [isForgotPwdOpen, setIsForgotPwdOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<'phone' | 'otp' | 'new_password' | 'done'>('phone');
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotOtpCode, setForgotOtpCode] = useState('');
  const [forgotInfoMsg, setForgotInfoMsg] = useState<string | null>(null);
  const [forgotNewPwd, setForgotNewPwd] = useState('');
  const [forgotConfirmPwd, setForgotConfirmPwd] = useState('');
  const [showForgotNewPwd, setShowForgotNewPwd] = useState(false);
  const [showForgotConfirmPwd, setShowForgotConfirmPwd] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccessMsg, setForgotSuccessMsg] = useState<string | null>(null);
  const [isResettingPwd, setIsResettingPwd] = useState(false);

  const openForgotPasswordModal = (prefillPhone = '') => {
    setForgotStep('phone');
    setForgotPhone(prefillPhone.trim());
    setForgotOtpCode('');
    setForgotInfoMsg(null);
    setForgotNewPwd('');
    setForgotConfirmPwd('');
    setShowForgotNewPwd(false);
    setShowForgotConfirmPwd(false);
    setForgotError(null);
    setForgotSuccessMsg(null);
    setIsForgotPwdOpen(true);
  };

  const handleRequestOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPhone = normalizePhoneInput(forgotPhone);
    if (!isValidEgyptPhone(normalizedPhone)) {
      setForgotError('يرجى إدخال رقم موبايل مصري صحيح مكون من 11 رقم يبدأ بـ 01.');
      return;
    }
    if (!onRequestPasswordResetOtp) {
      setForgotError('خدمة استعادة كلمة المرور غير متاحة حالياً.');
      return;
    }

    setForgotError(null);
    setIsResettingPwd(true);
    const res = await onRequestPasswordResetOtp(normalizedPhone);
    setIsResettingPwd(false);

    if (!res.ok) {
      setForgotError(res.error || 'هذا الرقم غير مسجل');
      return;
    }

    setForgotPhone(normalizedPhone);
    setForgotOtpCode('');
    setForgotInfoMsg('تم إرسال طلب استعادة كلمة المرور للإدارة، ستصلك رسالة بالكود على واتساب');
    setForgotStep('otp');
  };

  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = forgotOtpCode.trim().replace(/[٠-٩]/g, (d) =>
      String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    );
    if (!/^\d{4,8}$/.test(cleanOtp)) {
      setForgotError('يرجى إدخال كود التأكيد الرقمي المرسل لك عبر واتساب.');
      return;
    }
    if (!onVerifyPasswordResetOtp) {
      setForgotError('خدمة التحقق من الكود غير متاحة حالياً.');
      return;
    }

    setForgotError(null);
    setIsResettingPwd(true);
    const res = await onVerifyPasswordResetOtp(forgotPhone, cleanOtp);
    setIsResettingPwd(false);

    if (!res.ok) {
      setForgotError(res.error || 'كود التأكيد غير صحيح أو منتهي الصلاحية.');
      return;
    }

    setForgotOtpCode(cleanOtp);
    setForgotNewPwd('');
    setForgotConfirmPwd('');
    setForgotStep('new_password');
  };

  const handleCompleteOtpPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPhone = normalizePhoneInput(forgotPhone);
    if (forgotNewPwd.length < 6) {
      setForgotError('يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل.');
      return;
    }
    if (forgotNewPwd !== forgotConfirmPwd) {
      setForgotError('كلمة المرور الجديدة وتأكيدها غير متطابقتين.');
      return;
    }
    if (!onCompletePasswordResetWithOtp) {
      setForgotError('خدمة استعادة كلمة المرور غير متاحة حالياً.');
      return;
    }

    setForgotError(null);
    setIsResettingPwd(true);
    const res = await onCompletePasswordResetWithOtp({
      phone: normalizedPhone,
      otpCode: forgotOtpCode.trim(),
      newPassword: forgotNewPwd,
    });
    setIsResettingPwd(false);

    if (!res.ok) {
      setForgotError(res.error || 'تعذر تحديث كلمة المرور، يرجى المحاولة مرة أخرى.');
      return;
    }

    if (res.role === 'captain') {
      setRoleTab('captain');
      setCaptainMode('login');
      setCaptainLoginPhone(normalizedPhone);
      setCaptainLoginPwd('');
      setCaptainLoginError(null);
    } else if (res.role === 'admin' || res.role === 'owner') {
      setRoleTab('staff');
      setStaffPhone(normalizedPhone);
      setStaffPassword('');
      setStaffError(null);
    } else {
      setRoleTab('rider');
      setRiderMode('login');
      setRiderLoginPhone(normalizedPhone);
      setRiderLoginPwd('');
      setRiderError(null);
    }

    setForgotSuccessMsg(
      'تم تعيين كلمة المرور الجديدة وحفظها بنجاح. يمكنك الآن تسجيل الدخول فوراً بكلمة المرور الجديدة.'
    );
    setForgotStep('done');
  };

  const avatarGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const avatarCameraInputRef = useRef<HTMLInputElement | null>(null);

  const handleRiderLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!riderLoginTermsAccepted) {
      setRiderError(TERMS_CONSENT_REQUIRED_MSG);
      return;
    }
    const normalizedPhone = normalizePhoneInput(riderLoginPhone);
    if (!isValidEgyptPhone(normalizedPhone)) {
      setRiderError('يرجى إدخال رقم موبايل مصري صحيح مكون من 11 رقم يبدأ بـ 01.');
      return;
    }
    if (!riderLoginPwd) {
      setRiderError('يرجى إدخال كلمة المرور.');
      return;
    }
    setRiderError(null);
    setIsSubmittingRider(true);
    const res = await onRiderLogin({
      phone: normalizedPhone,
      password: riderLoginPwd,
      termsAccepted: true,
    });
    setIsSubmittingRider(false);
    if (!res.ok) {
      setRiderError(res.error || 'رقم الموبايل أو كلمة المرور غير صحيحة.');
    }
  };

  const handleRiderRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!riderRegTermsAccepted) {
      setRiderError(TERMS_CONSENT_REQUIRED_MSG);
      return;
    }
    const cleanName = riderName.trim();
    const normalizedPhone = normalizePhoneInput(riderRegPhone);
    if (cleanName.length < 2) {
      setRiderError('يرجى كتابة اسمك الكريم (حرفين على الأقل).');
      return;
    }
    if (!isValidEgyptPhone(normalizedPhone)) {
      setRiderError('يرجى إدخال رقم موبايل مصري صحيح مكون من 11 رقم يبدأ بـ 01.');
      return;
    }
    if (riderRegPwd.length < 6) {
      setRiderError('يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.');
      return;
    }

    setRiderError(null);
    setIsSubmittingRider(true);
    const res = await onRiderRegister({
      name: cleanName,
      phone: normalizedPhone,
      password: riderRegPwd,
      centerName: riderCenter,
      termsAccepted: true,
    });
    setIsSubmittingRider(false);
    if (!res.ok) {
      setRiderError(res.error || 'تعذر إنشاء الحساب — حاول مرة أخرى.');
    }
  };

  const handleCaptainLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captainLoginTermsAccepted) {
      setCaptainLoginError(TERMS_CONSENT_REQUIRED_MSG);
      return;
    }
    const normalizedPhone = normalizePhoneInput(captainLoginPhone);
    if (!isValidEgyptPhone(normalizedPhone)) {
      setCaptainLoginError('يرجى إدخال رقم موبايل مصري صحيح (11 رقم يبدأ بـ 01).');
      return;
    }
    if (!captainLoginPwd) {
      setCaptainLoginError('يرجى إدخال كلمة المرور.');
      return;
    }
    setCaptainLoginError(null);
    setIsCaptainLoggingIn(true);
    const res = await onCaptainLogin({
      phone: normalizedPhone,
      password: captainLoginPwd,
      termsAccepted: true,
    });
    setIsCaptainLoggingIn(false);
    if (!res.ok) {
      setCaptainLoginError(
        res.error || 'رقم الموبايل غير مسجل ككابتن أو كلمة المرور غير صحيحة.'
      );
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

  const handleIdFrontSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsReadingIdFront(true);
    setCaptainRegError(null);
    const compressed = await compressCaptainAvatarFile(file);
    setIsReadingIdFront(false);
    if (!compressed.ok) {
      setCaptainRegError(compressed.error);
      return;
    }
    setIdFrontFile(file);
    setIdFrontPreviewUrl(compressed.dataUrl);
    setIdFrontFileName(compressed.fileName);
  };

  const handleIdBackSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsReadingIdBack(true);
    setCaptainRegError(null);
    const compressed = await compressCaptainAvatarFile(file);
    setIsReadingIdBack(false);
    if (!compressed.ok) {
      setCaptainRegError(compressed.error);
      return;
    }
    setIdBackFile(file);
    setIdBackPreviewUrl(compressed.dataUrl);
    setIdBackFileName(compressed.fileName);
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
    if (!captainRegTermsAccepted) {
      setCaptainRegError(TERMS_CONSENT_REQUIRED_MSG);
      return;
    }
    const cleanName = drvName.trim();
    const normalizedPhone = normalizePhoneInput(drvPhone);

    if (cleanName.length < 3) {
      setCaptainRegError('يرجى كتابة الاسم بالكامل للكابتن (3 أحرف على الأقل).');
      return;
    }
    if (!isValidEgyptPhone(normalizedPhone)) {
      setCaptainRegError('يرجى إدخال رقم هاتف مصري صحيح مكون من 11 رقم يبدأ بـ 01.');
      return;
    }
    if (drvPassword.length < 6) {
      setCaptainRegError('يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.');
      return;
    }
    if (!avatarCompressed) {
      setAvatarError('الصورة الشخصية للكابتن إجبارية — يرجى رفع صورة واضحة أو التقاط سيلفي.');
      setCaptainRegError('يرجى رفع الصورة الشخصية للكابتن قبل إتمام التسجيل.');
      return;
    }
    if (!idFrontFile && !idFrontPreviewUrl) {
      setCaptainRegError('صورة وجه البطاقة الشخصية إجبارية — يرجى رفع صورة واضحة لوجه البطاقة.');
      return;
    }
    if (!idBackFile && !idBackPreviewUrl) {
      setCaptainRegError('صورة ظهر البطاقة الشخصية إجبارية — يرجى رفع صورة واضحة لظهر البطاقة.');
      return;
    }

    setCaptainRegError(null);
    setAvatarError(null);
    setIsSubmittingCaptain(true);

    const avatarUploaded = await uploadCaptainAvatarToStorage(
      { blob: avatarCompressed.blob, dataUrl: avatarCompressed.dataUrl },
      normalizedPhone
    );

    let finalIdFrontUrl = idFrontPreviewUrl;
    let finalIdFrontName = idFrontFileName || 'وجه_البطاقة';
    if (idFrontFile) {
      const frontRes = await uploadCaptainDocumentToStorage(
        idFrontFile,
        normalizedPhone,
        'id_front'
      );
      if (!frontRes.ok) {
        setIsSubmittingCaptain(false);
        setCaptainRegError(frontRes.error);
        return;
      }
      finalIdFrontUrl = frontRes.publicUrl;
      finalIdFrontName = frontRes.fileName;
    }

    let finalIdBackUrl = idBackPreviewUrl;
    let finalIdBackName = idBackFileName || 'ظهر_البطاقة';
    if (idBackFile) {
      const backRes = await uploadCaptainDocumentToStorage(
        idBackFile,
        normalizedPhone,
        'id_back'
      );
      if (!backRes.ok) {
        setIsSubmittingCaptain(false);
        setCaptainRegError(backRes.error);
        return;
      }
      finalIdBackUrl = backRes.publicUrl;
      finalIdBackName = backRes.fileName;
    }

    let finalLicenseUrl = licensePreviewUrl || '';
    let finalLicenseName = licenseFileName || '';
    if (licenseFile) {
      const licUploaded = await uploadCaptainDocumentToStorage(
        licenseFile,
        normalizedPhone,
        'license'
      );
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
      password: drvPassword,
      centerName: drvCenter,
      vehicleType: drvVehicleType,
      carModel: drvModel.trim(),
      plateNumber: drvPlate.trim(),
      carColor: drvColor.trim(),
      avatarUrl: avatarUploaded.avatarUrl,
      idFrontUrl: finalIdFrontUrl,
      idBackUrl: finalIdBackUrl,
      idFrontFileName: finalIdFrontName,
      idBackFileName: finalIdBackName,
      licenseDocUrl: finalLicenseUrl || undefined,
      licenseFileName: finalLicenseName || undefined,
      termsAccepted: true,
    });
    setIsSubmittingCaptain(false);
    if (!res.ok) {
      setCaptainRegError(res.error || 'تعذر تسجيل الكابتن، يرجى المحاولة مرة أخرى.');
    }
  };

  const handleStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPhone = normalizePhoneInput(staffPhone);
    if (!isValidEgyptPhone(normalizedPhone)) {
      setStaffError('يرجى إدخال رقم موبايل مصري صحيح (11 رقم يبدأ بـ 01).');
      return;
    }
    if (!staffPassword) {
      setStaffError('يرجى إدخال كلمة المرور.');
      return;
    }
    setStaffError(null);
    setIsSubmittingStaff(true);
    const res = await onStaffLogin({
      phone: normalizedPhone,
      password: staffPassword,
    });
    setIsSubmittingStaff(false);
    if (!res.ok) {
      setStaffError(res.error || 'بيانات الموظف غير مطابقة أو الحساب غير مفعّل.');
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

  const isSupabaseConnected = isSupabaseConfigured && realtimeStatus === 'connected';
  const isSupabaseConnecting = isSupabaseConfigured && realtimeStatus === 'connecting';

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#B5F329] text-[#0B1220] flex flex-col justify-between"
    >
      {/* Top Header */}
      <header className="border-b border-[#0B1220]/10 bg-[#B5F329]/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div onClick={handleBrandSecretStaffTap} className="select-none">
            <BrandLogo
              logoUrl={settings.brandLogoUrl}
              size="md"
              theme="lime"
              showSubtitle={false}
            />
          </div>
          <div className="flex items-center gap-2">
            <PWAInstallButton variant="compact" tone="dark" />
            {!isSupabaseConnected && !isSupabaseConnecting && supabaseFallbackReason && (
              <span
                title={supabaseFallbackReason}
                className="hidden sm:inline-block text-[10px] font-bold text-[#0B1220]/80 max-w-[240px] truncate"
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
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-black border whitespace-nowrap shrink-0 shadow-[0_4px_12px_rgba(11,18,32,0.10)] ${
                isSupabaseConnected
                  ? 'bg-[#A6E226] text-[#0B1220] border-[#0B1220]/20'
                  : isSupabaseConnecting
                  ? 'bg-amber-200 text-amber-950 border-amber-900/20'
                  : 'bg-[#0F172A] text-rose-300 border-rose-500/40'
              }`}
            >
              <Radio className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isSupabaseConnected
                  ? 'متصل'
                  : isSupabaseConnecting
                  ? 'جاري الربط...'
                  : 'غير متصل'}
              </span>
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
        {/* Brand Intro Column */}
        <section className="lg:col-span-5 space-y-6">
          <div className="py-1 sm:py-2">
            <h1 className="text-4xl sm:text-5xl font-black leading-[1.15] tracking-tight text-[#0B1220] text-center lg:text-right drop-shadow-[0_4px_10px_rgba(11,18,32,0.14)]">
              تحرك بذكاء مع
              <span
                dir="ltr"
                onClick={handleBrandSecretStaffTap}
                className="block mt-1 select-none"
              >
                TAWSELA
              </span>
            </h1>
          </div>

          <div className="space-y-3 text-xs text-slate-300">
            <div className="p-4 rounded-[20px] bg-[#0F172A] shadow-[0_14px_28px_-6px_rgba(11,18,32,0.34)] flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#B5F329] text-[#0F172A] shadow-[0_4px_12px_rgba(0,0,0,0.22)] flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-black text-white">دخول سريع وآمن للراكب</div>
                <div className="text-slate-300 mt-1 leading-relaxed">
                  سجل دخولك برقم الموبايل وكلمة المرور أو أنشئ حساباً جديداً في ثوانٍ وابدأ طلب مشوارك.
                </div>
              </div>
            </div>

            {roleTab === 'captain' && (
              <div className="p-4 rounded-[20px] bg-[#0F172A] shadow-[0_14px_28px_-6px_rgba(11,18,32,0.34)] flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-[#1E293B] border border-slate-700/70 text-[#B5F329] shadow-[0_4px_12px_rgba(0,0,0,0.24)] flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-black text-white">
                    رصيد ترحيبي {settings.welcomeBonus || 20} ج.م للكابتن الجديد
                  </div>
                  <div className="text-slate-300 mt-1 leading-relaxed">
                    استقبل طلبات منطقتك، قدّم سعرك المناسب.
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Auth Card Column */}
        <section className="lg:col-span-7 bg-white text-[#0F172A] rounded-[28px] p-5 sm:p-7 shadow-[0_18px_40px_-8px_rgba(11,18,32,0.24)] border border-[#0B1220]/10">
          {gateStatus ? (
            /* STATUS GATE SCREEN (pending_approval / suspended / rejected) */
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      gateStatus === 'suspended' || gateStatus === 'rejected'
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#0F172A] text-[#B5F329]'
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
                        {[
                          getVehicleOption(pendingCaptain.vehicleType).shortName,
                          pendingCaptain.carModel,
                          pendingCaptain.plateNumber ? `(${pendingCaptain.plateNumber})` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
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
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed space-y-2">
                  <div className="font-black flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-amber-700" />
                    <span>حسابك قيد المراجعة لدى الإدارة</span>
                  </div>
                  <p>
                    أهلاً بك يا <strong>{gateDisplayName}</strong>. تم حفظ بياناتك بنجاح وحسابك الآن
                    بانتظار مراجعة وموافقة إدارة TAWSELA، وسيتم تفعيله لاستقبال الطلبات فور الموافقة.
                  </p>
                  {onRefreshApprovalStatus && (
                    <button
                      type="button"
                      disabled={checkingApproval}
                      onClick={async () => {
                        setCheckingApproval(true);
                        try {
                          await onRefreshApprovalStatus();
                        } finally {
                          setCheckingApproval(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-900 hover:bg-amber-800 text-white font-black text-xs cursor-pointer disabled:opacity-60"
                    >
                      {checkingApproval ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {checkingApproval ? 'جاري التحقق...' : 'تحديث حالة الحساب الآن'}
                      </span>
                    </button>
                  )}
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
                        userName: gateDisplayName || 'مستخدم TAWSELA',
                        userPhone: gateDisplayPhone,
                      })
                    }
                    className="flex-1 min-h-[48px] rounded-2xl bg-[#0F172A] hover:bg-slate-800 text-[#B5F329] font-black text-sm cursor-pointer flex items-center justify-center gap-2"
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
              {staffUnlockNotice && (
                <div className="flex justify-center">
                  <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0F172A]/90 text-[#B5F329] text-[11px] font-bold shadow-sm"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>تم تفعيل وضع دخول الموظف</span>
                  </span>
                </div>
              )}

              {/* 2-Role Selector ("راكب" | "كابتن") */}
              <div className="grid grid-cols-2 gap-1.5 p-1.5 bg-[#0F172A] rounded-2xl shadow-[0_8px_20px_-4px_rgba(15,23,42,0.28)]">
                <button
                  type="button"
                  onClick={() => {
                    setRoleTab('rider');
                    setRiderError(null);
                  }}
                  className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    roleTab === 'rider'
                      ? 'bg-[#B5F329] text-[#0F172A] shadow-[0_3px_10px_rgba(0,0,0,0.2)]'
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
                      ? 'bg-[#B5F329] text-[#0F172A] shadow-[0_3px_10px_rgba(0,0,0,0.2)]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Car className="w-4 h-4 shrink-0" />
                  <span>كابتن</span>
                </button>
              </div>

              {/* TAB 1: RIDER (Login / New Account) */}
              {roleTab === 'rider' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F4F6F5] rounded-xl border border-slate-200 shadow-[0_3px_10px_rgba(15,23,42,0.05)]">
                    <button
                      type="button"
                      onClick={() => {
                        setRiderMode('login');
                        setRiderError(null);
                      }}
                      className={`min-h-[44px] rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        riderMode === 'login'
                          ? 'bg-[#0F172A] text-[#B5F329] shadow-[0_4px_12px_rgba(15,23,42,0.22)]'
                          : 'text-slate-700 hover:text-[#0F172A]'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>تسجيل الدخول</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRiderMode('register');
                        setRiderError(null);
                      }}
                      className={`min-h-[44px] rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        riderMode === 'register'
                          ? 'bg-[#0F172A] text-[#B5F329] shadow-[0_4px_12px_rgba(15,23,42,0.22)]'
                          : 'text-slate-700 hover:text-[#0F172A]'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>حساب جديد</span>
                    </button>
                  </div>

                  {riderMode === 'login' ? (
                    <form onSubmit={handleRiderLoginSubmit} className="space-y-4">
                      <div>
                        <h2 className="text-lg font-black text-[#0F172A]">
                          تسجيل دخول الراكب
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          أدخل رقم الموبايل وكلمة المرور للوصول إلى حسابك وطلب مشوارك
                        </p>
                      </div>

                      <div>
                        <label
                          htmlFor="rider-login-phone"
                          className="block text-xs font-extrabold text-slate-800 mb-1.5"
                        >
                          رقم الموبايل
                        </label>
                        <input
                          id="rider-login-phone"
                          type="tel"
                          required
                          value={riderLoginPhone}
                          onChange={(e) => {
                            setRiderLoginPhone(e.target.value);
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
                          htmlFor="rider-login-password"
                          className="block text-xs font-extrabold text-slate-800 mb-1.5"
                        >
                          كلمة المرور
                        </label>
                        <div className="relative">
                          <input
                            id="rider-login-password"
                            type={showRiderLoginPwd ? 'text' : 'password'}
                            required
                            value={riderLoginPwd}
                            onChange={(e) => {
                              setRiderLoginPwd(e.target.value);
                              setRiderError(null);
                            }}
                            placeholder="••••••••"
                            dir="ltr"
                            autoComplete="current-password"
                            className="w-full h-12 pl-11 pr-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-bold text-right focus:outline-none focus:border-[#0F172A] focus:bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRiderLoginPwd((v) => !v)}
                            aria-label={showRiderLoginPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#0F172A] cursor-pointer p-1"
                          >
                            {showRiderLoginPwd ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => openForgotPasswordModal(riderLoginPhone)}
                            className="text-xs font-extrabold text-[#0F172A] hover:text-[#4D7805] underline underline-offset-4 cursor-pointer py-1"
                          >
                            نسيت كلمة المرور؟
                          </button>
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] space-y-2">
                        <div className="flex items-start gap-2.5">
                          <input
                            id="rider-login-terms-checkbox"
                            type="checkbox"
                            checked={riderLoginTermsAccepted}
                            onChange={(e) => {
                              setRiderLoginTermsAccepted(e.target.checked);
                              if (e.target.checked) {
                                setRiderError((prev) =>
                                  prev === TERMS_CONSENT_REQUIRED_MSG ? null : prev
                                );
                              }
                            }}
                            className="mt-0.5 w-4 h-4 rounded accent-[#0F172A] cursor-pointer shrink-0"
                          />
                          <label
                            htmlFor="rider-login-terms-checkbox"
                            className="text-xs font-bold text-slate-700 leading-relaxed cursor-pointer select-none"
                          >
                            قرأت{' '}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                setTermsModalSource('rider_login');
                              }}
                              className="font-black text-[#0F172A] hover:text-[#4D7805] underline underline-offset-4 cursor-pointer"
                            >
                              الشروط والأحكام
                            </button>
                          </label>
                        </div>
                      </div>

                      {riderError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                          {riderError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmittingRider}
                        aria-disabled={!riderLoginTermsAccepted}
                        className={`w-full min-h-[52px] rounded-2xl font-black text-base transition-all flex items-center justify-center gap-2 ${
                          !riderLoginTermsAccepted
                            ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                            : 'bg-[#B5F329] hover:bg-[#a6e320] text-[#0F172A] shadow-lg shadow-[#B5F329]/25 cursor-pointer'
                        }`}
                      >
                        {isSubmittingRider ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span>جاري التحقق من الحساب...</span>
                          </>
                        ) : (
                          <>
                            <span>دخول إلى حسابي</span>
                            <ArrowLeft className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleRiderRegisterSubmit} className="space-y-3.5">
                      <div>
                        <h2 className="text-lg font-black text-[#0F172A]">
                          إنشاء حساب راكب جديد
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          أنشئ حسابك برقم الموبايل وكلمة مرور لحفظ بياناتك ومشاويرك على Supabase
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
                          value={riderRegPhone}
                          onChange={(e) => {
                            setRiderRegPhone(e.target.value);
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
                          htmlFor="rider-reg-password"
                          className="block text-xs font-extrabold text-slate-800 mb-1.5"
                        >
                          كلمة المرور (6 أحرف على الأقل)
                        </label>
                        <div className="relative">
                          <input
                            id="rider-reg-password"
                            type={showRiderRegPwd ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={riderRegPwd}
                            onChange={(e) => {
                              setRiderRegPwd(e.target.value);
                              setRiderError(null);
                            }}
                            placeholder="••••••••"
                            dir="ltr"
                            autoComplete="new-password"
                            className="w-full h-12 pl-11 pr-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-bold text-right focus:outline-none focus:border-[#0F172A] focus:bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRiderRegPwd((v) => !v)}
                            aria-label={showRiderRegPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#0F172A] cursor-pointer p-1"
                          >
                            {showRiderRegPwd ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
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

                      <div className="p-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] space-y-2">
                        <div className="flex items-start gap-2.5">
                          <input
                            id="rider-register-terms-checkbox"
                            type="checkbox"
                            checked={riderRegTermsAccepted}
                            onChange={(e) => {
                              setRiderRegTermsAccepted(e.target.checked);
                              if (e.target.checked) {
                                setRiderError((prev) =>
                                  prev === TERMS_CONSENT_REQUIRED_MSG ? null : prev
                                );
                              }
                            }}
                            className="mt-0.5 w-4 h-4 rounded accent-[#0F172A] cursor-pointer shrink-0"
                          />
                          <label
                            htmlFor="rider-register-terms-checkbox"
                            className="text-xs font-bold text-slate-700 leading-relaxed cursor-pointer select-none"
                          >
                            قرأت{' '}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                setTermsModalSource('rider_register');
                              }}
                              className="font-black text-[#0F172A] hover:text-[#4D7805] underline underline-offset-4 cursor-pointer"
                            >
                              الشروط والأحكام
                            </button>
                          </label>
                        </div>
                      </div>

                      {riderError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                          {riderError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmittingRider}
                        aria-disabled={!riderRegTermsAccepted}
                        className={`w-full min-h-[52px] rounded-2xl font-black text-base transition-all flex items-center justify-center gap-2 ${
                          !riderRegTermsAccepted
                            ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                            : 'bg-[#B5F329] hover:bg-[#a6e320] text-[#0F172A] shadow-lg shadow-[#B5F329]/25 cursor-pointer'
                        }`}
                      >
                        {isSubmittingRider ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span>جاري إنشاء الحساب...</span>
                          </>
                        ) : (
                          <>
                            <span>تسجيل حساب جديد وبدء المشوار</span>
                            <ArrowLeft className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* TAB 2: CAPTAIN (Login / New Account) */}
              {roleTab === 'captain' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F4F6F5] rounded-xl border border-slate-200 shadow-[0_3px_10px_rgba(15,23,42,0.05)]">
                    <button
                      type="button"
                      onClick={() => {
                        setCaptainMode('login');
                        setCaptainRegError(null);
                      }}
                      className={`min-h-[44px] rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        captainMode === 'login'
                          ? 'bg-[#0F172A] text-[#B5F329] shadow-[0_4px_12px_rgba(15,23,42,0.22)]'
                          : 'text-slate-700 hover:text-[#0F172A]'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>تسجيل الدخول</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCaptainMode('register');
                        setCaptainLoginError(null);
                      }}
                      className={`min-h-[44px] rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        captainMode === 'register'
                          ? 'bg-[#0F172A] text-[#B5F329] shadow-[0_4px_12px_rgba(15,23,42,0.22)]'
                          : 'text-slate-700 hover:text-[#0F172A]'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>حساب جديد</span>
                    </button>
                  </div>

                  {captainMode === 'login' ? (
                    <form onSubmit={handleCaptainLoginSubmit} className="space-y-4">
                      <div>
                        <h2 className="text-lg font-black text-[#0F172A]">
                          تسجيل دخول الكابتن
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          أدخل رقم الموبايل وكلمة المرور للتحقق من حالة التوثيق ودخول لوحة الطلبات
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

                      <div>
                        <label
                          htmlFor="captain-login-password"
                          className="block text-xs font-extrabold text-slate-800 mb-1.5"
                        >
                          كلمة المرور
                        </label>
                        <div className="relative">
                          <input
                            id="captain-login-password"
                            type={showCaptainLoginPwd ? 'text' : 'password'}
                            required
                            value={captainLoginPwd}
                            onChange={(e) => {
                              setCaptainLoginPwd(e.target.value);
                              setCaptainLoginError(null);
                            }}
                            placeholder="••••••••"
                            dir="ltr"
                            autoComplete="current-password"
                            className="w-full h-12 pl-11 pr-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-bold text-right focus:outline-none focus:border-[#0F172A] focus:bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => setShowCaptainLoginPwd((v) => !v)}
                            aria-label={showCaptainLoginPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#0F172A] cursor-pointer p-1"
                          >
                            {showCaptainLoginPwd ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => openForgotPasswordModal(captainLoginPhone)}
                            className="text-xs font-extrabold text-[#0F172A] hover:text-[#4D7805] underline underline-offset-4 cursor-pointer py-1"
                          >
                            نسيت كلمة المرور؟
                          </button>
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] space-y-2">
                        <div className="flex items-start gap-2.5">
                          <input
                            id="captain-login-terms-checkbox"
                            type="checkbox"
                            checked={captainLoginTermsAccepted}
                            onChange={(e) => {
                              setCaptainLoginTermsAccepted(e.target.checked);
                              if (e.target.checked) {
                                setCaptainLoginError((prev) =>
                                  prev === TERMS_CONSENT_REQUIRED_MSG ? null : prev
                                );
                              }
                            }}
                            className="mt-0.5 w-4 h-4 rounded accent-[#0F172A] cursor-pointer shrink-0"
                          />
                          <label
                            htmlFor="captain-login-terms-checkbox"
                            className="text-xs font-bold text-slate-700 leading-relaxed cursor-pointer select-none"
                          >
                            قرأت{' '}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                setTermsModalSource('captain_login');
                              }}
                              className="font-black text-[#0F172A] hover:text-[#4D7805] underline underline-offset-4 cursor-pointer"
                            >
                              الشروط والأحكام
                            </button>
                          </label>
                        </div>
                      </div>

                      {captainLoginError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                          {captainLoginError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isCaptainLoggingIn}
                        aria-disabled={!captainLoginTermsAccepted}
                        className={`w-full min-h-[52px] rounded-2xl font-black text-base transition-all flex items-center justify-center gap-2 ${
                          !captainLoginTermsAccepted
                            ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                            : 'bg-[#B5F329] hover:bg-[#a6e320] text-[#0F172A] shadow-lg shadow-[#B5F329]/25 cursor-pointer'
                        }`}
                      >
                        {isCaptainLoggingIn ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span>جاري التحقق من حساب الكابتن...</span>
                          </>
                        ) : (
                          <>
                            <span>دخول إلى حسابي</span>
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
                            حساب كابتن جديد
                          </h2>
                          <p className="text-xs text-slate-500">
                            رصيد ترحيبي فوري{' '}
                            <strong className="text-[#4D7805]">
                              {settings.welcomeBonus || 20} ج.م
                            </strong>{' '}
                            عند التوثيق
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-[#0F172A] text-[#B5F329] text-[11px] font-black shrink-0">
                          +{settings.welcomeBonus || 20} ج.م
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            الاسم بالكامل <span className="text-rose-600 font-black">(إجباري)</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={drvName}
                            onChange={(e) => {
                              setDrvName(e.target.value);
                              setCaptainRegError(null);
                            }}
                            placeholder="مثال: محمود السيد عبد الله"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-bold focus:bg-white focus:outline-none focus:border-[#0F172A]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            رقم الهاتف <span className="text-rose-600 font-black">(إجباري)</span>
                          </label>
                          <input
                            type="tel"
                            required
                            value={drvPhone}
                            onChange={(e) => {
                              setDrvPhone(e.target.value);
                              setCaptainRegError(null);
                            }}
                            placeholder="01012345678"
                            dir="ltr"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-mono-num font-bold text-right focus:bg-white focus:outline-none focus:border-[#0F172A]"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="captain-reg-password"
                          className="block text-xs font-extrabold text-slate-800 mb-1"
                        >
                          كلمة المرور (6 أحرف على الأقل){' '}
                          <span className="text-rose-600 font-black">(إجباري)</span>
                        </label>
                        <div className="relative">
                          <input
                            id="captain-reg-password"
                            type={showDrvRegPwd ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={drvPassword}
                            onChange={(e) => {
                              setDrvPassword(e.target.value);
                              setCaptainRegError(null);
                            }}
                            placeholder="••••••••"
                            dir="ltr"
                            autoComplete="new-password"
                            className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-bold text-right focus:bg-white focus:outline-none focus:border-[#0F172A]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowDrvRegPwd((v) => !v)}
                            aria-label={showDrvRegPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#0F172A] cursor-pointer"
                          >
                            {showDrvRegPwd ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-extrabold text-slate-800 mb-1.5">
                          نوع المركبة <span className="text-slate-500 font-semibold">(اختياري)</span>
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {VEHICLE_OPTIONS.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => setDrvVehicleType(v.id)}
                              className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                                drvVehicleType === v.id
                                  ? 'bg-[#0F172A] text-[#B5F329] border-[#0F172A]'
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
                            موديل المركبة <span className="text-slate-500 font-semibold">(اختياري)</span>
                          </label>
                          <input
                            type="text"
                            value={drvModel}
                            onChange={(e) => setDrvModel(e.target.value)}
                            placeholder="اختياري — مثال: بجاج RE"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-semibold focus:bg-white focus:outline-none focus:border-[#0F172A]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            رقم اللوحة <span className="text-slate-500 font-semibold">(اختياري)</span>
                          </label>
                          <input
                            type="text"
                            value={drvPlate}
                            onChange={(e) => setDrvPlate(e.target.value)}
                            placeholder="اختياري — مثال: ك ف ش 841"
                            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F4F6F5] text-xs font-bold focus:bg-white focus:outline-none focus:border-[#0F172A]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-extrabold text-slate-800 mb-1">
                            المركز <span className="text-slate-500 font-semibold">(اختياري)</span>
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
                          لون المركبة <span className="text-slate-500 font-semibold">(اختياري)</span>
                        </label>
                        <input
                          type="text"
                          value={drvColor}
                          onChange={(e) => setDrvColor(e.target.value)}
                          placeholder="اختياري — مثال: أسود / أصفر"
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
                              <div className="w-10 h-10 rounded-full bg-[#0F172A] text-[#B5F329] flex items-center justify-center shrink-0">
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
                                  تُحفظ بأمان لمراجعة الإدارة وتظهر للراكب.
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={isProcessingAvatar}
                                onClick={() => avatarCameraInputRef.current?.click()}
                                className="min-h-[44px] px-3 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-[#B5F329] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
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
                          <div className="p-3 rounded-2xl border-2 border-[#B5F329] bg-lime-50/70 flex items-center justify-between gap-2">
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

                      {/* Mandatory National ID Front & Back Upload */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="block text-xs font-extrabold text-slate-800">
                            صورة البطاقة الشخصية (وجه + ظهر){' '}
                            <span className="text-rose-600 font-black">(إجبارية)</span>
                          </label>
                          <span className="text-[11px] font-bold text-slate-500">
                            الوجه والظهر مطلوبان
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {/* Front ID */}
                          <div className="space-y-1">
                            <span className="block text-[11px] font-extrabold text-slate-700">
                              وجه البطاقة <span className="text-rose-600">(إجباري)</span>
                            </span>
                            {!idFrontPreviewUrl ? (
                              <label className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl border-2 border-dashed border-slate-300 bg-[#F4F6F5] hover:bg-slate-100 cursor-pointer text-center min-h-[88px]">
                                <Upload className="w-4 h-4 text-slate-700" />
                                <span className="text-[11px] font-bold text-slate-800">
                                  {isReadingIdFront
                                    ? 'جاري تجهيز وجه البطاقة...'
                                    : 'رفع صورة وجه البطاقة'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  onChange={handleIdFrontSelected}
                                  className="sr-only"
                                />
                              </label>
                            ) : (
                              <div className="flex items-center gap-2.5 p-2 rounded-2xl border-2 border-[#B5F329] bg-lime-50">
                                <img
                                  src={idFrontPreviewUrl}
                                  alt="معاينة وجه البطاقة"
                                  className="w-12 h-10 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-black text-[#0F172A] flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#4D7805] shrink-0" />
                                    <span className="truncate">وجه البطاقة</span>
                                  </div>
                                  <div className="text-[10px] text-slate-600 truncate">
                                    {idFrontFileName}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIdFrontFile(null);
                                    setIdFrontPreviewUrl('');
                                    setIdFrontFileName('');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white text-slate-600 cursor-pointer"
                                  aria-label="حذف صورة وجه البطاقة"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Back ID */}
                          <div className="space-y-1">
                            <span className="block text-[11px] font-extrabold text-slate-700">
                              ظهر البطاقة <span className="text-rose-600">(إجباري)</span>
                            </span>
                            {!idBackPreviewUrl ? (
                              <label className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl border-2 border-dashed border-slate-300 bg-[#F4F6F5] hover:bg-slate-100 cursor-pointer text-center min-h-[88px]">
                                <Upload className="w-4 h-4 text-slate-700" />
                                <span className="text-[11px] font-bold text-slate-800">
                                  {isReadingIdBack
                                    ? 'جاري تجهيز ظهر البطاقة...'
                                    : 'رفع صورة ظهر البطاقة'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  onChange={handleIdBackSelected}
                                  className="sr-only"
                                />
                              </label>
                            ) : (
                              <div className="flex items-center gap-2.5 p-2 rounded-2xl border-2 border-[#B5F329] bg-lime-50">
                                <img
                                  src={idBackPreviewUrl}
                                  alt="معاينة ظهر البطاقة"
                                  className="w-12 h-10 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-black text-[#0F172A] flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#4D7805] shrink-0" />
                                    <span className="truncate">ظهر البطاقة</span>
                                  </div>
                                  <div className="text-[10px] text-slate-600 truncate">
                                    {idBackFileName}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIdBackFile(null);
                                    setIdBackPreviewUrl('');
                                    setIdBackFileName('');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white text-slate-600 cursor-pointer"
                                  aria-label="حذف صورة ظهر البطاقة"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Optional Driver License Upload */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-extrabold text-slate-800">
                          صورة رخصة القيادة{' '}
                          <span className="text-slate-500 font-semibold">(اختياري)</span>
                        </label>
                        {!licensePreviewUrl ? (
                          <label className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl border border-dashed border-slate-300 bg-[#F4F6F5] hover:bg-slate-100 cursor-pointer text-center">
                            <Upload className="w-4 h-4 text-slate-600" />
                            <span className="text-[11px] font-bold text-slate-700">
                              {isReadingLicense
                                ? 'جاري ضغط وتجهيز الرخصة...'
                                : 'اضغط لرفع صورة رخصة القيادة إن وجدت (اختياري)'}
                            </span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleLicenseSelected}
                              className="sr-only"
                            />
                          </label>
                        ) : (
                          <div className="flex items-center gap-3 p-2.5 rounded-2xl border border-[#B5F329] bg-lime-50">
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

                      <div className="p-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] space-y-2">
                        <div className="flex items-start gap-2.5">
                          <input
                            id="captain-register-terms-checkbox"
                            type="checkbox"
                            checked={captainRegTermsAccepted}
                            onChange={(e) => {
                              setCaptainRegTermsAccepted(e.target.checked);
                              if (e.target.checked) {
                                setCaptainRegError((prev) =>
                                  prev === TERMS_CONSENT_REQUIRED_MSG ? null : prev
                                );
                              }
                            }}
                            className="mt-0.5 w-4 h-4 rounded accent-[#0F172A] cursor-pointer shrink-0"
                          />
                          <label
                            htmlFor="captain-register-terms-checkbox"
                            className="text-xs font-bold text-slate-700 leading-relaxed cursor-pointer select-none"
                          >
                            قرأت{' '}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                setTermsModalSource('captain_register');
                              }}
                              className="font-black text-[#0F172A] hover:text-[#4D7805] underline underline-offset-4 cursor-pointer"
                            >
                              الشروط والأحكام
                            </button>
                          </label>
                        </div>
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
                          isProcessingAvatar ||
                          isReadingIdFront ||
                          isReadingIdBack ||
                          isReadingLicense
                        }
                        aria-disabled={
                          !captainRegTermsAccepted ||
                          drvName.trim().length < 3 ||
                          !isValidEgyptPhone(normalizePhoneInput(drvPhone)) ||
                          drvPassword.length < 6 ||
                          !avatarCompressed ||
                          !idFrontPreviewUrl ||
                          !idBackPreviewUrl
                        }
                        className={`w-full min-h-[52px] rounded-2xl font-black text-base transition-all flex items-center justify-center gap-2 ${
                          isSubmittingCaptain ||
                          !captainRegTermsAccepted ||
                          drvName.trim().length < 3 ||
                          !isValidEgyptPhone(normalizePhoneInput(drvPhone)) ||
                          drvPassword.length < 6 ||
                          !avatarCompressed ||
                          !idFrontPreviewUrl ||
                          !idBackPreviewUrl ||
                          isProcessingAvatar ||
                          isReadingIdFront ||
                          isReadingIdBack ||
                          isReadingLicense
                            ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                            : 'bg-[#B5F329] hover:bg-[#a6e320] text-[#0F172A] shadow-lg shadow-[#B5F329]/25 cursor-pointer'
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

              {/* TAB 3: STAFF / ADMIN (Default Phone + Password Login ONLY — creation restricted to Admin Dashboard) */}
              {roleTab === 'staff' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F4F6F5] rounded-xl border border-slate-200 shadow-[0_3px_10px_rgba(15,23,42,0.05)]">
                    <div className="min-h-[44px] rounded-lg text-xs font-black bg-[#0F172A] text-[#B5F329] shadow-[0_4px_12px_rgba(15,23,42,0.22)] flex items-center justify-center gap-1.5 whitespace-nowrap">
                      <Lock className="w-3.5 h-3.5" />
                      <span>تسجيل الدخول</span>
                    </div>
                    <div
                      className="min-h-[44px] rounded-lg text-[11px] font-bold text-slate-500 flex items-center justify-center gap-1 select-none whitespace-nowrap"
                      title="إنشاء الموظفين يتم من داخل لوحة الإدارة فقط"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>الإضافة من الإدارة فقط</span>
                    </div>
                  </div>

                  <form onSubmit={handleStaffSubmit} className="space-y-4">
                    <div>
                      <h2 className="text-lg font-black text-[#0F172A]">
                        بوابة الموظفين والإدارة
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        سجّل دخولك برقم الموبايل وكلمة المرور المعتمدة لفتح لوحة الإدارة أو صلاحيات التشغيل
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="staff-phone-input"
                        className="block text-xs font-extrabold text-slate-800 mb-1.5"
                      >
                        رقم الموبايل
                      </label>
                      <input
                        id="staff-phone-input"
                        type="tel"
                        required
                        value={staffPhone}
                        onChange={(e) => {
                          setStaffPhone(e.target.value);
                          setStaffError(null);
                        }}
                        placeholder="01012345678"
                        dir="ltr"
                        autoComplete="tel"
                        className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-mono-num font-bold text-right focus:outline-none focus:border-[#0F172A] focus:bg-white"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="staff-password-input"
                        className="block text-xs font-extrabold text-slate-800 mb-1.5"
                      >
                        كلمة المرور
                      </label>
                      <div className="relative">
                        <input
                          id="staff-password-input"
                          type={showStaffPwd ? 'text' : 'password'}
                          required
                          value={staffPassword}
                          onChange={(e) => {
                            setStaffPassword(e.target.value);
                            setStaffError(null);
                          }}
                          placeholder="••••••••"
                          dir="ltr"
                          autoComplete="current-password"
                          className="w-full h-12 pl-11 pr-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-bold text-right focus:outline-none focus:border-[#0F172A] focus:bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => setShowStaffPwd((v) => !v)}
                          aria-label={showStaffPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#0F172A] cursor-pointer p-1"
                        >
                          {showStaffPwd ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <div className="mt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => openForgotPasswordModal(staffPhone)}
                          className="text-xs font-extrabold text-[#0F172A] hover:text-[#4D7805] underline underline-offset-4 cursor-pointer py-1"
                        >
                          نسيت كلمة المرور؟
                        </button>
                      </div>
                    </div>

                    {staffError && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                        {staffError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmittingStaff}
                      className="w-full min-h-[52px] rounded-2xl bg-[#B5F329] hover:bg-[#a6e320] text-[#0F172A] font-black text-base shadow-lg shadow-[#B5F329]/25 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      {isSubmittingStaff ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          <span>جاري التحقق من صلاحيات الحساب...</span>
                        </>
                      ) : (
                        <>
                          <span>دخول إلى حسابي</span>
                          <ArrowLeft className="w-4 h-4" />
                        </>
                      )}
                    </button>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-600 flex items-center gap-2">
                      <Lock className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                      <span>
                        حسابات الموظفين والمديرين تُنشأ وتُفعّل من داخل لوحة الإدارة فقط ولا يُتاح إنشاؤها للعامة.
                      </span>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      <footer className="py-5 px-4 text-center text-xs font-bold text-[#0B1220]/80">
        TAWSELA — مشاوير وتوصيل طرود كفر الشيخ
      </footer>

      {isForgotPwdOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1220]/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-password-title"
          onClick={() => {
            if (!isResettingPwd) setIsForgotPwdOpen(false);
          }}
        >
          <div
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="bg-[#0F172A] px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="forgot-password-title" className="text-sm sm:text-base font-black text-white">
                    استعادة كلمة المرور عبر واتساب
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    {forgotStep === 'phone'
                      ? 'الخطوة 1: أدخل رقم الموبايل المسجل لطلب كود التأكيد'
                      : forgotStep === 'otp'
                      ? 'الخطوة 2: أدخل كود التأكيد المرسل لك على واتساب'
                      : forgotStep === 'new_password'
                      ? 'الخطوة 3: تعيين كلمة المرور الجديدة لحسابك'
                      : 'تم تحديث كلمة المرور بنجاح'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isResettingPwd}
                onClick={() => setIsForgotPwdOpen(false)}
                aria-label="إغلاق نافذة نسيت كلمة المرور"
                className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6">
              {forgotStep === 'done' && forgotSuccessMsg ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-lime-50 border border-[#B5F329] flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-[#4D7805] shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm font-bold text-[#0F172A] leading-relaxed">
                      {forgotSuccessMsg}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsForgotPwdOpen(false)}
                    className="w-full min-h-[48px] rounded-2xl bg-[#B5F329] hover:bg-[#a6e320] text-[#0F172A] font-black text-sm shadow-lg shadow-[#B5F329]/25 cursor-pointer flex items-center justify-center gap-2"
                  >
                    <span>العودة لتسجيل الدخول</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </div>
              ) : forgotStep === 'phone' ? (
                <form onSubmit={handleRequestOtpSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="forgot-phone-input"
                      className="block text-xs font-extrabold text-slate-800 mb-1.5"
                    >
                      رقم الهاتف المسجل
                    </label>
                    <input
                      id="forgot-phone-input"
                      type="tel"
                      required
                      value={forgotPhone}
                      onChange={(e) => {
                        setForgotPhone(e.target.value);
                        setForgotError(null);
                      }}
                      placeholder="01012345678"
                      dir="ltr"
                      autoComplete="tel"
                      className="w-full h-12 px-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-mono-num font-bold text-right focus:outline-none focus:border-[#0F172A] focus:bg-white"
                    />
                  </div>

                  {forgotError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                      {forgotError}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={isResettingPwd}
                      className="flex-1 min-h-[48px] rounded-2xl bg-[#B5F329] hover:bg-[#a6e320] text-[#0F172A] font-black text-sm shadow-lg shadow-[#B5F329]/25 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      {isResettingPwd ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>جاري التحقق وإرسال الطلب...</span>
                        </>
                      ) : (
                        <>
                          <KeyRound className="w-4 h-4" />
                          <span>إرسال طلب كود التأكيد</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isResettingPwd}
                      onClick={() => setIsForgotPwdOpen(false)}
                      className="px-4 min-h-[48px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                </form>
              ) : forgotStep === 'otp' ? (
                <form onSubmit={handleVerifyOtpSubmit} className="space-y-4">
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs font-bold text-emerald-950 leading-relaxed">
                      <p>
                        {forgotInfoMsg ||
                          'تم إرسال طلب استعادة كلمة المرور للإدارة، ستصلك رسالة بالكود على واتساب'}
                      </p>
                      <p className="text-[11px] font-semibold text-emerald-800">
                        الرقم المسجل: <span dir="ltr" className="font-mono-num font-black">{forgotPhone}</span> · صالح لمدة 10 دقائق
                      </p>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="forgot-otp-input"
                      className="block text-xs font-extrabold text-slate-800 mb-1.5"
                    >
                      كود التأكيد (OTP)
                    </label>
                    <input
                      id="forgot-otp-input"
                      type="text"
                      inputMode="numeric"
                      required
                      maxLength={8}
                      value={forgotOtpCode}
                      onChange={(e) => {
                        setForgotOtpCode(e.target.value);
                        setForgotError(null);
                      }}
                      placeholder="••••••"
                      dir="ltr"
                      autoComplete="one-time-code"
                      className="w-full h-13 px-4 rounded-xl border-2 border-slate-200 bg-[#F4F6F5] text-lg tracking-[0.35em] font-mono-num font-black text-center focus:outline-none focus:border-[#0F172A] focus:bg-white"
                    />
                  </div>

                  {forgotError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                      {forgotError}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={isResettingPwd}
                      className="flex-1 min-h-[48px] rounded-2xl bg-[#B5F329] hover:bg-[#a6e320] text-[#0F172A] font-black text-sm shadow-lg shadow-[#B5F329]/25 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      {isResettingPwd ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>جاري التحقق من الكود...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>تأكيد الكود والمتابعة</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isResettingPwd}
                      onClick={() => {
                        setForgotStep('phone');
                        setForgotError(null);
                      }}
                      className="px-3.5 min-h-[48px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs cursor-pointer"
                    >
                      تغيير الرقم
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleCompleteOtpPasswordSubmit} className="space-y-3.5">
                  <div className="p-3 rounded-xl bg-lime-50 border border-[#B5F329] flex items-center gap-2 text-xs font-black text-[#0F172A]">
                    <ShieldCheck className="w-4 h-4 text-[#4D7805] shrink-0" />
                    <span>تم تأكيد الكود بنجاح للرقم <span dir="ltr" className="font-mono-num">{forgotPhone}</span></span>
                  </div>

                  <div>
                    <label
                      htmlFor="forgot-new-password"
                      className="block text-xs font-extrabold text-slate-800 mb-1.5"
                    >
                      كلمة المرور الجديدة (6 أحرف على الأقل)
                    </label>
                    <div className="relative">
                      <input
                        id="forgot-new-password"
                        type={showForgotNewPwd ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={forgotNewPwd}
                        onChange={(e) => {
                          setForgotNewPwd(e.target.value);
                          setForgotError(null);
                        }}
                        placeholder="••••••••"
                        dir="ltr"
                        autoComplete="new-password"
                        className="w-full h-12 pl-11 pr-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-bold text-right focus:outline-none focus:border-[#0F172A] focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowForgotNewPwd((v) => !v)}
                        aria-label={showForgotNewPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#0F172A] cursor-pointer p-1"
                      >
                        {showForgotNewPwd ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="forgot-confirm-password"
                      className="block text-xs font-extrabold text-slate-800 mb-1.5"
                    >
                      تأكيد كلمة المرور الجديدة
                    </label>
                    <div className="relative">
                      <input
                        id="forgot-confirm-password"
                        type={showForgotConfirmPwd ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={forgotConfirmPwd}
                        onChange={(e) => {
                          setForgotConfirmPwd(e.target.value);
                          setForgotError(null);
                        }}
                        placeholder="••••••••"
                        dir="ltr"
                        autoComplete="new-password"
                        className="w-full h-12 pl-11 pr-4 rounded-xl border border-slate-200 bg-[#F4F6F5] text-sm font-bold text-right focus:outline-none focus:border-[#0F172A] focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowForgotConfirmPwd((v) => !v)}
                        aria-label={showForgotConfirmPwd ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور'}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#0F172A] cursor-pointer p-1"
                      >
                        {showForgotConfirmPwd ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {forgotError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                      {forgotError}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={isResettingPwd}
                      className="flex-1 min-h-[48px] rounded-2xl bg-[#B5F329] hover:bg-[#a6e320] text-[#0F172A] font-black text-sm shadow-lg shadow-[#B5F329]/25 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      {isResettingPwd ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>جاري حفظ كلمة المرور...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>حفظ كلمة المرور الجديدة</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isResettingPwd}
                      onClick={() => setIsForgotPwdOpen(false)}
                      className="px-4 min-h-[48px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {termsModalSource !== null && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1220]/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="terms-modal-title"
          onClick={() => setTermsModalSource(null)}
        >
          <div
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="bg-[#0F172A] px-5 py-4 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="terms-modal-title" className="text-sm sm:text-base font-black text-white">
                    الشروط والأحكام وإخلاء المسؤولية
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    منصة TAWSELA — يرجى القراءة بعناية قبل المتابعة
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTermsModalSource(null)}
                aria-label="إغلاق نافذة الشروط والأحكام"
                className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-3.5 text-xs sm:text-sm text-slate-700 leading-relaxed">
              <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-1">
                <h4 className="font-black text-[#0F172A] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#4D7805] shrink-0" />
                  <span>طبيعة المنصة:</span>
                </h4>
                <p>
                  تطبيق TAWSELA هو منصة تقنية وسيطة لربط الركاب بالكباتن المستقلين لتسهيل المواصلات وتوفير الجهد والوقود، وليست شركة نقل ولا يتبع لها الكباتن وظيفياً.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-1">
                <h4 className="font-black text-[#0F172A] flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>إخلاء المسؤولية:</span>
                </h4>
                <p>
                  لا تتحمل إدارة TAWSELA أي مسؤولية قانونية أو مدنية أو جنائية أو مالية عن أي خلافات أو حوادث أو أضرار أو فقدان متعلقات أو تعاملات جانبية تقع بين الراكب والكابتن أثناء الرحلة أو خارج نطاق التطبيق، وتقع المسؤولية الكاملة على أطراف الرحلة.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-1">
                <h4 className="font-black text-[#0F172A] flex items-center gap-1.5">
                  <BadgeCheck className="w-4 h-4 text-[#4D7805] shrink-0" />
                  <span>التزامات الكابتن والراكب:</span>
                </h4>
                <p>
                  يلتزم الكابتن بصحة بياناته وسلامة مركبته والالتزام بقواعد المرور وعدم استخدام بيانات الراكب خارج نطاق الرحلة، ويلتزم الراكب بسداد قيمة الرحلة واحترام الكابتن والحفاظ على متعلقاته الشخصية.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-50/60 border border-rose-200 space-y-1">
                <h4 className="font-black text-rose-950 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-rose-700 shrink-0" />
                  <span>إيقاف الحسابات:</span>
                </h4>
                <p className="text-rose-950">
                  يحق للإدارة حظر أي حساب يخالف هذه الشروط أو يسيء استخدام المنصة.
                </p>
              </div>
            </div>

            <div className="p-4 sm:px-6 border-t border-slate-200 bg-slate-50 flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleAcceptTermsFromModal}
                className="flex-1 min-h-[46px] rounded-2xl bg-[#B5F329] hover:bg-[#a6e320] text-[#0F172A] font-black text-xs sm:text-sm shadow-sm cursor-pointer flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>أوافق على الشروط والأحكام</span>
              </button>
              <button
                type="button"
                onClick={() => setTermsModalSource(null)}
                className="px-4 min-h-[46px] rounded-2xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-extrabold text-xs cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
