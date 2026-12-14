import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, MoreVertical, PlusSquare, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'drawer';
  tone?: 'lime' | 'dark';
}

const AppleShareIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M12 3v12" />
    <path d="m8 7 4-4 4 4" />
    <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </svg>
);

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  tone = 'lime',
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isIOSSafari,
    guidePlatform,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [isPrompting, setIsPrompting] = useState(false);

  useEffect(() => {
    if (!showGuide || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  useEffect(() => {
    if (isInstalled && showGuide) {
      setShowGuide(false);
    }
  }, [isInstalled, showGuide]);

  // Hide automatically when running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const iconSrc = `${import.meta.env.BASE_URL}pwa-192x192.png`;

  const handleClick = async () => {
    if (isPrompting) return;
    if (isInstallable) {
      setIsPrompting(true);
      try {
        const result = await install();
        if (result === 'unavailable' || result === 'error') {
          setShowGuide(true);
        }
      } finally {
        setIsPrompting(false);
      }
      return;
    }
    setShowGuide(true);
  };

  const guideModal =
    showGuide && typeof document !== 'undefined'
      ? createPortal(
          <div
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
            onClick={() => setShowGuide(false)}
            className="fixed inset-0 z-[9999] bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-white border border-slate-200 p-5 shadow-2xl space-y-4 text-right"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={iconSrc}
                    alt="أيقونة TAWSELA"
                    className="w-11 h-11 rounded-2xl shadow-sm border border-slate-100 shrink-0 object-cover"
                  />
                  <div className="min-w-0">
                    <h3
                      id="pwa-install-guide-title"
                      className="text-sm sm:text-base font-black text-[#0F172A] truncate"
                    >
                      {isIOS
                        ? 'تثبيت TAWSELA على الآيفون والآيباد'
                        : 'تثبيت تطبيق TAWSELA على هاتفك'}
                    </h3>
                    <p className="text-[11px] font-medium text-slate-500">
                      {isIOS
                        ? 'خطوتان سريعتان من متصفح Safari'
                        : 'أضف التطبيق للشاشة الرئيسية للوصول السريع'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="إغلاق"
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Illustrated Steps */}
              {guidePlatform === 'ios' ? (
                <div className="space-y-2.5 bg-slate-50 rounded-2xl p-3.5 border border-slate-200">
                  {/* Step 1 Visual */}
                  <div className="flex items-center gap-3 bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs">
                    <span className="w-6 h-6 rounded-full bg-[#B5F329] text-[#0F172A] text-xs font-black flex items-center justify-center shrink-0">
                      1
                    </span>
                    <div className="flex-1 min-w-0 text-xs font-bold text-[#0F172A] leading-relaxed">
                      اضغط على أيقونة <strong>المشاركة (Share)</strong> في شريط المتصفح
                    </div>
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center shrink-0"
                    >
                      <AppleShareIcon className="w-4.5 h-4.5" />
                    </div>
                  </div>

                  {/* Step 2 Visual */}
                  <div className="flex items-center gap-3 bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs">
                    <span className="w-6 h-6 rounded-full bg-[#B5F329] text-[#0F172A] text-xs font-black flex items-center justify-center shrink-0">
                      2
                    </span>
                    <div className="flex-1 min-w-0 text-xs font-bold text-[#0F172A] leading-relaxed">
                      مرّر للأسفل واختر{' '}
                      <strong>إضافة إلى الصفحة الرئيسية</strong>
                      <span className="block text-[10px] font-semibold text-slate-500 mt-0.5">
                        Add to Home Screen
                      </span>
                    </div>
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-xl bg-[#0F172A] text-[#B5F329] flex items-center justify-center shrink-0"
                    >
                      <PlusSquare className="w-4.5 h-4.5" />
                    </div>
                  </div>

                  {!isIOSSafari && (
                    <p className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-2 leading-snug">
                      ملاحظة: يفضّل فتح الرابط في متصفح <strong>Safari</strong> لتظهر أيقونة الإضافة للشاشة الرئيسية.
                    </p>
                  )}
                </div>
              ) : guidePlatform === 'android_fallback' ? (
                <div className="space-y-2.5 bg-slate-50 rounded-2xl p-3.5 border border-slate-200">
                  <div className="flex items-center gap-3 bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs">
                    <span className="w-6 h-6 rounded-full bg-[#B5F329] text-[#0F172A] text-xs font-black flex items-center justify-center shrink-0">
                      1
                    </span>
                    <div className="flex-1 min-w-0 text-xs font-bold text-[#0F172A] leading-relaxed">
                      اضغط على قائمة المتصفح <strong>(⋮)</strong> أو أيقونة المشاركة في الشريط
                    </div>
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 text-[#0F172A] flex items-center justify-center shrink-0"
                    >
                      <MoreVertical className="w-4.5 h-4.5" />
                    </div>
                  </div>

                  <div className="flex items-center gap-3 bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs">
                    <span className="w-6 h-6 rounded-full bg-[#B5F329] text-[#0F172A] text-xs font-black flex items-center justify-center shrink-0">
                      2
                    </span>
                    <div className="flex-1 min-w-0 text-xs font-bold text-[#0F172A] leading-relaxed">
                      اختر <strong>تثبيت التطبيق</strong> أو{' '}
                      <strong>الإضافة إلى الشاشة الرئيسية</strong>
                      <span className="block text-[10px] font-semibold text-slate-500 mt-0.5">
                        Install app / Add to Home screen
                      </span>
                    </div>
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-xl bg-[#0F172A] text-[#B5F329] flex items-center justify-center shrink-0"
                    >
                      <Smartphone className="w-4.5 h-4.5" />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 bg-slate-50 rounded-2xl p-3.5 border border-slate-200">
                  <div className="flex items-center gap-3 bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs">
                    <span className="w-6 h-6 rounded-full bg-[#B5F329] text-[#0F172A] text-xs font-black flex items-center justify-center shrink-0">
                      1
                    </span>
                    <div className="flex-1 min-w-0 text-xs font-bold text-[#0F172A] leading-relaxed">
                      افتح قائمة المتصفح أو أيقونة المشاركة / التثبيت في شريط العنوان
                    </div>
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center shrink-0"
                    >
                      <AppleShareIcon className="w-4.5 h-4.5" />
                    </div>
                  </div>

                  <div className="flex items-center gap-3 bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs">
                    <span className="w-6 h-6 rounded-full bg-[#B5F329] text-[#0F172A] text-xs font-black flex items-center justify-center shrink-0">
                      2
                    </span>
                    <div className="flex-1 min-w-0 text-xs font-bold text-[#0F172A] leading-relaxed">
                      اختر <strong>تثبيت TAWSELA</strong> أو{' '}
                      <strong>إضافة إلى الصفحة الرئيسية / Dock</strong>
                    </div>
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-xl bg-[#0F172A] text-[#B5F329] flex items-center justify-center shrink-0"
                    >
                      <PlusSquare className="w-4.5 h-4.5" />
                    </div>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center gap-2">
                {isInstallable && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await install();
                      if (res === 'accepted') setShowGuide(false);
                    }}
                    className="flex-1 h-11 rounded-2xl bg-[#B5F329] hover:bg-[#a6e61a] text-[#0F172A] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>تثبيت الآن</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className={`${
                    isInstallable ? 'px-5' : 'w-full'
                  } h-11 rounded-2xl bg-[#0F172A] hover:bg-slate-800 text-[#B5F329] text-xs font-black cursor-pointer`}
                >
                  حسناً، فهمت
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      {variant === 'drawer' ? (
        <button
          type="button"
          onClick={handleClick}
          disabled={isPrompting}
          className="w-full px-3 py-2.5 rounded-xl bg-[#B5F329]/25 hover:bg-[#B5F329]/40 border border-[#7DB514]/50 flex items-center justify-between gap-2.5 text-xs font-black text-[#0F172A] cursor-pointer transition-colors disabled:opacity-60"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <img
              src={iconSrc}
              alt="أيقونة TAWSELA"
              className="w-8 h-8 rounded-lg shrink-0 object-cover"
            />
            <span className="truncate">تثبيت التطبيق على الموبايل</span>
          </span>
          <span className="px-2 py-1 rounded-lg bg-[#0F172A] text-[#B5F329] text-[10px] font-black flex items-center gap-1 shrink-0">
            <Download className="w-3 h-3" />
            <span>{isPrompting ? 'جاري...' : 'تثبيت'}</span>
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          disabled={isPrompting}
          title="تثبيت تطبيق TAWSELA على الموبايل"
          className={`flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap shrink-0 cursor-pointer transition-all disabled:opacity-60 ${
            tone === 'dark'
              ? 'bg-[#0F172A] hover:bg-slate-800 text-white shadow-[0_8px_18px_-4px_rgba(11,18,32,0.32)]'
              : 'bg-[#B5F329] hover:bg-[#a6e61a] text-[#0F172A] shadow-xs'
          }`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{isPrompting ? 'جاري التثبيت...' : 'تثبيت التطبيق'}</span>
        </button>
      )}
      {guideModal}
    </>
  );
};
