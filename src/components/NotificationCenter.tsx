import React, { useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  Car,
  MessageSquareWarning,
  Package,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  FallbackLogEntry,
  InAppNotificationItem,
  Priority,
  TargetRole,
} from '../notifications/types';
import { AppRole } from '../types';

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  activeRole: AppRole;
  notifications: InAppNotificationItem[];
  fallbackLogs: FallbackLogEntry[];
  soundEnabled: boolean;
  onToggleSound: () => void;
  pushPermission: NotificationPermission | 'unsupported';
  onRequestPushPermission: () => void;
  onAckAndNavigate: (item: InAppNotificationItem) => void;
  onMarkAllRead: () => void;
  onClearNotifications: () => void;
}

function matchesAppRole(targetRole: TargetRole, appRole: AppRole): boolean {
  if (appRole === 'passenger') {
    return targetRole === 'sender_rider' || targetRole === 'recipient';
  }
  if (appRole === 'driver') {
    return targetRole === 'captain';
  }
  return targetRole === 'admin';
}

const PRIORITY_STYLE: Record<
  Priority,
  { label: string; border: string; badge: string; iconColor: string }
> = {
  P0: {
    label: 'طوارئ P0',
    border: 'border-rose-500/70 bg-rose-950/20',
    badge: 'bg-rose-600 text-white',
    iconColor: 'text-rose-400',
  },
  P1: {
    label: 'عاجل P1',
    border: 'border-amber-500/50 bg-amber-950/15',
    badge: 'bg-amber-400 text-slate-950',
    iconColor: 'text-amber-400',
  },
  P2: {
    label: 'فوري P2',
    border: 'border-slate-700 bg-slate-900/90',
    badge: 'bg-lime-400/20 text-lime-300 border border-lime-400/30',
    iconColor: 'text-lime-400',
  },
  P3: {
    label: 'ملخص P3',
    border: 'border-slate-800 bg-slate-900/60',
    badge: 'bg-slate-800 text-slate-300',
    iconColor: 'text-slate-400',
  },
};

const ROLE_LABEL: Record<TargetRole, string> = {
  sender_rider: 'الراكب / المرسل',
  recipient: 'المستلم',
  captain: 'الكابتن',
  admin: 'الإدارة',
};

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  isOpen,
  onClose,
  activeRole,
  notifications,
  fallbackLogs,
  soundEnabled,
  onToggleSound,
  pushPermission,
  onRequestPushPermission,
  onAckAndNavigate,
  onMarkAllRead,
  onClearNotifications,
}) => {
  const [tab, setTab] = useState<'role' | 'all' | 'fallback'>('role');

  if (!isOpen) return null;

  const roleFiltered = notifications.filter((n) => matchesAppRole(n.targetRole, activeRole));
  const isAdminViewer = activeRole === 'admin';
  const effectiveTab = isAdminViewer ? tab : 'role';
  const displayed = effectiveTab === 'role' ? roleFiltered : notifications;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-end">
      <div
        dir="rtl"
        className="w-full max-w-md bg-[#0B0F19] text-white h-full border-r border-slate-800 shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-lime-400 text-slate-950 flex items-center justify-center">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-white">مركز الإشعارات الفورية</h2>
              <p className="text-[11px] text-slate-400">
                {isAdminViewer
                  ? 'توجيه ذكي حسب الدور · منع التكرار · تصعيد P0/P1'
                  : 'إشعارات وتنبيهات حسابك الفورية'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق مركز الإشعارات"
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls Bar: Sound + Web Push + Clear */}
        <div className="px-4 py-2.5 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleSound}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                soundEnabled
                  ? 'bg-lime-400/15 text-lime-300 border-lime-400/30'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{soundEnabled ? 'الصوت مُفعّل' : 'مكتوم'}</span>
            </button>

            {pushPermission !== 'unsupported' && pushPermission !== 'granted' && (
              <button
                type="button"
                onClick={onRequestPushPermission}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/30 text-[11px] font-bold cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>تفعيل إشعارات المتصفح</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5 text-lime-400" />
              <span>تأكيد الكل</span>
            </button>
            <button
              type="button"
              onClick={onClearNotifications}
              title="مسح السجل"
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Filter Tabs (Admin sees All & Fallback Escalations; Rider/Captain strictly see own role) */}
        {isAdminViewer && (
          <div className="px-4 pt-3 pb-2">
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setTab('role')}
                className={`py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                  effectiveTab === 'role' ? 'bg-lime-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                الإدارة ({roleFiltered.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('all')}
                className={`py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                  effectiveTab === 'all' ? 'bg-lime-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                كافة الإشعارات ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('fallback')}
                className={`py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                  effectiveTab === 'fallback'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                تصعيد SMS ({fallbackLogs.length})
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className={`flex-1 overflow-y-auto px-4 pb-6 space-y-2.5 ${isAdminViewer ? '' : 'pt-3'}`}>
          {effectiveTab === 'fallback' ? (
            fallbackLogs.length === 0 ? (
              <div className="text-center py-14 space-y-2 text-slate-400">
                <MessageSquareWarning className="w-8 h-8 mx-auto text-slate-600" />
                <p className="text-xs font-bold text-slate-300">
                  لا توجد رسائل تصعيد SMS / WhatsApp بعد
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed max-w-xs mx-auto">
                  يُرسل التصعيد تلقائياً بعد 15 ثانية لتنبيهات P0 (أو 30 ثانية لتنبيهات P1 بالخلفية)
                  إذا لم يتم تأكيد الاستلام (ACK).
                </p>
              </div>
            ) : (
              fallbackLogs.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-xl border border-amber-500/40 bg-amber-950/20 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-black uppercase">
                      {entry.channel} · {entry.priority}
                    </span>
                    <span className="font-mono-num text-slate-400">{entry.triggeredAt}</span>
                  </div>
                  <div className="text-xs font-bold text-white leading-relaxed">
                    {entry.message}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    المستهدف: {ROLE_LABEL[entry.targetRole]} · {entry.trigger}
                  </div>
                </div>
              ))
            )
          ) : displayed.length === 0 ? (
            <div className="text-center py-14 space-y-2 text-slate-400">
              <Bell className="w-8 h-8 mx-auto text-slate-600" />
              <p className="text-xs font-bold text-slate-300">لا توجد إشعارات في هذا التبويب</p>
              <p className="text-[11px] text-slate-500">
                ستظهر هنا التنبيهات الحية للمشاوير، الطرود، المحافظ، والطوارئ.
              </p>
            </div>
          ) : (
            displayed.map((item) => {
              const style = PRIORITY_STYLE[item.priority];
              return (
                <div
                  key={item.id}
                  onClick={() => onAckAndNavigate(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onAckAndNavigate(item);
                    }
                  }}
                  className={`p-3.5 rounded-2xl border transition-all cursor-pointer hover:border-lime-400/60 space-y-2 ${
                    style.border
                  } ${!item.read ? 'ring-1 ring-lime-400/40' : 'opacity-85'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-black ${style.badge}`}>
                        {style.label}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px] font-bold">
                        {item.serviceType === 'delivery' ? (
                          <Package className="w-3 h-3 text-amber-400" />
                        ) : item.serviceType === 'account' ? (
                          <ShieldCheck className="w-3 h-3 text-sky-400" />
                        ) : (
                          <Car className="w-3 h-3 text-lime-400" />
                        )}
                        <span>
                          {item.serviceType === 'delivery'
                            ? 'طرد'
                            : item.serviceType === 'account'
                            ? 'تسجيل / أمان'
                            : 'مشوار'}
                        </span>
                      </span>
                      <span className="text-[10px] text-slate-400 font-semibold">
                        {ROLE_LABEL[item.targetRole]}
                      </span>
                      {item.occurrenceCount > 1 && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 text-[10px] font-mono-num font-bold">
                          ×{item.occurrenceCount} مجمّع
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono-num shrink-0">
                      {item.createdAt}
                    </span>
                  </div>

                  <div className="flex items-start gap-2">
                    {item.priority === 'P0' && (
                      <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-extrabold text-white leading-snug">
                        {item.title}
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">{item.body}</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 text-[10px]">
                    <span className="text-slate-500 font-mono-num truncate max-w-[200px]" dir="ltr">
                      {item.deepLink}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-bold ${
                        item.acked ? 'text-emerald-400' : 'text-lime-400'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                      <span>{item.acked ? 'تم الاستلام ACK' : 'اضغط للفتح والتأكيد'}</span>
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
