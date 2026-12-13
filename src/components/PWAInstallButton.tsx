import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'drawer';
  tone?: 'lime' | 'dark';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  tone = 'lime',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const iconSrc = `${import.meta.env.BASE_URL}pwa-192x192.png`;

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'drawer' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full px-3 py-2.5 rounded-xl bg-[#B5F329]/25 hover:bg-[#B5F329]/40 border border-[#7DB514]/50 flex items-center justify-between gap-2.5 text-xs font-black text-[#0F172A] cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <img
              src={iconSrc}
              alt="أيقونة Twsilh"
              className="w-8 h-8 rounded-lg shrink-0 object-cover"
            />
            <span className="truncate">تثبيت التطبيق على الموبايل</span>
          </span>
          <span className="px-2 py-1 rounded-lg bg-[#0F172A] text-[#B5F329] text-[10px] font-black flex items-center gap-1 shrink-0">
            <Download className="w-3 h-3" />
            <span>تثبيت</span>
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          title="تثبيت تطبيق Twsilh على الموبايل"
          className={`flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap shrink-0 cursor-pointer transition-all ${
            tone === 'dark'
              ? 'bg-[#0F172A] hover:bg-slate-800 text-white shadow-[0_8px_18px_-4px_rgba(11,18,32,0.32)]'
              : 'bg-[#B5F329] hover:bg-[#a6e61a] text-[#0F172A] shadow-xs'
          }`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>تثبيت التطبيق</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img
                  src={iconSrc}
                  alt="أيقونة Twsilh"
                  className="w-10 h-10 rounded-xl shadow-xs"
                />
                <div>
                  <h3 className="text-sm font-black text-[#0F172A]">
                    تثبيت Twsilh على الآيفون
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    سيظهر التطبيق بأيقونته الرسمية على شاشتك
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="إغلاق"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-slate-700 bg-slate-50 rounded-xl p-3.5 border border-slate-200">
              <div className="flex items-center gap-2 font-bold">
                <span className="w-5 h-5 rounded-full bg-[#B5F329] text-[#0F172A] font-black flex items-center justify-center shrink-0">
                  1
                </span>
                <span className="flex items-center gap-1 flex-wrap">
                  اضغط على زر <Share className="w-3.5 h-3.5 inline text-[#0F172A]" />{' '}
                  <strong>مشاركة (Share)</strong> في شريط Safari.
                </span>
              </div>
              <div className="flex items-center gap-2 font-bold">
                <span className="w-5 h-5 rounded-full bg-[#B5F329] text-[#0F172A] font-black flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="flex items-center gap-1 flex-wrap">
                  اختر <Smartphone className="w-3.5 h-3.5 inline text-[#0F172A]" />{' '}
                  <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full h-10 rounded-xl bg-[#0F172A] text-[#B5F329] text-xs font-black cursor-pointer"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
};
