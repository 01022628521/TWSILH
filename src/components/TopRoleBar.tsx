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
  const isLightDriverBar = activeRole === 'driver';

  const connectionBadge =
    realtimeStatus === 'connected'
      ? isLightDriverBar
        ? {
            label: 'متصل',
            dotClass: 'bg-[#65A30D]',
            pillClass: 'bg-[#B5F329]/25 text-[#0F172A] border-[#9FE01E]',
          }
        : {
            label: 'متصل',
            dotClass: 'bg-[#B5F329]',
            pillClass: 'bg-[#B5F329]/15 text-[#B5F329] border-[#B5F329]/35',
          }
      : realtimeStatus === 'connecting'
      ? isLightDriverBar
        ? {
            label: 'جاري الربط...',
            dotClass: 'bg-sky-500 animate-pulse',
            pillClass: 'bg-sky-50 text-sky-800 border-sky-200',
          }
        : {
            label: 'جاري الربط...',
            dotClass: 'bg-sky-400 animate-pulse',
            pillClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
          }
      : isLightDriverBar
      ? {
          label: 'غير متصل',
          dotClass: 'bg-rose-500',
          pillClass: 'bg-rose-50 text-rose-700 border-rose-200',
        }
      : {
          label: 'غير متصل',
          dotClass: 'bg-rose-400',
          pillClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        };

  const roleBadge = ROLE_LOCK_BADGE[activeRole];
  const RoleIcon = roleBadge.Icon;

  return (
    <header
      className={`sticky top-0 z-40 w-full border-b ${
        isLightDriverBar
          ? 'bg-white text-[#0F172A] border-slate-200 shadow-xs'
          : 'bg-[#0B1220] text-white border-white/10'
      }`}
    >
      <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 min-h-14 py-2 flex flex-wrap md:flex-nowrap items-center justify-between gap-2 md:gap-3">
        {/* Brand Wordmark & Live Sync Status */}
        <div className="order-1 flex items-center gap-2 min-w-0 max-w-full flex-wrap">
          <BrandLogo
            logoUrl={brandLogoUrl}
            size="sm"
            theme={isLightDriverBar ? 'light' : 'dark'}
          />
          <span
            title={
              realtimeStatus === 'error' && supabaseFallbackReason
                ? supabaseFallbackReason
                : undefined
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold whitespace-nowrap border max-w-full ${connectionBadge.pillClass}`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${connectionBadge.dotClass}`} />
            <span className="truncate">{connectionBadge.label}</span>
          </span>
          {realtimeStatus === 'error' && supabaseFallbackReason && (
            <span
              title={supabaseFallbackReason}
              className={`hidden lg:inline-block text-[10px] font-bold max-w-[180px] truncate ${
                isLightDriverBar ? 'text-rose-700' : 'text-rose-300/90'
              }`}
            >
              {supabaseFallbackReason}
            </span>
          )}
        </div>

        {/* Locked Role Badge */}
        <div className="order-3 md:order-2 w-full md:w-auto flex items-center justify-center min-w-0">
          <div
            className={`w-full md:w-auto flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-[11px] sm:text-xs font-extrabold min-w-0 ${
              isLightDriverBar
                ? 'bg-[#F8FAFC] border-slate-200 text-[#0F172A]'
                : 'bg-white/5 border-white/10 text-[#B5F329]'
            }`}
          >
            <span
              className={
                isLightDriverBar
                  ? 'w-5 h-5 rounded-md bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0'
                  : 'flex items-center justify-center shrink-0'
              }
            >
              <RoleIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            </span>
            <span className="truncate">{roleBadge.label}</span>
          </div>
        </div>

        {/* Notifications Bell + Install App + User badge + Sign Out (+ Admin-only Reset) */}
        <div className="order-2 md:order-3 flex items-center justify-end gap-1.5 shrink-0 flex-wrap max-w-full">
          <PWAInstallButton variant="compact" />
          {currentUserLabel && (
            <span
              className={`hidden xl:inline-block text-[11px] font-bold max-w-[140px] truncate px-2 ${
                isLightDriverBar ? 'text-slate-600' : 'text-slate-300'
              }`}
            >
              {currentUserLabel}
            </span>
          )}

          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="فتح مركز الإشعارات الفورية"
            title="مركز الإشعارات الفورية"
            className={`relative flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              isLightDriverBar
                ? hasCriticalUnread
                  ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                  : unreadNotificationsCount > 0
                  ? 'bg-[#B5F329]/25 text-[#0F172A] border-[#9FE01E] hover:bg-[#B5F329]/40'
                  : 'bg-[#F8FAFC] text-[#0F172A] border-slate-200 hover:bg-slate-100'
                : hasCriticalUnread
                ? 'bg-rose-600/20 text-rose-300 border-rose-500/60 hover:bg-rose-600/30'
                : unreadNotificationsCount > 0
                ? 'bg-white/10 text-[#B5F329] border-[#B5F329]/40 hover:bg-white/15'
                : 'bg-white/5 text-slate-300 border-white/10 hover:text-white hover:bg-white/10'
            }`}
          >
            <Bell
              className={`w-4 h-4 shrink-0 ${
                unreadNotificationsCount > 0 ? 'twsila-bell-shake' : ''
              }`}
            />
            {unreadNotificationsCount > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono-num font-black ${
                  hasCriticalUnread
                    ? 'bg-rose-500 text-white'
                    : isLightDriverBar
                    ? 'bg-[#B5F329] text-[#0F172A]'
                    : 'bg-[#B5F329] text-[#0B1220]'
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
            className={`flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              isLightDriverBar
                ? 'bg-[#F8FAFC] hover:bg-[#B5F329] text-[#0F172A] border-slate-200 hover:border-[#9FE01E]'
                : 'text-[#B5F329] hover:text-[#0B1220] hover:bg-[#B5F329] border-[#B5F329]/35'
            }`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">تسجيل الخروج</span>
          </button>
          {activeRole === 'admin' && onResetDemo && (
            <button
              type="button"
              onClick={onResetDemo}
              title="إعادة ضبط بيانات التشغيل"
              className="flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 border border-white/10 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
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
