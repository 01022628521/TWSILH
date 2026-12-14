import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  CheckCircle2,
  Headphones,
  ImagePlus,
  Loader2,
  RotateCcw,
  Search,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import {
  CompressedSupportImageResult,
  compressSupportAttachmentFile,
  sanitizeSupportAttachmentUrl,
  uploadSupportAttachmentToStorage,
} from '../lib/supportAttachment';
import { SupportMessage, SupportThread } from '../types';

export interface AdminSupportInboxProps {
  threads: SupportThread[];
  messagesByThreadId: Record<string, SupportMessage[]>;
  adminName?: string;
  onSendReply: (payload: {
    threadId: string;
    messageText: string;
    attachmentUrl?: string;
    senderName?: string;
  }) => void;
  onMarkThreadRead: (threadId: string) => void;
  onResolveThread: (threadId: string) => void;
  onReopenThread?: (threadId: string) => void;
}

const ADMIN_QUICK_TEMPLATES = [
  'أهلاً بك، جاري مراجعة طلبك والرد عليك فوراً',
  'تم التواصل مع الكابتن ومتابعة المشوار',
  'تم مراجعة النقاط/المحفظة وتحديث الحالة',
  'تم حل المشكلة، هل تحتاج أي مساعدة أخرى؟',
];

function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const AdminSupportInbox: React.FC<AdminSupportInboxProps> = ({
  threads,
  messagesByThreadId,
  adminName = 'إدارة TAWSELA',
  onSendReply,
  onMarkThreadRead,
  onResolveThread,
  onReopenThread,
}) => {
  const [roleFilter, setRoleFilter] = useState<'all' | 'rider' | 'captain'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedThreadId, setSelectedThreadId] = useState<string>('');
  const [replyText, setReplyText] = useState('');
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null);
  const [compressedAttachment, setCompressedAttachment] =
    useState<CompressedSupportImageResult | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const onMarkThreadReadRef = useRef(onMarkThreadRead);
  onMarkThreadReadRef.current = onMarkThreadRead;

  const totalUnreadForAdmin = useMemo(
    () => threads.reduce((sum, t) => sum + (t.unreadForAdmin || 0), 0),
    [threads]
  );

  const openThreadsCount = useMemo(
    () => threads.filter((t) => t.status === 'open').length,
    [threads]
  );

  const resolvedThreadsCount = useMemo(
    () => threads.filter((t) => t.status === 'resolved').length,
    [threads]
  );

  const riderThreadsCount = useMemo(
    () => threads.filter((t) => t.userRole === 'rider').length,
    [threads]
  );

  const captainThreadsCount = useMemo(
    () => threads.filter((t) => t.userRole === 'captain').length,
    [threads]
  );

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...threads]
      .sort((a, b) => {
        if ((b.unreadForAdmin || 0) !== (a.unreadForAdmin || 0)) {
          return (b.unreadForAdmin || 0) - (a.unreadForAdmin || 0);
        }
        return (
          Date.parse(b.lastMessageAt || b.createdAt) -
          Date.parse(a.lastMessageAt || a.createdAt)
        );
      })
      .filter((t) => {
        if (roleFilter !== 'all' && t.userRole !== roleFilter) return false;
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (q) {
          const hay = `${t.userName} ${t.userPhone} ${t.subjectCategory} ${
            t.orderId || ''
          } ${t.lastMessagePreview}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [threads, roleFilter, statusFilter, searchQuery]);

  const activeThread = useMemo(
    () =>
      filteredThreads.find((t) => t.id === selectedThreadId) ||
      threads.find((t) => t.id === selectedThreadId) ||
      filteredThreads[0] ||
      null,
    [filteredThreads, threads, selectedThreadId]
  );

  const activeMessages = useMemo(() => {
    if (!activeThread) return [];
    const list = messagesByThreadId[activeThread.id] || [];
    return [...list].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
    );
  }, [activeThread, messagesByThreadId]);

  const hasUnreadForAdmin = useMemo(
    () =>
      Boolean(
        activeThread &&
          ((activeThread.unreadForAdmin || 0) > 0 ||
            activeMessages.some((m) => m.senderRole !== 'admin' && !m.isRead))
      ),
    [activeThread, activeMessages]
  );

  useEffect(() => {
    if (!activeThread) return;
    if (selectedThreadId !== activeThread.id) {
      setSelectedThreadId(activeThread.id);
    }
    if (hasUnreadForAdmin) {
      onMarkThreadReadRef.current?.(activeThread.id);
    }
  }, [activeThread, selectedThreadId, hasUnreadForAdmin]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeMessages.length, activeThread?.id]);

  const handleAttachmentPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttachmentError(null);
    try {
      const compressed = await compressSupportAttachmentFile(file);
      if (compressed.ok === false) {
        setAttachmentError(compressed.error);
        return;
      }
      setCompressedAttachment(compressed);
      setAttachmentPreviewUrl(compressed.dataUrl);
    } catch (err) {
      setAttachmentError(
        err instanceof Error ? err.message : 'تعذر تجهيز الصورة المرفقة'
      );
    }
  };

  const clearAttachment = () => {
    setCompressedAttachment(null);
    setAttachmentPreviewUrl(null);
    setAttachmentError(null);
  };

  const handleSend = async (overrideText?: string) => {
    if (!activeThread) return;
    const text = (overrideText ?? replyText).trim();
    if (!text && !attachmentPreviewUrl) return;
    setIsSending(true);
    setAttachmentError(null);
    try {
      let finalAttachmentUrl: string | undefined;
      if (attachmentPreviewUrl) {
        if (compressedAttachment) {
          const uploaded = await uploadSupportAttachmentToStorage(
            compressedAttachment,
            activeThread.id
          );
          finalAttachmentUrl = uploaded.attachmentUrl || undefined;
        } else {
          finalAttachmentUrl =
            sanitizeSupportAttachmentUrl(attachmentPreviewUrl) || undefined;
        }
      }

      onSendReply({
        threadId: activeThread.id,
        messageText: text || 'مرفق صورة من الإدارة',
        attachmentUrl: finalAttachmentUrl,
        senderName: adminName,
      });

      if (!overrideText) {
        setReplyText('');
      }
      clearAttachment();
    } finally {
      setIsSending(false);
    }
  };

  return (
    <section
      id="admin-support-inbox"
      className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs"
      dir="rtl"
    >
      {/* Top Header */}
      <div className="p-4 sm:p-5 bg-[#0B1220] text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#B5F329] text-[#0B1220] flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black text-white">
                رسائل الإدارة — الركاب والكباتن
              </h2>
              {totalUnreadForAdmin > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#B5F329] text-[#0B1220] text-[11px] font-black font-mono-num">
                  {totalUnreadForAdmin} غير مقروء
                </span>
              )}
              <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-bold font-mono-num">
                {openThreadsCount} مفتوحة
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              تواصل فوري مباشر مع الركاب والكباتن ومتابعة المشاوير والشكاوى والمحافظ لحظياً
            </p>
          </div>
        </div>

        {/* Role & Status Filters */}
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800 flex-wrap">
            {(
              [
                { id: 'all', label: `الكل (${threads.length})` },
                { id: 'rider', label: `الركاب (${riderThreadsCount})` },
                { id: 'captain', label: `الكباتن (${captainThreadsCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={`min-h-[34px] px-2.5 sm:px-3 rounded-lg text-xs font-black transition-colors cursor-pointer ${
                  roleFilter === tab.id
                    ? 'bg-[#B5F329] text-[#0B1220]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800 flex-wrap">
            {(
              [
                { id: 'all', label: `الكل (${threads.length})` },
                { id: 'open', label: `مفتوحة (${openThreadsCount})` },
                { id: 'resolved', label: `محلولة (${resolvedThreadsCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[34px] px-2.5 sm:px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-[#0B1220]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Split Inbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[460px]">
        {/* Left / Thread List */}
        <div className="lg:col-span-5 min-w-0 border-b lg:border-b-0 lg:border-l border-slate-200 flex flex-col bg-slate-50/70">
          <div className="p-3 border-b border-slate-200 bg-white">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالاسم، الهاتف، التصنيف، أو رقم الطلب..."
                className="w-full h-10 pr-9 pl-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0B1220]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto max-h-[430px] divide-y divide-slate-200/80">
            {filteredThreads.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 space-y-1.5">
                <Headphones className="w-7 h-7 text-slate-300 mx-auto" />
                <div className="font-bold text-slate-700">لا توجد محادثات مطابقة</div>
                <p>سيظهر أي استفسار جديد من الركاب أو الكباتن هنا فوراً.</p>
              </div>
            ) : (
              filteredThreads.map((thread) => {
                const isSelected = activeThread?.id === thread.id;
                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      setSelectedThreadId(thread.id);
                      if ((thread.unreadForAdmin || 0) > 0) {
                        onMarkThreadReadRef.current?.(thread.id);
                      }
                    }}
                    className={`w-full text-right p-3.5 transition-colors cursor-pointer block ${
                      isSelected
                        ? 'bg-[#0B1220] text-white'
                        : thread.unreadForAdmin > 0
                        ? 'bg-[#B5F329]/12 hover:bg-[#B5F329]/20'
                        : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-xs font-black truncate ${
                              isSelected ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            {thread.userName}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                              thread.userRole === 'captain'
                                ? isSelected
                                  ? 'bg-[#B5F329] text-[#0B1220]'
                                  : 'bg-slate-900 text-[#B5F329]'
                                : isSelected
                                ? 'bg-slate-700 text-slate-100'
                                : 'bg-slate-200 text-slate-800'
                            }`}
                          >
                            {thread.userRole === 'captain' ? 'كابتن' : 'راكب'}
                          </span>
                          {thread.status === 'resolved' && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              محلولة
                            </span>
                          )}
                        </div>
                        <div
                          className={`text-[11px] mt-0.5 flex items-center gap-1.5 flex-wrap ${
                            isSelected ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          <span className="font-bold">{thread.subjectCategory}</span>
                          {thread.orderId && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-mono-num font-bold ${
                                  isSelected ? 'text-[#B5F329]' : 'text-[#0B1220]'
                                }`}
                              >
                                #{thread.orderId}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`text-[10px] font-mono-num ${
                            isSelected ? 'text-slate-400' : 'text-slate-400'
                          }`}
                        >
                          {formatShortTime(thread.lastMessageAt || thread.createdAt)}
                        </span>
                        {thread.unreadForAdmin > 0 && (
                          <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#B5F329] text-[#0B1220] text-[10px] font-black font-mono-num flex items-center justify-center">
                            {thread.unreadForAdmin}
                          </span>
                        )}
                      </div>
                    </div>

                    <p
                      className={`text-xs mt-1.5 line-clamp-1 ${
                        isSelected ? 'text-slate-200' : 'text-slate-600'
                      }`}
                    >
                      {thread.lastMessagePreview || 'بدأت المحادثة'}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right / Active Conversation */}
        <div className="lg:col-span-7 min-w-0 flex flex-col bg-white">
          {!activeThread ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500 space-y-2">
              <Headphones className="w-10 h-10 text-slate-300" />
              <div className="text-sm font-black text-slate-700">
                اختر محادثة من القائمة للمتابعة والرد
              </div>
              <p className="text-xs max-w-sm">
                تظهر هنا رسائل الركاب والكباتن الفورية مع أرقام الطلبات والصور المرفقة.
              </p>
            </div>
          ) : (
            <>
              {/* Thread Detail Header */}
              <div className="p-3.5 sm:px-5 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-black text-slate-900">
                      {activeThread.userName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#0B1220] text-[#B5F329] text-[10px] font-black">
                      {activeThread.userRole === 'captain' ? 'كابتن' : 'راكب'}
                    </span>
                    {activeThread.userPhone && (
                      <span className="text-xs font-mono-num text-slate-600" dir="ltr">
                        {activeThread.userPhone}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-600 flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold">{activeThread.subjectCategory}</span>
                    {activeThread.orderId && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="px-2 py-0.5 rounded bg-[#B5F329]/25 text-[#0B1220] font-mono-num font-black">
                          طلب #{activeThread.orderId}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeThread.status === 'open' ? (
                    <button
                      type="button"
                      onClick={() => onResolveThread(activeThread.id)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>تم الحل (Resolve)</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onReopenThread?.(activeThread.id)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-[#B5F329] text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>إعادة فتح</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Messages Feed */}
              <div className="flex-1 overflow-y-auto max-h-[320px] p-4 space-y-2.5 bg-slate-50/40">
                {activeMessages.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    لا توجد رسائل في هذه المحادثة بعد.
                  </div>
                ) : (
                  activeMessages.map((msg) => {
                    const isAdminMsg = msg.senderRole === 'admin';
                    const safeImg = msg.attachmentUrl
                      ? sanitizeSupportAttachmentUrl(msg.attachmentUrl)
                      : null;
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isAdminMsg ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 space-y-1.5 shadow-xs ${
                            isAdminMsg
                              ? 'bg-[#0B1220] text-white rounded-tl-sm'
                              : 'bg-white text-slate-900 border border-slate-200 rounded-tr-sm'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[10px]">
                            <span
                              className={`font-black ${
                                isAdminMsg ? 'text-[#B5F329]' : 'text-slate-500'
                              }`}
                            >
                              {isAdminMsg ? (
                                <span className="inline-flex items-center gap-1">
                                  <UserCheck className="w-3 h-3" />
                                  <span>{msg.senderName || adminName}</span>
                                </span>
                              ) : (
                                activeThread.userName
                              )}
                            </span>
                            <span
                              className={`font-mono-num flex items-center gap-1 ${
                                isAdminMsg ? 'text-slate-400' : 'text-slate-400'
                              }`}
                            >
                              {formatShortTime(msg.createdAt)}
                              {isAdminMsg &&
                                (msg.isRead ? (
                                  <CheckCheck className="w-3 h-3 text-[#B5F329]" />
                                ) : (
                                  <Check className="w-3 h-3 text-slate-400" />
                                ))}
                            </span>
                          </div>

                          <p className="text-xs leading-relaxed whitespace-pre-wrap break-words">
                            {msg.messageText}
                          </p>

                          {safeImg && (
                            <button
                              type="button"
                              onClick={() => setZoomedImageUrl(safeImg)}
                              className="block rounded-xl overflow-hidden border border-slate-300/40 cursor-zoom-in"
                            >
                              <img
                                src={safeImg}
                                alt="مرفق المحادثة"
                                referrerPolicy="no-referrer"
                                className="max-h-44 w-auto object-cover"
                              />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Admin Egyptian Quick-Reply Templates */}
              <div className="px-3.5 py-2 border-t border-slate-200 bg-slate-50 flex items-center gap-1.5 overflow-x-auto">
                {ADMIN_QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() => handleSend(tpl)}
                    disabled={isSending}
                    className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#B5F329]/25 border border-slate-200 hover:border-[#B5F329] text-[11px] font-bold text-slate-800 whitespace-nowrap cursor-pointer transition-colors shrink-0"
                  >
                    {tpl}
                  </button>
                ))}
              </div>

              {/* Attachment Preview & Error */}
              {(attachmentPreviewUrl || attachmentError) && (
                <div className="px-4 py-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
                  {attachmentPreviewUrl ? (
                    <div className="flex items-center gap-2">
                      <img
                        src={attachmentPreviewUrl}
                        alt="معاينة"
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-lg object-cover border border-slate-200"
                      />
                      <span className="text-[11px] font-bold text-slate-700">
                        صورة جاهزة للإرسال
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs font-bold text-rose-600">{attachmentError}</span>
                  )}
                  <button
                    type="button"
                    onClick={clearAttachment}
                    className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Fast Reply Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
                className="p-2.5 sm:p-3 border-t border-slate-200 bg-white flex items-center gap-1.5 sm:gap-2 min-w-0"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/*"
                  onChange={handleAttachmentPick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="إرفاق صورة"
                  className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="اكتب رد الإدارة للراكب أو الكابتن..."
                  className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0B1220]"
                />
                <button
                  type="submit"
                  disabled={isSending || (!replyText.trim() && !attachmentPreviewUrl)}
                  className="min-h-[40px] px-3 sm:px-4 rounded-xl bg-[#0B1220] hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-[#B5F329] text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                >
                  {isSending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>إرسال</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Image Lightbox */}
      {zoomedImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomedImageUrl(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-slate-900 rounded-2xl p-2 border border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomedImageUrl(null)}
              className="absolute top-3 left-3 p-2 rounded-full bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={zoomedImageUrl}
              alt="عرض الصورة"
              referrerPolicy="no-referrer"
              className="w-full max-h-[80vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </section>
  );
};
