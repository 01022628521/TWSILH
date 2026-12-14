import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  CheckCircle2,
  Headphones,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { normalizePhoneInput } from '../lib/authSecurity';
import {
  compressSupportAttachmentFile,
  sanitizeSupportAttachmentUrl,
  uploadSupportAttachmentToStorage,
} from '../lib/supportAttachment';
import { SupportMessage, SupportThread, SupportUserRole } from '../types';

export interface SupportChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole: SupportUserRole;
  userId: string;
  userName: string;
  userPhone: string;
  activeOrderId?: string;
  threads: SupportThread[];
  messagesByThreadId: Record<string, SupportMessage[]>;
  onSendMessage: (payload: {
    threadId?: string;
    userId: string;
    userRole: SupportUserRole;
    userName: string;
    userPhone: string;
    orderId?: string;
    subjectCategory: string;
    senderRole: SupportUserRole;
    messageText: string;
    attachmentUrl?: string;
  }) => string | void;
  onMarkThreadRead: (threadId: string) => void;
  onUpdateThreadTopic?: (threadId: string, subjectCategory: string, orderId?: string) => void;
}

const RIDER_TOPICS = [
  'مشكلة في رحلة/طرد',
  'استفسار عن السعر أو الدفع',
  'إخفاء الرقم أو الأمان',
  'اقتراح أو شكوى',
];

const CAPTAIN_TOPICS = [
  'مشكلة مع عميل أو إلغاء',
  'مشكلة في الكاش (COD) أو المحفظة',
  'تحديث مكاني أو منطقتي',
  'مراجعة النقاط أو الحساب',
];

const RIDER_QUICK_CHIPS = [
  'المشوار اتأخر عن الموعد',
  'عايز أستفسر عن الأجرة والدفع',
  'مشكلة مع الكابتن أو المسار',
  'استفسار عن طرد أو كود التوصيل',
];

const CAPTAIN_QUICK_CHIPS = [
  'العميل مابيردش عند نقطة الالتقاء',
  'حولت رصيد المحفظة ومحتاج تفعيل',
  'مشكلة في عهدة الكاش (COD)',
  'عايز أراجع نقاط الالتزام أو الحساب',
];

function formatTime(iso: string): string {
  if (!iso) return 'الآن';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const SupportChatModal: React.FC<SupportChatModalProps> = ({
  isOpen,
  onClose,
  userRole,
  userId,
  userName,
  userPhone,
  activeOrderId,
  threads,
  messagesByThreadId,
  onSendMessage,
  onMarkThreadRead,
  onUpdateThreadTopic,
}) => {
  const topics = userRole === 'rider' ? RIDER_TOPICS : CAPTAIN_TOPICS;
  const quickChips = userRole === 'rider' ? RIDER_QUICK_CHIPS : CAPTAIN_QUICK_CHIPS;

  const normPhone = normalizePhoneInput(userPhone || '');
  const normUserId = normalizePhoneInput(userId || '');
  const userThreads = useMemo(
    () =>
      threads
        .filter((t) => {
          if (t.userRole !== userRole) return false;
          if (t.userId === userId) return true;
          if (normPhone && normalizePhoneInput(t.userPhone) === normPhone) return true;
          if (
            userRole === 'rider' &&
            normUserId &&
            (normalizePhoneInput(t.userId) === normUserId ||
              normalizePhoneInput(t.userPhone) === normUserId)
          ) {
            return true;
          }
          return false;
        })
        .sort(
          (a, b) =>
            new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
        ),
    [threads, userRole, userId, normPhone, normUserId]
  );

  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [composeNewThread, setComposeNewThread] = useState(false);
  const [selectedTopic, setSelectedTopic] = useState<string>(topics[0]);
  const [linkActiveOrder, setLinkActiveOrder] = useState<boolean>(Boolean(activeOrderId));
  const [draft, setDraft] = useState('');
  const [pendingAttachmentUrl, setPendingAttachmentUrl] = useState<string>('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onMarkThreadReadRef = useRef(onMarkThreadRead);
  onMarkThreadReadRef.current = onMarkThreadRead;

  const activeThread = useMemo(() => {
    if (composeNewThread) return null;
    if (selectedThreadId) {
      const found = userThreads.find((t) => t.id === selectedThreadId);
      if (found) return found;
    }
    return userThreads.find((t) => t.status === 'open') || userThreads[0] || null;
  }, [composeNewThread, selectedThreadId, userThreads]);

  useEffect(() => {
    if (!isOpen) return;
    setLinkActiveOrder(Boolean(activeOrderId));
    setImageError(null);
    if (activeThread) {
      setSelectedTopic(activeThread.subjectCategory || topics[0]);
    } else {
      setSelectedTopic(topics[0]);
    }
  }, [isOpen, activeOrderId, activeThread?.id, topics]);

  const activeMessages = useMemo(() => {
    if (!activeThread) return [];
    const list = messagesByThreadId[activeThread.id] || [];
    return [...list].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [activeThread, messagesByThreadId]);

  const hasUnreadAdminMessages = useMemo(
    () =>
      Boolean(
        activeThread &&
          ((activeThread.unreadForUser || 0) > 0 ||
            activeMessages.some((m) => m.senderRole === 'admin' && !m.isRead))
      ),
    [activeThread, activeMessages]
  );

  useEffect(() => {
    if (!isOpen) return;
    if (activeThread && hasUnreadAdminMessages) {
      onMarkThreadReadRef.current?.(activeThread.id);
    }
    const timer = setTimeout(() => {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      inputRef.current?.focus();
    }, 80);
    return () => clearTimeout(timer);
  }, [isOpen, activeThread?.id, hasUnreadAdminMessages, activeMessages.length]);

  if (!isOpen) return null;

  const effectiveOrderId = activeThread
    ? activeThread.orderId
    : linkActiveOrder
    ? activeOrderId
    : undefined;

  const handleSelectTopic = (topic: string) => {
    setSelectedTopic(topic);
    if (activeThread && activeThread.status === 'open') {
      onUpdateThreadTopic?.(activeThread.id, topic, effectiveOrderId);
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageError(null);
    setUploadingImage(true);
    const compressed = await compressSupportAttachmentFile(file);
    if (!compressed.ok) {
      setUploadingImage(false);
      setImageError(compressed.error);
      return;
    }
    const uploaded = await uploadSupportAttachmentToStorage(
      compressed,
      activeThread?.id || userId
    );
    setUploadingImage(false);
    if (!uploaded.attachmentUrl) {
      setImageError('تعذر تجهيز الصورة المرفقة.');
      return;
    }
    setPendingAttachmentUrl(uploaded.attachmentUrl);
  };

  const dispatchMessage = (textToSend: string) => {
    const cleanText = textToSend.trim();
    const safeAttach = sanitizeSupportAttachmentUrl(pendingAttachmentUrl);
    if (!cleanText && !safeAttach) return;

    const createdOrUsedId = onSendMessage({
      threadId: activeThread && activeThread.status === 'open' ? activeThread.id : undefined,
      userId,
      userRole,
      userName,
      userPhone,
      orderId: linkActiveOrder ? activeOrderId || activeThread?.orderId : activeThread?.orderId,
      subjectCategory: selectedTopic,
      senderRole: userRole,
      messageText: cleanText || 'صورة مرفقة',
      attachmentUrl: safeAttach || undefined,
    });

    if (typeof createdOrUsedId === 'string' && createdOrUsedId) {
      setSelectedThreadId(createdOrUsedId);
    }
    setComposeNewThread(false);
    setDraft('');
    setPendingAttachmentUrl('');
    setImageError(null);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    dispatchMessage(draft);
  };

  const isCaptainLight = userRole === 'captain';

  return (
    <div
      className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 ${
        isCaptainLight ? 'bg-slate-900/40' : 'bg-slate-950/65'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="تواصل مع إدارة TAWSELA"
    >
      <div className="bg-white w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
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
              <Headphones className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate">تواصل مع إدارة TAWSELA</h3>
              <p
                className={`text-[11px] truncate ${
                  isCaptainLight ? 'text-slate-500' : 'text-slate-300'
                }`}
              >
                {userRole === 'rider' ? 'دعم الركاب والطوارئ' : 'دعم الكباتن والتشغيل'} · رد فوري مباشر
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {userThreads.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setComposeNewThread(true);
                  setSelectedThreadId(null);
                  setSelectedTopic(topics[0]);
                  setLinkActiveOrder(Boolean(activeOrderId));
                }}
                className={`min-h-[40px] px-2.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition-colors ${
                  isCaptainLight
                    ? 'bg-[#B5F329] hover:bg-[#A6E22E] text-[#0F172A]'
                    : 'bg-slate-800 hover:bg-slate-700 text-[#A6E22E]'
                }`}
                title="بدء محادثة جديدة"
              >
                <MessageSquarePlus className="w-4 h-4" />
                <span className="hidden sm:inline">محادثة جديدة</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق شات الإدارة"
              className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                isCaptainLight
                  ? 'bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0F172A]'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Thread History Selector (if user has multiple conversations) */}
        {userThreads.length > 1 && (
          <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {userThreads.slice(0, 5).map((t) => {
              const isSelected = !composeNewThread && activeThread?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setComposeNewThread(false);
                    setSelectedThreadId(t.id);
                    if (t.unreadForUser > 0) onMarkThreadRead(t.id);
                  }}
                  className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center gap-1.5 ${
                    isSelected
                      ? isCaptainLight
                        ? 'bg-[#B5F329] text-[#0F172A] border border-[#9FE01E]'
                        : 'bg-[#0F172A] text-[#A6E22E]'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate max-w-[140px]">{t.subjectCategory}</span>
                  {t.unreadForUser > 0 && (
                    <span className="px-1.5 rounded bg-[#A6E22E] text-[#0F172A] text-[10px] font-mono-num font-black">
                      {t.unreadForUser}
                    </span>
                  )}
                  {t.status === 'resolved' && (
                    <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Linked Active Order & Topic Selector Bar */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 text-slate-700 font-bold min-w-0">
              <ShieldCheck className="w-3.5 h-3.5 text-[#5D8A0A] shrink-0" />
              <span className="truncate">
                {effectiveOrderId
                  ? `مرتبط بالطلب #${effectiveOrderId}`
                  : 'استفسار عام للحساب'}
              </span>
            </div>

            {activeOrderId && !activeThread && (
              <button
                type="button"
                onClick={() => setLinkActiveOrder((v) => !v)}
                className={`px-2 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer transition-colors shrink-0 ${
                  linkActiveOrder
                    ? 'bg-[#A6E22E]/30 text-[#0F172A] border border-[#A6E22E]'
                    : 'bg-white text-slate-600 border border-slate-300'
                }`}
              >
                {linkActiveOrder ? `إلغاء ربط #${activeOrderId}` : `ربط بالطلب #${activeOrderId}`}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {topics.map((topic) => {
              const active = selectedTopic === topic;
              return (
                <button
                  key={topic}
                  type="button"
                  onClick={() => handleSelectTopic(topic)}
                  className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold whitespace-nowrap shrink-0 border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#A6E22E] text-[#0F172A] border-[#96d124]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {topic}
                </button>
              );
            })}
          </div>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50 min-h-[220px]">
          {activeThread?.status === 'resolved' && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>تم إغلاق هذه المحادثة (تم الحل)</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setComposeNewThread(true);
                  setSelectedThreadId(null);
                  setSelectedTopic(topics[0]);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black cursor-pointer shrink-0 ${
                  isCaptainLight
                    ? 'bg-[#B5F329] text-[#0F172A]'
                    : 'bg-[#0F172A] text-[#A6E22E]'
                }`}
              >
                فتح محادثة جديدة
              </button>
            </div>
          )}

          {activeMessages.length === 0 ? (
            <div className="py-8 text-center space-y-2.5">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
                  isCaptainLight
                    ? 'bg-[#B5F329] text-[#0F172A]'
                    : 'bg-[#0F172A] text-[#A6E22E]'
                }`}
              >
                <Headphones className="w-6 h-6" />
              </div>
              <div className="text-sm font-black text-[#0F172A]">
                أهلاً {userName.split(' ')[0]} — فريق الإدارة معاك
              </div>
              <p className="text-xs text-slate-600 max-w-xs mx-auto leading-relaxed">
                اختر الموضوع من الأعلى أو اضغط على أي رد سريع بالأسفل، أو أرفق صورة للمشكلة وسنرد عليك فوراً.
              </p>
            </div>
          ) : (
            activeMessages.map((msg) => {
              const isMine = msg.senderRole === userRole;
              const safeImg = sanitizeSupportAttachmentUrl(msg.attachmentUrl);
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`px-3.5 py-2.5 rounded-2xl text-xs font-semibold max-w-[85%] shadow-xs space-y-2 leading-relaxed ${
                      isMine
                        ? isCaptainLight
                          ? 'bg-[#B5F329] border border-[#9FE01E] text-[#0F172A] rounded-tr-xs'
                          : 'bg-[#0F172A] text-white rounded-tr-xs'
                        : 'bg-white border border-slate-200 text-[#0F172A] rounded-tl-xs'
                    }`}
                  >
                    {safeImg && (
                      <button
                        type="button"
                        onClick={() => setZoomImageUrl(safeImg)}
                        className="block rounded-xl overflow-hidden border border-slate-700/30 cursor-pointer"
                      >
                        <img
                          src={safeImg}
                          alt="مرفق المحادثة"
                          referrerPolicy="no-referrer"
                          className="max-h-44 w-auto object-cover rounded-xl"
                        />
                      </button>
                    )}
                    {msg.messageText && <div>{msg.messageText}</div>}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-slate-500 mt-1 px-1 font-mono-num">
                    <span>
                      {msg.senderRole === 'admin'
                        ? 'إدارة TAWSELA'
                        : msg.senderName || userName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTime(msg.createdAt)}</span>
                    {isMine && (
                      <span
                        className={msg.isRead ? 'text-[#5D8A0A]' : 'text-slate-400'}
                        title={msg.isRead ? 'تمت القراءة من الإدارة' : 'تم الإرسال'}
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
        {activeThread?.status !== 'resolved' && (
          <div className="px-3.5 py-2 bg-white border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {quickChips.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => dispatchMessage(chip)}
                className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-[#A6E22E]/25 active:scale-95 border border-slate-200 hover:border-[#A6E22E] text-[#0F172A] text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-all"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        {/* Pending Attachment Preview / Error */}
        {(pendingAttachmentUrl || imageError) && (
          <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
            {pendingAttachmentUrl ? (
              <div className="flex items-center gap-2">
                <img
                  src={pendingAttachmentUrl}
                  alt="معاينة الصورة المرفقة"
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-lg object-cover border border-slate-300"
                />
                <span className="text-[11px] font-bold text-slate-700">
                  صورة جاهزة للإرسال مع الرسالة
                </span>
              </div>
            ) : (
              <span className="text-[11px] font-bold text-rose-600">{imageError}</span>
            )}
            {pendingAttachmentUrl && (
              <button
                type="button"
                onClick={() => setPendingAttachmentUrl('')}
                className="px-2 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-bold cursor-pointer"
              >
                إزالة
              </button>
            )}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
        >
          <label
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#0F172A] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            title="إرفاق صورة أو لقطة شاشة"
          >
            {uploadingImage ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ImagePlus className="w-4 h-4" />
            )}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploadingImage}
              onChange={handleImagePick}
              className="sr-only"
            />
          </label>

          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              activeThread?.status === 'resolved'
                ? 'اكتب هنا لفتح محادثة جديدة مع الإدارة...'
                : 'اكتب رسالتك للإدارة...'
            }
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F172A]"
          />

          <button
            type="submit"
            disabled={!draft.trim() && !pendingAttachmentUrl}
            aria-label="إرسال للإدارة"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#A6E22E] hover:bg-[#95ce24] disabled:bg-slate-200 disabled:text-slate-400 text-[#0F172A] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Image Preview Lightbox */}
      {zoomImageUrl && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/85 flex items-center justify-center p-4"
          onClick={() => setZoomImageUrl(null)}
        >
          <div className="max-w-lg w-full space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setZoomImageUrl(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={zoomImageUrl}
              alt="مرفق مكبر"
              referrerPolicy="no-referrer"
              className="w-full max-h-[80vh] object-contain rounded-2xl border border-slate-700 bg-slate-900"
            />
          </div>
        </div>
      )}
    </div>
  );
};
