import { supabase } from './supabase';

export const SUPPORT_ATTACHMENTS_BUCKET = 'support-attachments';
export const MAX_SUPPORT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const SUPPORT_IMAGE_MAX_DIM = 960;
export const SUPPORT_IMAGE_QUALITY = 0.82;

const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_EXT = /\.(jpe?g|png|webp)$/i;

export function sanitizeSupportAttachmentUrl(rawUrl?: string | null): string {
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

export interface CompressedSupportImageResult {
  ok: true;
  blob: Blob;
  dataUrl: string;
  fileName: string;
  sizeKb: number;
}

export type SupportImageError = {
  ok: false;
  error: string;
};

export async function compressSupportAttachmentFile(
  file: File
): Promise<CompressedSupportImageResult | SupportImageError> {
  const mimeLower = (file.type || '').toLowerCase();
  const hasValidMime = ALLOWED_MIME.has(mimeLower);
  const hasValidExt = !mimeLower && ALLOWED_EXT.test(file.name || '');

  if (!hasValidMime && !hasValidExt) {
    return {
      ok: false,
      error: 'يرجى اختيار صورة صالحة بصيغة JPG أو PNG أو WEBP فقط.',
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      error: 'ملف الصورة فارغ أو غير صالح.',
    };
  }

  if (file.size > MAX_SUPPORT_IMAGE_BYTES) {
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
    return { ok: false, error: 'تعذر قراءة الصورة المختارة.' };
  }

  const compressed = await new Promise<{ blob: Blob | null; dataUrl: string } | null>(
    (resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const naturalW = img.naturalWidth || img.width || 1;
          const naturalH = img.naturalHeight || img.height || 1;
          const scale = Math.min(
            1,
            SUPPORT_IMAGE_MAX_DIM / Math.max(naturalW, naturalH)
          );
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

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const jpegDataUrl = canvas.toDataURL('image/jpeg', SUPPORT_IMAGE_QUALITY);
          canvas.toBlob(
            (blob) => resolve({ blob, dataUrl: jpegDataUrl }),
            'image/jpeg',
            SUPPORT_IMAGE_QUALITY
          );
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = rawDataUrl;
    }
  );

  if (!compressed || !sanitizeSupportAttachmentUrl(compressed.dataUrl)) {
    return {
      ok: false,
      error: 'تعذر معالجة الصورة المرفوعة، تأكد من أنها صورة سليمة.',
    };
  }

  const finalBlob =
    compressed.blob ??
    (await fetch(compressed.dataUrl)
      .then((r) => r.blob())
      .catch(() => new Blob([], { type: 'image/jpeg' })));

  const sizeKb = Math.max(
    1,
    Math.round(
      (finalBlob.size > 0 ? finalBlob.size : compressed.dataUrl.length * 0.75) / 1024
    )
  );

  return {
    ok: true,
    blob: finalBlob,
    dataUrl: compressed.dataUrl,
    fileName: file.name || `support-${Date.now()}.jpg`,
    sizeKb,
  };
}

export async function uploadSupportAttachmentToStorage(
  compressed: { blob: Blob; dataUrl: string },
  threadHint = 'thread'
): Promise<{
  attachmentUrl: string;
  storageMode: 'supabase_storage' | 'data_url_fallback';
}> {
  const safeFallback = sanitizeSupportAttachmentUrl(compressed.dataUrl);

  if (!supabase || compressed.blob.size <= 0) {
    return { attachmentUrl: safeFallback, storageMode: 'data_url_fallback' };
  }

  try {
    const cleanSlug =
      threadHint.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'thread';
    const rand = Math.random().toString(36).slice(2, 8);
    const objectPath = `threads/${cleanSlug}-${Date.now()}-${rand}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from(SUPPORT_ATTACHMENTS_BUCKET)
      .upload(objectPath, compressed.blob, {
        contentType: 'image/jpeg',
        cacheControl: '31536000',
        upsert: true,
      });

    if (uploadError) {
      return { attachmentUrl: safeFallback, storageMode: 'data_url_fallback' };
    }

    const { data } = supabase.storage
      .from(SUPPORT_ATTACHMENTS_BUCKET)
      .getPublicUrl(objectPath);

    const publicUrl = sanitizeSupportAttachmentUrl(data?.publicUrl);
    if (!publicUrl) {
      return { attachmentUrl: safeFallback, storageMode: 'data_url_fallback' };
    }

    return { attachmentUrl: publicUrl, storageMode: 'supabase_storage' };
  } catch {
    return { attachmentUrl: safeFallback, storageMode: 'data_url_fallback' };
  }
}
