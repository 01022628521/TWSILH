import React, { useEffect, useState } from 'react';
import { sanitizeBrandLogoUrl } from '../lib/gsheetsSync';

interface BrandLogoProps {
  logoUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  theme?: 'dark' | 'light' | 'lime';
  showSubtitle?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  logoUrl,
  size = 'md',
  theme = 'dark',
  showSubtitle = true,
}) => {
  const safeUrl = sanitizeBrandLogoUrl(logoUrl);
  const resolvedLogoSrc = safeUrl || `${import.meta.env.BASE_URL}pwa-192x192.png`;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedLogoSrc]);

  const boxSize =
    size === 'lg' ? 'w-14 h-14 rounded-2xl' : size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-10 h-10 rounded-xl';
  const titleSize =
    size === 'lg' ? 'text-2xl sm:text-3xl' : size === 'sm' ? 'text-base sm:text-lg' : 'text-lg sm:text-xl';
  const subtitleSize =
    size === 'lg' ? 'text-xs sm:text-sm' : size === 'sm' ? 'text-[10px]' : 'text-[11px]';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <div
        className={`${boxSize} overflow-hidden flex items-center justify-center shrink-0 ${
          theme === 'lime'
            ? 'bg-[#0F172A] text-[#B5F329] shadow-[0_6px_16px_rgba(11,18,32,0.22)]'
            : 'bg-[#B5F329] text-slate-950 shadow-sm'
        }`}
      >
        {!imgFailed ? (
          <img
            src={resolvedLogoSrc}
            alt="شعار TAWSELA"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <svg
            viewBox="0 0 40 40"
            fill="none"
            aria-hidden="true"
            className="w-2/3 h-2/3"
          >
            <path
              d="M8 27L16.5 11.5C17.6 9.5 20.4 9.5 21.5 11.5L32 27"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="19" cy="24" r="4.5" fill="currentColor" />
          </svg>
        )}
      </div>

      <div className="flex flex-col leading-tight">
        <span
          dir="ltr"
          className={`${titleSize} font-black tracking-tight ${
            theme === 'dark' ? 'text-white' : 'text-[#0F172A]'
          }`}
        >
          TAWSELA
        </span>
        {showSubtitle && (
          <span
            className={`${subtitleSize} font-bold ${
              theme === 'dark'
                ? 'text-lime-400'
                : theme === 'lime'
                ? 'text-[#0F172A]/80'
                : 'text-slate-600'
            }`}
          >
            مشاوير وتوصيل طرود كفر الشيخ
          </span>
        )}
      </div>
    </div>
  );
};
