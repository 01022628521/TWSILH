import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  Percent,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  KFS_CENTERS,
  VEHICLE_OPTIONS,
  getVehicleOption,
  isDriverWalletBlocked,
} from '../data/kfsLocations';
import { SUPABASE_SETUP_SQL } from '../lib/supabaseSync';
import {
  CompletedTrip,
  Driver,
  PlatformSettings,
  RevenueModel,
  SubscriptionCadence,
  TopUpMethod,
  VehicleType,
  WalletTransaction,
} from '../types';
import { VehicleIcon } from './VehicleIcon';

interface AdminDashboardProps {
  drivers: Driver[];
  completedTrips: CompletedTrip[];
  activeTripsCount: number;
  transactions: WalletTransaction[];
  settings: PlatformSettings;
  onSaveSettings: (next: PlatformSettings) => void;
  onTopUpDriver: (
    driverId: string,
    amount: number,
    method: TopUpMethod,
    note: string
  ) => void;
  onToggleDriverStatus: (driverId: string) => void;
  onChargeSubscription: (driverId: string) => void;
  onRegisterDriver: (payload: {
    name: string;
    phone: string;
    centerName: string;
    vehicleType: VehicleType;
    carModel: string;
    plateNumber: string;
    carColor: string;
  }) => void;
  supabasePermissionDenied?: boolean;
  onRetrySupabaseSync?: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  drivers,
  completedTrips,
  activeTripsCount,
  transactions,
  settings,
  onSaveSettings,
  onTopUpDriver,
  onToggleDriverStatus,
  onChargeSubscription,
  onRegisterDriver,
  supabasePermissionDenied,
  onRetrySupabaseSync,
}) => {
  const [draftSettings, setDraftSettings] = useState<PlatformSettings>(settings);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  // Top-up modal state
  const [topUpDriver, setTopUpDriver] = useState<Driver | null>(null);
  const [topUpAmount, setTopUpAmount] = useState<number>(100);
  const [topUpMethod, setTopUpMethod] = useState<TopUpMethod>('إنستاباي');
  const [topUpNote, setTopUpNote] = useState<string>('');
  const [topUpError, setTopUpError] = useState<string | null>(null);

  // Driver Registration modal state
  const [showAddDriver, setShowAddDriver] = useState(false);
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCenter, setRegCenter] = useState(KFS_CENTERS[0].name);
  const [regVehicleType, setRegVehicleType] = useState<VehicleType>('toktok');
  const [regModel, setRegModel] = useState('');
  const [regPlate, setRegPlate] = useState('');
  const [regColor, setRegColor] = useState('أبيض');

  // Ledger tab & search
  const [ledgerTab, setLedgerTab] = useState<'trips' | 'wallet'>('trips');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const kpis = useMemo(() => {
    const grossBookingValue =
      Math.round(
        completedTrips.reduce((sum, t) => sum + (Number(t.finalFare) || 0), 0) * 100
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

    return {
      grossBookingValue,
      netPlatformRevenue,
      totalWalletLiquidity,
      completedCount: completedTrips.length,
    };
  }, [completedTrips, drivers, transactions]);

  const handleSaveSettingsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sanitized: PlatformSettings = {
      ...draftSettings,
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
    };
    setDraftSettings(sanitized);
    onSaveSettings(sanitized);
    setSettingsSavedMsg(true);
    setTimeout(() => setSettingsSavedMsg(false), 3000);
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
    if (!q) return transactions;
    return transactions.filter(
      (tx) =>
        tx.id.toLowerCase().includes(q) ||
        tx.driverName.toLowerCase().includes(q) ||
        tx.label.toLowerCase().includes(q) ||
        tx.methodOrRef.toLowerCase().includes(q)
    );
  }, [transactions, searchQuery]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Executive Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            لوحة تحكم الإدارة والمحاسبة — محافظة كفر الشيخ
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            مراقبة الإيرادات، إدارة محافظ كباتن التوكتوك والموتوسيكل والملاكي، وضبط العمولات لحظياً
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-600 bg-white border border-slate-200 px-3.5 py-2 rounded-xl shrink-0">
          <span className="font-semibold">نموذج الربح النشط:</span>
          <span className="font-extrabold text-slate-900">
            {settings.revenueModel === 'percentage'
              ? `نسبة مئوية (${settings.commissionRate}%)`
              : `اشتراك ثابت (${settings.subscriptionCadence === 'daily' ? 'يومي' : 'شهري'})`}
          </span>
        </div>
      </div>

      {supabasePermissionDenied && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-extrabold text-amber-950">
                  مطلوب تفعيل صلاحيات القراءة والكتابة (anon) على جداول Supabase
                </h2>
                <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                  قناة البث المباشر (Realtime) متصلة بنجاح، لكن قاعدة البيانات أعادت رفض صلاحيات
                  الوصول (42501) لجداول{' '}
                  <span className="font-mono-num font-bold">
                    drivers, rides, ride_offers, wallet_transactions, platform_settings
                  </span>
                  . نفّذ هذا السكربت في Supabase SQL Editor ثم اضغط إعادة المزامنة:
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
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
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSql ? 'تم نسخ SQL' : 'نسخ كود SQL'}</span>
              </button>
              {onRetrySupabaseSync && (
                <button
                  type="button"
                  onClick={onRetrySupabaseSync}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>إعادة المزامنة</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>إجمالي قيمة المشاوير المنفذة</span>
            <TrendingUp className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 font-mono-num">
            {kpis.grossBookingValue.toLocaleString('en-US')}{' '}
            <span className="text-sm font-bold text-slate-500">ج.م</span>
          </div>
          <div className="text-[11px] text-slate-500">إجمالي الكاش المتداول بكفر الشيخ</div>
        </div>

        <div className="bg-slate-900 text-white rounded-2xl border border-slate-800 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
            <span>صافي أرباح التطبيق (العمولات)</span>
            <Coins className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 font-mono-num">
            {kpis.netPlatformRevenue.toLocaleString('en-US')}{' '}
            <span className="text-sm font-bold text-emerald-200">ج.م</span>
          </div>
          <div className="text-[11px] text-slate-400">العمولات المحصلة + رسوم الاشتراكات</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>إجمالي أرصدة محافظ الكباتن</span>
            <Wallet className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 font-mono-num">
            {kpis.totalWalletLiquidity.toLocaleString('en-US')}{' '}
            <span className="text-sm font-bold text-slate-500">ج.م</span>
          </div>
          <div className="text-[11px] text-slate-500">
            موزعة على {drivers.length} كباتن مسجلين
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>المشاوير المكتملة والنشطة</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 font-mono-num">
            {kpis.completedCount}{' '}
            <span className="text-sm font-bold text-emerald-600">
              {activeTripsCount > 0 ? `+ ${activeTripsCount} نشطة` : 'مكتملة'}
            </span>
          </div>
          <div className="text-[11px] text-slate-500">تحديث لحظي مع واجهة الراكب والكابتن</div>
        </div>
      </section>

      {/* Revenue & Commission Settings + Drivers Wallet Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Settings className="w-5 h-5 text-slate-700" />
            <h2 className="text-base font-extrabold text-slate-900">
              إعدادات الإيرادات والعمولة
            </h2>
          </div>

          <form onSubmit={handleSaveSettingsSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                نموذج احتساب ربح المنصة
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() =>
                    setDraftSettings((s) => ({
                      ...s,
                      revenueModel: 'percentage' as RevenueModel,
                    }))
                  }
                  className={`py-2 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    draftSettings.revenueModel === 'percentage'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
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
                  className={`py-2 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    draftSettings.revenueModel === 'subscription'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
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

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer transition-colors"
            >
              حفظ الإعدادات
            </button>

            {settingsSavedMsg && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>تم حفظ الإعدادات وتطبيقها فوراً على كافة المشاوير والمحافظ.</span>
              </div>
            )}
          </form>
        </section>

        {/* Drivers & Wallet Management Table */}
        <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                إدارة كباتن كفر الشيخ والمحافظ المالية
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                شحن المحافظ، تسوية المديونيات، وتسجيل الكباتن الجدد
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddDriver(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
            >
              <UserPlus className="w-4 h-4 text-emerald-400" />
              <span>تسجيل كابتن جديد</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-bold">الكابتن والمركز</th>
                  <th className="py-3 px-3 font-bold">الفئة والمركبة</th>
                  <th className="py-3 px-3 font-bold">الحالة</th>
                  <th className="py-3 px-3 font-bold">المشاوير</th>
                  <th className="py-3 px-3 font-bold">رصيد المحفظة</th>
                  <th className="py-3 px-4 font-bold text-left">إجراء مالي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {drivers.map((driver) => {
                  const belowLimit = isDriverWalletBlocked(
                    driver.walletBalance,
                    settings.minWalletLimit
                  );
                  const vehicleOpt = getVehicleOption(driver.vehicleType);
                  return (
                    <tr key={driver.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{driver.name}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          <span className="font-mono-num">{driver.phone}</span> ·{' '}
                          <span>{driver.centerName}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-800 flex items-center gap-1.5">
                          <VehicleIcon type={driver.vehicleType} className="w-4 h-4 text-slate-600" />
                          <span>{vehicleOpt.shortName}</span>
                          <span className="text-slate-400 font-normal">· {driver.carModel}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {driver.plateNumber} · ★ <span className="font-mono-num">{driver.rating}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => onToggleDriverStatus(driver.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border transition-colors ${
                            driver.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                          }`}
                        >
                          {driver.status === 'active' ? 'نشط' : 'موقوف'}
                        </button>
                      </td>
                      <td className="py-3 px-3 font-mono-num font-bold text-slate-800">
                        {driver.completedTrips}
                      </td>
                      <td className="py-3 px-3">
                        <div
                          className={`font-extrabold font-mono-num text-sm ${
                            belowLimit ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {driver.walletBalance} ج.م
                        </div>
                        {belowLimit && (
                          <div className="text-[10px] font-bold text-rose-600">
                            تحت الحد الأدنى
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-left">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setTopUpDriver(driver);
                              setTopUpAmount(belowLimit ? 150 : 100);
                              setTopUpError(null);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold whitespace-nowrap cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>شحن رصيد</span>
                          </button>
                          {settings.revenueModel === 'subscription' && (
                            <button
                              type="button"
                              onClick={() => onChargeSubscription(driver.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>تحصيل اشتراك</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Financial Transactions & Trips Ledger */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setLedgerTab('trips')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                ledgerTab === 'trips'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              سجل المشاوير المنفذة ({completedTrips.length})
            </button>
            <button
              type="button"
              onClick={() => setLedgerTab('wallet')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                ledgerTab === 'wallet'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              سجل حركات المحفظة والعمولات ({transactions.length})
            </button>
          </div>

          <div className="relative w-full md:w-72">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث برقم الرحلة، الكابتن، المركز..."
              className="w-full h-10 pr-9 pl-3 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-slate-900"
            />
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {ledgerTab === 'trips' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-bold">رقم الرحلة والتاريخ</th>
                  <th className="py-3 px-3 font-bold">المسار والفئة</th>
                  <th className="py-3 px-3 font-bold">الراكب</th>
                  <th className="py-3 px-3 font-bold">الكابتن</th>
                  <th className="py-3 px-3 font-bold">الأجرة النهائية</th>
                  <th className="py-3 px-3 font-bold">نسبة العمولة</th>
                  <th className="py-3 px-3 font-bold">ربح التطبيق</th>
                  <th className="py-3 px-4 font-bold">الدفع</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTrips.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      لا توجد رحلات مطابقة لبحثك.
                    </td>
                  </tr>
                ) : (
                  filteredTrips.map((trip) => (
                    <tr key={trip.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4">
                        <div className="font-bold font-mono-num text-slate-900">#{trip.id}</div>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          {trip.dateTime}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">
                          {trip.pickupLabel} ← {trip.dropoffLabel}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <VehicleIcon type={trip.vehicleType} className="w-3.5 h-3.5" />
                          <span>{getVehicleOption(trip.vehicleType).shortName}</span>
                          <span>·</span>
                          <span className="font-mono-num">{trip.distanceKm} كم</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-800">
                        {trip.passengerName}
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-800">
                        {trip.driverName}
                      </td>
                      <td className="py-3 px-3 font-extrabold font-mono-num text-slate-900">
                        {trip.finalFare} ج.م
                      </td>
                      <td className="py-3 px-3 font-mono-num text-slate-600">
                        {trip.revenueModel === 'percentage'
                          ? `${trip.commissionRate}%`
                          : 'اشتراك ثابت'}
                      </td>
                      <td className="py-3 px-3 font-extrabold font-mono-num text-emerald-700">
                        +{trip.platformProfit} ج.م
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-700">
                        {trip.paymentMethod}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-bold">رقم العملية</th>
                  <th className="py-3 px-3 font-bold">التاريخ والوقت</th>
                  <th className="py-3 px-3 font-bold">الكابتن</th>
                  <th className="py-3 px-3 font-bold">البيان والمرجع</th>
                  <th className="py-3 px-3 font-bold">المبلغ</th>
                  <th className="py-3 px-4 font-bold">الرصيد بعد العملية</th>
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
                  filteredTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-bold font-mono-num text-slate-900">
                        #{tx.id}
                      </td>
                      <td className="py-3 px-3 font-mono-num text-slate-500">{tx.dateTime}</td>
                      <td className="py-3 px-3 font-bold text-slate-800">{tx.driverName}</td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">{tx.label}</div>
                        {tx.note && (
                          <div className="text-[11px] text-slate-400 mt-0.5">{tx.note}</div>
                        )}
                      </td>
                      <td
                        className={`py-3 px-3 font-extrabold font-mono-num ${
                          tx.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} ج.م
                      </td>
                      <td className="py-3 px-4 font-bold font-mono-num text-slate-900">
                        {tx.balanceAfter} ج.م
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Top-up Modal */}
      {topUpDriver && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ArrowDownUp className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-extrabold text-slate-900">
                  شحن رصيد / تسوية محفظة
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTopUpDriver(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-xl p-3 flex items-center justify-between text-xs border border-slate-200">
              <div>
                <div className="font-bold text-slate-900">كابتن {topUpDriver.name}</div>
                <div className="text-slate-500 font-mono-num">{topUpDriver.phone}</div>
              </div>
              <div className="text-left">
                <div className="text-slate-500">الرصيد الحالي</div>
                <div
                  className={`font-extrabold font-mono-num text-sm ${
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
                <label className="block text-xs font-bold text-slate-700">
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
                      className={`h-9 rounded-lg border text-xs font-extrabold font-mono-num cursor-pointer ${
                        topUpAmount === amt
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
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
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono-num font-extrabold text-slate-900 focus:outline-none focus:border-emerald-500"
                />
                {topUpError && (
                  <p className="text-[11px] font-bold text-rose-600">{topUpError}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">طريقة الدفع</label>
                <select
                  value={topUpMethod}
                  onChange={(e) => setTopUpMethod(e.target.value as TopUpMethod)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900"
                >
                  <option value="إنستاباي">إنستاباي (InstaPay)</option>
                  <option value="فودافون كاش">فودافون كاش</option>
                  <option value="نقدي بالمقر">نقدي بالمقر</option>
                  <option value="تسوية إدارية">تسوية إدارية</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  ملاحظة أو رقم مرجعي (اختياري)
                </label>
                <input
                  type="text"
                  value={topUpNote}
                  onChange={(e) => setTopUpNote(e.target.value)}
                  placeholder="مثال: تحويل إنستاباي رقم 4581..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-3 py-2.5">
                <span className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  الرصيد الجديد المتوقع:
                </span>
                <span className="font-extrabold font-mono-num text-sm">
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
                  className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer"
                >
                  تأكيد الشحن
                </button>
                <button
                  type="button"
                  onClick={() => setTopUpDriver(null)}
                  className="h-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer"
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
                onClick={() => setShowAddDriver(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRegisterSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  فئة المركبة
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
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold text-center">
                  سيتم إضافة {settings.welcomeBonus} ج.م رصيد ترحيبي مجاني فور التسجيل
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="submit"
                  className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer"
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
    </div>
  );
};
