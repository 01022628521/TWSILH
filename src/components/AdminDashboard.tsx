import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  BadgeCheck,
  BellRing,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FlaskConical,
  Headphones,
  History,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Navigation,
  Package,
  Percent,
  Phone,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Route,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  TrendingUp,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import {
  KFS_CENTERS,
  VEHICLE_OPTIONS,
  getCenterById,
  getVehicleOption,
  isDriverWalletBlocked,
} from '../data/kfsLocations';
import {
  fetchOsrmRoute,
  searchLocalKfsPlaces,
} from '../data/kfsPlaces';
import {
  findZoneNodeById,
  resolveRequestPickupCoordinates,
} from '../data/kfsVectorZones';
import { DEFAULT_VEHICLE_PRICING } from '../data/seedData';
import { normalizePhoneInput } from '../lib/authSecurity';
import {
  sanitizeAvatarUrl,
  uploadBrandLogoToStorage,
} from '../lib/avatarUpload';
import { sanitizeBrandLogoUrl } from '../lib/gsheetsSync';
import {
  GSHEET_TABS,
  GOOGLE_APPS_SCRIPT_CODE_GS,
  GsheetSyncStatusSnapshot,
  flushGoogleSheetsQueue,
  getGoogleSheetsSyncStatus,
  resolveGoogleSheetsWebhookUrl,
  subscribeGoogleSheetsSyncStatus,
  testGoogleSheetsSync,
} from '../services/googleSheetsSync';
import {
  SUPABASE_PRODUCTION_RLS_SQL,
  SUPABASE_SETUP_SQL,
  clearStoredAdminSettingsSecret,
  getStoredAdminSettingsSecret,
  isPasswordResetExpired,
  setStoredAdminSettingsSecret,
} from '../lib/supabaseSync';
import { QUEUE_TOPOLOGY_SPEC, SQL_SCHEMA_DDL } from '../notifications/schema';
import {
  SelfTestCaseResult,
  runNotificationAndGateSuite,
} from '../notifications/selfTest';
import { AdminAlertItem } from '../notifications/types';
import {
  CaptainPenaltyLog,
  CompletedTrip,
  Driver,
  DriverDocStatus,
  PasswordResetRequest,
  PenaltyReasonType,
  PlatformSettings,
  PricingVehicleKey,
  RegisteredAccount,
  RegistrationApprovalRequest,
  RegistrationAuditEntry,
  RevenueModel,
  RideRequest,
  RiderComplaint,
  StaffPermission,
  StaffProfile,
  StaffRecord,
  StaffRole,
  SubscriptionCadence,
  SupportMessage,
  SupportThread,
  TopUpMethod,
  TripReviewRecord,
  TripStatus,
  VehiclePricingConfig,
  VehicleType,
  WalletTransaction,
} from '../types';
import { AdminSupportInbox } from './AdminSupportInbox';
import { BrandLogo } from './BrandLogo';
import { CaptainAvatar } from './CaptainAvatar';
import { TwsilaLiveMap } from './TwsilaLiveMap';
import { VehicleIcon } from './VehicleIcon';

interface AdminDashboardProps {
  drivers: Driver[];
  completedTrips: CompletedTrip[];
  activeTripsCount: number;
  liveRides?: RideRequest[];
  onAdminCancelRide?: (rideId: string) => Promise<{ ok: boolean; error?: string }>;
  onTrackingRideChange?: (rideId: string | null) => void;
  onRefreshData?: () => void;
  transactions: WalletTransaction[];
  settings: PlatformSettings;
  staffProfile?: StaffProfile;
  adminAlerts: AdminAlertItem[];
  registrationRequests: RegistrationApprovalRequest[];
  registrationAuditLog: RegistrationAuditEntry[];
  penaltyLogs?: CaptainPenaltyLog[];
  riderComplaints?: RiderComplaint[];
  onApproveRegistration: (approvalRequestId: string) => void;
  onRejectRegistration: (approvalRequestId: string, reason: string) => void;
  onSimulateSecurityAttempt: () => void;
  onResolveAdminAlert: (alertId: string) => void;
  onTriggerDailyDigest: () => void;
  onSettleDriverCod: (driverId: string) => void;
  onSaveSettings: (
    next: PlatformSettings,
    adminSecret?: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    invalidSecret?: boolean;
    missingSecret?: boolean;
  } | void> | void;
  onTopUpDriver: (
    driverId: string,
    amount: number,
    method: TopUpMethod,
    note: string
  ) => void;
  onToggleDriverStatus: (driverId: string) => void;
  onReviewDriverDoc: (
    driverId: string,
    status: DriverDocStatus
  ) => Promise<{ ok: boolean; error?: string } | void> | void;
  onApproveCaptain?: (
    idOrPhone: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onRejectCaptain?: (
    idOrPhone: string,
    reason?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onChargeSubscription: (driverId: string) => void;
  onConfirmComplaintPenalty?: (complaintId: string, customPoints?: number) => void;
  onDismissComplaint?: (complaintId: string) => void;
  onAdminManualPenalty?: (captainId: string, points: number, notes: string) => void;
  onResetCaptainPenalties?: (captainId: string) => void;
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
  supabasePermissionDenied?: boolean;
  onRetrySupabaseSync?: () => void;
  supportThreads?: SupportThread[];
  supportMessagesByThreadId?: Record<string, SupportMessage[]>;
  onSendAdminSupportReply?: (payload: {
    threadId: string;
    messageText: string;
    attachmentUrl?: string;
    senderName?: string;
  }) => void;
  onMarkSupportThreadReadByAdmin?: (threadId: string) => void;
  onResolveSupportThread?: (threadId: string) => void;
  onReopenSupportThread?: (threadId: string) => void;
  accounts?: RegisteredAccount[];
  onToggleAccountStatus?: (accountId: string, nextStatus: 'approved' | 'suspended') => void;
  onCreateAdminStaff?: (payload: {
    fullName: string;
    phone: string;
    password: string;
    permission: StaffPermission;
    role?: StaffRole;
  }) => Promise<{ ok: boolean; error?: string }>;
  onPromoteUserToAdmin?: (
    accountId: string,
    permission: StaffPermission
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateAdminPermission?: (
    accountId: string,
    permission: StaffPermission
  ) => Promise<{ ok: boolean; error?: string }>;
  onRemoveAdminStaff?: (accountId: string) => Promise<{ ok: boolean; error?: string }>;
  onChangeAdminPassword?: (payload: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  staffList?: StaffRecord[];
  onToggleStaffActive?: (staffId: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteStaffRecord?: (staffId: string) => Promise<{ ok: boolean; error?: string }>;
  previewMode?: 'admin' | 'passenger' | 'driver';
  onChangePreviewMode?: (mode: 'admin' | 'passenger' | 'driver') => void;
  onSignOut?: () => void;
  passwordResetRequests?: PasswordResetRequest[];
  tripReviews?: TripReviewRecord[];
  riderRatingStatsByPhone?: Record<string, { avg: number; count: number }>;
}

const PERMISSION_LABELS: Record<StaffPermission, string> = {
  review_drivers: 'صلاحية مراجعة الكباتن والرخص',
  orders_and_wallets: 'صلاحية متابعة الطلبات والمحافظ',
  full_admin: 'صلاحية إدارة شاملة للمنصة',
};

const PENALTY_REASON_LABELS: Record<PenaltyReasonType, string> = {
  captain_cancelled_no_reason: 'إلغاء رحلة بدون عذر',
  rider_complaint: 'شكوى راكب معتمدة',
  captain_no_movement_3m: 'عدم تحرك لمدة 3 دقائق',
  admin_manual_adjustment: 'خصم إداري يدوي',
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  drivers,
  completedTrips,
  activeTripsCount,
  liveRides = [],
  onAdminCancelRide,
  onTrackingRideChange,
  onRefreshData,
  transactions,
  settings,
  staffProfile,
  adminAlerts,
  registrationRequests,
  registrationAuditLog,
  penaltyLogs = [],
  riderComplaints = [],
  onApproveRegistration,
  onRejectRegistration,
  onSimulateSecurityAttempt,
  onResolveAdminAlert,
  onTriggerDailyDigest,
  onSettleDriverCod,
  onSaveSettings,
  onTopUpDriver,
  onToggleDriverStatus,
  onReviewDriverDoc,
  onApproveCaptain,
  onRejectCaptain,
  onChargeSubscription,
  onConfirmComplaintPenalty,
  onDismissComplaint,
  onAdminManualPenalty,
  onResetCaptainPenalties,
  onRegisterDriver,
  supabasePermissionDenied,
  onRetrySupabaseSync,
  supportThreads = [],
  supportMessagesByThreadId = {},
  onSendAdminSupportReply,
  onMarkSupportThreadReadByAdmin,
  onResolveSupportThread,
  onReopenSupportThread,
  accounts = [],
  onToggleAccountStatus,
  onCreateAdminStaff,
  onPromoteUserToAdmin,
  onUpdateAdminPermission,
  onRemoveAdminStaff,
  onChangeAdminPassword,
  staffList = [],
  onToggleStaffActive,
  onDeleteStaffRecord,
  previewMode = 'admin',
  onChangePreviewMode,
  onSignOut,
  passwordResetRequests = [],
  tripReviews = [],
  riderRatingStatsByPhone = {},
}) => {
  const [otpNowMs, setOtpNowMs] = useState<number>(() => Date.now());
  const [copiedOtpPhone, setCopiedOtpPhone] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setOtpNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const activePasswordResetRequests = useMemo(
    () =>
      passwordResetRequests
        .filter((req) => !isPasswordResetExpired(req, otpNowMs))
        .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')),
    [passwordResetRequests, otpNowMs]
  );

  const buildWhatsappOtpUrl = (phone: string, otpCode: string): string => {
    const normalized = normalizePhoneInput(phone);
    const waDigits = normalized.startsWith('20') ? normalized : `2${normalized}`;
    const msg = `كود تأكيد استعادة كلمة المرور في تطبيق TAWSELA هو: ${otpCode}`;
    return `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`;
  };

  const getResetAccountRoleLabel = (role: PasswordResetRequest['role']): string => {
    if (role === 'captain') return 'كابتن';
    if (role === 'admin' || role === 'owner') return 'موظف / إدارة';
    return 'راكب';
  };

  const handleCopyOtpCode = (phone: string, otpCode: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(otpCode).catch(() => {});
    }
    setCopiedOtpPhone(phone);
    window.setTimeout(() => {
      setCopiedOtpPhone((prev) => (prev === phone ? null : prev));
    }, 2000);
  };
  const [draftSettings, setDraftSettings] = useState<PlatformSettings>(() => ({
    ...settings,
    vehiclePricing: settings.vehiclePricing || DEFAULT_VEHICLE_PRICING,
  }));
  const [settingsSavedMsg, setSettingsSavedMsg] = useState(false);
  const [settingsErrorMsg, setSettingsErrorMsg] = useState<string | null>(null);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [pricingSavedMsg, setPricingSavedMsg] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isSavingPricing, setIsSavingPricing] = useState(false);
  const [hasSessionAdminSecret, setHasSessionAdminSecret] = useState<boolean>(() =>
    Boolean(getStoredAdminSettingsSecret())
  );
  const [showAdminSecretModal, setShowAdminSecretModal] = useState(false);
  const [adminSecretInput, setAdminSecretInput] = useState('');
  const [showAdminSecretChars, setShowAdminSecretChars] = useState(false);
  const [adminSecretModalError, setAdminSecretModalError] = useState<string | null>(null);
  const [isSubmittingSecretModal, setIsSubmittingSecretModal] = useState(false);
  const pendingSettingsSaveRef = useRef<((secret: string) => Promise<void>) | null>(null);
  const [driverStatusFilter, setDriverStatusFilter] = useState<
    'all' | 'pending_approval' | 'approved' | 'rejected_suspended'
  >('all');
  const [captainActionBusyId, setCaptainActionBusyId] = useState<string | null>(null);
  const [captainActionFeedback, setCaptainActionFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [rejectCaptainModal, setRejectCaptainModal] = useState<{
    id: string;
    name: string;
    phone: string;
  } | null>(null);
  const [rejectCaptainReason, setRejectCaptainReason] = useState(
    'البيانات أو المستندات بحاجة لمراجعة — يرجى التواصل مع الإدارة'
  );
  const [copiedSql, setCopiedSql] = useState(false);
  const [showAdminMenu, setShowAdminMenu] = useState(false);

  // Brand Logo & Google Sheets customization state
  const [logoUrlInput, setLogoUrlInput] = useState(settings.brandLogoUrl || '');
  const [logoStatusMsg, setLogoStatusMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [staffCodeMsg, setStaffCodeMsg] = useState<string | null>(null);
  const [cancellingRideId, setCancellingRideId] = useState<string | null>(null);
  const [liveRideActionMsg, setLiveRideActionMsg] = useState<string | null>(null);
  const [trackedRideId, setTrackedRideId] = useState<string | null>(null);
  const [ledgerDriverFilter, setLedgerDriverFilter] = useState<string>('all');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<'all' | WalletTransaction['type']>('all');
  const [walletModalDriver, setWalletModalDriver] = useState<Driver | null>(null);
  const [trackedOsrmRoute, setTrackedOsrmRoute] = useState<{
    key: string;
    geometry: [number, number][];
    source: 'osrm' | 'haversine';
    distanceKm: number;
    estimatedMinutes: number;
  } | null>(null);
  const [gsheetInput, setGsheetInput] = useState(settings.gsheetWebhookUrl || '');
  const [gsheetStatusMsg, setGsheetStatusMsg] = useState<string | null>(null);
  const [testingGsheet, setTestingGsheet] = useState(false);
  const [showAppsScript, setShowAppsScript] = useState(false);
  const [copiedAppsScript, setCopiedAppsScript] = useState(false);
  const [gsheetSyncStatus, setGsheetSyncStatus] = useState<GsheetSyncStatusSnapshot>(() =>
    getGoogleSheetsSyncStatus()
  );

  // Driver document review modal
  const [reviewDriver, setReviewDriver] = useState<Driver | null>(null);

  // Manual Registration Review Gate & Users/Admin Staff UI State
  const [regTab, setRegTab] = useState<'pending' | 'approved' | 'rejected' | 'accounts' | 'audit'>('pending');
  const [rejectTarget, setRejectTarget] = useState<RegistrationApprovalRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('بيانات غير مكتملة أو مستند غير واضح');
  const [previewRegDoc, setPreviewRegDoc] = useState<RegistrationApprovalRequest | null>(null);
  const [zoomAvatarTarget, setZoomAvatarTarget] = useState<{
    name: string;
    avatarUrl: string;
    subtitle?: string;
    label?: string;
    approvalRequest?: RegistrationApprovalRequest;
  } | null>(null);

  // Full Admin Add Staff & Promote to Admin modals
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [staffFullName, setStaffFullName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffConfirmPassword, setStaffConfirmPassword] = useState('');
  const [staffRoleChoice, setStaffRoleChoice] = useState<StaffRole>('operator');
  const [staffPermission, setStaffPermission] = useState<StaffPermission>('review_drivers');
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [promoteTarget, setPromoteTarget] = useState<RegisteredAccount | null>(null);
  const [promotePermission, setPromotePermission] = useState<StaffPermission>('review_drivers');
  const [promoteBusy, setPromoteBusy] = useState(false);

  // Admin / Owner Change Password Card state
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmNewPwd, setConfirmNewPwd] = useState('');
  const [showChangePwd, setShowChangePwd] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSuccess, setPwdSuccess] = useState<string | null>(null);

  // Architecture / Schema & Self-Test Lab
  const [showEngineLab, setShowEngineLab] = useState(false);
  const [selfTestResults, setSelfTestResults] = useState<SelfTestCaseResult[] | null>(null);
  const [runningTests, setRunningTests] = useState(false);
  const [copiedSchemaDdl, setCopiedSchemaDdl] = useState(false);
  const [copiedRlsSql, setCopiedRlsSql] = useState(false);

  const isOwner = Boolean(staffProfile?.isOwner);
  const isFullAdmin = Boolean(
    isOwner ||
      staffProfile?.staffRole === 'admin' ||
      (!staffProfile?.staffRole && (staffProfile?.permission || 'full_admin') === 'full_admin')
  );
  const activePermission: StaffPermission = isFullAdmin
    ? 'full_admin'
    : staffProfile?.permission === 'orders_and_wallets'
    ? 'orders_and_wallets'
    : 'review_drivers';
  const canEditSettings = isFullAdmin;
  const canManageStaff = isFullAdmin;
  const canManageWallets =
    isFullAdmin || activePermission === 'orders_and_wallets';
  const canReviewDrivers =
    isFullAdmin || activePermission === 'review_drivers';
  const effectiveGsheetUrl = resolveGoogleSheetsWebhookUrl(settings.gsheetWebhookUrl);

  useEffect(() => {
    setDraftSettings({
      ...settings,
      vehiclePricing: settings.vehiclePricing || DEFAULT_VEHICLE_PRICING,
    });
    setLogoUrlInput(settings.brandLogoUrl || '');
    setGsheetInput(settings.gsheetWebhookUrl || '');
  }, [settings]);

  useEffect(() => {
    return subscribeGoogleSheetsSyncStatus((snapshot) => {
      setGsheetSyncStatus(snapshot);
    });
  }, []);

  // Top-up modal state
  const [topUpDriver, setTopUpDriver] = useState<Driver | null>(null);
  const [topUpAmount, setTopUpAmount] = useState<number>(100);
  const [topUpMethod, setTopUpMethod] = useState<TopUpMethod>('إنستاباي');
  const [topUpNote, setTopUpNote] = useState<string>('');
  const [topUpError, setTopUpError] = useState<string | null>(null);

  // Manual Penalty modal state
  const [manualPenaltyDriver, setManualPenaltyDriver] = useState<Driver | null>(null);
  const [manualPenaltyPoints, setManualPenaltyPoints] = useState<number>(10);
  const [manualPenaltyNotes, setManualPenaltyNotes] = useState<string>('');
  const [manualPenaltyError, setManualPenaltyError] = useState<string | null>(null);

  // Driver Registration modal state
  const [showAddDriver, setShowAddDriver] = useState(false);
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCenter, setRegCenter] = useState(KFS_CENTERS[0].name);
  const [regVehicleType, setRegVehicleType] = useState<VehicleType>('toktok');
  const [regModel, setRegModel] = useState('');
  const [regPlate, setRegPlate] = useState('');
  const [regColor, setRegColor] = useState('أبيض');

  // Primary Dashboard Navigation Tabs + Search States
  const [adminTab, setAdminTab] = useState<
    'orders' | 'drivers' | 'riders' | 'wallets' | 'support' | 'settings'
  >(() => (!isFullAdmin && !canManageWallets ? 'drivers' : 'orders'));
  const [driverSearch, setDriverSearch] = useState('');
  const [riderSearch, setRiderSearch] = useState('');

  const handleMarkSupportThreadRead = useCallback(
    (threadId: string) => {
      onMarkSupportThreadReadByAdmin?.(threadId);
    },
    [onMarkSupportThreadReadByAdmin]
  );

  useEffect(() => {
    if (!canEditSettings && adminTab === 'settings') {
      setAdminTab('orders');
    }
  }, [canEditSettings, adminTab]);

  // Ledger search
  const [searchQuery, setSearchQuery] = useState<string>('');

  const kpis = useMemo(() => {
    const grossBookingValue =
      Math.round(
        completedTrips.reduce((sum, t) => sum + (Number(t.finalFare) || 0), 0) * 100
      ) / 100;
    const rideGmv =
      Math.round(
        completedTrips
          .filter((t) => t.serviceType !== 'delivery')
          .reduce((sum, t) => sum + (Number(t.finalFare) || 0), 0) * 100
      ) / 100;
    const deliveryGmv =
      Math.round(
        completedTrips
          .filter((t) => t.serviceType === 'delivery')
          .reduce((sum, t) => sum + (Number(t.finalFare) || 0), 0) * 100
      ) / 100;
    const totalCodSettled =
      Math.round(
        completedTrips
          .filter((t) => t.serviceType === 'delivery' && t.deliveryOutcome !== 'returned')
          .reduce((sum, t) => sum + (Number(t.codAmount) || 0), 0) * 100
      ) / 100;
    const tripsCommissionRevenue = completedTrips.reduce(
      (sum, t) => sum + (Number(t.platformProfit) || 0),
      0
    );
    const subscriptionRevenue = transactions
      .filter((tx) => tx.type === 'subscription_fee')
      .reduce((sum, tx) => sum + Math.abs(Number(tx.amount) || 0), 0);

    const netPlatformRevenue =
      Math.round((tripsCommissionRevenue + subscriptionRevenue) * 100) / 100;
    const totalWalletLiquidity =
      Math.round(
        drivers.reduce((sum, d) => sum + (Number(d.walletBalance) || 0), 0) * 100
      ) / 100;
    const deliveryCount = completedTrips.filter((t) => t.serviceType === 'delivery').length;

    const activeLiveOrders = liveRides.filter(
      (r) =>
        r.status !== 'completed' &&
        r.status !== 'delivered' &&
        r.status !== 'returned' &&
        r.status !== 'cancelled'
    );
    const biddingLiveCount = activeLiveOrders.filter((r) => r.status === 'bidding').length;
    const ongoingLiveCount = Math.max(activeLiveOrders.length - biddingLiveCount, activeTripsCount);
    const totalOrdersCount = liveRides.length + completedTrips.length;
    const onlineDriversCount = drivers.filter((d) => d.isOnline).length;
    const verifiedDriversCount = drivers.filter(
      (d) => (d.docStatus || 'verified') === 'verified'
    ).length;
    const lowWalletDriversCount = drivers.filter((d) =>
      isDriverWalletBlocked(d.walletBalance, settings.minWalletLimit)
    ).length;
    const riderAccountsList = accounts.filter((a) => a.role === 'rider');
    const activeRidersCount = riderAccountsList.filter((a) => a.status === 'approved').length;
    const pendingRegsCount = registrationRequests.filter(
      (r) => r.status === 'pending_approval'
    ).length;
    const unreadSupportCount = supportThreads.reduce(
      (sum, t) => sum + (t.unreadForAdmin || 0),
      0
    );

    return {
      grossBookingValue,
      rideGmv,
      deliveryGmv,
      totalCodSettled,
      netPlatformRevenue,
      totalWalletLiquidity,
      completedCount: completedTrips.length,
      deliveryCount,
      totalOrdersCount,
      activeOrdersCount: Math.max(activeLiveOrders.length, activeTripsCount),
      biddingLiveCount,
      ongoingLiveCount,
      onlineDriversCount,
      verifiedDriversCount,
      lowWalletDriversCount,
      ridersCount: riderAccountsList.length,
      activeRidersCount,
      pendingRegsCount,
      unreadSupportCount,
    };
  }, [
    completedTrips,
    drivers,
    transactions,
    liveRides,
    activeTripsCount,
    settings.minWalletLimit,
    accounts,
    registrationRequests,
    supportThreads,
  ]);

  const sanitizeVehiclePricingDraft = (
    input?: Partial<VehiclePricingConfig>
  ): VehiclePricingConfig => {
    const keys: PricingVehicleKey[] = ['toktok', 'motorcycle', 'car', 'delivery'];
    const result: VehiclePricingConfig = { ...DEFAULT_VEHICLE_PRICING };
    for (const k of keys) {
      const def = DEFAULT_VEHICLE_PRICING[k];
      const src = input?.[k];
      const baseFare = Number(src?.baseFare);
      const perKm = Number(src?.perKm);
      result[k] = {
        baseFare:
          Number.isFinite(baseFare) && baseFare >= 0
            ? Math.round(baseFare * 100) / 100
            : def.baseFare,
        perKm:
          Number.isFinite(perKm) && perKm >= 0
            ? Math.round(perKm * 100) / 100
            : def.perKm,
      };
    }
    return result;
  };

  useEffect(() => {
    onTrackingRideChange?.(trackedRideId);
    return () => {
      onTrackingRideChange?.(null);
    };
  }, [trackedRideId, onTrackingRideChange]);

  const trackedRide = useMemo(
    () => (trackedRideId ? liveRides.find((r) => r.id === trackedRideId) || null : null),
    [trackedRideId, liveRides]
  );

  const trackedCaptain = useMemo(() => {
    if (!trackedRide) return null;
    const capId = trackedRide.assignedDriverId || trackedRide.assignedOffer?.driverId;
    if (!capId) return null;
    return drivers.find((d) => d.id === capId) || null;
  }, [trackedRide, drivers]);

  const trackedPickupPin = useMemo(() => {
    if (!trackedRide) return null;
    const hasExactPickup =
      typeof trackedRide.pickupLat === 'number' &&
      Number.isFinite(trackedRide.pickupLat) &&
      typeof trackedRide.pickupLng === 'number' &&
      Number.isFinite(trackedRide.pickupLng);
    let lat: number;
    let lng: number;
    if (hasExactPickup) {
      lat = trackedRide.pickupLat!;
      lng = trackedRide.pickupLng!;
    } else {
      const districtHit = searchLocalKfsPlaces(trackedRide.pickupDistrict || '', 1)[0];
      if (districtHit && districtHit.centerId === trackedRide.pickupCenterId) {
        lat = districtHit.lat;
        lng = districtHit.lng;
      } else {
        const fallback = resolveRequestPickupCoordinates(trackedRide);
        lat = fallback.lat;
        lng = fallback.lng;
      }
    }
    const centerName = getCenterById(trackedRide.pickupCenterId).name;
    return {
      lat,
      lng,
      label: trackedRide.pickupDistrict
        ? `${centerName} · ${trackedRide.pickupDistrict}`
        : centerName,
    };
  }, [trackedRide]);

  const trackedDropoffPin = useMemo(() => {
    if (!trackedRide) return null;
    const hasExactDropoff =
      typeof trackedRide.dropoffLat === 'number' &&
      Number.isFinite(trackedRide.dropoffLat) &&
      typeof trackedRide.dropoffLng === 'number' &&
      Number.isFinite(trackedRide.dropoffLng);
    let lat: number;
    let lng: number;
    if (hasExactDropoff) {
      lat = trackedRide.dropoffLat!;
      lng = trackedRide.dropoffLng!;
    } else {
      const zoneNode = findZoneNodeById(trackedRide.dropoffZoneId);
      if (zoneNode) {
        lat = zoneNode.lat;
        lng = zoneNode.lng;
      } else {
        const districtHit = searchLocalKfsPlaces(trackedRide.dropoffDistrict || '', 1)[0];
        if (districtHit && districtHit.centerId === trackedRide.dropoffCenterId) {
          lat = districtHit.lat;
          lng = districtHit.lng;
        } else {
          const dropCenter = getCenterById(trackedRide.dropoffCenterId);
          lat = dropCenter.lat;
          lng = dropCenter.lng;
        }
      }
    }
    const centerName = getCenterById(trackedRide.dropoffCenterId).name;
    return {
      lat,
      lng,
      label: trackedRide.dropoffDistrict
        ? `${centerName} · ${trackedRide.dropoffDistrict}`
        : centerName,
    };
  }, [trackedRide]);

  const trackedRouteKey = useMemo(() => {
    if (!trackedPickupPin || !trackedDropoffPin) return null;
    return `${trackedPickupPin.lat.toFixed(4)},${trackedPickupPin.lng.toFixed(
      4
    )}->${trackedDropoffPin.lat.toFixed(4)},${trackedDropoffPin.lng.toFixed(4)}`;
  }, [trackedPickupPin, trackedDropoffPin]);

  useEffect(() => {
    if (!trackedPickupPin || !trackedDropoffPin || !trackedRouteKey) {
      setTrackedOsrmRoute(null);
      return;
    }
    if (trackedOsrmRoute?.key === trackedRouteKey) return;
    let cancelled = false;
    void fetchOsrmRoute(
      { lat: trackedPickupPin.lat, lng: trackedPickupPin.lng },
      { lat: trackedDropoffPin.lat, lng: trackedDropoffPin.lng }
    ).then((res) => {
      if (cancelled) return;
      setTrackedOsrmRoute({
        key: trackedRouteKey,
        geometry: res.geometry,
        source: res.source,
        distanceKm: res.distanceKm,
        estimatedMinutes: res.estimatedMinutes,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [trackedPickupPin, trackedDropoffPin, trackedRouteKey, trackedOsrmRoute?.key]);

  const runWithAdminSettingsSecret = useCallback(
    async (task: (secret: string) => Promise<void>) => {
      const existing = getStoredAdminSettingsSecret();
      if (existing) {
        setHasSessionAdminSecret(true);
        await task(existing);
        return;
      }
      pendingSettingsSaveRef.current = task;
      setAdminSecretInput('');
      setAdminSecretModalError(null);
      setShowAdminSecretChars(false);
      setShowAdminSecretModal(true);
    },
    []
  );

  const promptForInvalidAdminSecret = useCallback(
    (errorMsg: string, retryTask: (secret: string) => Promise<void>) => {
      clearStoredAdminSettingsSecret();
      setHasSessionAdminSecret(false);
      pendingSettingsSaveRef.current = retryTask;
      setAdminSecretInput('');
      setAdminSecretModalError(errorMsg);
      setShowAdminSecretChars(false);
      setShowAdminSecretModal(true);
    },
    []
  );

  const handleSubmitAdminSecretModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = adminSecretInput.trim();
    if (!trimmed) {
      setAdminSecretModalError('يرجى إدخال رمز أمان الإدارة السري.');
      return;
    }
    setStoredAdminSettingsSecret(trimmed);
    setHasSessionAdminSecret(true);
    setAdminSecretModalError(null);
    const pendingTask = pendingSettingsSaveRef.current;
    pendingSettingsSaveRef.current = null;
    setShowAdminSecretModal(false);
    setAdminSecretInput('');
    if (pendingTask) {
      setIsSubmittingSecretModal(true);
      try {
        await pendingTask(trimmed);
      } finally {
        setIsSubmittingSecretModal(false);
      }
    }
  };

  const handleCancelAdminSecretModal = () => {
    pendingSettingsSaveRef.current = null;
    setShowAdminSecretModal(false);
    setAdminSecretInput('');
    setAdminSecretModalError(null);
  };

  const handleSavePricingOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSettings || isSavingPricing) return;
    setPricingSavedMsg(null);
    const sanitizedPricing = sanitizeVehiclePricingDraft(draftSettings.vehiclePricing);
    const nextSettings: PlatformSettings = {
      ...settings,
      ...draftSettings,
      vehiclePricing: sanitizedPricing,
    };
    setDraftSettings(nextSettings);

    const executeSavePricing = async (secret: string) => {
      setIsSavingPricing(true);
      try {
        const res = await onSaveSettings(nextSettings, secret);
        if (res && res.ok === false) {
          const msg = res.error || 'خطأ غير معروف';
          setPricingSavedMsg({
            ok: false,
            message: `تعذر حفظ الأسعار في قاعدة البيانات: ${msg}`,
          });
          if (res.invalidSecret || res.missingSecret) {
            promptForInvalidAdminSecret(msg, executeSavePricing);
          }
        } else {
          setPricingSavedMsg({
            ok: true,
            message:
              'تم حفظ أسعار المركبات وسعر الكيلو في قاعدة البيانات وتطبيقها فوراً على الطلبات الجديدة.',
          });
          setTimeout(() => setPricingSavedMsg(null), 5000);
        }
      } finally {
        setIsSavingPricing(false);
      }
    };

    await runWithAdminSettingsSecret(executeSavePricing);
  };

  const handleSaveSettingsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSettings || isSavingSettings) return;
    setSettingsErrorMsg(null);
    setSettingsSavedMsg(false);
    const sanitized: PlatformSettings = {
      ...draftSettings,
      vehiclePricing: sanitizeVehiclePricingDraft(draftSettings.vehiclePricing),
      commissionRate: Math.min(
        100,
        Math.max(0, Number(draftSettings.commissionRate) || 0)
      ),
      subscriptionDailyFee: Math.max(0, Number(draftSettings.subscriptionDailyFee) || 0),
      subscriptionMonthlyFee: Math.max(0, Number(draftSettings.subscriptionMonthlyFee) || 0),
      minWalletLimit: Number.isFinite(Number(draftSettings.minWalletLimit))
        ? Number(draftSettings.minWalletLimit)
        : 0,
      welcomeBonus: Math.max(0, Number(draftSettings.welcomeBonus) || 0),
      captainMatchRadiusKm: [5, 10, 15].includes(
        Number(draftSettings.captainMatchRadiusKm)
      )
        ? Number(draftSettings.captainMatchRadiusKm)
        : 10,
      unjustifiedCancelPenaltyPoints: Math.max(
        1,
        Math.round(Number(draftSettings.unjustifiedCancelPenaltyPoints ?? 10) || 10)
      ),
      complaintPenaltyPoints: Math.max(
        1,
        Math.round(Number(draftSettings.complaintPenaltyPoints ?? 15) || 15)
      ),
      penaltySuspendThreshold: Math.max(
        10,
        Math.round(Number(draftSettings.penaltySuspendThreshold ?? 50) || 50)
      ),
      complaintSuspendCountThreshold: Math.max(
        1,
        Math.round(Number(draftSettings.complaintSuspendCountThreshold ?? 3) || 3)
      ),
      vodafoneCashNumber:
        (draftSettings.vodafoneCashNumber || '').trim() || '01022628521',
      instapayNumber:
        (draftSettings.instapayNumber || '').trim() ||
        (draftSettings.vodafoneCashNumber || '').trim() ||
        '01022628521',
    };
    setDraftSettings(sanitized);

    const executeSaveSettings = async (secret: string) => {
      setIsSavingSettings(true);
      try {
        const res = await onSaveSettings(sanitized, secret);
        if (res && res.ok === false) {
          const msg = res.error || 'تعذر حفظ الإعدادات في Supabase.';
          console.error('[AdminDashboard] Save settings error:', msg);
          setSettingsErrorMsg(msg);
          if (res.invalidSecret || res.missingSecret) {
            promptForInvalidAdminSecret(msg, executeSaveSettings);
          }
        } else {
          setSettingsSavedMsg(true);
          setTimeout(() => setSettingsSavedMsg(false), 4000);
        }
      } finally {
        setIsSavingSettings(false);
      }
    };

    await runWithAdminSettingsSecret(executeSaveSettings);
  };

  const handleConfirmTopUp = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(topUpAmount);
    if (!topUpDriver) return;
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setTopUpError('يرجى إدخال مبلغ شحن صحيح أكبر من 0 ج.م.');
      return;
    }
    setTopUpError(null);
    onTopUpDriver(topUpDriver.id, numericAmount, topUpMethod, topUpNote.trim());
    setTopUpDriver(null);
    setTopUpAmount(100);
    setTopUpNote('');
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
    });
    setShowAddDriver(false);
    setRegName('');
    setRegPhone('');
    setRegModel('');
    setRegPlate('');
  };

  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return completedTrips;
    return completedTrips.filter(
      (t) =>
        t.id.toLowerCase().includes(q) ||
        t.driverName.toLowerCase().includes(q) ||
        t.passengerName.toLowerCase().includes(q) ||
        t.pickupLabel.toLowerCase().includes(q) ||
        t.dropoffLabel.toLowerCase().includes(q)
    );
  }, [completedTrips, searchQuery]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (ledgerDriverFilter !== 'all' && tx.driverId !== ledgerDriverFilter) {
        return false;
      }
      if (ledgerTypeFilter !== 'all' && tx.type !== ledgerTypeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        tx.id.toLowerCase().includes(q) ||
        tx.driverName.toLowerCase().includes(q) ||
        tx.label.toLowerCase().includes(q) ||
        tx.methodOrRef.toLowerCase().includes(q)
      );
    });
  }, [transactions, searchQuery, ledgerDriverFilter, ledgerTypeFilter]);

  const handleLogoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingLogo(true);
    setLogoStatusMsg({
      ok: true,
      text: 'جاري رفع الشعار إلى باكت twsilh-assets...',
    });
    const res = await uploadBrandLogoToStorage(file);
    setIsUploadingLogo(false);
    if (!res.ok) {
      setLogoStatusMsg({ ok: false, text: res.error });
      return;
    }
    const next = { ...settings, brandLogoUrl: res.publicUrl };
    setLogoUrlInput(res.publicUrl);

    const executeSaveLogoUpload = async (secret: string) => {
      const saveRes = await onSaveSettings(next, secret);
      if (saveRes && saveRes.ok === false) {
        const errText = saveRes.error || 'خطأ غير معروف';
        setLogoStatusMsg({
          ok: false,
          text: `فشل حفظ رابط الشعار في Supabase: ${errText}`,
        });
        if (saveRes.invalidSecret || saveRes.missingSecret) {
          promptForInvalidAdminSecret(errText, executeSaveLogoUpload);
        }
        return;
      }
      setLogoStatusMsg({
        ok: true,
        text:
          res.storageMode === 'supabase_storage'
            ? `تم رفع شعار TAWSELA (${res.fileName}) إلى Supabase Storage ومزامنته لحظياً.`
            : `تم تحديث شعار TAWSELA من الملف (${res.fileName}) وحفظه في قاعدة البيانات.`,
      });
      setTimeout(() => setLogoStatusMsg(null), 4500);
    };

    await runWithAdminSettingsSecret(executeSaveLogoUpload);
  };

  const handleSaveLogoUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeBrandLogoUrl(logoUrlInput);
    if (logoUrlInput.trim() && !cleaned) {
      setLogoStatusMsg({
        ok: false,
        text: 'يرجى إدخال رابط صورة يبدأ بـ https:// أو رفع ملف صورة.',
      });
      return;
    }

    const executeSaveLogoUrl = async (secret: string) => {
      const saveRes = await onSaveSettings({ ...settings, brandLogoUrl: cleaned }, secret);
      if (saveRes && saveRes.ok === false) {
        const errText = saveRes.error || 'خطأ غير معروف';
        setLogoStatusMsg({
          ok: false,
          text: `فشل حفظ الشعار في Supabase: ${errText}`,
        });
        if (saveRes.invalidSecret || saveRes.missingSecret) {
          promptForInvalidAdminSecret(errText, executeSaveLogoUrl);
        }
        return;
      }
      setLogoStatusMsg({
        ok: true,
        text: cleaned
          ? 'تم تحديث شعار TAWSELA بالرابط الجديد بنجاح.'
          : 'تمت استعادة الشعار الافتراضي لـ TAWSELA.',
      });
      setTimeout(() => setLogoStatusMsg(null), 4000);
    };

    await runWithAdminSettingsSecret(executeSaveLogoUrl);
  };

  const handleSaveAndTestGsheets = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = gsheetInput.trim();
    if (trimmed && !/^https:\/\/[^\s]+/i.test(trimmed)) {
      setGsheetStatusMsg('يجب أن يبدأ رابط Google Apps Script Web App بـ https://');
      return;
    }
    const nextSettings = { ...settings, gsheetWebhookUrl: trimmed };

    const executeSaveGsheets = async (secret: string) => {
      const saveRes = await onSaveSettings(nextSettings, secret);
      if (saveRes && saveRes.ok === false) {
        const errText = saveRes.error || 'خطأ غير معروف';
        setGsheetStatusMsg(`فشل حفظ رابط Google Sheets في Supabase: ${errText}`);
        if (saveRes.invalidSecret || saveRes.missingSecret) {
          promptForInvalidAdminSecret(errText, executeSaveGsheets);
        }
        return;
      }

      const targetToTest = resolveGoogleSheetsWebhookUrl(trimmed);
      if (!targetToTest) {
        setGsheetStatusMsg('تم حفظ الوضع المحلي الاحتياطي (يمكنك تفعيل الربط بإضافة رابط Web App أو متغير البيئة).');
        return;
      }

      setTestingGsheet(true);
      const res = await testGoogleSheetsSync(targetToTest);
      setTestingGsheet(false);
      setGsheetStatusMsg(res.message);
    };

    await runWithAdminSettingsSecret(executeSaveGsheets);
  };

  const handleQuickTestGsheetsNow = async () => {
    const target = resolveGoogleSheetsWebhookUrl(gsheetInput.trim() || settings.gsheetWebhookUrl);
    if (!target) {
      setGsheetStatusMsg('يرجى إدخال رابط Google Apps Script Web App أو ضبط VITE_GOOGLE_SHEETS_WEBHOOK_URL أولاً.');
      return;
    }
    setTestingGsheet(true);
    await flushGoogleSheetsQueue(target);
    const res = await testGoogleSheetsSync(target);
    setTestingGsheet(false);
    setGsheetStatusMsg(res.message);
  };

  const isPendingDriverRecord = (d: Driver): boolean => {
    const normPhone = normalizePhoneInput(d.phone);
    const acc = accounts.find(
      (a) =>
        a.driverId === d.id ||
        (normPhone && normalizePhoneInput(a.phone) === normPhone)
    );
    if (d.docStatus === 'rejected' || d.status === 'suspended' || acc?.status === 'rejected' || acc?.status === 'suspended') {
      return false;
    }
    if (acc?.status === 'pending_approval') return true;
    return d.docStatus === 'pending_review' || d.isVerified === false || Boolean(d.needsAdminReview);
  };

  const pendingCaptains = useMemo(() => {
    const list: {
      key: string;
      id: string;
      driverId?: string;
      name: string;
      phone: string;
      vehicleType: VehicleType;
      carModel: string;
      plateNumber: string;
      centerName: string;
      createdAt: string;
      driver?: Driver;
    }[] = [];
    const seenKeys = new Set<string>();

    for (const d of drivers) {
      if (!isPendingDriverRecord(d)) continue;
      const normPhone = normalizePhoneInput(d.phone);
      const dedupeKey = normPhone || d.id;
      seenKeys.add(dedupeKey);
      const acc = accounts.find(
        (a) =>
          a.driverId === d.id ||
          (normPhone && normalizePhoneInput(a.phone) === normPhone)
      );
      list.push({
        key: dedupeKey,
        id: d.id,
        driverId: d.id,
        name: d.name,
        phone: d.phone,
        vehicleType: d.vehicleType,
        carModel: d.carModel,
        plateNumber: d.plateNumber,
        centerName: d.centerName,
        createdAt: d.createdAt || acc?.createdAt || 'مسجل حديثاً',
        driver: d,
      });
    }

    for (const acc of accounts) {
      if (acc.role !== 'captain' || acc.status !== 'pending_approval') continue;
      const normPhone = normalizePhoneInput(acc.phone);
      const dedupeKey = normPhone || acc.driverId || acc.id;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      list.push({
        key: dedupeKey,
        id: acc.id,
        driverId: acc.driverId,
        name: acc.fullName,
        phone: acc.phone,
        vehicleType: 'toktok',
        carModel: '',
        plateNumber: '',
        centerName: acc.centerName || 'كفر الشيخ',
        createdAt: acc.createdAt || 'مسجل حديثاً',
      });
    }

    return list;
  }, [drivers, accounts]);

  const filteredDrivers = useMemo(() => {
    const q = driverSearch.trim().toLowerCase();
    return drivers.filter((d) => {
      const pending = isPendingDriverRecord(d);
      const isRejectedOrSuspended =
        d.docStatus === 'rejected' || d.status === 'suspended';
      if (driverStatusFilter === 'pending_approval' && !pending) return false;
      if (driverStatusFilter === 'approved' && (pending || isRejectedOrSuspended)) {
        return false;
      }
      if (driverStatusFilter === 'rejected_suspended' && !isRejectedOrSuspended) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.phone.toLowerCase().includes(q) ||
        d.centerName.toLowerCase().includes(q) ||
        d.plateNumber.toLowerCase().includes(q) ||
        d.carModel.toLowerCase().includes(q)
      );
    });
  }, [drivers, accounts, driverSearch, driverStatusFilter]);

  const sortedWalletDrivers = useMemo(() => {
    return [...filteredDrivers].sort((a, b) => {
      const aLow = isDriverWalletBlocked(a.walletBalance, settings.minWalletLimit) ? 1 : 0;
      const bLow = isDriverWalletBlocked(b.walletBalance, settings.minWalletLimit) ? 1 : 0;
      if (aLow !== bLow) return bLow - aLow;
      return a.walletBalance - b.walletBalance;
    });
  }, [filteredDrivers, settings.minWalletLimit]);

  const riderAccounts = useMemo(() => {
    const list = accounts.filter((a) => a.role === 'rider');
    const q = riderSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (a) =>
        a.fullName.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q)
    );
  }, [accounts, riderSearch]);

  const visibleAdminTabs = useMemo(() => {
    const tabs: {
      id: 'orders' | 'drivers' | 'riders' | 'wallets' | 'support' | 'settings';
      label: string;
      badge?: number;
      pendingHighlight?: number;
      Icon: React.ComponentType<{ className?: string }>;
    }[] = [
      { id: 'orders', label: 'الطلبات الحالية', badge: liveRides.length, Icon: Car },
      {
        id: 'drivers',
        label: 'الكباتن',
        badge: drivers.length,
        pendingHighlight: pendingCaptains.length,
        Icon: ShieldCheck,
      },
      {
        id: 'riders',
        label: 'الركاب',
        badge: kpis.ridersCount + (kpis.pendingRegsCount > 0 ? kpis.pendingRegsCount : 0),
        Icon: Users,
      },
      {
        id: 'wallets',
        label: 'طلبات شحن المحفظة',
        badge: kpis.lowWalletDriversCount,
        Icon: Wallet,
      },
      {
        id: 'support',
        label: 'محادثات الدعم',
        badge: supportThreads.length,
        pendingHighlight: kpis.unreadSupportCount,
        Icon: Headphones,
      },
    ];
    if (canEditSettings) {
      tabs.push({ id: 'settings', label: 'الإعدادات', Icon: Settings });
    }
    return tabs;
  }, [
    liveRides.length,
    drivers.length,
    pendingCaptains.length,
    kpis.ridersCount,
    kpis.pendingRegsCount,
    kpis.lowWalletDriversCount,
    supportThreads.length,
    kpis.unreadSupportCount,
    canEditSettings,
  ]);

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 overflow-x-clip">
      {/* Unified Executive Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setShowAdminMenu(true)}
            aria-label="القائمة الجانبية"
            title="القائمة الجانبية"
            className="w-11 h-11 rounded-2xl bg-[#0B1220] hover:bg-slate-800 text-[#B5F329] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-2xl font-black text-[#0B1220] leading-snug break-words">
                إدارة <span dir="ltr">TAWSELA</span>
              </h1>
              {staffProfile && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#0B1220] text-[#B5F329] text-[11px] font-bold">
                  <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {staffProfile.name} ·{' '}
                    {isFullAdmin
                      ? 'المالك / الإدارة'
                      : PERMISSION_LABELS[activePermission]}
                  </span>
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-relaxed">
              متابعة الطلبات الحية، الكباتن والركاب، شحن المحافظ، وإعدادات المنصة
            </p>
          </div>
        </div>

        <div className="w-full lg:w-auto flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
          {isFullAdmin && onChangePreviewMode && (
            <div
              className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-2xl bg-[#0B1220] border border-white/10 shadow-xs w-full sm:w-auto"
              aria-label="معاينة الواجهات للمدير العام"
            >
              <button
                type="button"
                onClick={() => onChangePreviewMode('admin')}
                className={`justify-center px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl text-[11px] font-black transition-colors cursor-pointer flex items-center gap-1 min-w-0 ${
                  previewMode === 'admin'
                    ? 'bg-[#B5F329] text-[#0B1220]'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">الإدارة</span>
              </button>
              <button
                type="button"
                onClick={() => onChangePreviewMode('passenger')}
                className={`justify-center px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl text-[11px] font-black transition-colors cursor-pointer flex items-center gap-1 min-w-0 ${
                  previewMode === 'passenger'
                    ? 'bg-[#B5F329] text-[#0B1220]'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">الراكب</span>
              </button>
              <button
                type="button"
                onClick={() => onChangePreviewMode('driver')}
                className={`justify-center px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl text-[11px] font-black transition-colors cursor-pointer flex items-center gap-1 min-w-0 ${
                  previewMode === 'driver'
                    ? 'bg-[#B5F329] text-[#0B1220]'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <Car className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">الكابتن</span>
              </button>
            </div>
          )}

          {onRefreshData && (
            <button
              type="button"
              onClick={onRefreshData}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 text-[#0B1220] text-xs font-extrabold whitespace-nowrap cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تحديث البيانات</span>
            </button>
          )}
        </div>
      </div>

      {supabasePermissionDenied && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-amber-950">
                  مطلوب تفعيل صلاحيات القراءة والكتابة (anon) على جداول Supabase
                </h2>
                <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                  قناة البث المباشر (Realtime) متصلة بنجاح، لكن قاعدة البيانات أعادت رفض صلاحيات
                  الوصول (42501) لجداول{' '}
                  <span className="font-mono-num font-bold break-all">
                    drivers, rides, ride_offers, wallet_transactions, platform_settings
                  </span>
                  .
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
                  } catch {
                    // ignore
                  }
                  setCopiedSql(true);
                  setTimeout(() => setCopiedSql(false), 2500);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0B1220] hover:bg-slate-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5 text-[#B5F329]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSql ? 'تم نسخ SQL' : 'نسخ كود SQL'}</span>
              </button>
              {onRetrySupabaseSync && (
                <button
                  type="button"
                  onClick={onRetrySupabaseSync}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>إعادة المزامنة</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4 Core Summary Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setAdminTab('orders')}
          className="text-right bg-white hover:border-[#0B1220]/30 rounded-2xl border border-slate-200 p-4 space-y-1.5 min-w-0 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 gap-2">
            <span>إجمالي الطلبات</span>
            <TrendingUp className="w-4 h-4 text-[#0B1220] shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-[#0B1220] font-mono-num">
            {kpis.totalOrdersCount.toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-num truncate">
            {kpis.completedCount} مكتمل · {liveRides.length} مسجل
          </div>
        </button>

        <button
          type="button"
          onClick={() => setAdminTab('orders')}
          className="text-right bg-[#0B1220] text-white rounded-2xl border border-[#0B1220] p-4 space-y-1.5 min-w-0 transition-opacity hover:opacity-95 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-bold text-slate-300 gap-2">
            <span>الطلبات النشطة الآن</span>
            <Car className="w-4 h-4 text-[#B5F329] shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-[#B5F329] font-mono-num">
            {kpis.activeOrdersCount.toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-slate-300 font-mono-num truncate">
            {kpis.biddingLiveCount} تفاوض · {kpis.ongoingLiveCount} قيد التنفيذ
          </div>
        </button>

        <button
          type="button"
          onClick={() => setAdminTab('drivers')}
          className="text-right bg-white hover:border-[#0B1220]/30 rounded-2xl border border-slate-200 p-4 space-y-1.5 min-w-0 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 gap-2">
            <span>عدد الكباتن</span>
            <ShieldCheck className="w-4 h-4 text-[#0B1220] shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-[#0B1220] font-mono-num">
            {drivers.length.toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-num truncate">
            {kpis.onlineDriversCount} متاح الآن · {kpis.verifiedDriversCount} موثق
          </div>
        </button>

        <button
          type="button"
          onClick={() => setAdminTab('riders')}
          className="text-right bg-white hover:border-[#0B1220]/30 rounded-2xl border border-slate-200 p-4 space-y-1.5 min-w-0 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 gap-2">
            <span>عدد الركاب</span>
            <Users className="w-4 h-4 text-[#0B1220] shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-[#0B1220] font-mono-num">
            {kpis.ridersCount.toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-num truncate">
            {kpis.activeRidersCount} نشط
            {kpis.pendingRegsCount > 0 ? ` · ${kpis.pendingRegsCount} بانتظار المراجعة` : ''}
          </div>
        </button>
      </section>

      {/* Primary 5-Tab Navigation Bar */}
      <nav
        aria-label="أقسام لوحة الإدارة"
        className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
      >
        {visibleAdminTabs.map(({ id, label, badge, pendingHighlight, Icon }) => {
          const isActive = adminTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setAdminTab(id)}
              className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-black flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                isActive
                  ? 'bg-[#0B1220] text-[#B5F329] border-[#0B1220] shadow-xs'
                  : 'bg-white hover:bg-[#F8FAFC] text-[#0B1220] border-slate-200'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
              {typeof pendingHighlight === 'number' && pendingHighlight > 0 && (
                <span className="px-2 py-0.5 rounded-lg text-[10px] font-mono-num font-black bg-amber-400 text-[#0B1220]">
                  {pendingHighlight} {id === 'support' ? 'غير مقروء' : 'بانتظار الموافقة'}
                </span>
              )}
              {typeof badge === 'number' && badge > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-mono-num font-black ${
                    isActive
                      ? 'bg-[#B5F329] text-[#0B1220]'
                      : 'bg-[#F8FAFC] text-[#0B1220] border border-slate-200'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {kpis.unreadSupportCount > 0 && adminTab !== 'support' && onSendAdminSupportReply && (
        <button
          type="button"
          onClick={() => setAdminTab('support')}
          className="w-full px-4 py-3 rounded-2xl bg-[#0B1220] text-white border-2 border-[#B5F329] shadow-sm flex items-center justify-between gap-3 text-xs font-black cursor-pointer"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Headphones className="w-4 h-4 text-[#B5F329] shrink-0 animate-bounce" />
            <span className="truncate">
              توجد {kpis.unreadSupportCount} رسالة دعم غير مقروءة من الركاب والكباتن
            </span>
          </span>
          <span className="px-3 py-1 rounded-xl bg-[#B5F329] text-[#0B1220] text-[11px] shrink-0">
            فتح محادثات الدعم
          </span>
        </button>
      )}

      {activePasswordResetRequests.length > 0 && (
        <button
          type="button"
          onClick={() => {
            setAdminTab('orders');
            window.setTimeout(() => {
              document
                .getElementById('admin-password-reset-requests-section')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 60);
          }}
          className="w-full px-4 py-3 rounded-2xl bg-amber-50 hover:bg-amber-100 text-[#0B1220] border-2 border-amber-400 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-black cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <KeyRound className="w-4 h-4 text-amber-700 shrink-0" />
            <span className="truncate">
              يوجد {activePasswordResetRequests.length} طلب استعادة كلمة مرور نشط بانتظار إرسال الكود عبر واتساب
            </span>
          </span>
          <span className="px-3 py-1 rounded-xl bg-[#0B1220] text-[#B5F329] text-[11px] shrink-0 self-end sm:self-auto">
            عرض الطلبات وإرسال الكود
          </span>
        </button>
      )}

      {/* TAB 1: CURRENT ORDERS (الطلبات الحالية + طلبات استعادة كلمة المرور + السجل المكتمل + التنبيهات) */}
      {adminTab === 'orders' && (
        <div className="space-y-5">
          {/* Live Supabase Rides & Orders Feed */}
          <section className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[#0B1220] text-[#B5F329] flex items-center justify-center shrink-0">
                  <Car className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                    الطلبات والرحلات الحالية ({liveRides.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    طلبات التفاوض المفتوحة والرحلات الجارية لحظياً من جدول rides
                  </p>
                </div>
              </div>

              {onRefreshData && (
                <button
                  type="button"
                  onClick={onRefreshData}
                  className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0B1220] text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>تحديث من Supabase</span>
                </button>
              )}
            </div>

            {liveRideActionMsg && (
              <div className="mx-4 mt-3 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                {liveRideActionMsg}
              </div>
            )}

            {liveRides.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                لا توجد طلبات نشطة أو قيد التفاوض حالياً في قاعدة البيانات.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[34rem] overflow-y-auto">
                {liveRides.map((ride) => {
                  const statusMap: Record<TripStatus, { label: string; cls: string }> = {
                    bidding: { label: 'قيد التفاوض', cls: 'bg-[#B5F329] text-[#0B1220]' },
                    driver_assigned: { label: 'تم تعيين كابتن', cls: 'bg-sky-100 text-sky-900' },
                    arrived: { label: 'الكابتن وصل', cls: 'bg-indigo-100 text-indigo-900' },
                    in_progress: { label: 'الرحلة جارية', cls: 'bg-[#0B1220] text-[#B5F329]' },
                    arrived_pickup: { label: 'وصل للاستلام', cls: 'bg-sky-100 text-sky-900' },
                    picked_up: { label: 'استلم الطرد', cls: 'bg-indigo-100 text-indigo-900' },
                    in_transit: { label: 'في الطريق', cls: 'bg-[#0B1220] text-[#B5F329]' },
                    arrived_dropoff: { label: 'وصل للمستلم', cls: 'bg-teal-100 text-teal-900' },
                    failed_delivery: { label: 'تعذر التسليم', cls: 'bg-rose-100 text-rose-900' },
                    completed: { label: 'مكتملة', cls: 'bg-emerald-100 text-emerald-800' },
                    delivered: { label: 'تم التسليم', cls: 'bg-emerald-100 text-emerald-800' },
                    returned: { label: 'مرتجع', cls: 'bg-rose-100 text-rose-800' },
                    cancelled: { label: 'ملغاة', cls: 'bg-slate-200 text-slate-700' },
                  };
                  const badge = statusMap[ride.status] || {
                    label: ride.status,
                    cls: 'bg-slate-100 text-slate-800',
                  };
                  const vehicleOpt = getVehicleOption(ride.vehicleType);
                  const fareDisplay = ride.finalFare ?? ride.offeredFare;

                  return (
                    <div
                      key={ride.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs min-w-0 hover:bg-[#F8FAFC]/80 transition-colors"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-[#0B1220] text-white text-[10px] font-bold">
                            {vehicleOpt.shortName}
                          </span>
                          <span className="font-black text-[#0B1220]">{ride.passengerName}</span>
                          {ride.passengerPhone && (
                            <span dir="ltr" className="font-mono-num text-slate-600">
                              {ride.passengerPhone}
                            </span>
                          )}
                          <span className="font-mono-num font-black text-[#0B1220] bg-[#B5F329]/30 px-2 py-0.5 rounded-lg">
                            {fareDisplay} ج.م
                          </span>
                        </div>
                        <div className="text-xs text-slate-700 break-words">
                          من <span className="font-black text-[#0B1220]">{ride.pickupDistrict}</span> → إلى{' '}
                          <span className="font-black text-[#0B1220]">{ride.dropoffDistrict}</span>
                          {ride.assignedOffer?.driverName && (
                            <span>
                              {' '}
                              · الكابتن:{' '}
                              <span className="font-black text-[#0B1220]">
                                {ride.assignedOffer.driverName}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num break-all">
                          #{ride.id} · {ride.distanceKm} كم · {ride.createdAt}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setTrackedRideId(ride.id)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0B1220] hover:bg-slate-800 text-[#B5F329] text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                        >
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>متابعة على الخريطة</span>
                        </button>
                        {onAdminCancelRide && (
                          <button
                            type="button"
                            disabled={cancellingRideId === ride.id}
                            onClick={async () => {
                              setCancellingRideId(ride.id);
                              setLiveRideActionMsg(null);
                              try {
                                const res = await onAdminCancelRide(ride.id);
                                if (!res.ok && res.error) {
                                  setLiveRideActionMsg(`تعذر إلغاء الطلب #${ride.id}: ${res.error}`);
                                }
                              } finally {
                                setCancellingRideId(null);
                              }
                            }}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            {cancellingRideId === ride.id ? 'جاري الإلغاء...' : 'إلغاء إداري'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Password Reset OTP Requests Section (WhatsApp Admin Dispatch) */}
          <section
            id="admin-password-reset-requests-section"
            className={`w-full min-w-0 rounded-2xl border overflow-hidden ${
              activePasswordResetRequests.length > 0
                ? 'bg-amber-50/40 border-amber-300'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="p-4 sm:p-5 border-b border-slate-200/80 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[#0B1220] text-[#B5F329] flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                    طلبات استعادة كلمة المرور ({activePasswordResetRequests.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    أكواد التأكيد النشطة (صالحة 10 دقائق) لإرسالها للمستخدم عبر واتساب وتختفي فور الاستخدام
                  </p>
                </div>
              </div>
              {onRefreshData && (
                <button
                  type="button"
                  onClick={onRefreshData}
                  className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1220] text-xs font-extrabold cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>تحديث</span>
                </button>
              )}
            </div>

            {activePasswordResetRequests.length === 0 ? (
              <div className="p-6 text-center text-xs font-bold text-slate-500 bg-white">
                لا توجد طلبات استعادة كلمة مرور نشطة حالياً.
              </div>
            ) : (
              <div className="divide-y divide-amber-200/70 bg-white">
                {activePasswordResetRequests.map((req) => {
                  const expMs = Date.parse(req.expiresAt || '');
                  const remainingMins = Math.max(
                    1,
                    Math.ceil((expMs - otpNowMs) / 60000)
                  );
                  const createdLabel = (() => {
                    const ms = Date.parse(req.createdAt || '');
                    if (!Number.isFinite(ms)) return req.createdAt;
                    try {
                      return new Date(ms).toLocaleTimeString('ar-EG', {
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                    } catch {
                      return req.createdAt;
                    }
                  })();
                  const isCopied = copiedOtpPhone === req.phone;
                  return (
                    <div
                      key={req.id}
                      className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-[#0B1220]">
                            {req.fullName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                              req.role === 'captain'
                                ? 'bg-[#0B1220] text-[#B5F329]'
                                : req.role === 'admin' || req.role === 'owner'
                                ? 'bg-purple-100 text-purple-900 border border-purple-200'
                                : 'bg-lime-100 text-[#0B1220] border border-[#B5F329]'
                            }`}
                          >
                            {getResetAccountRoleLabel(req.role)}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 text-[10px] font-bold font-mono-num">
                            <Clock className="w-3 h-3" />
                            <span>متبقي {remainingMins} د</span>
                          </span>
                        </div>

                        <div className="flex items-center gap-3 flex-wrap text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1 font-mono-num font-bold text-[#0B1220]" dir="ltr">
                            <Phone className="w-3.5 h-3.5 text-slate-500" />
                            <span>{req.phone}</span>
                          </span>
                          <span className="text-slate-400">·</span>
                          <span>وقت الطلب: <strong className="font-mono-num text-slate-700">{createdLabel}</strong></span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="px-3.5 py-2 rounded-xl bg-[#0B1220] text-[#B5F329] border border-[#0B1220] flex items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-300">الكود:</span>
                          <span
                            dir="ltr"
                            className="text-base font-black font-mono-num tracking-[0.2em]"
                          >
                            {req.otpCode}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCopyOtpCode(req.phone, req.otpCode)}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1220] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                              <span className="text-emerald-700">تم النسخ</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>نسخ الكود</span>
                            </>
                          )}
                        </button>

                        <a
                          href={buildWhatsappOtpUrl(req.phone, req.otpCode)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shrink-0 transition-colors shadow-xs"
                        >
                          <MessageCircle className="w-4 h-4 shrink-0" />
                          <span>إرسال الكود عبر واتساب</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Completed Trips History */}
          <section className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                  سجل المشاوير المكتملة ({completedTrips.length})
                </h2>
                <p className="text-xs text-slate-500">كافة الرحلات والطرود التي تم إنهاؤها وتسويتها</p>
              </div>
              <div className="relative w-full sm:w-72">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث برقم الرحلة، الكابتن، الراكب..."
                  className="w-full h-10 pr-9 pl-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs focus:outline-none focus:border-[#0B1220]"
                />
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[700px] text-right text-xs">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-bold">رقم الرحلة</th>
                    <th className="py-3 px-3 font-bold">المسار والفئة</th>
                    <th className="py-3 px-3 font-bold">الراكب</th>
                    <th className="py-3 px-3 font-bold">الكابتن</th>
                    <th className="py-3 px-3 font-bold">الأجرة</th>
                    <th className="py-3 px-3 font-bold">ربح المنصة</th>
                    <th className="py-3 px-4 font-bold">الدفع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTrips.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        لا توجد رحلات مكتملة مطابقة لبحثك.
                      </td>
                    </tr>
                  ) : (
                    filteredTrips.map((trip) => (
                      <tr key={trip.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4">
                          <div className="font-bold font-mono-num text-[#0B1220]">#{trip.id}</div>
                          <div className="text-[11px] text-slate-400 font-mono-num">{trip.dateTime}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-[#0B1220]">
                            {trip.pickupLabel} ← {trip.dropoffLabel}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                            <VehicleIcon type={trip.vehicleType} className="w-3.5 h-3.5" />
                            <span>{getVehicleOption(trip.vehicleType).shortName}</span>
                            <span>·</span>
                            <span className="font-mono-num">{trip.distanceKm} كم</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-semibold text-slate-800">{trip.passengerName}</td>
                        <td className="py-3 px-3 font-semibold text-slate-800">{trip.driverName}</td>
                        <td className="py-3 px-3 font-black font-mono-num text-[#0B1220]">{trip.finalFare} ج.م</td>
                        <td className="py-3 px-3 font-black font-mono-num text-emerald-700">+{trip.platformProfit} ج.م</td>
                        <td className="py-3 px-4 font-semibold text-slate-700">{trip.paymentMethod}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Operational Alerts Log */}
          <section className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#0B1220] text-[#B5F329] flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                    تنبيهات التشغيل والطوارئ ({adminAlerts.filter((a) => !a.resolved).length} مفتوحة)
                  </h2>
                  <p className="text-xs text-slate-500">تنبيهات SOS وتعثرات التشغيل الفورية</p>
                </div>
              </div>

              <button
                type="button"
                onClick={onTriggerDailyDigest}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl bg-[#0B1220] hover:bg-slate-800 text-[#B5F329] text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
              >
                <span>إصدار ملخص التشغيل اليومي</span>
              </button>
            </div>

            {adminAlerts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                لا توجد تنبيهات عمليات حالياً — كافة الطلبات والمحافظ تعمل بشكل طبيعي.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {adminAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      alert.resolved
                        ? 'bg-[#F8FAFC] opacity-70'
                        : alert.priority === 'P0'
                        ? 'bg-rose-50/70'
                        : alert.priority === 'P1'
                        ? 'bg-amber-50/50'
                        : 'bg-white'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                            alert.priority === 'P0'
                              ? 'bg-rose-600 text-white'
                              : alert.priority === 'P1'
                              ? 'bg-amber-400 text-[#0B1220]'
                              : 'bg-[#0B1220] text-[#B5F329]'
                          }`}
                        >
                          {alert.priority}
                        </span>
                        <span className="text-xs font-extrabold text-[#0B1220]">{alert.title}</span>
                        <span className="text-[11px] font-mono-num text-slate-400">{alert.createdAt}</span>
                      </div>
                      <p className="text-xs text-slate-600 break-words">{alert.body}</p>
                    </div>
                    <div className="shrink-0">
                      {alert.resolved ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>تمت المعالجة</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onResolveAdminAlert(alert.id)}
                          className="px-3 py-1.5 rounded-xl bg-[#0B1220] hover:bg-slate-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                        >
                          تأكيد ومعالجة
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: CAPTAINS (الكباتن: التفعيل، التوثيق، إضافة كابتن، الشكاوى والجزاءات) */}
      {adminTab === 'drivers' && (
        <div className="space-y-5">
          {/* Pending Captain Registrations Queue */}
          {(pendingCaptains.length > 0 || driverStatusFilter === 'pending_approval' || captainActionFeedback) && (
            <section
              id="admin-pending-captains-section"
              className="w-full min-w-0 bg-amber-50/70 rounded-2xl border-2 border-amber-300 overflow-hidden"
            >
              <div className="p-4 sm:p-5 border-b border-amber-200/80 bg-amber-100/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-[#0B1220] text-[#B5F329] flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                      كباتن بانتظار موافقة الإدارة ({pendingCaptains.length})
                    </h2>
                    <p className="text-xs text-amber-900">
                      مراجعة واعتماد حسابات الكباتن الجدد قبل ظهورهم واستقبالهم للطلبات
                    </p>
                  </div>
                </div>
              </div>

              {captainActionFeedback && (
                <div
                  className={`mx-4 mt-4 p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                    captainActionFeedback.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  {captainActionFeedback.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                  )}
                  <span>{captainActionFeedback.message}</span>
                </div>
              )}

              <div className="p-4 space-y-3">
                {pendingCaptains.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-white border border-amber-200 text-center text-xs text-slate-600 font-bold">
                    لا توجد طلبات كباتن بانتظار الموافقة حالياً.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {pendingCaptains.map((item) => {
                      const vOpt = getVehicleOption(item.vehicleType);
                      const isBusy = captainActionBusyId === item.id;
                      const avatarSrc = sanitizeAvatarUrl(item.driver?.avatarUrl);
                      const idFrontSrc = sanitizeAvatarUrl(item.driver?.idFrontUrl);
                      const idBackSrc = sanitizeAvatarUrl(item.driver?.idBackUrl);
                      const licenseSrc = sanitizeAvatarUrl(
                        item.driver?.licenseDocUrl || item.driver?.licenseImageDataUrl
                      );
                      const vehicleSummary = [
                        vOpt.shortName,
                        item.carModel && item.carModel !== '—' ? item.carModel : '',
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <div
                          key={item.key}
                          className="bg-white rounded-2xl border border-amber-200 p-4 space-y-3 shadow-xs"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <CaptainAvatar
                                avatarUrl={item.driver?.avatarUrl}
                                name={item.name}
                                size="md"
                                verified={false}
                                onClick={
                                  avatarSrc
                                    ? () =>
                                        setZoomAvatarTarget({
                                          name: item.name,
                                          avatarUrl: avatarSrc,
                                          label: 'الصورة الشخصية للكابتن',
                                          subtitle: item.phone,
                                        })
                                    : undefined
                                }
                              />
                              <div className="min-w-0 space-y-0.5">
                                <div className="text-sm font-black text-[#0B1220] truncate">
                                  {item.name}
                                </div>
                                <div className="text-xs font-mono-num font-bold text-slate-600">
                                  {item.phone}
                                </div>
                                <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5 flex-wrap pt-0.5">
                                  <VehicleIcon type={item.vehicleType} className="w-4 h-4" />
                                  <span>{vehicleSummary || vOpt.shortName}</span>
                                  {item.plateNumber && item.plateNumber !== '—' && (
                                    <span className="text-slate-500">({item.plateNumber})</span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  تاريخ التسجيل:{' '}
                                  <span className="font-mono-num font-bold text-slate-700">
                                    {item.createdAt}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <span className="px-2.5 py-1 rounded-xl bg-amber-100 text-amber-900 text-[10px] font-black shrink-0">
                              بانتظار الموافقة
                            </span>
                          </div>

                          {/* Required Verification Photos Strip (Avatar + ID Front + ID Back) */}
                          <div className="grid grid-cols-3 gap-2 pt-1">
                            <button
                              type="button"
                              disabled={!avatarSrc}
                              onClick={() =>
                                avatarSrc &&
                                setZoomAvatarTarget({
                                  name: item.name,
                                  avatarUrl: avatarSrc,
                                  label: 'الصورة الشخصية للكابتن',
                                  subtitle: item.phone,
                                })
                              }
                              className={`p-1.5 rounded-xl border text-right transition-colors ${
                                avatarSrc
                                  ? 'border-slate-200 bg-[#F8FAFC] hover:border-[#B5F329] cursor-pointer'
                                  : 'border-dashed border-slate-200 bg-slate-50 opacity-70 cursor-default'
                              }`}
                            >
                              {avatarSrc ? (
                                <img
                                  src={avatarSrc}
                                  alt={`الصورة الشخصية — ${item.name}`}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-14 object-cover rounded-lg border border-slate-200 bg-white"
                                />
                              ) : (
                                <div className="w-full h-14 rounded-lg bg-slate-100 flex items-center justify-center text-[10px] text-slate-400 font-bold">
                                  غير مرفقة
                                </div>
                              )}
                              <div className="text-[10px] font-extrabold text-[#0B1220] mt-1 truncate text-center">
                                الصورة الشخصية
                              </div>
                            </button>

                            <button
                              type="button"
                              disabled={!idFrontSrc}
                              onClick={() =>
                                idFrontSrc &&
                                setZoomAvatarTarget({
                                  name: item.name,
                                  avatarUrl: idFrontSrc,
                                  label: 'صورة وجه البطاقة الشخصية',
                                  subtitle: item.phone,
                                })
                              }
                              className={`p-1.5 rounded-xl border text-right transition-colors ${
                                idFrontSrc
                                  ? 'border-slate-200 bg-[#F8FAFC] hover:border-[#B5F329] cursor-pointer'
                                  : 'border-dashed border-slate-200 bg-slate-50 opacity-70 cursor-default'
                              }`}
                            >
                              {idFrontSrc ? (
                                <img
                                  src={idFrontSrc}
                                  alt={`وجه البطاقة — ${item.name}`}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-14 object-cover rounded-lg border border-slate-200 bg-white"
                                />
                              ) : (
                                <div className="w-full h-14 rounded-lg bg-slate-100 flex items-center justify-center text-[10px] text-slate-400 font-bold">
                                  غير مرفقة
                                </div>
                              )}
                              <div className="text-[10px] font-extrabold text-[#0B1220] mt-1 truncate text-center">
                                وجه البطاقة
                              </div>
                            </button>

                            <button
                              type="button"
                              disabled={!idBackSrc}
                              onClick={() =>
                                idBackSrc &&
                                setZoomAvatarTarget({
                                  name: item.name,
                                  avatarUrl: idBackSrc,
                                  label: 'صورة ظهر البطاقة الشخصية',
                                  subtitle: item.phone,
                                })
                              }
                              className={`p-1.5 rounded-xl border text-right transition-colors ${
                                idBackSrc
                                  ? 'border-slate-200 bg-[#F8FAFC] hover:border-[#B5F329] cursor-pointer'
                                  : 'border-dashed border-slate-200 bg-slate-50 opacity-70 cursor-default'
                              }`}
                            >
                              {idBackSrc ? (
                                <img
                                  src={idBackSrc}
                                  alt={`ظهر البطاقة — ${item.name}`}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-14 object-cover rounded-lg border border-slate-200 bg-white"
                                />
                              ) : (
                                <div className="w-full h-14 rounded-lg bg-slate-100 flex items-center justify-center text-[10px] text-slate-400 font-bold">
                                  غير مرفقة
                                </div>
                              )}
                              <div className="text-[10px] font-extrabold text-[#0B1220] mt-1 truncate text-center">
                                ظهر البطاقة
                              </div>
                            </button>
                          </div>

                          <div className="flex items-center gap-2 pt-1 flex-wrap">
                            {item.driver && canReviewDrivers && (
                              <button
                                type="button"
                                onClick={() => setReviewDriver(item.driver!)}
                                className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-[#0B1220] flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>
                                  {licenseSrc ? 'عرض كل المستندات' : 'عرض المستندات'}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!canReviewDrivers || isBusy}
                              onClick={async () => {
                                setCaptainActionBusyId(item.id);
                                setCaptainActionFeedback(null);
                                try {
                                  const res = onApproveCaptain
                                    ? await onApproveCaptain(item.driverId || item.id)
                                    : item.driverId
                                    ? await onReviewDriverDoc(item.driverId, 'verified')
                                    : { ok: false, error: 'الإجراء غير متاح' };
                                  if (res && res.ok === false) {
                                    setCaptainActionFeedback({
                                      ok: false,
                                      message: `فشل تفعيل الكابتن ${item.name} في قاعدة البيانات: ${res.error || 'خطأ'}`,
                                    });
                                  } else {
                                    setCaptainActionFeedback({
                                      ok: true,
                                      message: `تمت الموافقة وتفعيل كابتن ${item.name} وحفظ التحديث في Supabase بنجاح.`,
                                    });
                                  }
                                } finally {
                                  setCaptainActionBusyId(null);
                                }
                              }}
                              className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              <span>موافقة وتفعيل</span>
                            </button>
                            <button
                              type="button"
                              disabled={!canReviewDrivers || isBusy}
                              onClick={() => {
                                setRejectCaptainReason(
                                  'لم يتم اعتماد طلب التسجيل — يرجى مراجعة البيانات والمستندات'
                                );
                                setRejectCaptainModal({
                                  id: item.driverId || item.id,
                                  name: item.name,
                                  phone: item.phone,
                                });
                              }}
                              className="min-h-[38px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>رفض</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          {rejectCaptainModal && (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xl">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-black text-[#0B1220]">
                      تأكيد رفض طلب كابتن {rejectCaptainModal.name}
                    </h3>
                    <p className="text-[11px] text-slate-500 font-mono-num">
                      {rejectCaptainModal.phone}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRejectCaptainModal(null)}
                    className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    سبب الرفض (يظهر للكابتن عند محاولة الدخول)
                  </label>
                  <textarea
                    rows={3}
                    value={rejectCaptainReason}
                    onChange={(e) => setRejectCaptainReason(e.target.value)}
                    className="w-full p-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-rose-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={captainActionBusyId === rejectCaptainModal.id}
                    onClick={async () => {
                      const target = rejectCaptainModal;
                      setCaptainActionBusyId(target.id);
                      setCaptainActionFeedback(null);
                      try {
                        const res = onRejectCaptain
                          ? await onRejectCaptain(target.id, rejectCaptainReason)
                          : await onReviewDriverDoc(target.id, 'rejected');
                        if (res && res.ok === false) {
                          setCaptainActionFeedback({
                            ok: false,
                            message: `تعذر رفض الكابتن في قاعدة البيانات: ${res.error || 'خطأ'}`,
                          });
                        } else {
                          setCaptainActionFeedback({
                            ok: true,
                            message: `تم رفض طلب كابتن ${target.name} وحفظ النتيجة في Supabase.`,
                          });
                        }
                        setRejectCaptainModal(null);
                      } finally {
                        setCaptainActionBusyId(null);
                      }
                    }}
                    className="flex-1 min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                  >
                    تأكيد الرفض وحفظ في Supabase
                  </button>
                  <button
                    type="button"
                    onClick={() => setRejectCaptainModal(null)}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            </div>
          )}

          <section
            id="admin-ops-section"
            className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden"
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                    إدارة الكباتن ({filteredDrivers.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    توثيق الرخص، اعتماد الكباتن الجدد، تفعيل أو إيقاف الكابتن، وشحن الرصيد السريع
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative w-full sm:w-64">
                    <input
                      type="text"
                      value={driverSearch}
                      onChange={(e) => setDriverSearch(e.target.value)}
                      placeholder="بحث بالاسم، الموبايل، اللوحة..."
                      className="w-full h-10 pr-9 pl-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs focus:outline-none focus:border-[#0B1220]"
                    />
                    <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddDriver(true)}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>تسجيل كابتن جديد</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {(
                  [
                    { id: 'all', label: `الكل (${drivers.length})` },
                    {
                      id: 'pending_approval',
                      label: `بانتظار الموافقة (${pendingCaptains.length})`,
                    },
                    {
                      id: 'approved',
                      label: `المعتمدون (${drivers.filter((d) => !isPendingDriverRecord(d) && d.docStatus !== 'rejected' && d.status === 'active').length})`,
                    },
                    {
                      id: 'rejected_suspended',
                      label: `المرفوضون / الموقوفون (${drivers.filter((d) => d.docStatus === 'rejected' || d.status === 'suspended').length})`,
                    },
                  ] as const
                ).map((pill) => {
                  const active = driverStatusFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setDriverStatusFilter(pill.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#0B1220] text-[#B5F329] border-[#0B1220]'
                          : pill.id === 'pending_approval' && pendingCaptains.length > 0
                          ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                          : 'bg-[#F8FAFC] text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[700px] text-right text-xs">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-bold">الكابتن والمركز</th>
                    <th className="py-3 px-3 font-bold">المركبة</th>
                    <th className="py-3 px-3 font-bold">التوثيق</th>
                    <th className="py-3 px-3 font-bold">الحالة</th>
                    <th className="py-3 px-3 font-bold">الالتزام والجزاءات</th>
                    <th className="py-3 px-3 font-bold">المحفظة</th>
                    <th className="py-3 px-4 font-bold text-left">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDrivers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        لا يوجد كباتن مطابقون للبحث.
                      </td>
                    </tr>
                  ) : (
                    filteredDrivers.map((driver) => {
                      const belowLimit = isDriverWalletBlocked(
                        driver.walletBalance,
                        settings.minWalletLimit
                      );
                      const vehicleOpt = getVehicleOption(driver.vehicleType);
                      const docStatus = driver.docStatus || 'verified';
                      const isVerified = driver.isVerified ?? docStatus === 'verified';
                      return (
                        <tr key={driver.id} className="hover:bg-[#F8FAFC]/80 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <CaptainAvatar
                                avatarUrl={driver.avatarUrl}
                                name={driver.name}
                                size="sm"
                                verified={isVerified}
                                onClick={
                                  driver.avatarUrl
                                    ? () =>
                                        setZoomAvatarTarget({
                                          name: driver.name,
                                          avatarUrl: driver.avatarUrl!,
                                          subtitle: `${driver.phone} · ${vehicleOpt.shortName} (${driver.plateNumber})`,
                                        })
                                    : undefined
                                }
                              />
                              <div>
                                <div className="font-black text-[#0B1220]">{driver.name}</div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  <span className="font-mono-num">{driver.phone}</span> ·{' '}
                                  <span>{driver.centerName}</span>
                                </div>
                                <div className="flex items-center gap-1 mt-0.5 text-[11px] font-bold text-amber-600">
                                  <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                                  <span className="font-mono-num">{(driver.rating ?? 5).toFixed(1)}</span>
                                  <span className="text-slate-400 font-normal">
                                    ({driver.ratingCount ?? 0} تقييم)
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-bold text-[#0B1220] flex items-center gap-1.5">
                              <VehicleIcon type={driver.vehicleType} className="w-4 h-4 text-slate-600" />
                              <span>{vehicleOpt.shortName}</span>
                              {driver.carModel && (
                                <span className="text-slate-400 font-normal">· {driver.carModel}</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {driver.plateNumber ? `${driver.plateNumber} · ` : ''}
                              <span className="font-mono-num">{driver.completedTrips} مشوار</span>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-col items-start gap-1">
                              <span
                                className={`text-[11px] font-bold ${
                                  isVerified
                                    ? 'text-emerald-700'
                                    : docStatus === 'rejected'
                                    ? 'text-rose-600'
                                    : 'text-amber-700'
                                }`}
                              >
                                {isVerified
                                  ? 'مستند موثق'
                                  : docStatus === 'rejected'
                                  ? 'مستند مرفوض'
                                  : 'بانتظار التوثيق'}
                              </span>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {canReviewDrivers && (
                                  <button
                                    type="button"
                                    onClick={() => setReviewDriver(driver)}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B1220] hover:underline cursor-pointer"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>مراجعة</span>
                                  </button>
                                )}
                                {canReviewDrivers && !isVerified && (
                                  <button
                                    type="button"
                                    onClick={() => onReviewDriverDoc(driver.id, 'verified')}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-[10px] font-black cursor-pointer"
                                  >
                                    <BadgeCheck className="w-3 h-3" />
                                    <span>توثيق</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              disabled={!canReviewDrivers}
                              onClick={() => onToggleDriverStatus(driver.id)}
                              className={`px-3 py-1 rounded-xl text-[11px] font-black border transition-colors ${
                                !canReviewDrivers
                                  ? 'opacity-60 cursor-not-allowed bg-slate-100 text-slate-600 border-slate-200'
                                  : driver.status === 'active'
                                  ? 'bg-[#B5F329]/25 text-[#0B1220] border-[#B5F329] hover:bg-[#B5F329]/40 cursor-pointer'
                                  : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 cursor-pointer'
                              }`}
                            >
                              {driver.status === 'active' ? 'نشط' : 'موقوف'}
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            {(() => {
                              const pts = driver.penaltyPoints ?? 0;
                              const score = driver.reliabilityScore ?? 100;
                              const complaints = driver.complaintsCount ?? 0;
                              return (
                                <div className="space-y-0.5">
                                  <div className="font-extrabold font-mono-num text-[#0B1220]">
                                    {score}% ·{' '}
                                    <span className={pts > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                                      {pts} جزاء
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-slate-500 font-mono-num">
                                    شكاوى: {complaints}
                                  </div>
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-3 px-3">
                            <div
                              className={`font-black font-mono-num text-sm ${
                                belowLimit ? 'text-rose-600' : 'text-[#0B1220]'
                              }`}
                            >
                              {driver.walletBalance} ج.م
                            </div>
                            {belowLimit && (
                              <div className="text-[10px] font-bold text-rose-600">تحت الحد</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-left">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              {canManageWallets && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTopUpDriver(driver);
                                    setTopUpAmount(belowLimit ? 150 : 100);
                                    setTopUpError(null);
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-[11px] font-black whitespace-nowrap cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>شحن رصيد</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setWalletModalDriver(driver)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 text-[#0B1220] text-[11px] font-bold whitespace-nowrap cursor-pointer"
                              >
                                <History className="w-3.5 h-3.5 text-slate-600" />
                                <span>سجل المحفظة</span>
                              </button>
                              {canReviewDrivers &&
                                ((driver.penaltyPoints ?? 0) > 0 ||
                                  (driver.complaintsCount ?? 0) > 0 ||
                                  driver.needsAdminReview ||
                                  driver.accountStatus === 'suspended_review') && (
                                  <button
                                    type="button"
                                    onClick={() => onResetCaptainPenalties?.(driver.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>تصفير النقاط</span>
                                  </button>
                                )}
                              {canReviewDrivers && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setManualPenaltyDriver(driver);
                                    setManualPenaltyPoints(10);
                                    setManualPenaltyNotes('');
                                    setManualPenaltyError(null);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                                >
                                  <span>خصم نقاط</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Rider Complaints & Captain Penalty Logs */}
          {(canReviewDrivers || isFullAdmin) && (
            <section id="admin-complaints-section" className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                      شكاوى الركاب وسجل الجزاءات
                    </h2>
                    <p className="text-xs text-slate-500">
                      مراجعة الشكاوى الواردة ضد الكباتن وسجل خصم النقاط
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs flex-wrap">
                  <span className="px-2.5 py-1 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 font-bold font-mono-num">
                    شكاوى معلقة: {riderComplaints.filter((c) => c.status === 'pending').length}
                  </span>
                  <span className="px-2.5 py-1 rounded-xl bg-[#F8FAFC] text-slate-700 border border-slate-200 font-bold font-mono-num">
                    الجزاءات: {penaltyLogs.length}
                  </span>
                </div>
              </div>

              <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 min-w-0 space-y-3">
                  <h3 className="text-xs font-extrabold text-[#0B1220]">
                    شكاوى الركاب ({riderComplaints.length})
                  </h3>

                  {riderComplaints.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-[#F8FAFC] border border-dashed border-slate-200 text-center text-xs text-slate-500">
                      لا توجد شكاوى مسجلة من الركاب حتى الآن.
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-96 overflow-y-auto pl-1">
                      {riderComplaints.map((c) => (
                        <div
                          key={c.id}
                          className={`p-3.5 rounded-2xl border space-y-2 text-xs ${
                            c.status === 'pending'
                              ? 'bg-rose-50/70 border-rose-200'
                              : c.status === 'penalty_applied'
                              ? 'bg-amber-50/50 border-amber-200'
                              : 'bg-[#F8FAFC] border-slate-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-extrabold text-[#0B1220]">ضد الكابتن: {c.captainName}</div>
                              <div className="text-[11px] text-slate-600 mt-0.5">
                                الراكب: {c.riderName} · #{c.orderId}
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                                c.status === 'pending'
                                  ? 'bg-rose-600 text-white'
                                  : c.status === 'penalty_applied'
                                  ? 'bg-amber-400 text-[#0B1220]'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {c.status === 'pending'
                                ? 'قيد المراجعة'
                                : c.status === 'penalty_applied'
                                ? `خُصم ${c.pointsDeducted ?? 0} نقطة`
                                : 'محفوظة'}
                            </span>
                          </div>
                          <div className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 space-y-1">
                            <div className="font-bold text-rose-800">{c.category}</div>
                            <p className="text-slate-700 break-words">{c.details}</p>
                          </div>
                          {c.status === 'pending' && canReviewDrivers && (
                            <div className="grid grid-cols-2 gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => onConfirmComplaintPenalty?.(c.id)}
                                className="h-9 px-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black cursor-pointer"
                              >
                                اعتماد وخصم ({settings.complaintPenaltyPoints ?? 15})
                              </button>
                              <button
                                type="button"
                                onClick={() => onDismissComplaint?.(c.id)}
                                className="h-9 px-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
                              >
                                حفظ بدون خصم
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7 min-w-0 space-y-3">
                  <h3 className="text-xs font-extrabold text-[#0B1220]">
                    سجل خصم نقاط الكباتن ({penaltyLogs.length})
                  </h3>

                  {penaltyLogs.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-[#F8FAFC] border border-dashed border-slate-200 text-center text-xs text-slate-500">
                      لا توجد نقاط جزاء مسجلة حتى الآن — التزام الكباتن 100%.
                    </div>
                  ) : (
                    <div className="w-full overflow-x-auto border border-slate-200 rounded-2xl max-h-96 overflow-y-auto">
                      <table className="w-full min-w-[460px] text-right text-xs">
                        <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600 sticky top-0">
                          <tr>
                            <th className="py-2.5 px-3 font-bold">الكابتن</th>
                            <th className="py-2.5 px-3 font-bold">السبب</th>
                            <th className="py-2.5 px-3 font-bold">النقاط</th>
                            <th className="py-2.5 px-3 font-bold">التفاصيل</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {penaltyLogs.map((log) => (
                            <tr key={log.id} className="hover:bg-[#F8FAFC]">
                              <td className="py-2.5 px-3 font-bold text-[#0B1220]">{log.captainName}</td>
                              <td className="py-2.5 px-3 font-semibold text-slate-800">
                                {PENALTY_REASON_LABELS[log.reasonType] || log.reasonType}
                              </td>
                              <td className="py-2.5 px-3 font-black font-mono-num text-rose-600">
                                -{log.pointsDeducted}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="text-slate-700">{log.notes}</div>
                                <div className="text-[10px] text-slate-400 font-mono-num">
                                  {log.createdBy} · {log.createdAt}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Mutual Post-Trip Ratings & Notes Moderation */}
          {(canReviewDrivers || isFullAdmin) && (
            <section id="admin-reviews-section" className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <Star className="w-5 h-5 fill-amber-400 text-amber-600" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                      تقييمات وملاحظات الرحلات المتبادلة ({tripReviews.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      متابعة تقييمات الركاب والكباتن بعد انتهاء كل رحلة مع إمكانية إيقاف أو تفعيل الحساب مباشرة
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 sm:p-5">
                {tripReviews.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-[#F8FAFC] border border-dashed border-slate-200 text-center text-xs text-slate-500">
                    لا توجد تقييمات أو ملاحظات مسجلة بعد إنهاء الرحلات حتى الآن.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 max-h-[440px] overflow-y-auto pl-1">
                    {tripReviews.map((rev) => {
                      const normRiderPhone = normalizePhoneInput(rev.riderPhone || '');
                      const matchedDriver = drivers.find((d) => d.id === rev.captainId);
                      const matchedCapPhone = matchedDriver
                        ? normalizePhoneInput(matchedDriver.phone)
                        : '';
                      const matchedRiderAcc = accounts.find(
                        (a) =>
                          a.role === 'rider' &&
                          normRiderPhone &&
                          normalizePhoneInput(a.phone) === normRiderPhone
                      );
                      const matchedCaptainAcc = accounts.find(
                        (a) =>
                          a.role === 'captain' &&
                          ((matchedCapPhone && normalizePhoneInput(a.phone) === matchedCapPhone) ||
                            a.fullName === rev.captainName)
                      );
                      const isLow =
                        (rev.riderToCaptainStars !== undefined && rev.riderToCaptainStars <= 3) ||
                        (rev.captainToRiderStars !== undefined && rev.captainToRiderStars <= 3);
                      return (
                        <div
                          key={rev.orderId}
                          className={`p-3.5 rounded-2xl border space-y-2.5 text-xs ${
                            isLow
                              ? 'bg-amber-50/70 border-amber-200'
                              : 'bg-[#F8FAFC] border-slate-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <div className="font-black text-[#0B1220] flex items-center gap-1.5 flex-wrap">
                                <span>رحلة #{rev.tripCode || rev.orderId}</span>
                                <span className="text-[10px] font-normal text-slate-400 font-mono-num">
                                  {rev.updatedAt ? new Date(rev.updatedAt).toLocaleString('ar-EG') : ''}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600">
                                الراكب: <strong className="text-[#0B1220]">{rev.riderName}</strong>
                                {rev.riderPhone ? ` (${rev.riderPhone})` : ''} · الكابتن:{' '}
                                <strong className="text-[#0B1220]">{rev.captainName}</strong>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1">
                              <div className="text-[10px] font-bold text-slate-500">
                                تقييم الراكب للكابتن
                              </div>
                              {rev.riderToCaptainStars !== undefined ? (
                                <>
                                  <div className="flex items-center gap-1 text-amber-500 font-black">
                                    {Array.from({ length: 5 }).map((_, idx) => (
                                      <Star
                                        key={idx}
                                        className={`w-3.5 h-3.5 ${
                                          idx < (rev.riderToCaptainStars || 0)
                                            ? 'fill-amber-400 text-amber-500'
                                            : 'text-slate-200'
                                        }`}
                                      />
                                    ))}
                                    <span className="text-[#0B1220] font-mono-num mr-1">
                                      {rev.riderToCaptainStars}/5
                                    </span>
                                  </div>
                                  {rev.riderToCaptainNote && (
                                    <p className="text-[11px] text-slate-700 break-words">
                                      "{rev.riderToCaptainNote}"
                                    </p>
                                  )}
                                </>
                              ) : (
                                <div className="text-[11px] text-slate-400">لم يقيّم بعد</div>
                              )}
                            </div>

                            <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1">
                              <div className="text-[10px] font-bold text-slate-500">
                                تقييم الكابتن للراكب
                              </div>
                              {rev.captainToRiderStars !== undefined ? (
                                <>
                                  <div className="flex items-center gap-1 text-amber-500 font-black">
                                    {Array.from({ length: 5 }).map((_, idx) => (
                                      <Star
                                        key={idx}
                                        className={`w-3.5 h-3.5 ${
                                          idx < (rev.captainToRiderStars || 0)
                                            ? 'fill-amber-400 text-amber-500'
                                            : 'text-slate-200'
                                        }`}
                                      />
                                    ))}
                                    <span className="text-[#0B1220] font-mono-num mr-1">
                                      {rev.captainToRiderStars}/5
                                    </span>
                                  </div>
                                  {rev.captainToRiderNote && (
                                    <p className="text-[11px] text-slate-700 break-words">
                                      "{rev.captainToRiderNote}"
                                    </p>
                                  )}
                                </>
                              ) : (
                                <div className="text-[11px] text-slate-400">لم يقيّم بعد</div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap pt-1">
                            {matchedDriver ? (
                              <button
                                type="button"
                                onClick={() => onToggleDriverStatus(matchedDriver.id)}
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black cursor-pointer ${
                                  matchedDriver.status === 'active'
                                    ? 'bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700'
                                    : 'bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220]'
                                }`}
                              >
                                {matchedDriver.status === 'active'
                                  ? 'إيقاف حساب الكابتن'
                                  : 'تفعيل حساب الكابتن'}
                              </button>
                            ) : (
                              matchedCaptainAcc &&
                              onToggleAccountStatus && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onToggleAccountStatus(
                                      matchedCaptainAcc.id,
                                      matchedCaptainAcc.status === 'approved' ? 'suspended' : 'approved'
                                    )
                                  }
                                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black cursor-pointer ${
                                    matchedCaptainAcc.status === 'approved'
                                      ? 'bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700'
                                      : 'bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220]'
                                  }`}
                                >
                                  {matchedCaptainAcc.status === 'approved'
                                    ? 'إيقاف حساب الكابتن'
                                    : 'تفعيل حساب الكابتن'}
                                </button>
                              )
                            )}

                            {matchedRiderAcc && onToggleAccountStatus && (
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleAccountStatus(
                                    matchedRiderAcc.id,
                                    matchedRiderAcc.status === 'approved' ? 'suspended' : 'approved'
                                  )
                                }
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black cursor-pointer ${
                                  matchedRiderAcc.status === 'approved'
                                    ? 'bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700'
                                    : 'bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220]'
                                }`}
                              >
                                {matchedRiderAcc.status === 'approved'
                                  ? 'إيقاف حساب الراكب'
                                  : 'تفعيل حساب الراكب'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 3: RIDERS & APPROVALS & TEAM & SUPPORT (الركاب والمستخدمين) */}
      {adminTab === 'riders' && (
        <div className="space-y-5">
          {/* Direct Registered Riders Table */}
          <section className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                  حسابات الركاب المسجلة ({riderAccounts.length})
                </h2>
                <p className="text-xs text-slate-500">عرض، تفعيل، أو إيقاف حسابات الركاب</p>
              </div>
              <div className="relative w-full sm:w-72">
                <input
                  type="text"
                  value={riderSearch}
                  onChange={(e) => setRiderSearch(e.target.value)}
                  placeholder="بحث باسم الراكب أو رقم الموبايل..."
                  className="w-full h-10 pr-9 pl-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs focus:outline-none focus:border-[#0B1220]"
                />
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {riderAccounts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                لا توجد حسابات ركاب مطابقة.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {riderAccounts.map((acc) => {
                  const statusPill =
                    acc.status === 'approved'
                      ? 'bg-[#B5F329]/25 text-[#0B1220]'
                      : acc.status === 'pending_approval'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-rose-100 text-rose-800';
                  const statusText =
                    acc.status === 'approved'
                      ? 'مفعل'
                      : acc.status === 'pending_approval'
                      ? 'قيد المراجعة'
                      : acc.status === 'rejected'
                      ? 'مرفوض'
                      : 'موقوف';
                  return (
                    <div
                      key={acc.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs min-w-0 hover:bg-[#F8FAFC]/80"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-sm text-[#0B1220]">{acc.fullName}</span>
                          <span dir="ltr" className="font-mono-num text-slate-600 font-bold">
                            {acc.phone}
                          </span>
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${statusPill}`}>
                            {statusText}
                          </span>
                          {(() => {
                            const rStats = riderRatingStatsByPhone[normalizePhoneInput(acc.phone)];
                            return rStats ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-black font-mono-num">
                                <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                                <span>
                                  {rStats.avg.toFixed(1)} ({rStats.count})
                                </span>
                              </span>
                            ) : null;
                          })()}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          تاريخ الإنشاء: {acc.createdAt}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {canManageStaff && onPromoteUserToAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setPromoteTarget(acc);
                              setPromotePermission('review_drivers');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0B1220] hover:bg-slate-800 text-[#B5F329] text-xs font-black cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>ترقية لمشرف</span>
                          </button>
                        )}
                        {onToggleAccountStatus && (
                          <button
                            type="button"
                            onClick={() =>
                              onToggleAccountStatus(
                                acc.id,
                                acc.status === 'approved' ? 'suspended' : 'approved'
                              )
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                              acc.status === 'approved'
                                ? 'bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700'
                                : 'bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220]'
                            }`}
                          >
                            {acc.status === 'approved'
                              ? 'إيقاف الحساب'
                              : acc.status === 'suspended'
                              ? 'إعادة التفعيل'
                              : 'اعتماد وتفعيل'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Pending Registration Review & Team Accounts */}
      <section className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#0B1220] text-[#B5F329] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                المستخدمين والإدارة — فريق العمل واعتماد الحسابات (
                {registrationRequests.filter((r) => r.status === 'pending_approval').length} معلّق)
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                مراجعة الطلبات الجديدة، إدارة حسابات الركاب والكباتن، وتعيين موظفي الإدارة من حساب المالك
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto min-w-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl flex-wrap w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setRegTab('pending')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                  regTab === 'pending' ? 'bg-[#0B1220] text-[#B5F329]' : 'text-slate-600'
                }`}
              >
                معلّق ({registrationRequests.filter((r) => r.status === 'pending_approval').length})
              </button>
              <button
                type="button"
                onClick={() => setRegTab('approved')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                  regTab === 'approved' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                }`}
              >
                معتمد ({registrationRequests.filter((r) => r.status === 'approved').length})
              </button>
              <button
                type="button"
                onClick={() => setRegTab('rejected')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                  regTab === 'rejected' ? 'bg-rose-600 text-white' : 'text-slate-600'
                }`}
              >
                مرفوض ({registrationRequests.filter((r) => r.status === 'rejected').length})
              </button>
              {canManageStaff && (
                <>
                  <button
                    type="button"
                    onClick={() => setRegTab('accounts')}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                      regTab === 'accounts' ? 'bg-[#0B1220] text-[#B5F329]' : 'text-slate-600'
                    }`}
                  >
                    المستخدمين والإدارة ({accounts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegTab('audit')}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                      regTab === 'audit' ? 'bg-[#0B1220] text-white' : 'text-slate-600'
                    }`}
                  >
                    سجل التدقيق ({registrationAuditLog.length})
                  </button>
                </>
              )}
            </div>

            {canManageStaff && onCreateAdminStaff && (
              <button
                type="button"
                onClick={() => {
                  setRegTab('accounts');
                  setStaffFullName('');
                  setStaffPhone('');
                  setStaffPassword('');
                  setStaffConfirmPassword('');
                  setStaffRoleChoice('operator');
                  setStaffPermission('review_drivers');
                  setStaffError(null);
                  setShowAddStaffModal(true);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1220] hover:bg-[#131C31] text-[#B5F329] text-xs font-black cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                <span>إضافة موظف / مدير جديد</span>
              </button>
            )}

            {canManageStaff && (
              <button
                type="button"
                onClick={onSimulateSecurityAttempt}
                className="w-full sm:w-auto px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold cursor-pointer text-center"
              >
                محاكاة محاولة إدارية متكررة (P0)
              </button>
            )}
          </div>
        </div>

        {regTab === 'accounts' && canManageStaff ? (
          <div className="divide-y divide-slate-200">
            {/* Admin & Operator Team Roster */}
            <div className="p-4 sm:px-5 bg-slate-50/70 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-950 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <span>إدارة فريق العمل والمشرفين (Admin &amp; Operator Team)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    إنشاء حسابات الموظفين والمديرين يتم من داخل لوحة الإدارة فقط (برقم الموبايل وكلمة المرور).
                  </p>
                </div>
                {canManageStaff && onCreateAdminStaff && (
                  <button
                    type="button"
                    onClick={() => {
                      setStaffFullName('');
                      setStaffPhone('');
                      setStaffPassword('');
                      setStaffConfirmPassword('');
                      setStaffRoleChoice('operator');
                      setStaffPermission('review_drivers');
                      setStaffError(null);
                      setShowAddStaffModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black cursor-pointer shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>إضافة موظف / مدير جديد</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {accounts
                  .filter((a) => a.role === 'owner' || a.role === 'admin')
                  .map((staffAcc) => {
                    const isOwnerAcc = staffAcc.role === 'owner';
                    const permLabel =
                      PERMISSION_LABELS[staffAcc.permission || 'full_admin'];
                    return (
                      <div
                        key={staffAcc.id}
                        className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs min-w-0 ${
                          isOwnerAcc
                            ? 'bg-[#0B1220] text-white border-white/10'
                            : 'bg-white text-slate-900 border-slate-200'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                isOwnerAcc
                                  ? 'bg-[#B5F329] text-[#0B1220]'
                                  : 'bg-[#0B1220] text-[#B5F329]'
                              }`}
                            >
                              {isOwnerAcc ? 'المالك (Owner)' : 'مشرف (Admin)'}
                            </span>
                            <span className="font-black truncate">{staffAcc.fullName}</span>
                            <span
                              dir="ltr"
                              className={`font-mono-num ${
                                isOwnerAcc ? 'text-slate-300' : 'text-slate-600'
                              }`}
                            >
                              {staffAcc.phone}
                            </span>
                          </div>
                          <div
                            className={`text-[11px] ${
                              isOwnerAcc ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            {isOwnerAcc ? 'كامل الصلاحيات — المالك الرئيسي للمنصة' : permLabel}
                          </div>
                        </div>

                        {!isOwnerAcc && canManageStaff && (
                          <div className="flex items-center gap-1.5 shrink-0 flex-wrap max-w-full">
                            {onUpdateAdminPermission && (
                              <select
                                value={staffAcc.permission || 'full_admin'}
                                onChange={(e) =>
                                  void onUpdateAdminPermission(
                                    staffAcc.id,
                                    e.target.value as StaffPermission
                                  )
                                }
                                className="h-8 max-w-full px-2 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-800"
                              >
                                <option value="review_drivers">مراجعة الكباتن (Operator)</option>
                                <option value="orders_and_wallets">الطلبات والمحافظ (Operator)</option>
                                <option value="full_admin">مدير شامل (Admin)</option>
                              </select>
                            )}
                            {onRemoveAdminStaff && (
                              <button
                                type="button"
                                onClick={() => void onRemoveAdminStaff(staffAcc.id)}
                                className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-bold cursor-pointer"
                                title="حذف من فريق الإدارة"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>إزالة</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>

              {/* Unified Supabase `staff` Table Accounts List */}
              {staffList.length > 0 && (
                <div className="pt-3 mt-3 border-t border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="text-xs font-black text-slate-950 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[#4D7805] shrink-0" />
                      <span>حسابات الموظفين والمديرين المسجلة في جدول Supabase (staff)</span>
                    </h4>
                    {staffCodeMsg && (
                      <span className="text-[11px] font-bold text-emerald-700">{staffCodeMsg}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {staffList.map((st) => {
                      const isAdminRole = st.role === 'admin' || st.permission === 'full_admin';
                      return (
                        <div
                          key={st.id}
                          className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs min-w-0"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                  isAdminRole
                                    ? 'bg-slate-950 text-[#B5F329]'
                                    : 'bg-sky-100 text-sky-900'
                                }`}
                              >
                                {isAdminRole ? 'Admin' : 'Operator'}
                              </span>
                              <span className="truncate">{st.name}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  st.isActive
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {st.isActive ? 'نشط' : 'موقوف'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                              <span dir="ltr" className="font-mono-num font-bold text-slate-700">
                                {st.phone || st.staffCode}
                              </span>
                              <span>·</span>
                              <span>{PERMISSION_LABELS[st.permission]}</span>
                            </div>
                          </div>

                          {canManageStaff && (
                            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                              {onToggleStaffActive && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await onToggleStaffActive(st.id);
                                    if (!res.ok && res.error) {
                                      setStaffCodeMsg(res.error);
                                      setTimeout(() => setStaffCodeMsg(null), 3500);
                                    }
                                  }}
                                  className={`inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border text-[11px] font-bold cursor-pointer ${
                                    st.isActive
                                      ? 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800'
                                      : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
                                  }`}
                                >
                                  <Power className="w-3 h-3" />
                                  <span>{st.isActive ? 'إيقاف' : 'تفعيل'}</span>
                                </button>
                              )}
                              {onDeleteStaffRecord && (
                                <button
                                  type="button"
                                  onClick={() => void onDeleteStaffRecord(st.id)}
                                  className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-bold cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>حذف</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Registered Riders & Captains Accounts */}
            <div className="px-4 sm:px-5 py-2.5 bg-slate-50/60 flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs font-extrabold text-slate-900">
                حسابات الركاب والكباتن المسجلة (
                {accounts.filter((a) => a.role !== 'owner' && a.role !== 'admin').length})
                <span className="text-[11px] font-medium text-slate-500 mr-2">
                  · ركاب: {accounts.filter((a) => a.role === 'rider').length} · كباتن:{' '}
                  {accounts.filter((a) => a.role === 'captain').length}
                </span>
              </div>
              {onRefreshData && (
                <button
                  type="button"
                  onClick={onRefreshData}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>تحديث من Supabase</span>
                </button>
              )}
            </div>
            {accounts.filter((a) => a.role !== 'owner' && a.role !== 'admin').length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                لا توجد حسابات ركاب أو كباتن مسجلة بعد.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {accounts
                  .filter((a) => a.role !== 'owner' && a.role !== 'admin')
                  .map((acc) => {
                    const statusPill =
                      acc.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-800'
                        : acc.status === 'pending_approval'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800';
                    const statusText =
                      acc.status === 'approved'
                        ? 'مفعل'
                        : acc.status === 'pending_approval'
                        ? 'قيد المراجعة'
                        : acc.status === 'rejected'
                        ? 'مرفوض'
                        : 'موقوف';
                    return (
                      <div
                        key={acc.id}
                        className="p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs min-w-0"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-[#0B1220] text-[#B5F329] text-[10px] font-black">
                              {acc.role === 'captain' ? 'كابتن' : 'راكب'}
                            </span>
                            <span className="font-black text-slate-900">{acc.fullName}</span>
                            <span dir="ltr" className="font-mono-num text-slate-600">
                              {acc.phone}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-black ${statusPill}`}>
                              {statusText}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-num break-all">
                            ID: {acc.id} · أُنشئ في {acc.createdAt}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          {canManageStaff && onPromoteUserToAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setPromoteTarget(acc);
                                setPromotePermission('review_drivers');
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B1220] hover:bg-[#131C31] text-[#B5F329] text-xs font-black cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>ترقية إلى مشرف</span>
                            </button>
                          )}
                          {onToggleAccountStatus && (
                            <>
                              {acc.status === 'approved' ? (
                                <button
                                  type="button"
                                  onClick={() => onToggleAccountStatus(acc.id, 'suspended')}
                                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                                >
                                  إيقاف الحساب
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onToggleAccountStatus(acc.id, 'approved')}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                                >
                                  {acc.status === 'suspended' ? 'إعادة التفعيل' : 'اعتماد وتفعيل'}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        ) : regTab === 'audit' && canManageStaff ? (
          registrationAuditLog.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              لا توجد سجلات تدقيق تسجيل بعد — سيتم تسجيل كل عملية إرسال واعتماد ورفض وحظر أمني هنا.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {registrationAuditLog.map((entry) => (
                <div
                  key={entry.audit_id}
                  className="p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs min-w-0"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black ${
                          entry.action === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : entry.action === 'rejected' ||
                              entry.action === 'suspicious_admin_attempt_blocked'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {entry.action}
                      </span>
                      <span className="font-mono-num font-bold text-slate-900 break-all">
                        {entry.approval_request_id}
                      </span>
                      <span className="text-slate-500 font-mono-num break-all">
                        role: {entry.requested_role} · actor: {entry.actor_id}
                      </span>
                    </div>
                    <div className="text-slate-600 break-words">
                      {entry.reason || '—'} ·{' '}
                      <span className="font-mono-num text-slate-500 break-all">
                        IP: {entry.ip_address} · {entry.device_info.slice(0, 40)}
                      </span>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono-num text-slate-400 shrink-0">
                    {entry.timestamp}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          (() => {
            const targetStatus =
              regTab === 'pending'
                ? 'pending_approval'
                : regTab === 'approved'
                ? 'approved'
                : 'rejected';
            const list = registrationRequests.filter((r) => r.status === targetStatus);
            if (list.length === 0) {
              return (
                <div className="p-6 text-center text-xs text-slate-500">
                  لا توجد طلبات تسجيل في تبويب{' '}
                  {regTab === 'pending'
                    ? 'قيد الانتظار'
                    : regTab === 'approved'
                    ? 'المعتمدة'
                    : 'المرفوضة'}
                  .
                </div>
              );
            }
            return (
              <div className="divide-y divide-slate-100 max-h-[28rem] overflow-y-auto">
                {list.map((req) => {
                  const reqAvatarUrl = sanitizeAvatarUrl(
                    req.avatar_url || req.submitted_documents_or_details.avatarUrl || ''
                  );
                  return (
                    <div
                      key={req.approval_request_id}
                      className={`p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                        req.requested_role === 'admin' && req.status === 'pending_approval'
                          ? 'bg-rose-50/50'
                          : ''
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        {/* Prominent Captain Profile Photo Thumbnail (Tap to Enlarge) */}
                        {(req.requested_role === 'captain' || reqAvatarUrl) && (
                          <div className="shrink-0">
                            {reqAvatarUrl ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomAvatarTarget({
                                    name: req.full_name,
                                    avatarUrl: reqAvatarUrl,
                                    subtitle: `${req.phone_or_email} · ${req.submitted_documents_or_details.summary}`,
                                    approvalRequest: req,
                                  })
                                }
                                className="group relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-[#B5F329] bg-[#0B1220] shadow-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#B5F329]"
                                title="اضغط لتكبير الصورة الشخصية للكابتن"
                              >
                                <img
                                  src={reqAvatarUrl}
                                  alt={`الصورة الشخصية للكابتن ${req.full_name}`}
                                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                                />
                                <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-md bg-[#0B1220]/90 text-[#B5F329] text-[10px] font-black flex items-center gap-0.5">
                                  <ZoomIn className="w-3 h-3" />
                                  <span>تكبير</span>
                                </span>
                              </button>
                            ) : (
                              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-100 border border-dashed border-slate-300 flex flex-col items-center justify-center text-center p-1 text-[10px] font-bold text-slate-500">
                                <span>بدون صورة</span>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                req.requested_role === 'admin'
                                  ? 'bg-rose-600 text-white'
                                  : req.requested_role === 'captain'
                                  ? 'bg-[#0B1220] text-[#B5F329]'
                                  : 'bg-sky-100 text-sky-900'
                              }`}
                            >
                              {req.requested_role === 'admin'
                                ? 'إدارة P0'
                                : req.requested_role === 'captain'
                                ? 'كابتن P1'
                                : 'راكب P1'}
                            </span>
                            <span className="text-sm font-black text-slate-950">{req.full_name}</span>
                            <span className="font-mono-num text-xs font-bold text-slate-600">
                              ({req.phone_or_email})
                            </span>
                            <span className="font-mono-num text-[11px] text-slate-400">
                              #{req.approval_request_id}
                            </span>
                          </div>

                          <div className="text-xs font-semibold text-slate-700">
                            {req.submitted_documents_or_details.summary}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 font-mono-num break-all">
                            <span>applicant: {req.applicant_id}</span>
                            <span>IP: {req.ip_address}</span>
                            <span>is_active: {String(req.is_active)}</span>
                            <span>
                              privileges:{' '}
                              {req.privileges.length === 0 ? '[]' : req.privileges.join(', ')}
                            </span>
                            <span>submitted: {req.submitted_at}</span>
                          </div>

                          {req.rejection_reason && (
                            <div className="text-xs font-bold text-rose-700 break-words">
                              سبب الرفض: {req.rejection_reason}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {reqAvatarUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setZoomAvatarTarget({
                                name: req.full_name,
                                avatarUrl: reqAvatarUrl,
                                subtitle: `${req.phone_or_email} · ${req.submitted_documents_or_details.summary}`,
                                approvalRequest: req,
                              })
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#B5F329] bg-[#B5F329]/15 hover:bg-[#B5F329]/25 text-[#0B1220] text-xs font-black cursor-pointer"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                            <span>فحص الصورة</span>
                          </button>
                        )}
                        {req.submitted_documents_or_details.licenseImageDataUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewRegDoc(req)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>عرض الرخصة</span>
                          </button>
                        )}

                        {req.status === 'pending_approval' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onApproveRegistration(req.approval_request_id)}
                              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>موافقة وتفعيل</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(req);
                                setRejectReason('بيانات غير مكتملة أو صورة/مستند غير واضح');
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>رفض</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()
        )}
      </section>

      {onSendAdminSupportReply && (
        <AdminSupportInbox
          threads={supportThreads}
          messagesByThreadId={supportMessagesByThreadId}
          adminName={staffProfile?.name || 'إدارة TAWSELA'}
          onSendReply={onSendAdminSupportReply}
          onMarkThreadRead={handleMarkSupportThreadRead}
          onResolveThread={(threadId) => onResolveSupportThread?.(threadId)}
          onReopenThread={(threadId) => onReopenSupportThread?.(threadId)}
        />
      )}
    </div>
  )}

      {/* TAB 4: WALLET TOP-UPS & LEDGER (طلبات شحن المحفظة والمحافظ المالية) */}
      {adminTab === 'wallets' && (
        <div className="space-y-5">
          {/* Financial Summary Row */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-[#0B1220] text-white rounded-2xl border border-[#0B1220] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                <span>صافي أرباح المنصة</span>
                <Coins className="w-4 h-4 text-[#B5F329]" />
              </div>
              <div className="text-2xl font-black text-[#B5F329] font-mono-num">
                {kpis.netPlatformRevenue.toLocaleString('en-US')} <span className="text-xs">ج.م</span>
              </div>
              <div className="text-[11px] text-slate-400">العمولات + الاشتراكات</div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>إجمالي أرصدة الكباتن</span>
                <Wallet className="w-4 h-4 text-[#0B1220]" />
              </div>
              <div className="text-2xl font-black text-[#0B1220] font-mono-num">
                {kpis.totalWalletLiquidity.toLocaleString('en-US')} <span className="text-xs">ج.م</span>
              </div>
              <div className="text-[11px] text-slate-500">الحد الأدنى: {settings.minWalletLimit} ج.م</div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>كباتن بحاجة لشحن</span>
                <AlertTriangle className="w-4 h-4 text-rose-600" />
              </div>
              <div className="text-2xl font-black text-rose-600 font-mono-num">
                {kpis.lowWalletDriversCount}
              </div>
              <div className="text-[11px] text-slate-500">أقل من الحد الأدنى المسموح</div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>أرقام التحويل الرسمية</span>
                <Phone className="w-4 h-4 text-[#0B1220]" />
              </div>
              <div dir="ltr" className="text-lg font-black text-[#0B1220] font-mono-num text-right">
                {settings.vodafoneCashNumber || '01022628521'}
              </div>
              <div className="text-[11px] text-slate-500">فودافون كاش / إنستاباي</div>
            </div>
          </section>

          {/* Driver Wallets & Top-up Confirmation Table */}
          <section className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                  محافظ الكباتن وتأكيد الشحن
                </h2>
                <p className="text-xs text-slate-500">
                  مرتبة بالأرصدة المنخفضة أولاً — اضغط «تأكيد شحن الرصيد» بعد استلام التحويل
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <input
                  type="text"
                  value={driverSearch}
                  onChange={(e) => setDriverSearch(e.target.value)}
                  placeholder="بحث باسم الكابتن أو الموبايل..."
                  className="w-full h-10 pr-9 pl-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs focus:outline-none focus:border-[#0B1220]"
                />
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[640px] text-right text-xs">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-bold">الكابتن</th>
                    <th className="py-3 px-3 font-bold">الموبايل</th>
                    <th className="py-3 px-3 font-bold">الرصيد الحالي</th>
                    <th className="py-3 px-3 font-bold">عهدة COD</th>
                    <th className="py-3 px-4 font-bold text-left">تأكيد الشحن / التسوية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedWalletDrivers.map((driver) => {
                    const belowLimit = isDriverWalletBlocked(
                      driver.walletBalance,
                      settings.minWalletLimit
                    );
                    return (
                      <tr key={driver.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 font-black text-[#0B1220]">
                          {driver.name}{' '}
                          <span className="text-[11px] font-semibold text-slate-500">
                            · {driver.centerName}
                          </span>
                        </td>
                        <td dir="ltr" className="py-3 px-3 font-mono-num text-slate-700 text-right">
                          {driver.phone}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`font-black font-mono-num text-sm ${
                              belowLimit ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {driver.walletBalance} ج.م
                          </span>
                          {belowLimit && (
                            <span className="mr-2 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 text-[10px] font-bold">
                              بحاجة للشحن
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono-num font-bold text-amber-800">
                          {driver.codCashHeld ?? 0} ج.م
                        </td>
                        <td className="py-3 px-4 text-left">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {canManageWallets && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTopUpDriver(driver);
                                  setTopUpAmount(belowLimit ? 150 : 100);
                                  setTopUpError(null);
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black whitespace-nowrap cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>تأكيد شحن الرصيد</span>
                              </button>
                            )}
                            {canManageWallets && (driver.codCashHeld ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() => onSettleDriverCod(driver.id)}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold whitespace-nowrap cursor-pointer"
                              >
                                <span>تصفير COD</span>
                              </button>
                            )}
                            {canManageWallets && settings.revenueModel === 'subscription' && (
                              <button
                                type="button"
                                onClick={() => onChargeSubscription(driver.id)}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 text-[#0B1220] text-xs font-bold whitespace-nowrap cursor-pointer"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                <span>تحصيل اشتراك</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setWalletModalDriver(driver)}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-[#0B1220] text-xs font-bold whitespace-nowrap cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5 text-slate-600" />
                              <span>سجل الحركات</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Support / Top-up Receipts Inbox */}
          {onSendAdminSupportReply && (
            <AdminSupportInbox
              threads={supportThreads}
              messagesByThreadId={supportMessagesByThreadId}
              adminName={staffProfile?.name || 'إدارة TAWSELA'}
              onSendReply={onSendAdminSupportReply}
              onMarkThreadRead={handleMarkSupportThreadRead}
              onResolveThread={(threadId) => onResolveSupportThread?.(threadId)}
              onReopenThread={(threadId) => onReopenSupportThread?.(threadId)}
            />
          )}

          {/* Wallet Transactions Ledger */}
          <section id="admin-ledger-section" className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                  سجل حركات المحافظ والعمولات ({filteredTransactions.length} / {transactions.length})
                </h2>
                <p className="text-xs text-slate-500">كل عمليات شحن الرصيد، خصم العمولة بالرحلة، والمكافآت الترحيبية</p>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
                <select
                  value={ledgerDriverFilter}
                  onChange={(e) => setLedgerDriverFilter(e.target.value)}
                  className="h-10 px-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs font-bold text-[#0B1220] focus:outline-none focus:border-[#0B1220]"
                >
                  <option value="all">كل الكباتن</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <select
                  value={ledgerTypeFilter}
                  onChange={(e) =>
                    setLedgerTypeFilter(e.target.value as 'all' | WalletTransaction['type'])
                  }
                  className="h-10 px-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs font-bold text-[#0B1220] focus:outline-none focus:border-[#0B1220]"
                >
                  <option value="all">كل الحركات</option>
                  <option value="wallet_topup">شحن رصيد</option>
                  <option value="commission_deduction">خصم عمولة</option>
                  <option value="welcome_bonus">مكافأة</option>
                  <option value="subscription_fee">اشتراك</option>
                </select>
                <div className="relative w-full sm:w-64">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="بحث بالكابتن أو رقم الرحلة/العملية..."
                    className="w-full h-10 pr-9 pl-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs focus:outline-none focus:border-[#0B1220]"
                  />
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[700px] text-right text-xs">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-bold">رقم العملية / المرجع</th>
                    <th className="py-3 px-3 font-bold">التاريخ والوقت</th>
                    <th className="py-3 px-3 font-bold">الكابتن</th>
                    <th className="py-3 px-3 font-bold">نوع الحركة والبيان</th>
                    <th className="py-3 px-3 font-bold">المبلغ</th>
                    <th className="py-3 px-4 font-bold">الرصيد بعد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        لا توجد حركات مالية مطابقة.
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map((tx) => {
                      const typeBadge =
                        tx.type === 'wallet_topup'
                          ? { text: 'شحن رصيد', cls: 'bg-emerald-100 text-emerald-800' }
                          : tx.type === 'commission_deduction'
                          ? { text: 'خصم عمولة', cls: 'bg-rose-100 text-rose-700' }
                          : tx.type === 'welcome_bonus'
                          ? { text: 'مكافأة', cls: 'bg-[#B5F329]/30 text-[#0B1220]' }
                          : { text: 'اشتراك', cls: 'bg-indigo-100 text-indigo-800' };
                      return (
                        <tr key={tx.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-3 px-4">
                            <div className="font-bold font-mono-num text-[#0B1220]">#{tx.id}</div>
                            {tx.methodOrRef && (
                              <div className="text-[10px] font-mono-num text-slate-500 mt-0.5">
                                المرجع: {tx.methodOrRef}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono-num text-slate-500">{tx.dateTime}</td>
                          <td className="py-3 px-3 font-bold text-[#0B1220]">{tx.driverName}</td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-black ${typeBadge.cls}`}
                              >
                                {typeBadge.text}
                              </span>
                              <span className="font-semibold text-slate-800">{tx.label}</span>
                            </div>
                            {tx.note && <div className="text-[11px] text-slate-400 mt-0.5">{tx.note}</div>}
                          </td>
                          <td
                            className={`py-3 px-3 font-black font-mono-num ${
                              tx.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} ج.م
                          </td>
                          <td className="py-3 px-4 font-black font-mono-num text-[#0B1220]">
                            {tx.balanceAfter} ج.م
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4B: SUPPORT CHATS INBOX (محادثات الدعم مع الركاب والكباتن) */}
      {adminTab === 'support' && (
        <div className="space-y-5">
          {onSendAdminSupportReply ? (
            <AdminSupportInbox
              threads={supportThreads}
              messagesByThreadId={supportMessagesByThreadId}
              adminName={staffProfile?.name || 'إدارة TAWSELA'}
              onSendReply={onSendAdminSupportReply}
              onMarkThreadRead={handleMarkSupportThreadRead}
              onResolveThread={(threadId) => onResolveSupportThread?.(threadId)}
              onReopenThread={(threadId) => onReopenSupportThread?.(threadId)}
            />
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              صلاحية الرد على محادثات الدعم غير مفعلة لهذا الحساب.
            </div>
          )}
        </div>
      )}

      {/* TAB 5: SETTINGS (الإعدادات) */}
      {adminTab === 'settings' && canEditSettings && (
        <div className="space-y-5">
          {/* Admin Security Secret Session Status Bar */}
          <div className="w-full bg-[#0B1220] text-white rounded-2xl border border-white/10 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  hasSessionAdminSecret
                    ? 'bg-[#B5F329] text-[#0B1220]'
                    : 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                }`}
              >
                <Lock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-black flex items-center gap-2 flex-wrap">
                  <span>رمز أمان الإدارة السري</span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                      hasSessionAdminSecret
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                        : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                    }`}
                  >
                    {hasSessionAdminSecret ? 'مُفعّل لهذه الجلسة' : 'غير مُدخل بعد'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  يُحفظ في sessionStorage طوال جلستك لتوثيق التحديثات المحمية عبر دالة admin_update_platform_settings.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  pendingSettingsSaveRef.current = null;
                  setAdminSecretInput('');
                  setAdminSecretModalError(null);
                  setShowAdminSecretChars(false);
                  setShowAdminSecretModal(true);
                }}
                className="px-3 py-2 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black cursor-pointer"
              >
                {hasSessionAdminSecret ? 'تغيير الرمز' : 'إدخال الرمز للجلسة'}
              </button>
              {hasSessionAdminSecret && (
                <button
                  type="button"
                  onClick={() => {
                    clearStoredAdminSettingsSecret();
                    setHasSessionAdminSecret(false);
                  }}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
                >
                  مسح
                </button>
              )}
            </div>
          </div>

          {/* TOP CARD: Vehicle & Per-KM Pricing ("تسعير المركبات وسعر الكيلو") */}
          <section
            id="admin-vehicle-pricing-card"
            className="w-full min-w-0 bg-white rounded-2xl border-2 border-[#0B1220] p-4 sm:p-5 space-y-4 shadow-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[#0B1220] text-[#B5F329] flex items-center justify-center shrink-0">
                  <Coins className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-[#0B1220]">
                    تسعير المركبات وسعر الكيلو
                  </h2>
                  <p className="text-xs text-slate-500">
                    ضبط سعر البداية وسعر الكيلومتر لكل مركبة وتوصيل الطرود في كفر الشيخ
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-[#B5F329]/25 text-[#0B1220] text-[11px] font-black self-start sm:self-center shrink-0">
                مرتبط تلقائياً بجدول platform_settings
              </span>
            </div>

            <form onSubmit={handleSavePricingOnly} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(
                  [
                    {
                      key: 'toktok',
                      label: 'توك توك',
                      subtitle: 'المشاوير القصيرة والداخلية',
                      iconType: 'toktok' as const,
                    },
                    {
                      key: 'motorcycle',
                      label: 'موتوسيكل',
                      subtitle: 'الأسرع في الشوارع المزدحمة',
                      iconType: 'motorcycle' as const,
                    },
                    {
                      key: 'car',
                      label: 'سيارة',
                      subtitle: 'سيارة ملاكي مكيفة ومريحة',
                      iconType: 'car' as const,
                    },
                    {
                      key: 'delivery',
                      label: 'توصيل طرد',
                      subtitle: 'أوردرات الطرود والأمانات',
                      iconType: 'delivery' as const,
                    },
                  ] as const
                ).map((item) => {
                  const rule =
                    draftSettings.vehiclePricing?.[item.key] ??
                    DEFAULT_VEHICLE_PRICING[item.key];
                  return (
                    <div
                      key={item.key}
                      className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-3"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                          {item.iconType === 'delivery' ? (
                            <Package className="w-5 h-5 text-[#0B1220]" />
                          ) : (
                            <VehicleIcon type={item.iconType} className="w-7 h-7" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-black text-[#0B1220] truncate">
                            {item.label}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div>
                          <label
                            htmlFor={`pricing-${item.key}-base`}
                            className="block text-[11px] font-bold text-slate-700 mb-1"
                          >
                            سعر البداية (ج.م)
                          </label>
                          <input
                            id={`pricing-${item.key}-base`}
                            type="number"
                            min={0}
                            step={0.5}
                            value={rule.baseFare}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              const nextVal = Number.isFinite(raw) ? Math.max(0, raw) : 0;
                              setDraftSettings((prev) => {
                                const currentPricing = sanitizeVehiclePricingDraft(
                                  prev.vehiclePricing
                                );
                                return {
                                  ...prev,
                                  vehiclePricing: {
                                    ...currentPricing,
                                    [item.key]: {
                                      ...currentPricing[item.key],
                                      baseFare: nextVal,
                                    },
                                  },
                                };
                              });
                            }}
                            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white font-mono-num font-black text-sm text-[#0B1220] focus:outline-none focus:border-[#0B1220]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`pricing-${item.key}-perkm`}
                            className="block text-[11px] font-bold text-slate-700 mb-1"
                          >
                            سعر الكيلو (ج.م / كم)
                          </label>
                          <input
                            id={`pricing-${item.key}-perkm`}
                            type="number"
                            min={0}
                            step={0.1}
                            value={rule.perKm}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              const nextVal = Number.isFinite(raw) ? Math.max(0, raw) : 0;
                              setDraftSettings((prev) => {
                                const currentPricing = sanitizeVehiclePricingDraft(
                                  prev.vehiclePricing
                                );
                                return {
                                  ...prev,
                                  vehiclePricing: {
                                    ...currentPricing,
                                    [item.key]: {
                                      ...currentPricing[item.key],
                                      perKm: nextVal,
                                    },
                                  },
                                };
                              });
                            }}
                            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white font-mono-num font-black text-sm text-[#0B1220] focus:outline-none focus:border-[#0B1220]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <button
                  type="submit"
                  disabled={!canEditSettings || isSavingPricing}
                  className="sm:w-auto min-h-[44px] px-6 rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-sm font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isSavingPricing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{isSavingPricing ? 'جاري حفظ الأسعار...' : 'حفظ الأسعار'}</span>
                </button>

                {pricingSavedMsg && (
                  <div
                    className={`flex-1 p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                      pricingSavedMsg.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    {pricingSavedMsg.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                    )}
                    <span>{pricingSavedMsg.message}</span>
                  </div>
                )}
              </div>
            </form>
          </section>

          <div id="admin-settings-section" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className="lg:col-span-6 min-w-0 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Settings className="w-5 h-5 text-slate-700 shrink-0" />
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                إعدادات الإيرادات والعمولة وأرقام التحويل
              </h2>
            </div>

          <form onSubmit={handleSaveSettingsSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                نموذج احتساب ربح المنصة
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-[#F8FAFC] border border-slate-200 rounded-2xl">
                <button
                  type="button"
                  onClick={() =>
                    setDraftSettings((s) => ({
                      ...s,
                      revenueModel: 'percentage' as RevenueModel,
                    }))
                  }
                  className={`py-2 px-2 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                    draftSettings.revenueModel === 'percentage'
                      ? 'bg-[#0B1220] text-[#B5F329] shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1220]'
                  }`}
                >
                  نظام النسبة المئوية (%)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftSettings((s) => ({
                      ...s,
                      revenueModel: 'subscription' as RevenueModel,
                    }))
                  }
                  className={`py-2 px-2 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                    draftSettings.revenueModel === 'subscription'
                      ? 'bg-[#0B1220] text-[#B5F329] shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1220]'
                  }`}
                >
                  نظام الاشتراك الثابت
                </button>
              </div>
            </div>

            {draftSettings.revenueModel === 'percentage' ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="commission-rate-input"
                  className="block text-xs font-bold text-slate-700"
                >
                  نسبة العمولة لكل مشوار (%)
                </label>
                <div className="relative">
                  <input
                    id="commission-rate-input"
                    type="number"
                    min={0}
                    max={40}
                    step={0.5}
                    value={draftSettings.commissionRate}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setDraftSettings((s) => ({
                        ...s,
                        commissionRate: Number.isFinite(val)
                          ? Math.min(100, Math.max(0, val))
                          : 0,
                      }));
                    }}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 font-mono-num font-extrabold text-slate-900 focus:outline-none focus:border-emerald-500"
                  />
                  <Percent className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                <p className="text-[11px] text-slate-500">
                  تُخصم تلقائياً من محفظة الكابتن فور إنهاء كل مشوار.
                </p>
              </div>
            ) : (
              <div className="space-y-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    فترة الاشتراك الثابت
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftSettings((s) => ({
                          ...s,
                          subscriptionCadence: 'daily' as SubscriptionCadence,
                        }))
                      }
                      className={`h-9 rounded-lg text-xs font-bold border cursor-pointer ${
                        draftSettings.subscriptionCadence === 'daily'
                          ? 'bg-white border-slate-900 text-slate-900'
                          : 'border-slate-200 text-slate-500'
                      }`}
                    >
                      اشتراك يومي
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftSettings((s) => ({
                          ...s,
                          subscriptionCadence: 'monthly' as SubscriptionCadence,
                        }))
                      }
                      className={`h-9 rounded-lg text-xs font-bold border cursor-pointer ${
                        draftSettings.subscriptionCadence === 'monthly'
                          ? 'bg-white border-slate-900 text-slate-900'
                          : 'border-slate-200 text-slate-500'
                      }`}
                    >
                      اشتراك شهري
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    قيمة الاشتراك ({draftSettings.subscriptionCadence === 'daily' ? 'يومي' : 'شهري'} — ج.م)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10}
                    value={
                      draftSettings.subscriptionCadence === 'daily'
                        ? draftSettings.subscriptionDailyFee
                        : draftSettings.subscriptionMonthlyFee
                    }
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const val = Number.isFinite(raw) ? Math.max(0, raw) : 0;
                      setDraftSettings((s) =>
                        s.subscriptionCadence === 'daily'
                          ? { ...s, subscriptionDailyFee: val }
                          : { ...s, subscriptionMonthlyFee: val }
                      );
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white font-mono-num font-bold text-slate-900"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  في نظام الاشتراك الثابت لا يتم خصم عمولة (0%) على المشاوير الفردية.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="min-wallet-input"
                className="block text-xs font-bold text-slate-700"
              >
                الحد الأدنى المسموح لرصيد المحفظة (ج.م)
              </label>
              <input
                id="min-wallet-input"
                type="number"
                step={5}
                value={draftSettings.minWalletLimit}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  setDraftSettings((s) => ({
                    ...s,
                    minWalletLimit: Number.isFinite(raw) ? raw : 0,
                  }));
                }}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 font-mono-num font-extrabold text-slate-900 focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[11px] text-slate-500">
                يتم حظر الكابتن تلقائياً إذا قل رصيده عن هذا الحد.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="welcome-bonus-input"
                className="block text-xs font-bold text-slate-700"
              >
                الرصيد الترحيبي للكابتن الجديد (ج.م)
              </label>
              <input
                id="welcome-bonus-input"
                type="number"
                min={0}
                step={5}
                value={draftSettings.welcomeBonus}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  setDraftSettings((s) => ({
                    ...s,
                    welcomeBonus: Number.isFinite(raw) ? Math.max(0, raw) : 0,
                  }));
                }}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 font-mono-num font-extrabold text-slate-900 focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[11px] text-slate-500">
                يُمنح تلقائياً في محفظة كل كابتن جديد فور تسجيله ويُسجل في حركات المحفظة.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                نطاق ربط الكابتن بالأوردرات القريبة (كم)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[5, 10, 15].map((km) => {
                  const selected = (draftSettings.captainMatchRadiusKm ?? 10) === km;
                  return (
                    <button
                      key={km}
                      type="button"
                      onClick={() =>
                        setDraftSettings((s) => ({
                          ...s,
                          captainMatchRadiusKm: km,
                        }))
                      }
                      className={`h-11 rounded-xl border text-xs font-extrabold font-mono-num cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#0B1220] text-[#B5F329] border-[#0B1220]'
                          : 'bg-[#F8FAFC] text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {km} كم
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500">
                تصل الطلبات فقط للكباتن داخل نفس المركز الإداري أو ضمن هذا النطاق الجغرافي.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="text-xs font-extrabold text-slate-900">
                إعدادات نقاط الجزاء ومراجعة الكباتن
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    خصم الإلغاء بدون عذر
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={draftSettings.unjustifiedCancelPenaltyPoints ?? 10}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        unjustifiedCancelPenaltyPoints: Math.max(
                          1,
                          Number(e.target.value) || 10
                        ),
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-mono-num text-xs font-extrabold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    خصم الشكوى المعتمدة
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={draftSettings.complaintPenaltyPoints ?? 15}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        complaintPenaltyPoints: Math.max(1, Number(e.target.value) || 15),
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-mono-num text-xs font-extrabold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    حد الإيقاف التلقائي (نقاط)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={200}
                    step={5}
                    value={draftSettings.penaltySuspendThreshold ?? 50}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        penaltySuspendThreshold: Math.max(10, Number(e.target.value) || 50),
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-mono-num text-xs font-extrabold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    حد شكاوى المراجعة
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={draftSettings.complaintSuspendCountThreshold ?? 3}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        complaintSuspendCountThreshold: Math.max(
                          1,
                          Number(e.target.value) || 3
                        ),
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-mono-num text-xs font-extrabold text-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-slate-700" />
                <span>أرقام التحويل وشحن محافظ الكباتن</span>
              </div>
              <div className="space-y-2">
                <div>
                  <label
                    htmlFor="vodafone-cash-input"
                    className="block text-[11px] font-bold text-slate-600 mb-1"
                  >
                    رقم فودافون كاش للتحويل
                  </label>
                  <input
                    id="vodafone-cash-input"
                    type="tel"
                    dir="ltr"
                    value={draftSettings.vodafoneCashNumber ?? '01022628521'}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        vodafoneCashNumber: e.target.value,
                      }))
                    }
                    placeholder="01022628521"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white font-mono-num text-xs font-extrabold text-slate-900 text-right focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="instapay-number-input"
                    className="block text-[11px] font-bold text-slate-600 mb-1"
                  >
                    رقم / حساب إنستاباي (InstaPay)
                  </label>
                  <input
                    id="instapay-number-input"
                    type="text"
                    dir="ltr"
                    value={draftSettings.instapayNumber ?? '01022628521'}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        instapayNumber: e.target.value,
                      }))
                    }
                    placeholder="01022628521"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white font-mono-num text-xs font-extrabold text-slate-900 text-right focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={!canEditSettings || isSavingSettings}
              className={`w-full h-11 rounded-2xl text-sm font-black transition-colors ${
                canEditSettings && !isSavingSettings
                  ? 'bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] cursor-pointer'
                  : 'bg-slate-200 text-slate-500 cursor-not-allowed'
              }`}
            >
              {isSavingSettings
                ? 'جاري حفظ الإعدادات في Supabase...'
                : canEditSettings
                ? 'حفظ الإعدادات'
                : 'حفظ الإعدادات (يتطلب صلاحية إدارة شاملة)'}
            </button>

            {settingsErrorMsg && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div>فشل حفظ الإعدادات في Supabase:</div>
                  <div className="font-mono text-[11px] break-all text-rose-800">
                    {settingsErrorMsg}
                  </div>
                </div>
              </div>
            )}

            {settingsSavedMsg && (
              <div className="p-2.5 rounded-xl bg-[#B5F329]/15 border border-[#B5F329]/50 text-[#0B1220] text-xs font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>تم حفظ الإعدادات في Supabase وتطبيقها فوراً على كافة المشاوير والمحافظ.</span>
              </div>
            )}
          </form>

          {onChangeAdminPassword && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-slate-900" />
                <h3 className="text-sm font-black text-slate-900">تغيير كلمة المرور</h3>
              </div>
              <p className="text-[11px] text-slate-500">
                تحديث كلمة مرور حسابك الإداري ({staffProfile?.name || 'أحمد عبدالحميد'}) بأمان.
              </p>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPwdError(null);
                  setPwdSuccess(null);
                  if (newPwd.length < 6) {
                    setPwdError('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.');
                    return;
                  }
                  if (newPwd !== confirmNewPwd) {
                    setPwdError('تأكيد كلمة المرور الجديدة غير متطابق.');
                    return;
                  }
                  setPwdBusy(true);
                  const res = await onChangeAdminPassword({
                    currentPassword: curPwd,
                    newPassword: newPwd,
                  });
                  setPwdBusy(false);
                  if (!res.ok) {
                    setPwdError(res.error || 'تعذر تحديث كلمة المرور.');
                    return;
                  }
                  setCurPwd('');
                  setNewPwd('');
                  setConfirmNewPwd('');
                  setPwdSuccess('تم تغيير كلمة المرور بنجاح وحفظها في قاعدة البيانات.');
                }}
                className="space-y-2.5"
              >
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    كلمة المرور الحالية
                  </label>
                  <div className="relative">
                    <input
                      type={showChangePwd ? 'text' : 'password'}
                      required
                      value={curPwd}
                      onChange={(e) => {
                        setCurPwd(e.target.value);
                        setPwdError(null);
                      }}
                      placeholder="••••••••"
                      dir="ltr"
                      autoComplete="current-password"
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-right focus:bg-white focus:outline-none focus:border-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowChangePwd((v) => !v)}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                    >
                      {showChangePwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    كلمة المرور الجديدة (6 أحرف على الأقل)
                  </label>
                  <input
                    type={showChangePwd ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPwd}
                    onChange={(e) => {
                      setNewPwd(e.target.value);
                      setPwdError(null);
                    }}
                    placeholder="••••••••"
                    dir="ltr"
                    autoComplete="new-password"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-right focus:bg-white focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    تأكيد كلمة المرور الجديدة
                  </label>
                  <input
                    type={showChangePwd ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmNewPwd}
                    onChange={(e) => {
                      setConfirmNewPwd(e.target.value);
                      setPwdError(null);
                    }}
                    placeholder="••••••••"
                    dir="ltr"
                    autoComplete="new-password"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-right focus:bg-white focus:outline-none focus:border-slate-900"
                  />
                </div>

                {pwdError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700">
                    {pwdError}
                  </div>
                )}
                {pwdSuccess && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{pwdSuccess}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={pwdBusy}
                  className="w-full h-11 rounded-2xl bg-[#0B1220] hover:bg-[#131C31] text-[#B5F329] text-xs font-black cursor-pointer"
                >
                  {pwdBusy ? 'جاري التحديث...' : 'حفظ كلمة المرور الجديدة'}
                </button>
              </form>
            </div>
          )}
          </section>

            {/* Brand Logo + Google Sheets in second column of Settings */}
            <div className="lg:col-span-6 space-y-5 min-w-0">
        {/* Custom Brand Logo Card */}
        <div className="min-w-0 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <ImagePlus className="w-5 h-5 text-slate-800 shrink-0" />
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                تخصيص شعار التطبيق (TAWSELA)
              </h2>
            </div>
            {settings.brandLogoUrl && canEditSettings && (
              <button
                type="button"
                onClick={() => {
                  const executeResetLogo = async (secret: string) => {
                    const saveRes = await onSaveSettings(
                      { ...settings, brandLogoUrl: '' },
                      secret
                    );
                    if (saveRes && saveRes.ok === false) {
                      const errText = saveRes.error || 'خطأ غير معروف';
                      setLogoStatusMsg({
                        ok: false,
                        text: `فشل استعادة الشعار الافتراضي في Supabase: ${errText}`,
                      });
                      if (saveRes.invalidSecret || saveRes.missingSecret) {
                        promptForInvalidAdminSecret(errText, executeResetLogo);
                      }
                      return;
                    }
                    setLogoUrlInput('');
                    setLogoStatusMsg({
                      ok: true,
                      text: 'تمت استعادة الشعار الافتراضي لـ TAWSELA وحفظه في قاعدة البيانات.',
                    });
                  };
                  void runWithAdminSettingsSecret(executeResetLogo);
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-slate-950 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>الافتراضي</span>
              </button>
            )}
          </div>

          <div className="bg-[#0B1220] rounded-2xl p-4 flex items-center justify-between gap-3 border border-white/10 flex-wrap">
            <BrandLogo logoUrl={settings.brandLogoUrl} size="md" theme="dark" />
            <span className="text-[11px] text-slate-400">معاينة الترويسة الحالية</span>
          </div>

          <div className="space-y-3">
            <label className="flex items-center justify-center gap-2 min-h-[44px] h-auto py-2.5 px-3 sm:px-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-extrabold text-slate-800 text-center cursor-pointer transition-colors">
              <Upload className="w-4 h-4 shrink-0" />
              <span>
                {isUploadingLogo
                  ? 'جاري رفع الشعار إلى twsilh-assets...'
                  : 'رفع لوجو جديد من جهازك (يرفع إلى twsilh-assets)'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                disabled={!canEditSettings || isUploadingLogo}
                onChange={handleLogoFileUpload}
                className="sr-only"
              />
            </label>

            <form onSubmit={handleSaveLogoUrl} className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
              <input
                type="url"
                value={logoUrlInput}
                disabled={!canEditSettings}
                onChange={(e) => setLogoUrlInput(e.target.value)}
                placeholder="أو الصق رابط صورة خارجي (https://...)"
                dir="ltr"
                className="w-full sm:flex-1 min-w-0 h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-right focus:bg-white focus:outline-none focus:border-slate-950"
              />
              <button
                type="submit"
                disabled={!canEditSettings}
                className="w-full sm:w-auto h-10 px-4 rounded-xl bg-[#0B1220] hover:bg-[#131C31] text-[#B5F329] text-xs font-black whitespace-nowrap cursor-pointer shrink-0"
              >
                تطبيق الرابط
              </button>
            </form>

            {logoStatusMsg && (
              <p
                className={`text-xs font-bold rounded-xl px-3 py-2 break-words border ${
                  logoStatusMsg.ok
                    ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                    : 'text-rose-800 bg-rose-50 border-rose-200'
                }`}
              >
                {logoStatusMsg.text}
              </p>
            )}
          </div>
        </div>

        {/* Google Sheets Web App Integration Card */}
        <div className="min-w-0 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                المزامنة اللحظية مع Google Sheets (7 تبويبات عربية)
              </h2>
            </div>
            <span
              className={`text-[11px] font-extrabold px-2.5 py-1 rounded-lg border ${
                !effectiveGsheetUrl
                  ? 'bg-slate-100 text-slate-600 border-slate-200'
                  : gsheetSyncStatus.pendingCount > 0 || gsheetSyncStatus.state === 'queued'
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : gsheetSyncStatus.state === 'error'
                  ? 'bg-rose-50 text-rose-800 border-rose-300'
                  : 'bg-[#B5F329]/20 text-[#0B1220] border-[#B5F329]/60'
              }`}
            >
              {!effectiveGsheetUrl
                ? 'وضع محلي احتياطي'
                : gsheetSyncStatus.pendingCount > 0
                ? `في انتظار المزامنة (${gsheetSyncStatus.pendingCount})`
                : gsheetSyncStatus.state === 'syncing'
                ? 'جاري المزامنة...'
                : 'متصل لحظياً'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div>
              <span className="text-slate-500 block">حالة الطابور المحلي</span>
              <span className="font-extrabold text-slate-900 font-mono-num">
                {gsheetSyncStatus.pendingCount} سجل معلق
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">آخر مزامنة ناجحة</span>
              <span className="font-extrabold text-slate-900 font-mono-num">
                {gsheetSyncStatus.lastSyncAt
                  ? new Date(gsheetSyncStatus.lastSyncAt).toLocaleTimeString('ar-EG', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })
                  : 'لم تتم بعد'}
              </span>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <span className="text-slate-500 block">آخر تبويب محدّث</span>
              <span className="font-extrabold text-slate-900 truncate block">
                {gsheetSyncStatus.lastSheetName || '—'}
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            يتم إرسال كل حركات المستخدمين والكباتن، الطلبات والرحلات، عروض الأسعار، نقاط الجزاء،
            محادثات الطلبات، تذاكر الدعم، والسجل المالي لحظياً إلى Google Sheets مع حفظ تلقائي في
            طابور إعادة المحاولة عند انقطاع الشبكة.
          </p>

          <form onSubmit={handleSaveAndTestGsheets} className="space-y-3">
            <input
              type="url"
              value={gsheetInput}
              disabled={!canEditSettings}
              onChange={(e) => setGsheetInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec (أو عبر VITE_GOOGLE_SHEETS_WEBHOOK_URL)"
              dir="ltr"
              className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono-num text-right focus:bg-white focus:outline-none focus:border-slate-950"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={!canEditSettings || testingGsheet}
                className="h-10 px-4 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black cursor-pointer"
              >
                {testingGsheet ? 'جاري المزامنة...' : 'حفظ وربط'}
              </button>
              <button
                type="button"
                onClick={handleQuickTestGsheetsNow}
                disabled={testingGsheet}
                className="h-10 px-4 rounded-xl bg-[#0B1220] hover:bg-[#131C31] text-[#B5F329] text-xs font-black cursor-pointer inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${testingGsheet ? 'animate-spin' : ''}`} />
                <span>اختبار الربط والمزامنة الآن</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAppsScript((v) => !v)}
                className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer"
              >
                {showAppsScript ? 'إخفاء Code.gs والدليل' : 'عرض كود Code.gs وخطوات الربط'}
              </button>
            </div>
          </form>

          {gsheetStatusMsg && (
            <p className="text-xs font-bold text-slate-800 bg-slate-100 border border-slate-200 rounded-xl px-3 py-2">
              {gsheetStatusMsg}
            </p>
          )}

          <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600 pt-1">
            {Object.values(GSHEET_TABS).map((tabName) => (
              <span
                key={tabName}
                className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-bold text-slate-700"
              >
                {tabName}
              </span>
            ))}
          </div>

          {showAppsScript && (
            <div className="space-y-3 bg-[#0B1220] text-slate-100 rounded-xl p-3.5 sm:p-4 border border-white/10 min-w-0">
              <div className="space-y-1.5 text-[11px] text-slate-300 border-b border-white/10 pb-3">
                <p className="font-black text-[#B5F329]">خطوات الربط السريع في 4 خطوات:</p>
                <p>1. افتح ملف Google Sheet جديد ثم من القائمة العلوية اختر: الإضافات (Extensions) ← Apps Script.</p>
                <p>2. امسح الكود الموجود والصق كود Code.gs بالأسفل ثم اضغط حفظ (Ctrl+S).</p>
                <p>3. اضغط نشر (Deploy) ← نشر جديد (New deployment) ← اختر نوع Web app ← Execute as: Me ← Who has access: Anyone.</p>
                <p>4. انسخ رابط Web App (/exec) والصقه في الحقل بالأعلى أو في متغير البيئة VITE_GOOGLE_SHEETS_WEBHOOK_URL.</p>
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-[#B5F329]">
                  كود Google Apps Script الكامل (Code.gs) — ينشئ الـ 7 تبويبات تلقائياً
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE_GS);
                      setCopiedAppsScript(true);
                      setTimeout(() => setCopiedAppsScript(false), 2500);
                    } catch {
                      // ignore
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#131C31] hover:bg-white/15 text-xs font-bold cursor-pointer shrink-0"
                >
                  {copiedAppsScript ? <Check className="w-3.5 h-3.5 text-[#B5F329]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedAppsScript ? 'تم النسخ' : 'نسخ Code.gs'}</span>
                </button>
              </div>
              <pre
                dir="ltr"
                className="w-full max-w-full text-[10px] leading-relaxed overflow-x-auto max-h-80 text-slate-300 font-mono-num"
              >
                {GOOGLE_APPS_SCRIPT_CODE_GS}
              </pre>
            </div>
          )}
        </div>
          </div>
        </div>

          {/* Architecture Schema & Guard Self-Test Console */}
          <section className="w-full min-w-0 bg-[#0B1220] text-white rounded-2xl border border-white/10 overflow-hidden">
            <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#B5F329] text-[#0B1220] flex items-center justify-center shrink-0">
                  <Database className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-white">
                    مختبر الحماية، الجداول، واختبارات المحرك
                  </h2>
                  <p className="text-xs text-slate-400">
                    أدوات المطورين وفحص البنية البرمجية
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={runningTests}
                  onClick={async () => {
                    setShowEngineLab(true);
                    setRunningTests(true);
                    const res = await runNotificationAndGateSuite();
                    setSelfTestResults(res);
                    setRunningTests(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black cursor-pointer"
                >
                  <FlaskConical className="w-4 h-4" />
                  <span>{runningTests ? 'جاري الفحص...' : 'تشغيل اختبارات المحرك'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEngineLab((v) => !v)}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  {showEngineLab ? 'إخفاء التفاصيل' : 'عرض التفاصيل'}
                </button>
              </div>
            </div>

            {showEngineLab && (
              <div className="border-t border-white/10 p-4 sm:p-5 space-y-5 min-w-0">
                {selfTestResults && (
                  <div className="space-y-2 min-w-0">
                    <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
                      <span className="font-black text-[#B5F329]">نتائج الاختبارات:</span>
                      <span className="font-mono-num text-slate-300">
                        {selfTestResults.filter((r) => r.passed).length} / {selfTestResults.length} PASSED
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {selfTestResults.map((r) => (
                        <div
                          key={r.id}
                          className={`p-2.5 rounded-xl border text-xs flex items-start justify-between gap-2 min-w-0 ${
                            r.passed
                              ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-200'
                              : 'border-rose-500/50 bg-rose-950/30 text-rose-200'
                          }`}
                        >
                          <span dir="ltr" className="text-[11px] leading-snug break-words min-w-0">
                            {r.name}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-mono-num text-[10px] font-black shrink-0 ${
                              r.passed ? 'bg-[#B5F329] text-[#0B1220]' : 'bg-rose-600 text-white'
                            }`}
                          >
                            {r.passed ? 'PASS' : 'FAIL'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-2 min-w-0">
                    <h3 className="text-xs font-black text-[#B5F329]">
                      طوابير المعالجة (Redis / BullMQ)
                    </h3>
                    <div className="space-y-2">
                      {QUEUE_TOPOLOGY_SPEC.map((q) => (
                        <div
                          key={q.name}
                          className="p-3 rounded-xl bg-[#131C31] border border-white/10 space-y-1 text-xs min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span dir="ltr" className="font-mono-num font-black text-white break-all">
                              {q.name}
                            </span>
                            <span className="font-mono-num text-[11px] text-[#B5F329]">
                              concurrency: {q.concurrency}
                            </span>
                          </div>
                          <div dir="ltr" className="text-[11px] text-amber-300 font-mono-num break-words">
                            {q.windowOrSla}
                          </div>
                          <div className="text-[11px] text-slate-400">{q.purpose}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-xs font-black text-[#B5F329]">PostgreSQL Schema DDL</h3>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(SQL_SCHEMA_DDL);
                            setCopiedSchemaDdl(true);
                            setTimeout(() => setCopiedSchemaDdl(false), 2500);
                          } catch {
                            // ignore
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold cursor-pointer shrink-0"
                      >
                        {copiedSchemaDdl ? (
                          <Check className="w-3.5 h-3.5 text-[#B5F329]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedSchemaDdl ? 'تم النسخ' : 'نسخ SQL'}</span>
                      </button>
                    </div>
                    <pre
                      dir="ltr"
                      className="w-full max-w-full p-3 rounded-xl bg-[#070B14] border border-white/10 text-[10px] leading-relaxed text-slate-300 font-mono-num max-h-72 overflow-auto"
                    >
                      {SQL_SCHEMA_DDL}
                    </pre>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-white/10 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-xs font-black text-[#B5F329]">
                      Supabase Production Row-Level Security (RLS)
                    </h3>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(SUPABASE_PRODUCTION_RLS_SQL);
                          setCopiedRlsSql(true);
                          setTimeout(() => setCopiedRlsSql(false), 2500);
                        } catch {
                          // ignore
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black cursor-pointer"
                    >
                      {copiedRlsSql ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedRlsSql ? 'تم نسخ سياسات RLS' : 'نسخ Supabase RLS SQL'}</span>
                    </button>
                  </div>
                  <pre
                    dir="ltr"
                    className="p-3 rounded-xl bg-[#070B14] border border-white/10 text-[10px] leading-relaxed text-emerald-200 font-mono-num max-h-64 overflow-auto"
                  >
                    {SUPABASE_PRODUCTION_RLS_SQL}
                  </pre>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Top-up Modal */}
      {topUpDriver && (
        <div className="fixed inset-0 z-50 bg-[#0B1220]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-5 space-y-4 border border-slate-200 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#0B1220] text-[#B5F329] flex items-center justify-center">
                  <ArrowDownUp className="w-4 h-4" />
                </div>
                <h3 className="text-base font-black text-[#0B1220]">
                  شحن رصيد / تسوية محفظة
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTopUpDriver(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#F8FAFC] rounded-2xl p-3 flex items-center justify-between text-xs border border-slate-200">
              <div>
                <div className="font-black text-[#0B1220]">كابتن {topUpDriver.name}</div>
                <div className="text-slate-500 font-mono-num">{topUpDriver.phone}</div>
              </div>
              <div className="text-left">
                <div className="text-slate-500">الرصيد الحالي</div>
                <div
                  className={`font-black font-mono-num text-sm ${
                    isDriverWalletBlocked(topUpDriver.walletBalance, settings.minWalletLimit)
                      ? 'text-rose-600'
                      : 'text-emerald-700'
                  }`}
                >
                  {topUpDriver.walletBalance} ج.م
                </div>
              </div>
            </div>

            <form onSubmit={handleConfirmTopUp} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#0B1220]">
                  مبلغ الشحن (ج.م)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[50, 100, 200, 500].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        setTopUpAmount(amt);
                        setTopUpError(null);
                      }}
                      className={`h-9 rounded-xl border text-xs font-black font-mono-num cursor-pointer transition-colors ${
                        topUpAmount === amt
                          ? 'bg-[#0B1220] text-[#B5F329] border-[#0B1220]'
                          : 'bg-[#F8FAFC] border-slate-200 text-[#0B1220] hover:bg-slate-100'
                      }`}
                    >
                      +{amt}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={topUpAmount}
                  onChange={(e) => {
                    const raw = Number(e.target.value);
                    const safeVal = Number.isFinite(raw) ? raw : 0;
                    setTopUpAmount(safeVal);
                    if (safeVal > 0) setTopUpError(null);
                  }}
                  className="w-full h-11 px-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] font-mono-num font-black text-[#0B1220] focus:outline-none focus:border-[#0B1220]"
                />
                {topUpError && (
                  <p className="text-[11px] font-bold text-rose-600">{topUpError}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#0B1220]">طريقة الدفع</label>
                <select
                  value={topUpMethod}
                  onChange={(e) => setTopUpMethod(e.target.value as TopUpMethod)}
                  className="w-full h-11 px-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs font-bold text-[#0B1220]"
                >
                  <option value="إنستاباي">إنستاباي (InstaPay)</option>
                  <option value="فودافون كاش">فودافون كاش</option>
                  <option value="نقدي بالمقر">نقدي بالمقر</option>
                  <option value="تسوية إدارية">تسوية إدارية</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#0B1220]">
                  ملاحظة أو رقم مرجعي (اختياري)
                </label>
                <input
                  type="text"
                  value={topUpNote}
                  onChange={(e) => setTopUpNote(e.target.value)}
                  placeholder="مثال: تحويل إنستاباي رقم 4581..."
                  className="w-full h-10 px-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs focus:outline-none focus:border-[#0B1220]"
                />
              </div>

              <div className="flex items-center justify-between text-xs bg-[#B5F329]/15 border border-[#B5F329]/60 text-[#0B1220] rounded-2xl px-3.5 py-2.5">
                <span className="flex items-center gap-1.5 font-bold">
                  <ShieldCheck className="w-4 h-4 text-[#0B1220]" />
                  الرصيد الجديد المتوقع:
                </span>
                <span className="font-black font-mono-num text-sm">
                  {Math.round(
                    (Number(topUpDriver.walletBalance) +
                      (Number.isFinite(Number(topUpAmount)) && Number(topUpAmount) > 0
                        ? Number(topUpAmount)
                        : 0)) *
                      100
                  ) / 100}{' '}
                  ج.م
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="submit"
                  className="h-11 rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-sm font-black cursor-pointer"
                >
                  تأكيد الشحن
                </button>
                <button
                  type="button"
                  onClick={() => setTopUpDriver(null)}
                  className="h-11 rounded-2xl border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Driver Registration Modal */}
      {showAddDriver && (
        <div className="fixed inset-0 z-50 bg-[#0B1220]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-5 space-y-4 border border-slate-200 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#0B1220] text-[#B5F329] flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <h3 className="text-base font-black text-[#0B1220]">
                  تسجيل كابتن جديد في كفر الشيخ
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddDriver(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRegisterSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#0B1220] mb-1.5">
                  فئة المركبة
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {VEHICLE_OPTIONS.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setRegVehicleType(v.id)}
                      className={`p-2.5 rounded-2xl border text-center flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                        regVehicleType === v.id
                          ? 'bg-[#0B1220] text-[#B5F329] border-[#0B1220]'
                          : 'bg-[#F8FAFC] text-[#0B1220] border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <VehicleIcon type={v.id} className="w-5 h-5" />
                      <span className="text-xs font-black">{v.shortName}</span>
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
                    placeholder="مثال: علي حسين"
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
                  المدينة / المركز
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
                    الموديل
                  </label>
                  <input
                    type="text"
                    required
                    value={regModel}
                    onChange={(e) => setRegModel(e.target.value)}
                    placeholder="بجاج RE / هوجان / نيسان"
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

              {settings.welcomeBonus > 0 && (
                <div className="p-2.5 rounded-xl bg-[#0B1220] text-[#B5F329] text-xs font-bold text-center">
                  سيتم إضافة {settings.welcomeBonus} ج.م رصيد ترحيبي مجاني فور التسجيل
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="submit"
                  className="h-11 rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-sm font-black cursor-pointer"
                >
                  تسجيل وتفعيل
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddDriver(false)}
                  className="h-11 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-sm font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Driver Document Verification Modal */}
      {reviewDriver && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-4 sm:p-5 space-y-4 border border-slate-200 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-5 h-5 text-slate-900 shrink-0" />
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                  مراجعة مستند الكابتن — {reviewDriver.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewDriver(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-xl p-3 text-xs space-y-1 border border-slate-200">
              <div className="font-bold text-slate-900">
                المركبة:{' '}
                {[
                  getVehicleOption(reviewDriver.vehicleType).name,
                  reviewDriver.carModel,
                  reviewDriver.plateNumber ? `(${reviewDriver.plateNumber})` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
              <div className="text-slate-600">
                المركز: {reviewDriver.centerName} · موبايل:{' '}
                <span className="font-mono-num">{reviewDriver.phone}</span>
              </div>
            </div>

            {(() => {
              const avatarSrc = sanitizeAvatarUrl(reviewDriver.avatarUrl);
              const idFrontSrc = sanitizeAvatarUrl(reviewDriver.idFrontUrl);
              const idBackSrc = sanitizeAvatarUrl(reviewDriver.idBackUrl);
              const docImageSrc = sanitizeAvatarUrl(
                reviewDriver.licenseDocUrl || reviewDriver.licenseImageDataUrl
              );
              const hasAnyImage = Boolean(avatarSrc || idFrontSrc || idBackSrc || docImageSrc);
              if (!hasAnyImage) {
                return (
                  <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
                    لا توجد صور مرفقة لهذا الكابتن حتى الآن.
                  </div>
                );
              }
              return (
                <div className="space-y-3">
                  {avatarSrc && (
                    <div className="space-y-1">
                      <div className="text-xs font-extrabold text-slate-800">
                        الصورة الشخصية للكابتن
                      </div>
                      <img
                        src={avatarSrc}
                        alt={`الصورة الشخصية — ${reviewDriver.name}`}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-56 object-contain rounded-xl border border-slate-200 bg-slate-950"
                      />
                    </div>
                  )}

                  {(idFrontSrc || idBackSrc) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {idFrontSrc && (
                        <div className="space-y-1">
                          <div className="text-xs font-extrabold text-slate-800">
                            وجه البطاقة الشخصية
                          </div>
                          <img
                            src={idFrontSrc}
                            alt={`وجه البطاقة — ${reviewDriver.name}`}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-52 object-contain rounded-xl border border-slate-200 bg-slate-950"
                          />
                        </div>
                      )}
                      {idBackSrc && (
                        <div className="space-y-1">
                          <div className="text-xs font-extrabold text-slate-800">
                            ظهر البطاقة الشخصية
                          </div>
                          <img
                            src={idBackSrc}
                            alt={`ظهر البطاقة — ${reviewDriver.name}`}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-52 object-contain rounded-xl border border-slate-200 bg-slate-950"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {docImageSrc && (
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-slate-700">
                        رخصة القيادة / مستند إضافي:{' '}
                        {reviewDriver.licenseFileName || 'صورة الرخصة'}
                      </div>
                      <img
                        src={docImageSrc}
                        alt={`مستند كابتن ${reviewDriver.name}`}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-56 object-contain rounded-xl border border-slate-200 bg-slate-950"
                      />
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onReviewDriverDoc(reviewDriver.id, 'verified');
                  setReviewDriver(null);
                }}
                className="h-11 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black cursor-pointer"
              >
                توثيق المستند
              </button>
              <button
                type="button"
                onClick={() => {
                  onReviewDriverDoc(reviewDriver.id, 'rejected');
                  setReviewDriver(null);
                }}
                className="h-11 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                رفض المستند
              </button>
              <button
                type="button"
                onClick={() => setReviewDriver(null)}
                className="h-11 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Registration Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-5 space-y-4 border border-slate-200 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-950">
                رفض طلب التسجيل — {rejectTarget.full_name}
              </h3>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                سبب الرفض (سيُرسل للمتقدم في إشعار user.registration.rejected)
              </label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold focus:bg-white focus:outline-none focus:border-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onRejectRegistration(rejectTarget.approval_request_id, rejectReason);
                  setRejectTarget(null);
                }}
                className="h-11 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                تأكيد الرفض وإرسال الإشعار
              </button>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="h-11 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview Pending Registration Document Modal */}
      {previewRegDoc && previewRegDoc.submitted_documents_or_details.licenseImageDataUrl && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-4 sm:p-5 space-y-4 border border-slate-200 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CaptainAvatar
                  avatarUrl={
                    previewRegDoc.avatar_url ||
                    previewRegDoc.submitted_documents_or_details.avatarUrl
                  }
                  name={previewRegDoc.full_name}
                  size="sm"
                />
                <h3 className="text-sm sm:text-base font-black text-slate-950 truncate">
                  مستند تسجيل كابتن — {previewRegDoc.full_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewRegDoc(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewRegDoc.submitted_documents_or_details.licenseImageDataUrl}
              alt={`مستند ${previewRegDoc.full_name}`}
              className="w-full max-h-80 object-contain rounded-xl bg-slate-950 border border-slate-200"
            />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  onApproveRegistration(previewRegDoc.approval_request_id);
                  setPreviewRegDoc(null);
                }}
                className="px-4 h-10 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black cursor-pointer"
              >
                اعتماد وتفعيل الحساب
              </button>
              <button
                type="button"
                onClick={() => setPreviewRegDoc(null)}
                className="px-4 h-10 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tap-to-Enlarge Captain Profile Photo Zoom Modal */}
      {zoomAvatarTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setZoomAvatarTarget(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-4 sm:p-5 space-y-4 border border-slate-200 shadow-2xl max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <div className="text-[11px] font-black text-[#4D7805]">
                  {zoomAvatarTarget.label || 'مراجعة الصورة الشخصية للكابتن'}
                </div>
                <h3 className="text-base font-black text-[#0B1220] truncate">
                  {zoomAvatarTarget.name}
                </h3>
                {zoomAvatarTarget.subtitle && (
                  <p className="text-xs text-slate-600 mt-0.5">{zoomAvatarTarget.subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setZoomAvatarTarget(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer shrink-0"
                aria-label="إغلاق المعاينة"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#0B1220] p-2 border-2 border-[#B5F329] overflow-hidden flex items-center justify-center">
              <img
                src={zoomAvatarTarget.avatarUrl}
                alt={`معاينة مستند ${zoomAvatarTarget.name}`}
                className="w-full max-h-96 object-contain rounded-xl"
              />
            </div>

            {zoomAvatarTarget.approvalRequest &&
            zoomAvatarTarget.approvalRequest.status === 'pending_approval' ? (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const id = zoomAvatarTarget.approvalRequest!.approval_request_id;
                    setZoomAvatarTarget(null);
                    onApproveRegistration(id);
                  }}
                  className="h-11 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>موافقة وتفعيل</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const req = zoomAvatarTarget.approvalRequest!;
                    setZoomAvatarTarget(null);
                    setRejectTarget(req);
                    setRejectReason('الصورة الشخصية غير واضحة أو لا تطابق شروط TAWSELA');
                  }}
                  className="h-11 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  <span>رفض الطلب</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setZoomAvatarTarget(null)}
                className="w-full h-11 rounded-xl bg-[#0B1220] text-white text-xs font-bold cursor-pointer"
              >
                إغلاق
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bottom Spacer — Diagnostics & Schema Console Moved Inside Settings Tab */}

      {/* Manual Captain Penalty Modal */}
      {manualPenaltyDriver && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-5 space-y-4 border border-slate-200 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-600" />
                <h3 className="text-base font-extrabold text-slate-900">
                  خصم نقاط جزاء — {manualPenaltyDriver.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setManualPenaltyDriver(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-xl p-3 flex items-center justify-between text-xs border border-slate-200">
              <span>نقاط الجزاء الحالية:</span>
              <strong className="font-mono-num text-rose-600">
                {manualPenaltyDriver.penaltyPoints ?? 0} نقطة (الالتزام{' '}
                {manualPenaltyDriver.reliabilityScore ?? 100}%)
              </strong>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">عدد النقاط المخصومة</label>
                <div className="grid grid-cols-4 gap-2 mb-2">
                  {[5, 10, 15, 25].map((pts) => (
                    <button
                      key={pts}
                      type="button"
                      onClick={() => {
                        setManualPenaltyPoints(pts);
                        setManualPenaltyError(null);
                      }}
                      className={`h-9 rounded-lg border font-extrabold font-mono-num cursor-pointer ${
                        manualPenaltyPoints === pts
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      -{pts}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={manualPenaltyPoints}
                  onChange={(e) => {
                    setManualPenaltyPoints(Math.max(1, Number(e.target.value) || 0));
                    setManualPenaltyError(null);
                  }}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 font-mono-num font-extrabold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">سبب الخصم الإداري</label>
                <textarea
                  rows={2}
                  value={manualPenaltyNotes}
                  onChange={(e) => {
                    setManualPenaltyNotes(e.target.value);
                    setManualPenaltyError(null);
                  }}
                  placeholder="مثال: تكرار إلغاء الطلبات أو مخالفة تسعيرة..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-slate-900"
                />
              </div>

              {manualPenaltyError && (
                <p className="text-xs font-bold text-rose-600">{manualPenaltyError}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (!Number.isFinite(manualPenaltyPoints) || manualPenaltyPoints < 1) {
                    setManualPenaltyError('يرجى إدخال عدد نقاط صحيح (1 فأكثر).');
                    return;
                  }
                  if (manualPenaltyNotes.trim().length < 3) {
                    setManualPenaltyError('يرجى توضيح سبب الخصم (3 أحرف على الأقل).');
                    return;
                  }
                  onAdminManualPenalty?.(
                    manualPenaltyDriver.id,
                    Math.round(manualPenaltyPoints),
                    manualPenaltyNotes.trim()
                  );
                  setManualPenaltyDriver(null);
                }}
                className="h-11 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                تأكيد خصم النقاط
              </button>
              <button
                type="button"
                onClick={() => setManualPenaltyDriver(null)}
                className="h-11 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Admin Modal: Add New Staff / Admin Account */}
      {showAddStaffModal && canManageStaff && onCreateAdminStaff && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-5 space-y-4 border border-slate-200 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-slate-900" />
                <h3 className="text-base font-black text-slate-900">إضافة موظف / مدير جديد</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddStaffModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (staffPassword !== staffConfirmPassword) {
                  setStaffError('كلمتا المرور غير متطابقتين.');
                  return;
                }
                setStaffError(null);
                setStaffBusy(true);
                const res = await onCreateAdminStaff({
                  fullName: staffFullName,
                  phone: staffPhone,
                  password: staffPassword,
                  role: staffRoleChoice,
                  permission: staffRoleChoice === 'admin' ? 'full_admin' : staffPermission,
                });
                setStaffBusy(false);
                if (!res.ok) {
                  setStaffError(res.error || 'تعذر إضافة الموظف.');
                  return;
                }
                setShowAddStaffModal(false);
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-bold text-slate-700 mb-1">اسم الموظف الكامل</label>
                <input
                  type="text"
                  required
                  value={staffFullName}
                  onChange={(e) => setStaffFullName(e.target.value)}
                  placeholder="مثال: كريم مصطفى"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 font-semibold focus:bg-white focus:outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">رقم الموبايل</label>
                <input
                  type="tel"
                  required
                  value={staffPhone}
                  onChange={(e) => setStaffPhone(e.target.value)}
                  placeholder="01012345678"
                  dir="ltr"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 font-mono-num font-bold text-right focus:bg-white focus:outline-none focus:border-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    كلمة المرور (6 أحرف فأكثر)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="••••••"
                    dir="ltr"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-right focus:bg-white focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">تأكيد كلمة المرور</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={staffConfirmPassword}
                    onChange={(e) => setStaffConfirmPassword(e.target.value)}
                    placeholder="••••••"
                    dir="ltr"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-right focus:bg-white focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">الدور الوظيفي</label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setStaffRoleChoice('operator');
                      if (staffPermission === 'full_admin') {
                        setStaffPermission('review_drivers');
                      }
                    }}
                    className={`py-2 px-2 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                      staffRoleChoice === 'operator'
                        ? 'bg-slate-950 text-[#B5F329]'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    موظف تشغيل (Operator)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStaffRoleChoice('admin');
                      setStaffPermission('full_admin');
                    }}
                    className={`py-2 px-2 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                      staffRoleChoice === 'admin'
                        ? 'bg-slate-950 text-[#B5F329]'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    مدير نظام (Admin)
                  </button>
                </div>
              </div>

              {staffRoleChoice === 'operator' ? (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">صلاحية التشغيل</label>
                  <select
                    value={staffPermission === 'full_admin' ? 'review_drivers' : staffPermission}
                    onChange={(e) => setStaffPermission(e.target.value as StaffPermission)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900"
                  >
                    <option value="review_drivers">{PERMISSION_LABELS.review_drivers}</option>
                    <option value="orders_and_wallets">{PERMISSION_LABELS.orders_and_wallets}</option>
                  </select>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-slate-900 text-[#B5F329] text-[11px] font-bold">
                  يمنح دور المدير (Admin) صلاحية شاملة بما فيها تعديل العمولات، أرقام التحويل، وإدارة فريق العمل.
                </div>
              )}

              {staffError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                  {staffError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="submit"
                  disabled={staffBusy}
                  className="h-11 rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] font-black cursor-pointer"
                >
                  {staffBusy
                    ? 'جاري الإنشاء...'
                    : staffRoleChoice === 'admin'
                    ? 'إنشاء وتفعيل المدير'
                    : 'إنشاء وتفعيل الموظف'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddStaffModal(false)}
                  className="h-11 rounded-2xl border border-slate-200 bg-slate-50 text-slate-700 font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full Admin Modal: Promote Existing Registered User */}
      {promoteTarget && canManageStaff && onPromoteUserToAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-5 space-y-4 border border-slate-200 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-black text-slate-900">
                  ترقية إلى مشرف (Admin)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPromoteTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="font-black text-slate-900">{promoteTarget.fullName}</div>
              <div dir="ltr" className="font-mono-num text-slate-600 text-right">
                {promoteTarget.phone}
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="block font-bold text-slate-700">اختر مستوى الصلاحية</label>
              <select
                value={promotePermission}
                onChange={(e) => setPromotePermission(e.target.value as StaffPermission)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900"
              >
                <option value="review_drivers">{PERMISSION_LABELS.review_drivers}</option>
                <option value="orders_and_wallets">{PERMISSION_LABELS.orders_and_wallets}</option>
                <option value="full_admin">{PERMISSION_LABELS.full_admin}</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={promoteBusy}
                onClick={async () => {
                  setPromoteBusy(true);
                  await onPromoteUserToAdmin(promoteTarget.id, promotePermission);
                  setPromoteBusy(false);
                  setPromoteTarget(null);
                }}
                className="h-11 rounded-2xl bg-[#0B1220] hover:bg-[#131C31] text-[#B5F329] text-xs font-black cursor-pointer"
              >
                {promoteBusy ? 'جاري الترقية...' : 'تأكيد الترقية الآن'}
              </button>
              <button
                type="button"
                onClick={() => setPromoteTarget(null)}
                className="h-11 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin RTL Slide-Over Sidebar Drawer */}
      {showAdminMenu && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex"
          onClick={() => setShowAdminMenu(false)}
        >
          <div
            className="w-80 max-w-[88vw] bg-white h-full shadow-2xl flex flex-col justify-between border-l border-slate-200 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="bg-[#0B1220] text-white p-5 space-y-3 border-b border-white/10">
                <div className="flex items-center justify-between">
                  <BrandLogo logoUrl={settings.brandLogoUrl} size="sm" theme="dark" />
                  <button
                    type="button"
                    onClick={() => setShowAdminMenu(false)}
                    aria-label="إغلاق القائمة"
                    className="p-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-black text-white">
                    {staffProfile?.name || 'إدارة TAWSELA'}
                  </div>
                  <div dir="ltr" className="text-[11px] font-mono-num text-slate-400 text-right">
                    {staffProfile?.codeOrEmail || '—'}
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#B5F329] text-[#0B1220] text-[10px] font-black">
                    {isFullAdmin
                      ? 'مدير نظام (Admin)'
                      : `موظف تشغيل (Operator)`}
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-2">
                {visibleAdminTabs.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setAdminTab(id);
                      setShowAdminMenu(false);
                    }}
                    className={`w-full px-3.5 py-3 rounded-2xl border flex items-center justify-between text-xs font-bold cursor-pointer transition-colors ${
                      adminTab === id
                        ? 'bg-[#0B1220] text-[#B5F329] border-[#0B1220]'
                        : 'bg-[#F8FAFC] hover:bg-slate-100 border-slate-200 text-[#0B1220]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="w-4 h-4" />
                      <span>{label}</span>
                    </span>
                  </button>
                ))}

                {isFullAdmin && onChangePreviewMode && (
                  <div className="pt-2 mt-2 border-t border-slate-200 space-y-1.5">
                    <div className="px-1 text-[11px] font-black text-slate-500 flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-[#0B1220]" />
                      <span>معاينة الواجهات للمدير العام</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAdminMenu(false);
                        onChangePreviewMode('passenger');
                      }}
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-[#0B1220] hover:bg-slate-800 text-[#B5F329] flex items-center justify-between text-xs font-black cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <User className="w-4 h-4" />
                        <span>معاينة واجهة الراكب</span>
                      </span>
                      <Eye className="w-3.5 h-3.5 opacity-80" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAdminMenu(false);
                        onChangePreviewMode('driver');
                      }}
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-[#0B1220] hover:bg-slate-800 text-[#B5F329] flex items-center justify-between text-xs font-black cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Car className="w-4 h-4" />
                        <span>معاينة واجهة الكابتن</span>
                      </span>
                      <Eye className="w-3.5 h-3.5 opacity-80" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {onSignOut && (
              <div className="p-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdminMenu(false);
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
          <div className="flex-1" />
        </div>
      )}

      {/* Admin Live Trip Map Tracking Modal */}
      {trackedRideId && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1220]/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          dir="rtl"
        >
          <div className="w-full max-w-4xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="px-4 py-3 bg-[#0B1220] text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-[#B5F329] text-[#0B1220] flex items-center justify-center shrink-0">
                  <Navigation className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-black truncate">
                    متابعة الرحلة على الخريطة #{trackedRideId}
                  </div>
                  <div className="text-[11px] text-slate-300 truncate">
                    تحديث تلقائي مستمر لموقع الكابتن وحالة المسار من Supabase
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTrackedRideId(null)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
                aria-label="إغلاق نافذة المتابعة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {trackedRide ? (
              (() => {
                const statusLabels: Record<TripStatus, { label: string; cls: string }> = {
                  bidding: { label: 'قيد التفاوض', cls: 'bg-[#B5F329] text-[#0B1220]' },
                  driver_assigned: { label: 'تم تعيين كابتن', cls: 'bg-sky-100 text-sky-900' },
                  arrived: { label: 'الكابتن وصل', cls: 'bg-indigo-100 text-indigo-900' },
                  in_progress: { label: 'الرحلة جارية', cls: 'bg-[#0B1220] text-[#B5F329]' },
                  arrived_pickup: { label: 'وصل للاستلام', cls: 'bg-sky-100 text-sky-900' },
                  picked_up: { label: 'استلم الطرد', cls: 'bg-indigo-100 text-indigo-900' },
                  in_transit: { label: 'في الطريق', cls: 'bg-[#0B1220] text-[#B5F329]' },
                  arrived_dropoff: { label: 'وصل للمستلم', cls: 'bg-teal-100 text-teal-900' },
                  failed_delivery: { label: 'تعذر التسليم', cls: 'bg-rose-100 text-rose-900' },
                  completed: { label: 'مكتملة', cls: 'bg-emerald-100 text-emerald-800' },
                  delivered: { label: 'تم التسليم', cls: 'bg-emerald-100 text-emerald-800' },
                  returned: { label: 'مرتجع', cls: 'bg-rose-100 text-rose-800' },
                  cancelled: { label: 'ملغاة', cls: 'bg-slate-200 text-slate-700' },
                };
                const stBadge = statusLabels[trackedRide.status] || {
                  label: trackedRide.status,
                  cls: 'bg-slate-100 text-slate-800',
                };
                const capName =
                  trackedCaptain?.name ||
                  trackedRide.assignedOffer?.driverName ||
                  'بانتظار قبول كابتن';
                const vehOption = getVehicleOption(trackedRide.vehicleType);
                const fareValue = trackedRide.finalFare ?? trackedRide.offeredFare;
                const capLat =
                  trackedCaptain?.currentLat ?? trackedRide.assignedCaptainLat;
                const capLng =
                  trackedCaptain?.currentLng ?? trackedRide.assignedCaptainLng;
                const liveCapLoc =
                  typeof capLat === 'number' &&
                  Number.isFinite(capLat) &&
                  typeof capLng === 'number' &&
                  Number.isFinite(capLng)
                    ? {
                        lat: capLat,
                        lng: capLng,
                        centerId: trackedCaptain?.currentCenterId,
                        zoneId: trackedCaptain?.current_zone_id,
                        label: trackedCaptain?.currentZoneName || capName,
                      }
                    : null;

                return (
                  <div className="flex flex-col flex-1 min-h-0 overflow-y-auto">
                    {/* Compact 5-Field Trip Info Bar */}
                    <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 space-y-2 shrink-0">
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                        <div className="p-2 rounded-xl bg-white border border-slate-200 min-w-0">
                          <div className="text-[10px] font-bold text-slate-500">اسم الراكب</div>
                          <div className="font-black text-[#0B1220] truncate">
                            {trackedRide.passengerName}
                          </div>
                        </div>
                        <div className="p-2 rounded-xl bg-white border border-slate-200 min-w-0">
                          <div className="text-[10px] font-bold text-slate-500">اسم الكابتن</div>
                          <div className="font-black text-[#0B1220] truncate">{capName}</div>
                        </div>
                        <div className="p-2 rounded-xl bg-white border border-slate-200 min-w-0">
                          <div className="text-[10px] font-bold text-slate-500">نوع المركبة</div>
                          <div className="font-black text-[#0B1220] truncate">
                            {vehOption.shortName}
                          </div>
                        </div>
                        <div className="p-2 rounded-xl bg-white border border-slate-200 min-w-0">
                          <div className="text-[10px] font-bold text-slate-500">
                            حالة الرحلة الحالية
                          </div>
                          <span
                            className={`inline-block mt-0.5 px-2 py-0.5 rounded-lg text-[10px] font-black ${stBadge.cls}`}
                          >
                            {stBadge.label}
                          </span>
                        </div>
                        <div className="p-2 rounded-xl bg-[#0B1220] text-white min-w-0 col-span-2 sm:col-span-1">
                          <div className="text-[10px] font-bold text-slate-300">السعر</div>
                          <div className="font-black font-mono-num text-[#B5F329]">
                            {fareValue} ج.م
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Route className="w-3.5 h-3.5 text-[#5D8A0A] shrink-0" />
                          <span className="truncate">
                            من <strong className="text-[#0B1220]">{trackedRide.pickupDistrict}</strong> →{' '}
                            إلى <strong className="text-[#0B1220]">{trackedRide.dropoffDistrict}</strong>
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono-num shrink-0">
                          <span>{trackedOsrmRoute?.distanceKm ?? trackedRide.distanceKm} كم</span>
                          {trackedCaptain?.locationUpdatedAt && (
                            <span className="text-emerald-700 font-bold">
                              آخر إحداثيات:{' '}
                              {new Date(trackedCaptain.locationUpdatedAt).toLocaleTimeString('ar-EG', {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Live Map Container */}
                    <div className="p-3 flex-1 min-h-[380px] sm:min-h-[460px] flex flex-col">
                      <TwsilaLiveMap
                        mode="admin"
                        activeTripPickup={trackedPickupPin}
                        activeTripDropoff={trackedDropoffPin}
                        routeGeometry={trackedOsrmRoute?.geometry || null}
                        routeSource={trackedOsrmRoute?.source || null}
                        captainLocation={liveCapLoc}
                        trackedCaptainInfo={
                          trackedCaptain || trackedRide.assignedOffer
                            ? {
                                name: capName,
                                vehicleType:
                                  trackedCaptain?.vehicleType || trackedRide.vehicleType,
                                plateNumber:
                                  trackedCaptain?.plateNumber ||
                                  trackedRide.assignedOffer?.plateNumber,
                                updatedAt: trackedCaptain?.locationUpdatedAt,
                              }
                            : null
                        }
                        onManualRefresh={onRefreshData}
                        distanceKm={trackedOsrmRoute?.distanceKm ?? trackedRide.distanceKm}
                        estimatedMinutes={
                          trackedOsrmRoute?.estimatedMinutes ?? trackedRide.estimatedMinutes
                        }
                        estimatedFare={fareValue}
                        allowPinDrag={false}
                      />
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="p-8 text-center space-y-3">
                <div className="text-sm font-black text-[#0B1220]">
                  انتهت هذه الرحلة أو تم إلغاؤها من قائمة الرحلات الجارية
                </div>
                <p className="text-xs text-slate-500">
                  يمكنك مراجعة سجل المشاوير المكتملة أدناه أو متابعة رحلة أخرى نشطة.
                </p>
                <button
                  type="button"
                  onClick={() => setTrackedRideId(null)}
                  className="px-4 py-2 rounded-xl bg-[#0B1220] text-[#B5F329] text-xs font-black cursor-pointer"
                >
                  إغلاق نافذة المتابعة
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {/* Per-Captain Wallet Transactions Modal */}
      {walletModalDriver && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-2xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-4 sm:px-5 py-3.5 bg-[#0B1220] text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#B5F329] text-[#0B1220] flex items-center justify-center shrink-0">
                  <History className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-black truncate">
                    سجل حركات محفظة الكابتن: {walletModalDriver.name}
                  </div>
                  <div className="text-[11px] text-slate-300 font-mono-num">
                    {walletModalDriver.phone} · الرصيد الحالي: {walletModalDriver.walletBalance} ج.م
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWalletModalDriver(null)}
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const driverTxs = transactions.filter(
                (t) => t.driverId === walletModalDriver.id
              );
              const totalAdded = driverTxs
                .filter((t) => t.amount > 0)
                .reduce((s, t) => s + t.amount, 0);
              const totalDeducted = driverTxs
                .filter((t) => t.amount < 0)
                .reduce((s, t) => s + Math.abs(t.amount), 0);
              return (
                <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                      <div className="text-[11px] font-bold text-emerald-700">إجمالي الشحن والمكافآت</div>
                      <div className="text-base font-black font-mono-num text-emerald-800 mt-0.5">
                        +{Math.round(totalAdded * 100) / 100} ج.م
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200">
                      <div className="text-[11px] font-bold text-rose-700">العمولات المخصومة</div>
                      <div className="text-base font-black font-mono-num text-rose-800 mt-0.5">
                        -{Math.round(totalDeducted * 100) / 100} ج.م
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-[#0B1220] text-white">
                      <div className="text-[11px] font-bold text-slate-300">الرصيد الحالي</div>
                      <div className="text-base font-black font-mono-num text-[#B5F329] mt-0.5">
                        {walletModalDriver.walletBalance} ج.م
                      </div>
                    </div>
                  </div>

                  {driverTxs.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl bg-[#F8FAFC] border border-dashed border-slate-200 text-xs text-slate-500">
                      لا توجد حركات مالية مسجلة لهذا الكابتن حتى الآن.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                      {driverTxs.map((tx) => {
                        const typeLabel =
                          tx.type === 'wallet_topup'
                            ? 'شحن رصيد'
                            : tx.type === 'commission_deduction'
                            ? 'خصم عمولة'
                            : tx.type === 'welcome_bonus'
                            ? 'مكافأة'
                            : 'اشتراك';
                        return (
                          <div
                            key={tx.id}
                            className="p-3 flex items-center justify-between gap-3 text-xs hover:bg-[#F8FAFC]"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                                    tx.amount >= 0
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-rose-100 text-rose-700'
                                  }`}
                                >
                                  {typeLabel}
                                </span>
                                <span className="font-bold text-[#0B1220]">{tx.label}</span>
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono-num">
                                {tx.dateTime} · المرجع: {tx.methodOrRef || tx.id}
                              </div>
                              {tx.note && <div className="text-[11px] text-slate-400">{tx.note}</div>}
                            </div>
                            <div className="text-left shrink-0">
                              <div
                                className={`font-black font-mono-num text-sm ${
                                  tx.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} ج.م
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono-num">
                                الرصيد: {tx.balanceAfter} ج.م
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}
      {/* Admin Security Secret Prompt Modal */}
      {showAdminSecretModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0B1220] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#B5F329] text-[#0B1220] flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black">رمز أمان الإدارة السري</h3>
                  <p className="text-[11px] text-slate-300">
                    مطلوب لتحديث إعدادات المنصة عبر الخادم الآمن
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelAdminSecretModal}
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitAdminSecretModal} className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                أدخل رمز أمان الإدارة السري لتمريره إلى دالة{' '}
                <span className="font-mono font-bold text-[#0B1220]">
                  admin_update_platform_settings
                </span>
                . سيُحفظ الرمز في جلسة المتصفح الحالية (<span className="font-mono">sessionStorage</span>) ولن يُطلب مع كل حفظ.
              </p>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-security-secret-input"
                  className="block text-xs font-bold text-slate-800"
                >
                  رمز أمان الإدارة السري
                </label>
                <div className="relative">
                  <input
                    id="admin-security-secret-input"
                    type={showAdminSecretChars ? 'text' : 'password'}
                    autoFocus
                    required
                    dir="ltr"
                    value={adminSecretInput}
                    onChange={(e) => {
                      setAdminSecretInput(e.target.value);
                      if (adminSecretModalError) setAdminSecretModalError(null);
                    }}
                    placeholder="••••••••"
                    className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 bg-slate-50 font-mono text-sm font-bold text-right focus:bg-white focus:outline-none focus:border-[#0B1220]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminSecretChars((v) => !v)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                    aria-label="إظهار أو إخفاء الرمز"
                  >
                    {showAdminSecretChars ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {adminSecretModalError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="break-words">{adminSecretModalError}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isSubmittingSecretModal}
                  className="flex-1 h-11 rounded-xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] text-xs font-black cursor-pointer disabled:opacity-60"
                >
                  {isSubmittingSecretModal ? 'جاري التحقق والحفظ...' : 'تأكيد وحفظ'}
                </button>
                <button
                  type="button"
                  onClick={handleCancelAdminSecretModal}
                  className="px-4 h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
