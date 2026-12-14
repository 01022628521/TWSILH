import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  EyeOff,
  MessageSquare,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ChatMessage, OrderMessage } from '../types';

export interface TripChatDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  orderId: string;
  viewerRole: 'rider' | 'captain';
  counterpartName: string;
  hidePhoneNumber: boolean;
  orderMessages: OrderMessage[];
  legacyChatMessages?: ChatMessage[];
  onSendMessage: (text: string, quickTag?: string) => void;
  onMarkRead?: () => void;
}

const RIDER_QUICK_REPLIES = [
  { tag: 'ready', text: 'أنا جاهز في نقطة الانطلاق' },
  { tag: 'eta', text: 'وصلت فين يا كابتن؟' },
  { tag: 'wait', text: 'ممكن تستناني دقيقتين؟' },
  { tag: 'landmark', text: 'عند مدخل الشارع / المسجد' },
];

const CAPTAIN_QUICK_REPLIES = [
  { tag: 'otw', text: 'أنا في الطريق إليك' },
  { tag: 'arrived', text: 'وصلت عند نقطة الانطلاق' },
  { tag: 'details', text: 'ممكن وصف أدق للمكان؟' },
  { tag: 'safe', text: 'وصلت بالسلامة' },
];

function formatMessageTime(isoOrShort: string): string {
  if (!isoOrShort) return 'الآن';
  if (/^\d{2}:\d{2}$/.test(isoOrShort)) return isoOrShort;
  const parsed = new Date(isoOrShort);
  if (Number.isNaN(parsed.getTime())) return isoOrShort;
  return `${String(parsed.getHours()).padStart(2, '0')}:${String(
    parsed.getMinutes()
  ).padStart(2, '0')}`;
}

export const TripChatDrawer: React.FC<TripChatDrawerProps> = ({
  isOpen,
  onClose,
  orderId,
  viewerRole,
  counterpartName,
  hidePhoneNumber,
  orderMessages,
  legacyChatMessages = [],
  onSendMessage,
  onMarkRead,
}) => {
  const [draft, setDraft] = useState('');
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onMarkReadRef = useRef(onMarkRead);
  onMarkReadRef.current = onMarkRead;

  const quickReplies =
    viewerRole === 'rider' ? RIDER_QUICK_REPLIES : CAPTAIN_QUICK_REPLIES;

  // Strictly bind messages to this orderId/rideId and merge any legacy fallback messages cleanly
  const normalizedMessages = useMemo<OrderMessage[]>(() => {
    const map = new Map<string, OrderMessage>();
    for (const m of orderMessages) {
      if ((m.orderId && m.orderId !== orderId) && m.rideId !== orderId) continue;
      map.set(m.id, m);
    }
    for (const m of legacyChatMessages) {
      if (map.has(m.id)) continue;
      map.set(m.id, {
        id: m.id,
        orderId,
        rideId: orderId,
        senderId: m.senderId || m.sender,
        senderRole:
          m.senderRole ?? (m.sender === 'passenger' ? 'rider' : 'captain'),
        senderName: m.senderName,
        messageText: m.text,
        quickTag: m.quickTag,
        createdAt: m.timestamp,
        isRead: Boolean(m.isRead),
      });
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [orderMessages, legacyChatMessages, orderId]);

  const hasUnreadFromCounterpart = useMemo(
    () => normalizedMessages.some((m) => m.senderRole !== viewerRole && !m.isRead),
    [normalizedMessages, viewerRole]
  );

  useEffect(() => {
    if (!isOpen) return;
    if (hasUnreadFromCounterpart) {
      onMarkReadRef.current?.();
    }
    const timer = setTimeout(() => {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      inputRef.current?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [isOpen, orderId, normalizedMessages.length, hasUnreadFromCounterpart]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setDraft('');
  };

  const isCaptainLight = viewerRole === 'captain';

  return (
    <div
      className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 ${
        isCaptainLight ? 'bg-slate-900/40' : 'bg-slate-950/65'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="محادثة الطلب المباشرة"
    >
      <div className="bg-white w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div
          className={`px-4 py-3.5 flex items-center justify-between gap-3 border-b shrink-0 ${
            isCaptainLight
              ? 'bg-white text-[#0F172A] border-slate-200'
              : 'bg-[#0F172A] text-white border-slate-800'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate">
                {viewerRole === 'rider'
                  ? `محادثة كابتن ${counterpartName}`
                  : `محادثة الراكب ${counterpartName}`}
              </h3>
              <p
                className={`text-[11px] font-mono-num truncate ${
                  isCaptainLight ? 'text-slate-500' : 'text-slate-300'
                }`}
              >
                طلب #{orderId} · شات لحظي مشفر
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق المحادثة"
            className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
              isCaptainLight
                ? 'bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0F172A]'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Privacy Notice Banner */}
        <div
          className={`px-4 py-2 text-[11px] font-bold flex items-center gap-2 border-b shrink-0 ${
            hidePhoneNumber
              ? 'bg-[#B5F329]/20 text-[#0F172A] border-[#B5F329]/45'
              : 'bg-slate-50 text-slate-600 border-slate-200'
          }`}
        >
          {hidePhoneNumber ? (
            <>
              <EyeOff className="w-3.5 h-3.5 text-[#4D7805] shrink-0" />
              <span>
                {viewerRole === 'rider'
                  ? 'رقم هاتفك مخفي عن الكابتن — التواصل يتم عبر الشات الآمن داخل TAWSELA.'
                  : 'الراكب أخفى رقم هاتفه لحماية الخصوصية — تواصل معه مباشرة عبر هذا الشات.'}
              </span>
            </>
          ) : (
            <>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>محادثة مباشرة وموثقة للطلب داخل تطبيق TAWSELA.</span>
            </>
          )}
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAFC] min-h-[220px]">
          {normalizedMessages.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
                  isCaptainLight
                    ? 'bg-[#B5F329] text-[#0F172A]'
                    : 'bg-[#0F172A] text-[#A6E22E]'
                }`}
              >
                <MessageSquare className="w-6 h-6" />
              </div>
              <div className="text-sm font-black text-[#0F172A]">
                ابدأ المحادثة بضغطة واحدة
              </div>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                استخدم الردود السريعة بالأسفل أو اكتب رسالتك لتصل فوراً بدون كشف رقم الهاتف.
              </p>
            </div>
          ) : (
            normalizedMessages.map((msg) => {
              const isMine = msg.senderRole === viewerRole;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`px-3.5 py-2.5 rounded-2xl text-xs font-semibold max-w-[84%] shadow-xs leading-relaxed ${
                      isMine
                        ? isCaptainLight
                          ? 'bg-[#B5F329] border border-[#9FE01E] text-[#0F172A] rounded-tr-xs'
                          : 'bg-[#0F172A] text-white rounded-tr-xs'
                        : 'bg-white border border-slate-200 text-[#0F172A] rounded-tl-xs'
                    }`}
                  >
                    {msg.messageText}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-slate-400 mt-1 px-1 font-mono-num">
                    <span>{msg.senderName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatMessageTime(msg.createdAt)}</span>
                    {isMine && (
                      <span
                        className={msg.isRead ? 'text-[#5D8A0A]' : 'text-slate-400'}
                        title={msg.isRead ? 'تمت القراءة' : 'تم الإرسال'}
                      >
                        {msg.isRead ? (
                          <CheckCheck className="w-3.5 h-3.5 inline" />
                        ) : (
                          <Check className="w-3.5 h-3.5 inline" />
                        )}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={listEndRef} />
        </div>

        {/* One-Tap Egyptian Arabic Quick-Reply Chips */}
        <div className="px-3.5 py-2.5 bg-white border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {quickReplies.map((chip) => (
            <button
              key={chip.tag}
              type="button"
              onClick={() => onSendMessage(chip.text, chip.tag)}
              className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-[#A6E22E]/25 active:scale-95 border border-slate-200 hover:border-[#A6E22E] text-[#0F172A] text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-all"
            >
              {chip.text}
            </button>
          ))}
        </div>

        {/* Message Input */}
        <form
          onSubmit={handleSubmit}
          className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
        >
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              viewerRole === 'rider'
                ? 'اكتب رسالة للكابتن...'
                : 'اكتب رسالة للراكب...'
            }
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F172A]"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="إرسال الرسالة"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#A6E22E] hover:bg-[#95ce24] disabled:bg-slate-200 disabled:text-slate-400 text-[#0F172A] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
