import React from 'react';
import { Bell, Car, LayoutDashboard, LogOut, RotateCcw, User } from 'lucide-react';
import { SupabaseRealtimeStatus } from '../lib/supabase';
import { AppRole } from '../types';
import { BrandLogo } from './BrandLogo';

interface TopRoleBarProps {
  activeRole: AppRole;
  onSelectRole: (role: AppRole) => void;
  onResetDemo: () => void;
  onSignOut: () => void;
  hasLivePassengerRequest: boolean;
  liveOffersCount: number;
  realtimeStatus: SupabaseRealtimeStatus;
  hasGsheetsConnected: boolean;
  brandLogoUrl?: string;
  currentUserLabel?: string;
  unreadNotificationsCount: number;
  hasCriticalUnread: boolean;
  onOpenNotifications: () => void;
}

export const TopRoleBar: React.FC<TopRoleBarProps> = ({
  activeRole,
  onSelectRole,
  onResetDemo,
  onSignOut,
  hasLivePassengerRequest,
  liveOffersCount,
  realtimeStatus,
  hasGsheetsConnected,
  brandLogoUrl,
  currentUserLabel,
  unreadNotificationsCount,
  hasCriticalUnread,
  onOpenNotifications,
}) => {
  const connectionBadge = hasGsheetsConnected
    ? {
        label: 'متصل بـ Google Sheets',
        dotClass: 'bg-lime-400',
        pillClass: 'bg-lime-400/15 text-lime-300 border-lime-400/30',
      }
    : realtimeStatus === 'connected'
    ? {
        label: 'متصل بـ Supabase (Realtime)',
        dotClass: 'bg-emerald-400',
        pillClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      }
    : {
        label: 'حفظ محلي احتياطي',
        dotClass: 'bg-amber-400',
        pillClass: 'bg-slate-800 text-slate-300 border-slate-700',
      };

  return (
    <header className="sticky top-0 z-40 bg-[#0B0F19] text-white border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 min-h-15 py-1.5 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand Wordmark & Live Sync Status */}
        <div className="flex items-center gap-2.5 shrink-0">
          <BrandLogo logoUrl={brandLogoUrl} size="sm" theme="dark" />
          <span
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap border ${connectionBadge.pillClass}`}
          >
            <span className={`w-2 h-2 rounded-full ${connectionBadge.dotClass}`} />
            <span>{connectionBadge.label}</span>
          </span>
        </div>

        {/* 3 Switchable Roles */}
        <nav
          aria-label="تبديل وضع التشغيل"
          className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            onClick={() => onSelectRole('passenger')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeRole === 'passenger'
                ? 'bg-lime-400 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <User className="w-4 h-4 shrink-0" />
            <span>الراكب</span>
            {hasLivePassengerRequest && liveOffersCount > 0 && activeRole !== 'passenger' && (
              <span className="px-1.5 py-0.2 text-[11px] font-mono-num rounded bg-amber-400 text-slate-950">
                {liveOffersCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectRole('driver')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeRole === 'driver'
                ? 'bg-lime-400 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Car className="w-4 h-4 shrink-0" />
            <span>الكابتن</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectRole('admin')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeRole === 'admin'
                ? 'bg-lime-400 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">الإدارة والموظفون</span>
            <span className="sm:hidden">الإدارة</span>
          </button>
        </nav>

        {/* Notifications Bell + User badge + Switch Account + Reset */}
        <div className="flex items-center gap-1.5 shrink-0">
          {currentUserLabel && (
            <span className="hidden xl:inline-block text-[11px] font-bold text-slate-300 max-w-[140px] truncate px-2">
              {currentUserLabel}
            </span>
          )}

          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="فتح مركز الإشعارات الفورية"
            title="مركز الإشعارات الفورية"
            className={`relative flex items-center gap-1.5 min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              hasCriticalUnread
                ? 'bg-rose-600/20 text-rose-300 border-rose-500/60 hover:bg-rose-600/30'
                : unreadNotificationsCount > 0
                ? 'bg-slate-800 text-[#A6E22E] border-[#A6E22E]/40 hover:bg-slate-700'
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Bell
              className={`w-4 h-4 shrink-0 ${
                unreadNotificationsCount > 0 ? 'twsila-bell-shake' : ''
              }`}
            />
            {unreadNotificationsCount > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-mono-num font-black ${
                  hasCriticalUnread ? 'bg-rose-500 text-white' : 'bg-[#A6E22E] text-[#0F172A]'
                }`}
              >
                {unreadNotificationsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            title="تبديل الحساب أو العودة لشاشة الدخول"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-lime-300 hover:text-slate-950 hover:bg-lime-400 border border-lime-400/30 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">تبديل الحساب</span>
          </button>
          <button
            type="button"
            onClick={onResetDemo}
            title="إعادة ضبط البيانات التجريبية"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/80 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">إعادة ضبط</span>
          </button>
        </div>
      </div>
    </header>
  );
};
