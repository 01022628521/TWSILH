import type {
  CaptainPenaltyLog,
  Driver,
  DriverOffer,
  RegistrationApprovalRequest,
  RideRequest,
  SupportMessage,
  SupportThread,
} from '../types';

export const GSHEET_TABS = {
  USERS_AND_CAPTAINS: 'المستخدمين_والكباتن',
  ORDERS_AND_TRIPS: 'الرحلات_والطلبات',
  PRICE_BIDS: 'عروض_الأسعار',
  PENALTY_LOGS: 'سجل_النقاط_والجزاءات',
  ORDER_CHATS: 'محادثات_الطلبات',
  SUPPORT_MESSAGES: 'رسائل_الدعم_والإدارة',
  FINANCE_AND_SYSTEM_LOGS: 'سجل_الحركات_المالية_والنظام',
} as const;

export type GsheetTabName = (typeof GSHEET_TABS)[keyof typeof GSHEET_TABS];

export type GsheetSyncAction = 'APPEND' | 'UPSERT_BY_ID' | 'PING';

export interface GsheetSyncPayload {
  action: GsheetSyncAction;
  sheetName: GsheetTabName | string;
  rowId: string;
  timestamp: string;
  data: Record<string, string | number | boolean>;
}

interface QueuedSyncItem {
  queueId: string;
  payload: GsheetSyncPayload;
  attempts: number;
  enqueuedAt: string;
  lastError?: string;
}

export type GsheetConnectionState =
  | 'connected'
  | 'syncing'
  | 'queued'
  | 'unconfigured'
  | 'error';

export interface GsheetSyncStatusSnapshot {
  state: GsheetConnectionState;
  webhookConfigured: boolean;
  pendingCount: number;
  lastSyncAt: string | null;
  lastSheetName: string | null;
  lastError: string | null;
  totalSyncedSession: number;
}

const RETRY_QUEUE_STORAGE_KEY = 'twsilh_gsheet_retry_queue_v1';
const LAST_SYNC_STORAGE_KEY = 'twsilh_gsheet_last_sync_v1';
const MAX_QUEUE_SIZE = 200;

let webhookOverrideUrl = '';
let isFlushingQueue = false;
let flushTimerStarted = false;
let lastSyncAtCache: string | null = null;
let lastSheetNameCache: string | null = null;
let lastErrorCache: string | null = null;
let totalSyncedSession = 0;

try {
  const savedMeta = localStorage.getItem(LAST_SYNC_STORAGE_KEY);
  if (savedMeta) {
    const parsed = JSON.parse(savedMeta) as { lastSyncAt?: string; lastSheetName?: string };
    lastSyncAtCache = parsed.lastSyncAt ?? null;
    lastSheetNameCache = parsed.lastSheetName ?? null;
  }
} catch {
  // ignore localStorage read issues
}

const statusListeners = new Set<(snapshot: GsheetSyncStatusSnapshot) => void>();

export function resolveGoogleSheetsWebhookUrl(explicitUrl?: string): string {
  const candidates = [
    explicitUrl ?? '',
    webhookOverrideUrl,
    import.meta.env.VITE_GOOGLE_SHEETS_WEBHOOK_URL ?? '',
    import.meta.env.VITE_GSHEET_WEBHOOK_URL ?? '',
  ];
  for (const raw of candidates) {
    const trimmed = String(raw || '').trim();
    if (/^https:\/\/[^\s]+/i.test(trimmed)) {
      return trimmed;
    }
  }
  return '';
}

export function setGoogleSheetsWebhookOverride(url?: string): void {
  const trimmed = String(url || '').trim();
  webhookOverrideUrl = /^https:\/\/[^\s]+/i.test(trimmed) ? trimmed : '';
  emitStatus();
  if (webhookOverrideUrl) {
    void flushGoogleSheetsQueue();
  }
}

function readQueue(): QueuedSyncItem[] {
  try {
    const raw = localStorage.getItem(RETRY_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedSyncItem[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedSyncItem[]): void {
  try {
    const trimmed = items.slice(-MAX_QUEUE_SIZE);
    localStorage.setItem(RETRY_QUEUE_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

function sanitizeSheetCellValue(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value;
  const str = String(value).trim();
  if (!str) return '';
  // Prevent massive base64 blobs from overflowing Google Sheets cells / localStorage
  if (/^data:image\//i.test(str)) {
    return '[صورة مرفوعة محلياً]';
  }
  const clipped = str.length > 4000 ? `${str.slice(0, 4000)}…` : str;
  // Prevent spreadsheet formula injection (=, +, -, @ at start unless plain negative number)
  if (/^[=+@]/.test(clipped) || (/^-/.test(clipped) && Number.isNaN(Number(clipped)))) {
    return `'${clipped}`;
  }
  return clipped;
}

function sanitizeDataRow(data: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, val] of Object.entries(data)) {
    out[key] = sanitizeSheetCellValue(val);
  }
  return out;
}

function formatArabicDateTime(isoOrString?: string): string {
  const date = isoOrString ? new Date(isoOrString) : new Date();
  if (Number.isNaN(date.getTime())) {
    return isoOrString || new Date().toLocaleString('ar-EG');
  }
  return date.toLocaleString('ar-EG', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function getGoogleSheetsSyncStatus(): GsheetSyncStatusSnapshot {
  const webhookUrl = resolveGoogleSheetsWebhookUrl();
  const queue = readQueue();
  let state: GsheetConnectionState = 'connected';
  if (!webhookUrl) {
    state = 'unconfigured';
  } else if (isFlushingQueue) {
    state = 'syncing';
  } else if (queue.length > 0) {
    state = 'queued';
  } else if (lastErrorCache) {
    state = 'error';
  }
  return {
    state,
    webhookConfigured: Boolean(webhookUrl),
    pendingCount: queue.length,
    lastSyncAt: lastSyncAtCache,
    lastSheetName: lastSheetNameCache,
    lastError: lastErrorCache,
    totalSyncedSession,
  };
}

function emitStatus(): void {
  const snapshot = getGoogleSheetsSyncStatus();
  statusListeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeGoogleSheetsSyncStatus(
  listener: (snapshot: GsheetSyncStatusSnapshot) => void
): () => void {
  statusListeners.add(listener);
  listener(getGoogleSheetsSyncStatus());
  startAutoFlushLoop();
  return () => {
    statusListeners.delete(listener);
  };
}

function startAutoFlushLoop(): void {
  if (flushTimerStarted || typeof window === 'undefined') return;
  flushTimerStarted = true;
  window.addEventListener('online', () => {
    void flushGoogleSheetsQueue();
  });
  window.setInterval(() => {
    if (readQueue().length > 0 && resolveGoogleSheetsWebhookUrl()) {
      void flushGoogleSheetsQueue();
    }
  }, 15_000);
}

async function postToAppsScript(
  targetUrl: string,
  payload: GsheetSyncPayload
): Promise<{ ok: boolean; error?: string }> {
  const body = JSON.stringify(payload);
  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body,
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch {
    // Google Apps Script 302 redirect sometimes omits CORS headers in strict browsers; retry no-cors when online
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, error: 'لا يوجد اتصال بالإنترنت حالياً' };
    }
    try {
      await fetch(targetUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body,
      });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر الوصول إلى نقطة Google Apps Script',
      };
    }
  }
}

function persistLastSyncMeta(sheetName: string): void {
  lastSyncAtCache = new Date().toISOString();
  lastSheetNameCache = sheetName;
  lastErrorCache = null;
  totalSyncedSession += 1;
  try {
    localStorage.setItem(
      LAST_SYNC_STORAGE_KEY,
      JSON.stringify({ lastSyncAt: lastSyncAtCache, lastSheetName: lastSheetNameCache })
    );
  } catch {
    // ignore storage errors
  }
}

function enqueueItem(payload: GsheetSyncPayload, lastError?: string): void {
  const existing = readQueue();
  // For UPSERT_BY_ID replace older queued updates for same sheetName + rowId to keep queue compact
  const filtered =
    payload.action === 'UPSERT_BY_ID'
      ? existing.filter(
          (item) =>
            !(
              item.payload.action === 'UPSERT_BY_ID' &&
              item.payload.sheetName === payload.sheetName &&
              item.payload.rowId === payload.rowId
            )
        )
      : existing;

  filtered.push({
    queueId: `gsq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    payload,
    attempts: 1,
    enqueuedAt: new Date().toISOString(),
    lastError,
  });
  writeQueue(filtered);
  emitStatus();
}

export async function flushGoogleSheetsQueue(explicitUrl?: string): Promise<{
  flushed: number;
  remaining: number;
}> {
  const targetUrl = resolveGoogleSheetsWebhookUrl(explicitUrl);
  if (!targetUrl || isFlushingQueue) {
    return { flushed: 0, remaining: readQueue().length };
  }

  const queue = readQueue();
  if (queue.length === 0) {
    emitStatus();
    return { flushed: 0, remaining: 0 };
  }

  isFlushingQueue = true;
  emitStatus();

  let flushed = 0;
  const remaining: QueuedSyncItem[] = [];

  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    const result = await postToAppsScript(targetUrl, item.payload);
    if (result.ok) {
      flushed += 1;
      persistLastSyncMeta(item.payload.sheetName);
    } else {
      lastErrorCache = result.error || 'تعذر المزامنة';
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: result.error,
      });
      // Preserve order of remaining unattempted items without hammering offline network
      remaining.push(...queue.slice(i + 1));
      break;
    }
  }

  writeQueue(remaining);
  isFlushingQueue = false;
  emitStatus();
  return { flushed, remaining: remaining.length };
}

export function enqueueGoogleSheetsSync(params: {
  action: GsheetSyncAction;
  sheetName: GsheetTabName | string;
  rowId: string;
  timestamp?: string;
  data: Record<string, unknown>;
}): void {
  startAutoFlushLoop();
  const payload: GsheetSyncPayload = {
    action: params.action,
    sheetName: params.sheetName,
    rowId: String(params.rowId || `row-${Date.now()}`),
    timestamp: params.timestamp || new Date().toISOString(),
    data: sanitizeDataRow(params.data),
  };

  const targetUrl = resolveGoogleSheetsWebhookUrl();
  if (!targetUrl) {
    enqueueItem(payload, 'بانتظار ضبط رابط Webhook');
    return;
  }

  // Optimistic fire-and-forget: send immediately, queue only if delivery fails
  void (async () => {
    const res = await postToAppsScript(targetUrl, payload);
    if (res.ok) {
      persistLastSyncMeta(payload.sheetName);
      emitStatus();
      if (readQueue().length > 0) {
        void flushGoogleSheetsQueue();
      }
    } else {
      lastErrorCache = res.error ?? null;
      enqueueItem(payload, res.error);
    }
  })();
}

export async function testGoogleSheetsSync(explicitUrl?: string): Promise<{
  ok: boolean;
  message: string;
  flushedCount: number;
  remainingCount: number;
}> {
  const targetUrl = resolveGoogleSheetsWebhookUrl(explicitUrl);
  if (!targetUrl) {
    return {
      ok: false,
      message: 'يرجى إدخال رابط Google Apps Script Web App بصيغة https:// أولاً.',
      flushedCount: 0,
      remainingCount: readQueue().length,
    };
  }

  const testPayload: GsheetSyncPayload = {
    action: 'APPEND',
    sheetName: GSHEET_TABS.FINANCE_AND_SYSTEM_LOGS,
    rowId: `test-${Date.now()}`,
    timestamp: new Date().toISOString(),
    data: sanitizeDataRow({
      event_id: `test-${Date.now()}`,
      'التاريخ والوقت': formatArabicDateTime(),
      'نوع الحدث': 'اختبار الربط اللحظي',
      'المستخدم المنفذ': 'لوحة الإدارة — TAWSELA',
      'التفاصيل الكاملة': 'تم فحص اتصال Google Sheets ومزامنة السجل بنجاح.',
      'المبلغ (ج.م إن وجد)': 0,
    }),
  };

  const res = await postToAppsScript(targetUrl, testPayload);
  if (!res.ok) {
    lastErrorCache = res.error || 'فشل الاتصال';
    emitStatus();
    return {
      ok: false,
      message: `تعذر الاتصال بـ Google Sheets (${res.error || 'خطأ شبكة'}). تأكد من نشر Web App بصلاحية Anyone.`,
      flushedCount: 0,
      remainingCount: readQueue().length,
    };
  }

  persistLastSyncMeta(GSHEET_TABS.FINANCE_AND_SYSTEM_LOGS);
  const queueResult = await flushGoogleSheetsQueue(targetUrl);
  emitStatus();
  return {
    ok: true,
    message:
      queueResult.flushed > 0
        ? `تم الاتصال بنجاح ومزامنة ${queueResult.flushed} سجل معلق إلى Google Sheets.`
        : 'تم الربط والمزامنة مع Google Sheets لحظياً بنجاح.',
    flushedCount: queueResult.flushed,
    remainingCount: queueResult.remaining,
  };
}

// ============================================================================
// Domain Helpers for All 7 Structured Arabic Google Sheets Tabs
// ============================================================================

const VEHICLE_AR: Record<string, string> = {
  car: 'سيارة',
  motorcycle: 'موتوسيكل',
  toktok: 'توكتوك',
};

const ORDER_STATUS_AR: Record<string, string> = {
  bidding: 'جاري التفاوض',
  driver_assigned: 'مقبول',
  arrived: 'في الطريق / وصل',
  in_progress: 'في الطريق',
  arrived_pickup: 'في الطريق',
  picked_up: 'في الطريق',
  in_transit: 'في الطريق',
  arrived_dropoff: 'في الطريق',
  completed: 'مكتمل',
  delivered: 'مكتمل',
  failed_delivery: 'ملغي / تعذر التسليم',
  returned: 'ملغي / مرتجع',
  cancelled: 'ملغي',
};

export function syncSheetUserOrCaptain(params: {
  userId: string;
  createdAt?: string;
  name: string;
  phone: string;
  role: 'راكب' | 'كابتن' | 'أدمن';
  centerName?: string;
  villageOrDistrict?: string;
  vehicleType?: string;
  plateOrModel?: string;
  avatarUrl?: string;
  accountStatus: 'بانتظار الموافقة' | 'مفعل' | 'موقوف';
  penaltyPoints?: number;
}): void {
  enqueueGoogleSheetsSync({
    action: 'UPSERT_BY_ID',
    sheetName: GSHEET_TABS.USERS_AND_CAPTAINS,
    rowId: params.userId,
    data: {
      user_id: params.userId,
      'تاريخ التسجيل': formatArabicDateTime(params.createdAt),
      الاسم: params.name,
      'رقم الهاتف': params.phone,
      'الدور (راكب / كابتن / أدمن)': params.role,
      المركز: params.centerName || 'كفر الشيخ',
      'القرية / العزبة': params.villageOrDistrict || 'غير محدد',
      'نوع المركبة': VEHICLE_AR[params.vehicleType || ''] || params.vehicleType || '—',
      'رقم اللوحة / الموديل': params.plateOrModel || '—',
      'رابط الصورة الشخصية': params.avatarUrl || '',
      'حالة الحساب (بانتظار الموافقة / مفعل / موقوف)': params.accountStatus,
      'إجمالي نقاط الجزاء': params.penaltyPoints ?? 0,
      'تاريخ آخر تحديث': formatArabicDateTime(),
    },
  });
}

export function syncSheetDriverRecord(
  driver: Driver,
  accountStatusOverride?: 'بانتظار الموافقة' | 'مفعل' | 'موقوف'
): void {
  const statusLabel: 'بانتظار الموافقة' | 'مفعل' | 'موقوف' =
    accountStatusOverride ||
    (driver.docStatus === 'pending_review'
      ? 'بانتظار الموافقة'
      : driver.status === 'suspended' || driver.accountStatus === 'suspended_review'
        ? 'موقوف'
        : 'مفعل');

  syncSheetUserOrCaptain({
    userId: driver.id,
    name: driver.name,
    phone: driver.phone,
    role: 'كابتن',
    centerName: driver.centerName,
    villageOrDistrict: driver.currentZoneName || driver.centerName,
    vehicleType: driver.vehicleType,
    plateOrModel: `${driver.carModel} · ${driver.plateNumber}`,
    avatarUrl: driver.avatarUrl,
    accountStatus: statusLabel,
    penaltyPoints: driver.penaltyPoints ?? 0,
  });
}

export function syncSheetRegistrationRequest(req: RegistrationApprovalRequest): void {
  const roleAr: 'راكب' | 'كابتن' | 'أدمن' =
    req.requested_role === 'captain'
      ? 'كابتن'
      : req.requested_role === 'admin'
        ? 'أدمن'
        : 'راكب';
  const statusAr: 'بانتظار الموافقة' | 'مفعل' | 'موقوف' =
    req.status === 'approved'
      ? 'مفعل'
      : req.status === 'rejected'
        ? 'موقوف'
        : 'بانتظار الموافقة';
  syncSheetUserOrCaptain({
    userId: req.applicant_id,
    createdAt: req.submitted_at,
    name: req.full_name,
    phone: req.phone_or_email,
    role: roleAr,
    centerName: req.submitted_documents_or_details.centerName || 'كفر الشيخ',
    villageOrDistrict: req.submitted_documents_or_details.centerName || '—',
    vehicleType: req.submitted_documents_or_details.vehicleType,
    plateOrModel: [
      req.submitted_documents_or_details.carModel,
      req.submitted_documents_or_details.plateNumber,
    ]
      .filter(Boolean)
      .join(' · '),
    avatarUrl: req.avatar_url || req.submitted_documents_or_details.avatarUrl,
    accountStatus: statusAr,
    penaltyPoints: 0,
  });
}

export function syncSheetOrder(params: {
  request: RideRequest;
  captain?: Driver | null;
  cancelReason?: string;
  completedAt?: string;
}): void {
  const { request, captain, cancelReason, completedAt } = params;
  const serviceLabel = request.serviceType === 'delivery' ? 'طرد' : 'رحلة';
  const vehicleLabel = VEHICLE_AR[request.vehicleType] || request.vehicleType;
  const statusLabel = ORDER_STATUS_AR[request.status] || request.status;
  const isDone = request.status === 'completed' || request.status === 'delivered';

  enqueueGoogleSheetsSync({
    action: 'UPSERT_BY_ID',
    sheetName: GSHEET_TABS.ORDERS_AND_TRIPS,
    rowId: request.id,
    data: {
      order_id: request.id,
      'تاريخ ووقت الإنشاء': formatArabicDateTime(request.createdAt),
      'نوع الخدمة (رحلة / طرد)': serviceLabel,
      'نوع المركبة المطلوبة': vehicleLabel,
      'اسم الراكب': request.passengerName,
      'هاتف الراكب': request.passengerPhone || 'غير مسجل',
      'إخفاء الرقم (نعم/لا)': request.hidePhoneNumber ? 'نعم' : 'لا',
      المركز: request.pickupCenterId || 'كفر الشيخ',
      'نقطة الانطلاق': `${request.pickupDistrict}${request.pickupLandmark ? ` - ${request.pickupLandmark}` : ''}`,
      الوجهة: `${request.dropoffDistrict}${request.dropoffLandmark ? ` - ${request.dropoffLandmark}` : ''}`,
      'المسافة (كم)': Number(request.distanceKm || 0),
      'السعر المقترح (ج.م)': Number(request.offeredFare || 0),
      'السعر النهائي المتفق عليه (ج.م)': Number(request.finalFare || request.assignedOffer?.proposedFare || request.offeredFare || 0),
      'اسم الكابتن المقبول': request.assignedOffer?.driverName || captain?.name || '—',
      'هاتف الكابتن': captain?.phone || '—',
      'حالة الطلب (جديد / جاري التفاوض / مقبول / في الطريق / مكتمل / ملغي)': statusLabel,
      'سبب الإلغاء': cancelReason || request.failReason || request.autoReopenedReason || '',
      'وقت الاكتمال': completedAt ? formatArabicDateTime(completedAt) : isDone ? formatArabicDateTime() : '',
    },
  });
}

export function syncSheetBid(params: {
  offer: DriverOffer;
  captainPhone?: string;
  distanceKmFromRider?: number;
  statusOverride?: 'معلق' | 'مقبول' | 'مرفوض';
}): void {
  const { offer, captainPhone, distanceKmFromRider, statusOverride } = params;
  const statusAr =
    statusOverride ||
    (offer.status === 'accepted' ? 'مقبول' : offer.status === 'rejected' ? 'مرفوض' : 'معلق');
  const approxDistanceKm =
    typeof distanceKmFromRider === 'number'
      ? Number(distanceKmFromRider.toFixed(1))
      : Number(Math.max(0.4, (offer.etaMinutes || 3) * 0.45).toFixed(1));

  enqueueGoogleSheetsSync({
    action: 'APPEND',
    sheetName: GSHEET_TABS.PRICE_BIDS,
    rowId: offer.id,
    data: {
      bid_id: offer.id,
      order_id: offer.requestId,
      الوقت: formatArabicDateTime(offer.createdAt),
      'اسم الكابتن': offer.driverName,
      'هاتف الكابتن': captainPhone || '—',
      'السعر المعروض (ج.م)': Number(offer.proposedFare || 0),
      'المسافة عن الراكب (كم)': approxDistanceKm,
      'حالة العرض (معلق / مقبول / مرفوض)': statusAr,
    },
  });
}

export function syncSheetPenaltyLog(params: {
  log: CaptainPenaltyLog;
  movementType: 'خصم' | 'استرداد';
  balanceAfter: number;
}): void {
  const { log, movementType, balanceAfter } = params;
  enqueueGoogleSheetsSync({
    action: 'APPEND',
    sheetName: GSHEET_TABS.PENALTY_LOGS,
    rowId: log.id,
    data: {
      log_id: log.id,
      'التاريخ والوقت': formatArabicDateTime(log.createdAt),
      captain_id: log.captainId,
      'اسم الكابتن': log.captainName,
      'order_id المرتبط': log.orderId || '—',
      'نوع الحركة (خصم / استرداد)': movementType,
      'عدد النقاط': Number(Math.abs(log.pointsDeducted || 0)),
      'الرصيد بعد الحركة': Number(balanceAfter),
      'السبب التفصيلي': log.notes || log.reasonType,
      'بواسطة (النظام / الأدمن)': log.createdBy === 'system' ? 'النظام' : log.createdBy || 'الأدمن',
    },
  });
}

export function syncSheetOrderChatMessage(params: {
  messageId: string;
  orderId: string;
  senderRole: 'راكب' | 'كابتن';
  senderName: string;
  text: string;
  timestamp?: string;
}): void {
  enqueueGoogleSheetsSync({
    action: 'APPEND',
    sheetName: GSHEET_TABS.ORDER_CHATS,
    rowId: params.messageId,
    data: {
      message_id: params.messageId,
      order_id: params.orderId,
      'التاريخ والوقت': formatArabicDateTime(params.timestamp),
      'المرسل (راكب / كابتن)': params.senderRole,
      'اسم المرسل': params.senderName,
      'نص الرسالة': params.text,
    },
  });
}

export function syncSheetSupportMessage(params: {
  thread: SupportThread;
  message: SupportMessage;
}): void {
  const { thread, message } = params;
  const senderLabel =
    message.senderRole === 'admin'
      ? 'الإدارة'
      : message.senderRole === 'captain'
        ? 'كابتن'
        : 'راكب';
  enqueueGoogleSheetsSync({
    action: 'UPSERT_BY_ID',
    sheetName: GSHEET_TABS.SUPPORT_MESSAGES,
    rowId: message.id,
    data: {
      thread_id: thread.id,
      message_id: message.id,
      'التاريخ والوقت': formatArabicDateTime(message.createdAt),
      'نوع المستخدم (راكب / كابتن)': thread.userRole === 'captain' ? 'كابتن' : 'راكب',
      الاسم: thread.userName,
      الهاتف: thread.userPhone || '—',
      'order_id المرتبط': thread.orderId || '—',
      التصنيف: thread.subjectCategory || 'استفسار عام',
      المرسل: `${senderLabel}${message.senderName ? ` (${message.senderName})` : ''}`,
      الرسالة: message.messageText,
      'حالة التذكرة (مفتوحة / محلولة)': thread.status === 'resolved' ? 'محلولة' : 'مفتوحة',
    },
  });
}

export function syncSheetAuditOrFinance(params: {
  eventId?: string;
  eventType: string;
  actor: string;
  details: string;
  amountEgp?: number | string;
}): void {
  const id = params.eventId || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  enqueueGoogleSheetsSync({
    action: 'APPEND',
    sheetName: GSHEET_TABS.FINANCE_AND_SYSTEM_LOGS,
    rowId: id,
    data: {
      event_id: id,
      'التاريخ والوقت': formatArabicDateTime(),
      'نوع الحدث': params.eventType,
      'المستخدم المنفذ': params.actor,
      'التفاصيل الكاملة': params.details,
      'المبلغ (ج.م إن وجد)':
        typeof params.amountEgp === 'number' ? params.amountEgp : params.amountEgp ?? '',
    },
  });
}

// ============================================================================
// Complete Ready-to-Paste Google Apps Script (Code.gs)
// ============================================================================

export const GOOGLE_APPS_SCRIPT_CODE_GS = `/**
 * Twsila (توصيلة — كفر الشيخ) | Real-Time Google Sheets Sync Webhook
 * - Automatically provisions all 7 structured Arabic tabs with RTL & bold headers
 * - Supports APPEND and UPSERT_BY_ID (in-place updates without duplicate rows)
 * - Uses LockService to prevent race conditions on simultaneous ride/bid events
 */

var SHEET_SCHEMAS = {
  'المستخدمين_والكباتن': [
    'user_id',
    'تاريخ التسجيل',
    'الاسم',
    'رقم الهاتف',
    'الدور (راكب / كابتن / أدمن)',
    'المركز',
    'القرية / العزبة',
    'نوع المركبة',
    'رقم اللوحة / الموديل',
    'رابط الصورة الشخصية',
    'حالة الحساب (بانتظار الموافقة / مفعل / موقوف)',
    'إجمالي نقاط الجزاء',
    'تاريخ آخر تحديث'
  ],
  'الرحلات_والطلبات': [
    'order_id',
    'تاريخ ووقت الإنشاء',
    'نوع الخدمة (رحلة / طرد)',
    'نوع المركبة المطلوبة',
    'اسم الراكب',
    'هاتف الراكب',
    'إخفاء الرقم (نعم/لا)',
    'المركز',
    'نقطة الانطلاق',
    'الوجهة',
    'المسافة (كم)',
    'السعر المقترح (ج.م)',
    'السعر النهائي المتفق عليه (ج.م)',
    'اسم الكابتن المقبول',
    'هاتف الكابتن',
    'حالة الطلب (جديد / جاري التفاوض / مقبول / في الطريق / مكتمل / ملغي)',
    'سبب الإلغاء',
    'وقت الاكتمال'
  ],
  'عروض_الأسعار': [
    'bid_id',
    'order_id',
    'الوقت',
    'اسم الكابتن',
    'هاتف الكابتن',
    'السعر المعروض (ج.م)',
    'المسافة عن الراكب (كم)',
    'حالة العرض (معلق / مقبول / مرفوض)'
  ],
  'سجل_النقاط_والجزاءات': [
    'log_id',
    'التاريخ والوقت',
    'captain_id',
    'اسم الكابتن',
    'order_id المرتبط',
    'نوع الحركة (خصم / استرداد)',
    'عدد النقاط',
    'الرصيد بعد الحركة',
    'السبب التفصيلي',
    'بواسطة (النظام / الأدمن)'
  ],
  'محادثات_الطلبات': [
    'message_id',
    'order_id',
    'التاريخ والوقت',
    'المرسل (راكب / كابتن)',
    'اسم المرسل',
    'نص الرسالة'
  ],
  'رسائل_الدعم_والإدارة': [
    'thread_id',
    'message_id',
    'التاريخ والوقت',
    'نوع المستخدم (راكب / كابتن)',
    'الاسم',
    'الهاتف',
    'order_id المرتبط',
    'التصنيف',
    'المرسل',
    'الرسالة',
    'حالة التذكرة (مفتوحة / محلولة)'
  ],
  'سجل_الحركات_المالية_والنظام': [
    'event_id',
    'التاريخ والوقت',
    'نوع الحدث',
    'المستخدم المنفذ',
    'التفاصيل الكاملة',
    'المبلغ (ج.م إن وجد)'
  ]
};

function doGet() {
  return jsonResponse_({
    status: 'ok',
    service: 'Twsila Google Sheets Sync',
    tabs: Object.keys(SHEET_SCHEMAS)
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);

    if (payload.action === 'PING') {
      initializeAllTwsilaSheets();
      return jsonResponse_({ status: 'ok', message: 'Connected' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheetName = String(payload.sheetName || 'سجل_الحركات_المالية_والنظام');
    var data = payload.data || {};
    var headers = SHEET_SCHEMAS[sheetName] || Object.keys(data);
    var sheet = ensureSheetWithHeaders_(ss, sheetName, headers);

    var rowValues = headers.map(function (col) {
      var val = data[col];
      return val === undefined || val === null ? '' : val;
    });

    if (payload.action === 'UPSERT_BY_ID' && payload.rowId) {
      var idColIndex = sheetName === 'رسائل_الدعم_والإدارة' ? 2 : 1; // 1-indexed column for unique rowId
      var targetId = String(payload.rowId);
      var lastRow = sheet.getLastRow();
      var matchedRow = -1;

      if (lastRow > 1) {
        var idValues = sheet.getRange(2, idColIndex, lastRow - 1, 1).getValues();
        for (var i = 0; i < idValues.length; i++) {
          if (String(idValues[i][0]) === targetId) {
            matchedRow = i + 2;
            break;
          }
        }
      }

      if (matchedRow !== -1) {
        sheet.getRange(matchedRow, 1, 1, rowValues.length).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }
    } else {
      sheet.appendRow(rowValues);
    }

    return jsonResponse_({
      status: 'ok',
      sheetName: sheetName,
      action: payload.action || 'APPEND',
      rowId: payload.rowId || ''
    });
  } catch (err) {
    return jsonResponse_({
      status: 'error',
      message: err && err.message ? err.message : String(err)
    });
  } finally {
    lock.releaseLock();
  }
}

function initializeAllTwsilaSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEET_SCHEMAS).forEach(function (name) {
    ensureSheetWithHeaders_(ss, name, SHEET_SCHEMAS[name]);
  });
}

function ensureSheetWithHeaders_(ss, sheetName, headers) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  sheet.setRightToLeft(true);

  if (sheet.getLastRow() === 0 && headers && headers.length > 0) {
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setBackground('#0F172A');
    headerRange.setFontColor('#A6E22E');
    headerRange.setFontWeight('bold');
    headerRange.setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
    sheet.setRowHeight(1, 32);
    for (var c = 1; c <= headers.length; c++) {
      sheet.setColumnWidth(c, 180);
    }
  }
  return sheet;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
