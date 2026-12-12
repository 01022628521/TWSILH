import { supabase } from './supabase';

export const CAPTAIN_AVATAR_BUCKET = 'captain-avatars';
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
export const AVATAR_MAX_DIMENSION = 600;
export const AVATAR_JPEG_QUALITY = 0.8;

const ALLOWED_AVATAR_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_AVATAR_EXT = /\.(jpe?g|png|webp)$/i;

export function sanitizeAvatarUrl(rawUrl?: string | null): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export interface CompressedAvatarResult {
  ok: true;
  blob: Blob;
  dataUrl: string;
  fileName: string;
  sizeKb: number;
}

export type AvatarProcessError = {
  ok: false;
  error: string;
};

export async function compressCaptainAvatarFile(
  file: File
): Promise<CompressedAvatarResult | AvatarProcessError> {
  const mimeLower = (file.type || '').toLowerCase();
  const hasValidMime = ALLOWED_AVATAR_MIME.has(mimeLower);
  const hasValidExt = !mimeLower && ALLOWED_AVATAR_EXT.test(file.name || '');

  if (!hasValidMime && !hasValidExt) {
    return {
      ok: false,
      error: 'يرجى اختيار صورة شخصية صالحة بصيغة JPG أو PNG أو WEBP فقط.',
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      error: 'ملف الصورة فارغ أو تالف، يرجى اختيار صورة أخرى.',
    };
  }

  if (file.size > MAX_AVATAR_BYTES) {
    return {
      ok: false,
      error: 'حجم الصورة يتجاوز الحد الأقصى المسموح به (5 ميجابايت).',
    };
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('read_error'));
    reader.readAsDataURL(file);
  }).catch(() => '');

  if (!rawDataUrl) {
    return { ok: false, error: 'تعذر قراءة الصورة المختارة، يرجى المحاولة مرة أخرى.' };
  }

  const compressed = await new Promise<{ blob: Blob | null; dataUrl: string } | null>(
    (resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const naturalW = img.naturalWidth || img.width || 1;
          const naturalH = img.naturalHeight || img.height || 1;
          const scale = Math.min(1, AVATAR_MAX_DIMENSION / Math.max(naturalW, naturalH));
          const width = Math.max(1, Math.round(naturalW * scale));
          const height = Math.max(1, Math.round(naturalH * scale));

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }

          // Fill white background so PNG/WEBP transparency encodes cleanly as JPEG
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const jpegDataUrl = canvas.toDataURL('image/jpeg', AVATAR_JPEG_QUALITY);
          canvas.toBlob(
            (blob) => {
              resolve({ blob, dataUrl: jpegDataUrl });
            },
            'image/jpeg',
            AVATAR_JPEG_QUALITY
          );
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = rawDataUrl;
    }
  );

  if (!compressed || !sanitizeAvatarUrl(compressed.dataUrl)) {
    return {
      ok: false,
      error: 'تعذر معالجة الصورة المرفوعة، تأكد من أنها صورة JPG أو PNG أو WEBP سليمة.',
    };
  }

  const finalBlob =
    compressed.blob ??
    (await fetch(compressed.dataUrl)
      .then((r) => r.blob())
      .catch(() => new Blob([], { type: 'image/jpeg' })));

  const sizeKb = Math.max(
    1,
    Math.round((finalBlob.size > 0 ? finalBlob.size : compressed.dataUrl.length * 0.75) / 1024)
  );

  return {
    ok: true,
    blob: finalBlob,
    dataUrl: compressed.dataUrl,
    fileName: file.name || `captain-avatar-${Date.now()}.jpg`,
    sizeKb,
  };
}

export async function uploadCaptainAvatarToStorage(
  compressed: { blob: Blob; dataUrl: string },
  captainHint = 'captain'
): Promise<{
  avatarUrl: string;
  storageMode: 'supabase_storage' | 'data_url_fallback';
}> {
  const safeFallback = sanitizeAvatarUrl(compressed.dataUrl);

  if (!supabase || compressed.blob.size <= 0) {
    return { avatarUrl: safeFallback, storageMode: 'data_url_fallback' };
  }

  try {
    const cleanSlug =
      captainHint
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 24) || 'captain';
    const rand = Math.random().toString(36).slice(2, 8);
    const objectPath = `captains/${cleanSlug}-${Date.now()}-${rand}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from(CAPTAIN_AVATAR_BUCKET)
      .upload(objectPath, compressed.blob, {
        contentType: 'image/jpeg',
        cacheControl: '31536000',
        upsert: true,
      });

    if (uploadError) {
      return { avatarUrl: safeFallback, storageMode: 'data_url_fallback' };
    }

    const { data } = supabase.storage
      .from(CAPTAIN_AVATAR_BUCKET)
      .getPublicUrl(objectPath);

    const publicUrl = sanitizeAvatarUrl(data?.publicUrl);
    if (!publicUrl) {
      return { avatarUrl: safeFallback, storageMode: 'data_url_fallback' };
    }

    return { avatarUrl: publicUrl, storageMode: 'supabase_storage' };
  } catch {
    return { avatarUrl: safeFallback, storageMode: 'data_url_fallback' };
  }
}
