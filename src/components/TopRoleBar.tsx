import React from 'react';
import { Bell, Car, LayoutDashboard, LogOut, RotateCcw, User } from 'lucide-react';
import { SupabaseRealtimeStatus } from '../lib/supabase';
import { AppRole } from '../types';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface TopRoleBarProps {
  activeRole: AppRole;
  onResetDemo?: () => void;
  onSignOut: () => void;
  realtimeStatus: SupabaseRealtimeStatus;
  supabaseFallbackReason?: string | null;
  hasGsheetsConnected: boolean;
  brandLogoUrl?: string;
  currentUserLabel?: string;
  unreadNotificationsCount: number;
  hasCriticalUnread: boolean;
  onOpenNotifications: () => void;
}

const ROLE_LOCK_BADGE: Record<
  AppRole,
  { label: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  passenger: { label: 'حساب الراكب', Icon: User },
  driver: { label: 'حساب الكابتن', Icon: Car },
  admin: { label: 'بوابة الإدارة والمالك', Icon: LayoutDashboard },
};

export const TopRoleBar: React.FC<TopRoleBarProps> = ({
  activeRole,
  onResetDemo,
  onSignOut,
  realtimeStatus,
  supabaseFallbackReason,
  hasGsheetsConnected,
  brandLogoUrl,
  currentUserLabel,
  unreadNotificationsCount,
  hasCriticalUnread,
  onOpenNotifications,
}) => {
  const connectionBadge =
    realtimeStatus === 'connected'
      ? {
          label: 'متصل',
          dotClass: 'bg-[#A6E22E]',
          pillClass: 'bg-[#A6E22E]/15 text-[#A6E22E] border-[#A6E22E]/40',
        }
      : realtimeStatus === 'connecting'
      ? {
          label: 'جاري الربط بـ Supabase...',
          dotClass: 'bg-sky-400 animate-pulse',
          pillClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        }
      : hasGsheetsConnected
      ? {
          label: 'متصل بـ Google Sheets',
          dotClass: 'bg-lime-400',
          pillClass: 'bg-lime-400/15 text-lime-300 border-lime-400/30',
        }
      : {
          label: 'حفظ محلي احتياطي',
          dotClass: 'bg-amber-400',
          pillClass: 'bg-slate-800 text-slate-300 border-slate-700',
        };

  const roleBadge = ROLE_LOCK_BADGE[activeRole];
  const RoleIcon = roleBadge.Icon;

  return (
    <header className="sticky top-0 z-40 w-full bg-[#0B0F19] text-white border-b border-slate-800">
      <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 min-h-14 py-2 flex flex-wrap md:flex-nowrap items-center justify-between gap-2 md:gap-3">
        {/* Brand Wordmark & Live Sync Status */}
        <div className="order-1 flex items-center gap-2 min-w-0 max-w-full flex-wrap">
          <BrandLogo logoUrl={brandLogoUrl} size="sm" theme="dark" />
          <span
            title={
              realtimeStatus === 'error' && !hasGsheetsConnected && supabaseFallbackReason
                ? supabaseFallbackReason
                : undefined
            }
            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold whitespace-nowrap border max-w-full ${connectionBadge.pillClass}`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${connectionBadge.dotClass}`} />
            <span className="truncate">{connectionBadge.label}</span>
          </span>
          {realtimeStatus === 'error' && !hasGsheetsConnected && supabaseFallbackReason && (
            <span
              title={supabaseFallbackReason}
              className="hidden lg:inline-block text-[10px] font-bold text-amber-300/90 max-w-[180px] truncate"
            >
              {supabaseFallbackReason}
            </span>
          )}
        </div>

        {/* Locked Role Badge (Full-width compact second strip on narrow phones, centered on md+) */}
        <div className="order-3 md:order-2 w-full md:w-auto flex items-center justify-center min-w-0">
          <div className="w-full md:w-auto flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px] sm:text-xs font-extrabold text-lime-400 min-w-0">
            <RoleIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">{roleBadge.label}</span>
          </div>
        </div>

        {/* Notifications Bell + Install App + User badge + Sign Out (+ Admin-only Reset) */}
        <div className="order-2 md:order-3 flex items-center justify-end gap-1.5 shrink-0 flex-wrap max-w-full">
          <PWAInstallButton variant="compact" />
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
            className={`relative flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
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
            title="تسجيل الخروج"
            className="flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-bold text-lime-300 hover:text-slate-950 hover:bg-lime-400 border border-lime-400/30 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">تسجيل الخروج</span>
          </button>
          {activeRole === 'admin' && onResetDemo && (
            <button
              type="button"
              onClick={onResetDemo}
              title="إعادة ضبط بيانات التشغيل"
              className="flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/80 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">إعادة ضبط</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
