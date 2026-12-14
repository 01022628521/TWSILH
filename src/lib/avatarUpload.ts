import { supabase } from './supabase';

export const TWSILH_ASSETS_BUCKET = 'twsilh-assets';
export const CAPTAIN_AVATAR_BUCKET = TWSILH_ASSETS_BUCKET;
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
  if (/^data:image\/(jpeg|jpg|png|webp|svg\+xml|gif);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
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

export async function compressImageFile(
  file: File,
  maxDimension = AVATAR_MAX_DIMENSION,
  allowSvg = false
): Promise<CompressedAvatarResult | AvatarProcessError> {
  const mimeLower = (file.type || '').toLowerCase();
  const isSvg = mimeLower === 'image/svg+xml' || /\.svg$/i.test(file.name || '');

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

  if (allowSvg && isSvg) {
    const rawSvgDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('read_error'));
      reader.readAsDataURL(file);
    }).catch(() => '');
    if (!rawSvgDataUrl) {
      return { ok: false, error: 'تعذر قراءة ملف SVG المختار.' };
    }
    return {
      ok: true,
      blob: file,
      dataUrl: rawSvgDataUrl,
      fileName: file.name || `logo-${Date.now()}.svg`,
      sizeKb: Math.max(1, Math.round(file.size / 1024)),
    };
  }

  const hasValidMime = ALLOWED_AVATAR_MIME.has(mimeLower);
  const hasValidExt = !mimeLower && ALLOWED_AVATAR_EXT.test(file.name || '');

  if (!hasValidMime && !hasValidExt) {
    return {
      ok: false,
      error: allowSvg
        ? 'يرجى اختيار صورة صالحة بصيغة JPG أو PNG أو WEBP أو SVG فقط.'
        : 'يرجى اختيار صورة صالحة بصيغة JPG أو PNG أو WEBP فقط.',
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

  const isPng = mimeLower === 'image/png';
  const targetMime = allowSvg && isPng ? 'image/png' : 'image/jpeg';

  const compressed = await new Promise<{ blob: Blob | null; dataUrl: string } | null>(
    (resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const naturalW = img.naturalWidth || img.width || 1;
          const naturalH = img.naturalHeight || img.height || 1;
          const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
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

          if (targetMime === 'image/jpeg') {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, width, height);
          }
          ctx.drawImage(img, 0, 0, width, height);

          const outDataUrl = canvas.toDataURL(targetMime, AVATAR_JPEG_QUALITY);
          canvas.toBlob(
            (blob) => {
              resolve({ blob, dataUrl: outDataUrl });
            },
            targetMime,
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
      .catch(() => new Blob([], { type: targetMime })));

  const sizeKb = Math.max(
    1,
    Math.round((finalBlob.size > 0 ? finalBlob.size : compressed.dataUrl.length * 0.75) / 1024)
  );

  return {
    ok: true,
    blob: finalBlob,
    dataUrl: compressed.dataUrl,
    fileName: file.name || `image-${Date.now()}.${targetMime === 'image/png' ? 'png' : 'jpg'}`,
    sizeKb,
  };
}

export async function compressCaptainAvatarFile(
  file: File
): Promise<CompressedAvatarResult | AvatarProcessError> {
  return compressImageFile(file, AVATAR_MAX_DIMENSION, false);
}

async function uploadToTwsilhAssetsBucket(
  blob: Blob,
  dataUrlFallback: string,
  folder: 'captains' | 'licenses' | 'id_cards' | 'logos',
  hint: string,
  contentType = 'image/jpeg',
  ext = 'jpg'
): Promise<{
  publicUrl: string;
  storageMode: 'supabase_storage' | 'data_url_fallback';
}> {
  const safeFallback = sanitizeAvatarUrl(dataUrlFallback);

  if (!supabase || blob.size <= 0) {
    return { publicUrl: safeFallback, storageMode: 'data_url_fallback' };
  }

  try {
    const cleanSlug =
      hint
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 24) || folder;
    const rand = Math.random().toString(36).slice(2, 8);
    const objectPath = `${folder}/${cleanSlug}-${Date.now()}-${rand}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(TWSILH_ASSETS_BUCKET)
      .upload(objectPath, blob, {
        contentType,
        cacheControl: '31536000',
        upsert: true,
      });

    if (uploadError) {
      return { publicUrl: safeFallback, storageMode: 'data_url_fallback' };
    }

    const { data } = supabase.storage
      .from(TWSILH_ASSETS_BUCKET)
      .getPublicUrl(objectPath);

    const publicUrl = sanitizeAvatarUrl(data?.publicUrl);
    if (!publicUrl) {
      return { publicUrl: safeFallback, storageMode: 'data_url_fallback' };
    }

    return { publicUrl, storageMode: 'supabase_storage' };
  } catch {
    return { publicUrl: safeFallback, storageMode: 'data_url_fallback' };
  }
}

export async function uploadCaptainAvatarToStorage(
  compressed: { blob: Blob; dataUrl: string },
  captainHint = 'captain'
): Promise<{
  avatarUrl: string;
  storageMode: 'supabase_storage' | 'data_url_fallback';
}> {
  const res = await uploadToTwsilhAssetsBucket(
    compressed.blob,
    compressed.dataUrl,
    'captains',
    captainHint,
    'image/jpeg',
    'jpg'
  );
  return { avatarUrl: res.publicUrl, storageMode: res.storageMode };
}

export async function uploadCaptainDocumentToStorage(
  file: File,
  phoneHint = 'doc',
  docType: 'id_front' | 'id_back' | 'license' = 'license'
): Promise<
  | {
      ok: true;
      publicUrl: string;
      fileName: string;
      storageMode: 'supabase_storage' | 'data_url_fallback';
    }
  | { ok: false; error: string }
> {
  const compressed = await compressImageFile(file, 960, false);
  if (!compressed.ok) {
    return { ok: false, error: compressed.error };
  }
  const folder = docType === 'license' ? 'licenses' : 'id_cards';
  const uploaded = await uploadToTwsilhAssetsBucket(
    compressed.blob,
    compressed.dataUrl,
    folder,
    `${phoneHint}_${docType}`,
    'image/jpeg',
    'jpg'
  );
  return {
    ok: true,
    publicUrl: uploaded.publicUrl,
    fileName: compressed.fileName,
    storageMode: uploaded.storageMode,
  };
}

export async function uploadDriverLicenseToStorage(
  file: File,
  phoneHint = 'license'
): Promise<
  | {
      ok: true;
      publicUrl: string;
      fileName: string;
      storageMode: 'supabase_storage' | 'data_url_fallback';
    }
  | { ok: false; error: string }
> {
  return uploadCaptainDocumentToStorage(file, phoneHint, 'license');
}

export async function uploadBrandLogoToStorage(
  file: File
): Promise<
  | {
      ok: true;
      publicUrl: string;
      fileName: string;
      storageMode: 'supabase_storage' | 'data_url_fallback';
    }
  | { ok: false; error: string }
> {
  const compressed = await compressImageFile(file, 512, true);
  if (!compressed.ok) {
    return { ok: false, error: compressed.error };
  }
  const isSvg = compressed.dataUrl.startsWith('data:image/svg+xml');
  const isPng = compressed.dataUrl.startsWith('data:image/png');
  const contentType = isSvg ? 'image/svg+xml' : isPng ? 'image/png' : 'image/jpeg';
  const ext = isSvg ? 'svg' : isPng ? 'png' : 'jpg';
  const uploaded = await uploadToTwsilhAssetsBucket(
    compressed.blob,
    compressed.dataUrl,
    'logos',
    'twsilh-brand',
    contentType,
    ext
  );
  return {
    ok: true,
    publicUrl: uploaded.publicUrl,
    fileName: compressed.fileName,
    storageMode: uploaded.storageMode,
  };
}
