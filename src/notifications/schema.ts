export const SQL_SCHEMA_DDL = `-- ============================================================================
-- Twsila / Twsilh Production Notification Engine & Manual Registration Gate SQL
-- PostgreSQL 16+ Schema
-- ============================================================================

CREATE TYPE registration_role AS ENUM ('rider', 'captain', 'admin');
CREATE TYPE registration_status AS ENUM ('pending_approval', 'approved', 'rejected');
CREATE TYPE notification_priority AS ENUM ('P0', 'P1', 'P2', 'P3');
CREATE TYPE service_domain AS ENUM ('ride', 'delivery', 'account');

-- 1. Mandatory Manual Registration Review Queue (Zero Auto-Activation)
CREATE TABLE IF NOT EXISTS registration_requests (
  approval_request_id TEXT PRIMARY KEY,
  applicant_id        TEXT NOT NULL,
  requested_role      registration_role NOT NULL,
  full_name           TEXT NOT NULL,
  phone_or_email      TEXT NOT NULL,
  avatar_url          TEXT,
  submitted_details   JSONB NOT NULL DEFAULT '{}'::jsonb,
  device_info         TEXT NOT NULL,
  ip_address          INET NOT NULL,
  status              registration_status NOT NULL DEFAULT 'pending_approval',
  is_active           BOOLEAN NOT NULL DEFAULT FALSE,
  privileges          TEXT[] NOT NULL DEFAULT '{}',
  submitted_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at         TIMESTAMPTZ,
  reviewed_by         TEXT,
  rejection_reason    TEXT,
  CONSTRAINT pending_has_no_privileges CHECK (
    status = 'approved' OR (is_active = FALSE AND cardinality(privileges) = 0)
  )
);

CREATE INDEX idx_reg_requests_status_role ON registration_requests (status, requested_role, submitted_at DESC);
CREATE INDEX idx_reg_requests_ip_time ON registration_requests (ip_address, requested_role, submitted_at DESC);

-- 2. Immutable Audit Trail for Approvals, Rejections & Suspicious Attempts
CREATE TABLE IF NOT EXISTS registration_audit_logs (
  audit_id            TEXT PRIMARY KEY,
  approval_request_id TEXT NOT NULL REFERENCES registration_requests(approval_request_id),
  applicant_id        TEXT NOT NULL,
  requested_role      registration_role NOT NULL,
  action              TEXT NOT NULL CHECK (action IN ('submitted', 'approved', 'rejected', 'suspicious_admin_attempt_blocked')),
  actor_id            TEXT NOT NULL,
  reason              TEXT,
  device_info         TEXT NOT NULL,
  ip_address          INET NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce append-only immutability on audit trail
CREATE OR REPLACE FUNCTION prevent_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'registration_audit_logs is append-only and immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_immutable_audit_update
  BEFORE UPDATE OR DELETE ON registration_audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

-- 3. Monotonic State Guard Table per Order
CREATE TABLE IF NOT EXISTS order_state_versions (
  order_id            TEXT PRIMARY KEY,
  service_type        service_domain NOT NULL,
  last_status         TEXT NOT NULL,
  last_state_version  BIGINT NOT NULL DEFAULT 1,
  role_versions       JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Notification Events & Escalation / Deduplication Ledger
CREATE TABLE IF NOT EXISTS notification_events (
  event_id            TEXT PRIMARY KEY,
  trigger_name        TEXT NOT NULL,
  service_type        service_domain NOT NULL,
  target_role         TEXT NOT NULL,
  target_user_id      TEXT NOT NULL,
  state_version       BIGINT NOT NULL,
  priority            notification_priority NOT NULL,
  channels            TEXT[] NOT NULL,
  dedupe_key          TEXT NOT NULL,
  collapse_key        TEXT,
  ttl_seconds         INTEGER NOT NULL,
  deep_link           TEXT NOT NULL,
  locale              TEXT NOT NULL DEFAULT 'ar',
  variables           JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurrence_count    INTEGER NOT NULL DEFAULT 1,
  push_suppressed     BOOLEAN NOT NULL DEFAULT FALSE,
  acked_at            TIMESTAMPTZ,
  escalated_at        TIMESTAMPTZ,
  escalation_channel  TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notif_dedupe ON notification_events (dedupe_key, created_at DESC);
CREATE INDEX idx_notif_user_unread ON notification_events (target_user_id, acked_at, created_at DESC);
`;

export interface QueueDefinition {
  name: string;
  priority: 'P0' | 'P1' | 'P2' | 'P3' | 'system';
  concurrency: number;
  windowOrSla: string;
  purpose: string;
}

export const QUEUE_TOPOLOGY_SPEC: QueueDefinition[] = [
  {
    name: 'notif:p0:critical',
    priority: 'P0',
    concurrency: 32,
    windowOrSla: 'Immediate (<250ms) · 15s ACK escalation timer',
    purpose:
      'SOS alerts, admin registration approval requests, webhook outages, suspicious security flags',
  },
  {
    name: 'notif:p1:high',
    priority: 'P1',
    concurrency: 24,
    windowOrSla: 'Immediate (<500ms) · 30s offline SMS/WA escalation',
    purpose:
      'Rider/captain pending review, offer accepted, arrived, parcel OTP, COD settlement, cancellations',
  },
  {
    name: 'notif:coalesce:bids',
    priority: 'P2',
    concurrency: 12,
    windowOrSla: '10s sliding window · collapse_key = offers_{{order_id}}',
    purpose:
      'Coalesces rapid captain offers into min_fare & offer count summary push when backgrounded',
  },
  {
    name: 'notif:coalesce:matches',
    priority: 'P1',
    concurrency: 16,
    windowOrSla: '8s burst throttle per captain + 3s counter-offer debounce',
    purpose:
      'Throttles burst nearby request pushes to 1/8s per captain and debounces rapid +/- fare edits',
  },
  {
    name: 'notif:escalation:delayed',
    priority: 'system',
    concurrency: 16,
    windowOrSla: 'BullMQ delayed jobs (15,000ms P0 / 30,000ms P1)',
    purpose:
      'Checks ackedEvents in Redis/PostgreSQL; dispatches SMS/WhatsApp fallback only if unacknowledged',
  },
  {
    name: 'notif:p3:digest',
    priority: 'P3',
    concurrency: 4,
    windowOrSla: '15m admin cooldown aggregation · Daily Cron',
    purpose:
      'Zone surge aggregation, outbid notices, policy updates, Ride+Delivery+COD daily summary (never SMS/WA)',
  },
];
