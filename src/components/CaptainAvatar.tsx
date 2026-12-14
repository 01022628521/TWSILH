import React, { useEffect, useState } from 'react';
import { BadgeCheck, ZoomIn } from 'lucide-react';
import { sanitizeAvatarUrl } from '../lib/avatarUpload';

interface CaptainAvatarProps {
  avatarUrl?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  verified?: boolean;
  tone?: 'dark' | 'light';
  onClick?: () => void;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CaptainAvatarProps['size']>, string> = {
  xs: 'w-8 h-8 text-xs',
  sm: 'w-10 h-10 text-sm',
  md: 'w-11 h-11 text-base',
  lg: 'w-12 h-12 text-lg',
  xl: 'w-16 h-16 sm:w-20 sm:h-20 text-xl',
};

const BADGE_CLASSES: Record<NonNullable<CaptainAvatarProps['size']>, string> = {
  xs: 'w-3.5 h-3.5 -bottom-0.5 -left-0.5',
  sm: 'w-4 h-4 -bottom-0.5 -left-0.5',
  md: 'w-4 h-4 -bottom-0.5 -left-0.5',
  lg: 'w-5 h-5 -bottom-0.5 -left-0.5',
  xl: 'w-5 h-5 bottom-0 left-0',
};

export const CaptainAvatar: React.FC<CaptainAvatarProps> = ({
  avatarUrl,
  name,
  size = 'md',
  verified = false,
  tone = 'dark',
  onClick,
  className = '',
}) => {
  const safeUrl = sanitizeAvatarUrl(avatarUrl);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [safeUrl]);

  const initial = (name || 'ك').trim().charAt(0) || 'ك';
  const showImage = Boolean(safeUrl && !imgError);
  const isLight = tone === 'light';

  const inner = (
    <div
      className={`relative inline-flex items-center justify-center rounded-full shrink-0 select-none ${SIZE_CLASSES[size]} ${
        showImage
          ? isLight
            ? 'bg-white ring-2 ring-[#B5F329]'
            : 'bg-slate-900 ring-2 ring-[#A6E22E]'
          : isLight
          ? 'bg-[#B5F329] text-[#0F172A] font-black ring-2 ring-[#9FE01E]'
          : 'bg-[#0F172A] text-[#A6E22E] font-black ring-2 ring-[#A6E22E]/50'
      } ${className}`}
    >
      {showImage ? (
        <img
          src={safeUrl}
          alt={`صورة الكابتن ${name}`}
          onError={() => setImgError(true)}
          className="w-full h-full rounded-full object-cover"
          loading="lazy"
        />
      ) : (
        <span>{initial}</span>
      )}

      {verified && (
        <span
          title="كابتن موثق"
          className={`absolute rounded-full flex items-center justify-center ring-2 ring-white shadow-xs ${
            isLight
              ? 'bg-[#B5F329] text-[#0F172A]'
              : 'bg-[#0F172A] text-[#A6E22E]'
          } ${BADGE_CLASSES[size]}`}
        >
          <BadgeCheck className="w-full h-full p-[1px]" />
        </span>
      )}

      {onClick && showImage && (
        <span
          className={`absolute -top-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center ring-1 ring-white shadow-xs ${
            isLight
              ? 'bg-[#B5F329] text-[#0F172A]'
              : 'bg-[#0F172A]/90 text-[#A6E22E]'
          }`}
        >
          <ZoomIn className="w-3 h-3" />
        </span>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`تكبير صورة الكابتن ${name}`}
        className="inline-flex shrink-0 cursor-pointer transition-transform hover:scale-105 active:scale-95"
      >
        {inner}
      </button>
    );
  }

  return inner;
};
