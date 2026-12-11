import React from 'react';
import { Car, LayoutDashboard, Navigation, RotateCcw, User } from 'lucide-react';
import { SupabaseRealtimeStatus } from '../lib/supabase';
import { AppRole } from '../types';

interface TopRoleBarProps {
  activeRole: AppRole;
  onSelectRole: (role: AppRole) => void;
  onResetDemo: () => void;
  hasLivePassengerRequest: boolean;
  liveOffersCount: number;
  realtimeStatus: SupabaseRealtimeStatus;
}

export const TopRoleBar: React.FC<TopRoleBarProps> = ({
  activeRole,
  onSelectRole,
  onResetDemo,
  hasLivePassengerRequest,
  liveOffersCount,
  realtimeStatus,
}) => {
  return (
    <header className="sticky top-0 z-50 bg-slate-900 text-white border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand Wordmark & Live Supabase Status */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center text-slate-950 shrink-0">
            <Navigation className="w-4 h-4 fill-current" />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2.5">
            <span className="text-sm sm:text-lg font-extrabold tracking-tight whitespace-nowrap leading-tight">
              توصيلة كفر الشيخ
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-bold whitespace-nowrap border ${
                realtimeStatus === 'connected'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : realtimeStatus === 'connecting'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
              }`}
            >
              {realtimeStatus === 'connected'
                ? 'متصل بـ Supabase (Realtime) 🟢'
                : realtimeStatus === 'connecting'
                ? 'جاري الاتصال بـ Supabase...'
                : 'وضع محلي · تعذر اتصال Supabase'}
            </span>
          </div>
        </div>

        {/* 3 Switchable Roles */}
        <nav
          aria-label="تبديل وضع التشغيل"
          className="flex items-center gap-1 p-1 bg-slate-800/90 rounded-xl overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            onClick={() => onSelectRole('passenger')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeRole === 'passenger'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
            }`}
          >
            <User className="w-4 h-4 shrink-0" />
            <span>واجهة الراكب</span>
            {hasLivePassengerRequest && liveOffersCount > 0 && activeRole !== 'passenger' && (
              <span className="px-1.5 py-0.2 text-[11px] font-mono-num rounded bg-amber-400 text-slate-950">
                {liveOffersCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectRole('driver')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeRole === 'driver'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
            }`}
          >
            <Car className="w-4 h-4 shrink-0" />
            <span>واجهة الكابتن</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectRole('admin')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeRole === 'admin'
                ? 'bg-white text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">لوحة تحكم الإدارة والمحاسبة</span>
            <span className="sm:hidden">الإدارة والمحاسبة</span>
          </button>
        </nav>

        {/* Single Action: Reset Demo Data */}
        <button
          type="button"
          onClick={onResetDemo}
          title="إعادة ضبط البيانات التجريبية"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/80 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden md:inline">إعادة ضبط التجربة</span>
        </button>
      </div>
    </header>
  );
};
