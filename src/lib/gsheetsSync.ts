export type GsheetEventType =
  | 'passenger_login'
  | 'driver_registered'
  | 'driver_doc_reviewed'
  | 'staff_login'
  | 'ride_requested'
  | 'ride_completed'
  | 'delivery_requested'
  | 'delivery_completed'
  | 'delivery_failed_returned'
  | 'sos_emergency'
  | 'wallet_topup'
  | 'connection_test';

export interface GsheetSyncResult {
  ok: boolean;
  mode: 'gsheets' | 'local_fallback';
  message: string;
}

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
]);

export function resolveGsheetWebhookUrl(settingsUrl?: string): string {
  const fromSettings = (settingsUrl ?? '').trim();
  const fromEnv = (import.meta.env.VITE_GSHEET_WEBHOOK_URL ?? '').trim();
  const candidate = fromSettings || fromEnv;
  return /^https:\/\/[^\s]+/i.test(candidate) ? candidate : '';
}

export function sanitizeBrandLogoUrl(rawUrl?: string): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\/[^\s]+/i.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml|gif);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export async function readImageFileAsDataUrl(
  file: File,
  maxDimension = 960
): Promise<{ ok: true; dataUrl: string; fileName: string } | { ok: false; error: string }> {
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    return {
      ok: false,
      error: 'يرجى اختيار صورة بصيغة PNG أو JPG أو WebP أو SVG فقط.',
    };
  }

  if (file.size > 8 * 1024 * 1024) {
    return {
      ok: false,
      error: 'حجم الملف كبير جداً (الحد الأقصى 8 ميجابايت).',
    };
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(file);
  }).catch(() => '');

  if (!rawDataUrl) {
    return { ok: false, error: 'تعذر قراءة الصورة المحددة.' };
  }

  // Keep SVG untouched if reasonable size
  if (file.type === 'image/svg+xml') {
    if (rawDataUrl.length > 350_000) {
      return { ok: false, error: 'ملف SVG كبير جداً لحفظه محلياً.' };
    }
    return { ok: true, dataUrl: rawDataUrl, fileName: file.name };
  }

  // Compress raster image via Canvas so localStorage remains fast & well within quota
  const compressed = await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const out = canvas.toDataURL('image/webp', 0.8);
        resolve(out.length < rawDataUrl.length ? out : rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });

  if (compressed.length > 1_200_000) {
    return { ok: false, error: 'تعذر ضغط الصورة بما يكفي، اختر صورة أصغر حجماً.' };
  }

  return { ok: true, dataUrl: compressed, fileName: file.name };
}

export async function sendToGoogleSheets(
  webhookUrl: string | undefined,
  eventType: GsheetEventType,
  payload: Record<string, unknown>
): Promise<GsheetSyncResult> {
  const targetUrl = resolveGsheetWebhookUrl(webhookUrl);
  if (!targetUrl) {
    return {
      ok: false,
      mode: 'local_fallback',
      message: 'لا يوجد رابط Google Sheets مُفعّل — تم الحفظ محلياً في المتصفح.',
    };
  }

  const body = JSON.stringify({
    app: 'Twsila',
    management: 'إدارة أحمد عبدالحميد',
    region: 'كفر الشيخ',
    eventType,
    timestamp: new Date().toISOString(),
    ...payload,
  });

  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body,
    });

    if (!res.ok) {
      return {
        ok: false,
        mode: 'local_fallback',
        message: `استجاب Google Sheets برمز ${res.status} — تم الحفظ محلياً.`,
      };
    }

    return {
      ok: true,
      mode: 'gsheets',
      message: 'تمت المزامنة مع Google Sheets بنجاح.',
    };
  } catch {
    // Fallback with no-cors in case Apps Script redirects without CORS headers
    try {
      await fetch(targetUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body,
      });
      return {
        ok: true,
        mode: 'gsheets',
        message: 'تم إرسال البيانات إلى Google Sheets.',
      };
    } catch {
      return {
        ok: false,
        mode: 'local_fallback',
        message: 'تعذر الوصول إلى Google Sheets حالياً — تم الحفظ محلياً.',
      };
    }
  }
}

export const GSHEET_APPS_SCRIPT_CODE = `function doPost(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var payload = JSON.parse(e.postData.contents || '{}');
  var sheetName = payload.eventType || 'Twsila_Logs';
  var sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['التاريخ', 'نوع الحدث', 'الاسم / المرجع', 'التفاصيل JSON']);
  }
  sheet.appendRow([
    payload.timestamp || new Date().toISOString(),
    payload.eventType || '',
    payload.name || payload.driverName || payload.passengerName || payload.id || '',
    JSON.stringify(payload)
  ]);
  return ContentService
    .createTextOutput(JSON.stringify({ status: 'ok' }))
    .setMimeType(ContentService.MimeType.JSON);
}`;
