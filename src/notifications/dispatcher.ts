import { OrderLifecycleStatus, OrderStateGuard } from './stateGuard';
import { renderTriggerTemplate } from './templates';
import {
  Channel,
  ClientPresence,
  DispatchResult,
  FallbackLogEntry,
  NotificationPayload,
  Priority,
  RenderedNotification,
  TransportAdapters,
} from './types';

export const IDEMPOTENCY_WINDOW_MS = 60_000;
export const BID_COALESCE_WINDOW_MS = 10_000;
export const CAPTAIN_MATCH_COALESCE_WINDOW_MS = 8_000;
export const COUNTER_DEBOUNCE_WINDOW_MS = 3_000;
export const ADMIN_COOLDOWN_WINDOW_MS = 15 * 60_000;
export const P0_ESCALATION_MS = 15_000;
export const P1_ESCALATION_MS = 30_000;

const DESIGNATED_P1_SMS_TRIGGERS = new Set([
  'ride.captain.assigned',
  'ride.captain.arrived',
  'captain.bid.accepted',
  'ride.request.cancelled',
  'ride.ride.cancelled',
  'captain.ride.cancelled',
  'captain.trip.cancelled',
  'delivery.picked_up',
  'delivery.otp_required',
  'delivery.delivered_cod',
  'delivery.failed_or_returning',
  'user.registration.approved',
  'user.registration.rejected',
]);

const ADMIN_COOLDOWN_TRIGGERS = new Set([
  'admin.zone.surge_unfulfilled',
  'admin.delivery.cod_dispute_or_limit',
  'admin.system.webhook_failed',
  'admin.quality.repeated_issues',
]);

interface BidCoalesceBucket {
  timer: ReturnType<typeof setTimeout>;
  count: number;
  minFare: number;
  latestPayload: NotificationPayload;
}

interface CaptainBurstBucket {
  timer: ReturnType<typeof setTimeout>;
  count: number;
  zoneName: string;
  latestPayload: NotificationPayload;
}

interface CounterDebounceBucket {
  timer: ReturnType<typeof setTimeout>;
  latestPayload: NotificationPayload;
}

interface AdminCooldownBucket {
  expiresAt: number;
  occurrenceCount: number;
}

export interface DispatcherOptions {
  adapters: TransportAdapters;
  getPresence: (
    userId: string,
    targetRole: NotificationPayload['target_role']
  ) => ClientPresence;
  now?: () => number;
}

function getVars(payload: NotificationPayload): Record<string, unknown> {
  return {
    ...(payload.metadata ?? {}),
    ...(payload.variables ?? {}),
  };
}

export class NotificationDispatcher {
  private readonly adapters: TransportAdapters;
  private readonly getPresence: DispatcherOptions['getPresence'];
  private readonly now: () => number;
  private readonly stateGuard = new OrderStateGuard();

  private readonly seenEvents = new Map<string, number>();
  private readonly seenDedupeKeys = new Map<string, number>();
  private readonly ackedEvents = new Set<string>();
  private readonly escalationTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private readonly bidBuckets = new Map<string, BidCoalesceBucket>();
  private readonly captainBurstBuckets = new Map<string, CaptainBurstBucket>();
  private readonly counterDebounceBuckets = new Map<string, CounterDebounceBucket>();
  private readonly adminCooldownBuckets = new Map<string, AdminCooldownBucket>();

  constructor(options: DispatcherOptions) {
    this.adapters = options.adapters;
    this.getPresence = options.getPresence;
    this.now = options.now ?? (() => Date.now());
  }

  public confirmAck(eventId: string): boolean {
    this.ackedEvents.add(eventId);
    const timer = this.escalationTimers.get(eventId);
    if (timer) {
      clearTimeout(timer);
      this.escalationTimers.delete(eventId);
      return true;
    }
    return false;
  }

  public resetOrderState(orderId: string): void {
    this.stateGuard.resetOrder(orderId);
  }

  public dispose(): void {
    for (const timer of this.escalationTimers.values()) clearTimeout(timer);
    for (const b of this.bidBuckets.values()) clearTimeout(b.timer);
    for (const b of this.captainBurstBuckets.values()) clearTimeout(b.timer);
    for (const b of this.counterDebounceBuckets.values()) clearTimeout(b.timer);
    this.escalationTimers.clear();
    this.bidBuckets.clear();
    this.captainBurstBuckets.clear();
    this.counterDebounceBuckets.clear();
    this.adminCooldownBuckets.clear();
    this.seenEvents.clear();
    this.seenDedupeKeys.clear();
    this.ackedEvents.clear();
    this.stateGuard.clearAll();
  }

  private pruneSlidingCaches(currentMs: number): void {
    for (const [id, ts] of this.seenEvents.entries()) {
      if (currentMs - ts > IDEMPOTENCY_WINDOW_MS) {
        this.seenEvents.delete(id);
      }
    }
    for (const [key, ts] of this.seenDedupeKeys.entries()) {
      if (currentMs - ts > IDEMPOTENCY_WINDOW_MS) {
        this.seenDedupeKeys.delete(key);
      }
    }
    for (const [key, bucket] of this.adminCooldownBuckets.entries()) {
      if (currentMs > bucket.expiresAt) {
        this.adminCooldownBuckets.delete(key);
      }
    }
  }

  public async dispatch(
    payload: NotificationPayload,
    explicitStatus?: OrderLifecycleStatus
  ): Promise<DispatchResult> {
    const currentMs = this.now();
    this.pruneSlidingCaches(currentMs);
    const vars = getVars(payload);
    const orderId = vars.order_id !== undefined ? String(vars.order_id) : undefined;
    const isAdminCooldownTrigger = ADMIN_COOLDOWN_TRIGGERS.has(payload.trigger);

    // 1. TTL Expiration check: drop expired where now > created_at + ttl_seconds
    const createdMs = Date.parse(payload.created_at);
    if (
      Number.isFinite(createdMs) &&
      payload.ttl_seconds > 0 &&
      currentMs > createdMs + payload.ttl_seconds * 1000
    ) {
      return {
        event_id: payload.event_id,
        status: 'dropped_expired',
        reason: 'TTL expired prior to dispatch',
        delivered_channels: [],
      };
    }

    // 2. 60s Sliding Idempotency (event_id & dedupe_key)
    // Note: Admin 15-min cooldown triggers deduplicate retries by event_id, and collapse new occurrences by dedupe_key below.
    if (
      this.seenEvents.has(payload.event_id) ||
      (!isAdminCooldownTrigger &&
        payload.dedupe_key &&
        this.seenDedupeKeys.has(payload.dedupe_key))
    ) {
      return {
        event_id: payload.event_id,
        status: 'dropped_duplicate',
        reason: 'Duplicate event_id or dedupe_key within 60s window',
        delivered_channels: [],
      };
    }

    this.seenEvents.set(payload.event_id, currentMs);
    if (!isAdminCooldownTrigger && payload.dedupe_key) {
      this.seenDedupeKeys.set(payload.dedupe_key, currentMs);
    }

    // 3. Monotonic state_version & lifecycle guard
    const guardOutcome = this.stateGuard.validateAndCommit({
      orderId,
      serviceType: payload.service_type,
      stateVersion: payload.state_version,
      trigger: payload.trigger,
      targetRole: payload.target_role,
      explicitStatus,
    });

    if (!guardOutcome.allowed) {
      return {
        event_id: payload.event_id,
        status:
          guardOutcome.reason === 'stale_version'
            ? 'dropped_stale_state'
            : 'dropped_invalid_transition',
        reason: guardOutcome.reason,
        delivered_channels: [],
      };
    }

    // 4. Counter-offer 3s debounce per (order_id, actor_id)
    if (payload.trigger === 'ride.bid.counter_updated' && orderId) {
      const actorId = String(vars.actor_id ?? 'actor');
      const debounceKey = `${orderId}:${actorId}`;
      const existing = this.counterDebounceBuckets.get(debounceKey);
      if (existing) {
        clearTimeout(existing.timer);
      }
      const timer = setTimeout(() => {
        const bucket = this.counterDebounceBuckets.get(debounceKey);
        this.counterDebounceBuckets.delete(debounceKey);
        if (bucket) {
          void this.deliverNow(bucket.latestPayload);
        }
      }, COUNTER_DEBOUNCE_WINDOW_MS);

      this.counterDebounceBuckets.set(debounceKey, {
        timer,
        latestPayload: payload,
      });

      return {
        event_id: payload.event_id,
        status: 'debounced_pending',
        reason: 'Debounced counter-offer within 3s window',
        delivered_channels: [],
      };
    }

    // 5. Rapid bidding coalescing: ride.bid.received under collapse_key = "offers_{{order_id}}" (10s window)
    if (payload.trigger === 'ride.bid.received' && orderId) {
      const fare = Number(vars.fare) || 0;
      const bucket = this.bidBuckets.get(orderId);
      const collapseKey = payload.collapse_key || `offers_${orderId}`;

      // Deliver immediate in-app so rider UI updates immediately while Push is throttled/coalesced
      const inAppOnly: NotificationPayload = {
        ...payload,
        collapse_key: collapseKey,
        channels: payload.channels.filter((c) => c === 'in_app'),
      };
      await this.deliverNow(inAppOnly, { skipEscalation: true });

      if (!bucket) {
        const timer = setTimeout(() => {
          const b = this.bidBuckets.get(orderId);
          this.bidBuckets.delete(orderId);
          if (!b) return;
          const presence = this.getPresence(
            b.latestPayload.target_user_id,
            b.latestPayload.target_role
          );
          const locale = b.latestPayload.locale ?? presence.locale;
          const summaryTitle =
            b.count === 1
              ? b.latestPayload.title
              : locale === 'en'
              ? `${b.count} new offers for #${orderId}`
              : `${b.count} عروض جديدة للطلب #${orderId}`;
          const summaryBody =
            b.count === 1
              ? b.latestPayload.body
              : locale === 'en'
              ? `You have ${b.count} new offers starting at ${b.minFare} EGP for #${orderId}.`
              : `لديك ${b.count} عروض جديدة بدءاً من ${b.minFare} ج.م للطلب #${orderId}.`;

          const pushPayload: NotificationPayload = {
            ...b.latestPayload,
            title: summaryTitle,
            body: summaryBody,
            collapse_key: collapseKey,
            channels: ['push'],
            metadata: {
              ...(b.latestPayload.metadata ?? {}),
              collapse_key: collapseKey,
              occurrence_count: b.count,
            },
            variables: {
              ...(b.latestPayload.variables ?? {}),
              count: b.count,
              min_fare: b.minFare,
              order_id: orderId,
            },
          };
          void this.deliverNow(pushPayload, { skipInApp: true });
        }, BID_COALESCE_WINDOW_MS);

        this.bidBuckets.set(orderId, {
          timer,
          count: 1,
          minFare: fare,
          latestPayload: payload,
        });
      } else {
        bucket.count += 1;
        bucket.minFare = fare > 0 ? Math.min(bucket.minFare, fare) : bucket.minFare;
        bucket.latestPayload = payload;
      }

      return {
        event_id: payload.event_id,
        status: 'coalesced_delayed',
        reason: `In-app delivered immediately; Push coalesced under ${collapseKey} (10s)`,
        delivered_channels: ['in_app'],
      };
    }

    // 6. Captain matching burst coalescing (max 1 push every 8s per captain)
    if (
      payload.trigger === 'captain.request.matched' ||
      payload.trigger === 'captain.delivery.matched'
    ) {
      const zone = String(vars.zone_name ?? 'كفر الشيخ');
      const burstKey = payload.target_user_id;
      const existing = this.captainBurstBuckets.get(burstKey);

      if (!existing) {
        const timer = setTimeout(() => {
          const b = this.captainBurstBuckets.get(burstKey);
          this.captainBurstBuckets.delete(burstKey);
          if (!b || b.count <= 1) return;
          const presence = this.getPresence(
            b.latestPayload.target_user_id,
            b.latestPayload.target_role
          );
          const locale = b.latestPayload.locale ?? presence.locale;
          const extraCount = b.count - 1;
          const summaryPayload: NotificationPayload = {
            ...b.latestPayload,
            event_id: `${b.latestPayload.event_id}-burst-${b.count}`,
            title:
              locale === 'en'
                ? `${extraCount} new nearby requests in ${b.zoneName}.`
                : `${extraCount} طلبات جديدة قريبة في ${b.zoneName}.`,
            body:
              locale === 'en'
                ? `${extraCount} new nearby requests in ${b.zoneName}.`
                : `${extraCount} طلبات جديدة قريبة في ${b.zoneName}.`,
            metadata: {
              ...(b.latestPayload.metadata ?? {}),
              occurrence_count: extraCount,
            },
            variables: {
              ...(b.latestPayload.variables ?? {}),
              count: extraCount,
              zone_name: b.zoneName,
            },
          };
          void this.deliverNow(summaryPayload);
        }, CAPTAIN_MATCH_COALESCE_WINDOW_MS);

        this.captainBurstBuckets.set(burstKey, {
          timer,
          count: 1,
          zoneName: zone,
          latestPayload: payload,
        });

        return this.deliverNow(payload);
      }

      existing.count += 1;
      existing.latestPayload = payload;
      existing.zoneName = zone;
      return {
        event_id: payload.event_id,
        status: 'coalesced_delayed',
        reason: 'Captain burst coalesced within 8s window',
        delivered_channels: [],
      };
    }

    // 7. Admin 15-min cooldown aggregation under dedupe_key = "{{trigger}}:{{entity_id}}"
    if (isAdminCooldownTrigger) {
      const entityId = String(
        vars.zone_id ?? vars.zone_name ?? vars.account_id ?? orderId ?? 'global'
      );
      const cooldownKey = payload.dedupe_key || `${payload.trigger}:${entityId}`;
      const existing = this.adminCooldownBuckets.get(cooldownKey);
      if (existing && currentMs < existing.expiresAt) {
        existing.occurrenceCount += 1;
        const aggregatedPayload: NotificationPayload = {
          ...payload,
          channels: ['admin_alert', 'in_app'],
          metadata: {
            ...(payload.metadata ?? {}),
            occurrence_count: existing.occurrenceCount,
          },
          variables: {
            ...(payload.variables ?? {}),
            occurrence_count: existing.occurrenceCount,
          },
        };
        const res = await this.deliverNow(aggregatedPayload, {
          skipPush: true,
          skipEscalation: true,
        });
        return {
          ...res,
          status: 'coalesced_aggregated',
          occurrence_count: existing.occurrenceCount,
        };
      }
      this.adminCooldownBuckets.set(cooldownKey, {
        expiresAt: currentMs + ADMIN_COOLDOWN_WINDOW_MS,
        occurrenceCount: 1,
      });
    }

    return this.deliverNow(payload);
  }

  private async deliverNow(
    payload: NotificationPayload,
    opts?: { skipInApp?: boolean; skipPush?: boolean; skipEscalation?: boolean }
  ): Promise<DispatchResult> {
    const presence = this.getPresence(payload.target_user_id, payload.target_role);
    const locale = payload.locale ?? presence.locale;
    const vars = getVars(payload);

    const tplRendered = renderTriggerTemplate(
      payload.trigger,
      locale,
      vars,
      payload.title,
      payload.body,
      payload.deep_link
    );

    const finalTitle = payload.title || tplRendered.title;
    const finalBody = payload.body || tplRendered.body;
    const finalDeepLink = payload.deep_link || tplRendered.deep_link;

    // Foreground push suppression if user is already viewing the exact target deep link
    const pushSuppressedByRoute =
      presence.app_state === 'foreground' &&
      Boolean(presence.active_route) &&
      presence.active_route === finalDeepLink;

    const soundForPriority = (p: Priority): RenderedNotification['sound'] =>
      p === 'P0' ? 'critical' : p === 'P3' ? 'silent' : 'default';

    const rendered: RenderedNotification = {
      title: finalTitle,
      body: finalBody,
      deep_link: finalDeepLink,
      priority: payload.priority,
      channels: payload.channels,
      sound: soundForPriority(payload.priority),
      critical: payload.priority === 'P0',
      push_suppressed_by_route: pushSuppressedByRoute,
      collapse_key: payload.collapse_key ?? payload.metadata?.collapse_key,
    };

    const delivered: Channel[] = [];

    if (!opts?.skipInApp && payload.channels.includes('in_app')) {
      await this.adapters.sendInApp(payload, rendered);
      delivered.push('in_app');
    }

    if (
      !opts?.skipPush &&
      payload.channels.includes('push') &&
      !pushSuppressedByRoute
    ) {
      await this.adapters.sendPush(payload, rendered);
      delivered.push('push');
    }

    if (payload.channels.includes('admin_alert')) {
      await this.adapters.sendAdminAlert(payload, rendered);
      delivered.push('admin_alert');
    }

    if (payload.channels.includes('email') && this.adapters.sendEmailDigest) {
      await this.adapters.sendEmailDigest(payload, rendered);
      delivered.push('email');
    }

    // Never escalate P3 to SMS/WhatsApp.
    // Escalate P0 at 15s; designated P1 when socket/app is disconnected/backgrounded at 30s.
    let escalationMs: number | undefined;
    const canEscalateP0 = payload.priority === 'P0';
    const canEscalateP1 =
      payload.priority === 'P1' &&
      DESIGNATED_P1_SMS_TRIGGERS.has(payload.trigger) &&
      presence.app_state !== 'foreground';

    if (
      !opts?.skipEscalation &&
      payload.priority !== 'P3' &&
      (canEscalateP0 || canEscalateP1)
    ) {
      escalationMs = canEscalateP0 ? P0_ESCALATION_MS : P1_ESCALATION_MS;
      const timer = setTimeout(() => {
        this.escalationTimers.delete(payload.event_id);
        if (this.ackedEvents.has(payload.event_id)) return;
        const fallbackChannel: 'whatsapp' | 'sms' =
          payload.priority === 'P0' ? 'whatsapp' : 'sms';
        void this.adapters.sendSmsOrWhatsApp(fallbackChannel, payload, rendered);
        const logEntry: FallbackLogEntry = {
          id: `FB-${this.now()}-${Math.floor(Math.random() * 999)}`,
          eventId: payload.event_id,
          trigger: payload.trigger,
          targetRole: payload.target_role,
          targetUserId: payload.target_user_id,
          priority: payload.priority,
          channel: fallbackChannel,
          message: `${rendered.title}: ${rendered.body}`,
          triggeredAt: new Date(this.now()).toLocaleTimeString('ar-EG', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        };
        this.adapters.onEscalationLogged?.(logEntry);
      }, escalationMs);

      this.escalationTimers.set(payload.event_id, timer);
    }

    return {
      event_id: payload.event_id,
      status: 'dispatched',
      delivered_channels: delivered,
      push_suppressed: pushSuppressedByRoute,
      escalation_scheduled_ms: escalationMs,
    };
  }
}
