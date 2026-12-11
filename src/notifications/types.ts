export type ServiceType = 'ride' | 'delivery' | 'account';

export type TargetRole = 'sender_rider' | 'recipient' | 'captain' | 'admin';

export type Priority = 'P0' | 'P1' | 'P2' | 'P3';

export type Channel =
  | 'in_app'
  | 'push'
  | 'sms'
  | 'whatsapp'
  | 'email'
  | 'admin_alert';

export type NotificationLocale = 'ar' | 'en';

export type AppLifecycleState = 'foreground' | 'background' | 'offline';

export type NotificationMetadataValue =
  | string
  | number
  | boolean
  | null
  | undefined;

export interface NotificationPayload {
  event_id: string;
  trigger: string;
  service_type: ServiceType;
  target_role: TargetRole;
  target_user_id: string;
  state_version: number;
  priority: Priority;
  channels: Channel[];
  dedupe_key: string;
  collapse_key?: string;
  ttl_seconds: number;
  deep_link: string;
  locale?: NotificationLocale;
  variables?: Record<string, NotificationMetadataValue>;
  created_at: string;
  title?: string;
  body?: string;
  metadata?: Record<string, NotificationMetadataValue> & {
    order_id?: string;
    actor_id?: string;
    zone_name?: string;
    zone_id?: string;
    fare?: number;
    cod_amount?: number;
    occurrence_count?: number;
    collapse_key?: string;
    approval_request_id?: string;
    incident_id?: string;
    account_id?: string;
    tx_id?: string;
    date?: string;
    update_id?: string;
  };
}

export interface RenderedNotification {
  title: string;
  body: string;
  deep_link: string;
  priority: Priority;
  channels: Channel[];
  sound: 'critical' | 'default' | 'silent';
  critical: boolean;
  push_suppressed_by_route: boolean;
  collapse_key?: string;
}

export interface ClientPresence {
  user_id: string;
  active_route: string | null;
  app_state: AppLifecycleState;
  locale: NotificationLocale;
}

export interface InAppNotificationItem {
  id: string;
  eventId: string;
  trigger: string;
  serviceType: ServiceType;
  targetRole: TargetRole;
  targetUserId: string;
  priority: Priority;
  title: string;
  body: string;
  deepLink: string;
  createdAt: string;
  read: boolean;
  acked: boolean;
  occurrenceCount: number;
  metadata: Record<string, NotificationMetadataValue>;
}

export interface AdminAlertItem {
  id: string;
  eventId: string;
  trigger: string;
  serviceType: ServiceType;
  priority: Priority;
  title: string;
  body: string;
  deepLink: string;
  createdAt: string;
  occurrenceCount: number;
  resolved: boolean;
  resolvedAt?: string;
  metadata: Record<string, NotificationMetadataValue>;
}

export interface FallbackLogEntry {
  id: string;
  eventId: string;
  trigger: string;
  targetRole: TargetRole;
  targetUserId: string;
  priority: Priority;
  channel: 'sms' | 'whatsapp';
  message: string;
  triggeredAt: string;
}

export interface TransportAdapters {
  sendInApp: (
    payload: NotificationPayload,
    rendered: RenderedNotification
  ) => void | Promise<void>;
  sendPush: (
    payload: NotificationPayload,
    rendered: RenderedNotification
  ) => void | Promise<void>;
  sendAdminAlert: (
    payload: NotificationPayload,
    rendered: RenderedNotification
  ) => void | Promise<void>;
  sendSmsOrWhatsApp: (
    channel: 'sms' | 'whatsapp',
    payload: NotificationPayload,
    rendered: RenderedNotification
  ) => void | Promise<void>;
  sendEmailDigest?: (
    payload: NotificationPayload,
    rendered: RenderedNotification
  ) => void | Promise<void>;
  onEscalationLogged?: (entry: FallbackLogEntry) => void;
}

export type DispatchStatus =
  | 'dispatched'
  | 'dropped_expired'
  | 'dropped_duplicate'
  | 'dropped_stale_state'
  | 'dropped_invalid_transition'
  | 'coalesced_delayed'
  | 'coalesced_aggregated'
  | 'debounced_pending';

export interface DispatchResult {
  event_id: string;
  status: DispatchStatus;
  reason?: string;
  delivered_channels: Channel[];
  push_suppressed?: boolean;
  escalation_scheduled_ms?: number;
  occurrence_count?: number;
}
