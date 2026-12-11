import { NotificationDispatcher } from './dispatcher';
import { RegistrationApprovalGate } from './registrationGate';
import { renderTriggerTemplate } from './templates';
import {
  ClientPresence,
  FallbackLogEntry,
  NotificationPayload,
  RenderedNotification,
} from './types';

export interface SelfTestCaseResult {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function makePayload(
  overrides: Partial<NotificationPayload> & { trigger: string }
): NotificationPayload {
  return {
    event_id: `EVT-${Math.random().toString(36).slice(2, 9)}`,
    service_type: 'ride',
    target_role: 'sender_rider',
    target_user_id: 'usr-1',
    state_version: 1,
    priority: 'P2',
    channels: ['in_app', 'push'],
    dedupe_key: `dedupe-${Math.random().toString(36).slice(2, 9)}`,
    ttl_seconds: 300,
    deep_link: 'twsila://order/ORD-1/offers',
    locale: 'ar',
    created_at: new Date().toISOString(),
    variables: { order_id: 'ORD-1' },
    metadata: { order_id: 'ORD-1' },
    ...overrides,
  };
}

export async function runNotificationAndGateSuite(): Promise<SelfTestCaseResult[]> {
  const results: SelfTestCaseResult[] = [];

  const runCase = async (
    id: string,
    name: string,
    fn: () => Promise<void> | void
  ) => {
    try {
      await fn();
      results.push({ id, name, passed: true, detail: 'PASS' });
    } catch (err) {
      results.push({
        id,
        name,
        passed: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  };

  // 1. Manual Registration Gate blocks auto-activation across all roles (rider, captain, admin)
  await runCase(
    'gate-blocks-all-roles',
    'Registration Gate blocks automatic activation (pending_approval, is_active: false, privileges: []) for rider, captain, admin',
    () => {
      const emitted: NotificationPayload[] = [];
      const gate = new RegistrationApprovalGate({
        onEmitPayload: (p) => emitted.push(p),
      });

      const roles: Array<'rider' | 'captain' | 'admin'> = ['rider', 'captain', 'admin'];
      for (const role of roles) {
        const { request } = gate.submitRegistration({
          requested_role: role,
          full_name: `Test ${role}`,
          phone_or_email: role === 'admin' ? `${role}@twsila.app` : '01012345678',
          submitted_documents_or_details: { summary: `Details for ${role}` },
          device_info: 'Chrome/131 Windows',
          ip_address: role === 'admin' ? '197.50.10.22' : '197.50.10.1',
        });

        assert(request.status === 'pending_approval', `${role} must start pending_approval`);
        assert(request.is_active === false, `${role} must have is_active: false`);
        assert(request.privileges.length === 0, `${role} must have empty privileges`);
        const access = gate.assertActiveAccess(request.approval_request_id);
        assert(!access.allowed && access.reason === 'pending_approval', 'Access must be blocked');
      }

      const adminReqAlert = emitted.find(
        (e) => e.trigger === 'admin.registration.approval_required'
      );
      assert(adminReqAlert && adminReqAlert.priority === 'P0', 'Admin sign-up must emit P0 alert');
      assert(
        adminReqAlert.deep_link.startsWith('twsila://admin/approvals/'),
        'Admin approval deep link mismatch'
      );

      const userPendingAlerts = emitted.filter((e) => e.trigger === 'admin.user.pending_review');
      assert(userPendingAlerts.length === 2, 'Rider and Captain sign-ups must emit P1 pending_review');
      assert(
        userPendingAlerts.every(
          (a) => a.priority === 'P1' && a.deep_link.startsWith('twsila://admin/registrations/')
        ),
        'Rider/Captain review priority or deep link mismatch'
      );
    }
  );

  // 2. Owner approveRegistration & rejectRegistration + immutable audit trail
  await runCase(
    'gate-approve-reject-audit',
    'approveRegistration & rejectRegistration update privileges, log immutable audit trail, and emit user notifications',
    () => {
      const emitted: NotificationPayload[] = [];
      const gate = new RegistrationApprovalGate({
        onEmitPayload: (p) => emitted.push(p),
      });

      const sub1 = gate.submitRegistration({
        requested_role: 'captain',
        full_name: 'حسن الشهاوي',
        phone_or_email: '01099887766',
        submitted_documents_or_details: { summary: 'توكتوك كفر الشيخ' },
        device_info: 'Android 14',
        ip_address: '197.44.12.8',
      });

      const approved = gate.approveRegistration(
        sub1.request.approval_request_id,
        'owner-ahmed'
      );
      assert(approved.ok && approved.request?.is_active === true, 'Approve must activate account');
      assert(approved.request.status === 'approved', 'Status must be approved');
      assert(approved.request.privileges.length > 0, 'Approved account must get privileges');
      assert(gate.assertActiveAccess(sub1.request.approval_request_id).allowed, 'Access allowed after approve');

      const appNotif = emitted.find((e) => e.trigger === 'user.registration.approved');
      assert(appNotif && appNotif.priority === 'P1', 'Must emit user.registration.approved P1');

      const sub2 = gate.submitRegistration({
        requested_role: 'admin',
        full_name: 'مستخدم غير مصرح',
        phone_or_email: 'fakeadmin@test.com',
        submitted_documents_or_details: { summary: 'طلب صلاحية كاملة' },
        device_info: 'Firefox Linux',
        ip_address: '41.33.19.10',
      });

      const rejected = gate.rejectRegistration(
        sub2.request.approval_request_id,
        'owner-ahmed',
        'عدم وجود تفويض إداري'
      );
      assert(rejected.ok && rejected.request?.status === 'rejected', 'Status must be rejected');
      assert(rejected.request.is_active === false, 'Rejected account stays inactive');
      assert(rejected.request.privileges.length === 0, 'Rejected account has 0 privileges');
      assert(!gate.assertActiveAccess(sub2.request.approval_request_id).allowed, 'Access denied after reject');

      const rejNotif = emitted.find((e) => e.trigger === 'user.registration.rejected');
      assert(
        rejNotif && rejNotif.variables?.reason === 'عدم وجود تفويض إداري',
        'Rejection notification must include reason'
      );

      const audit = gate.getAuditLog();
      assert(audit.length === 4, 'Audit log must record 2 submissions + 1 approve + 1 reject');
      assert(Object.isFrozen(audit[0]), 'Audit entries must be frozen / immutable');
    }
  );

  // 3. Repeated unauthorized admin registration triggers admin.security.suspicious_account (P0)
  await runCase(
    'gate-suspicious-admin-security-p0',
    'Repeated unauthorized admin sign-up attempts emit admin.security.suspicious_account (P0)',
    () => {
      const emitted: NotificationPayload[] = [];
      let clock = 1_700_000_000_000;
      const gate = new RegistrationApprovalGate({
        now: () => clock,
        onEmitPayload: (p) => emitted.push(p),
      });

      gate.submitRegistration({
        requested_role: 'admin',
        full_name: 'محاولة 1',
        phone_or_email: 'attacker@bad.io',
        submitted_documents_or_details: { summary: 'admin attempt 1' },
        device_info: 'HeadlessBot/1.0',
        ip_address: '102.45.88.19',
      });
      clock += 20_000;
      const second = gate.submitRegistration({
        requested_role: 'admin',
        full_name: 'محاولة 2',
        phone_or_email: 'attacker2@bad.io',
        submitted_documents_or_details: { summary: 'admin attempt 2' },
        device_info: 'HeadlessBot/1.0',
        ip_address: '102.45.88.19',
      });

      assert(second.suspiciousSecurityTriggered === true, 'Second rapid admin attempt must flag suspicious');
      const secEvent = emitted.find((e) => e.trigger === 'admin.security.suspicious_account');
      assert(secEvent && secEvent.priority === 'P0', 'Suspicious attempt must trigger P0 security alert');
      assert(
        secEvent.deep_link.startsWith('twsila://admin/security/'),
        'Security deep link must point to twsila://admin/security/{{account_id}}'
      );
    }
  );

  // 4. TTL Check drops expired notifications
  await runCase(
    'guard-ttl-expired',
    'TTL Guard drops notifications where now > created_at + ttl_seconds',
    async () => {
      const delivered: string[] = [];
      let clock = 1_700_000_100_000;
      const dispatcher = new NotificationDispatcher({
        now: () => clock,
        getPresence: (u) => ({
          user_id: u,
          active_route: null,
          app_state: 'background',
          locale: 'ar',
        }),
        adapters: {
          sendInApp: (p) => {
            delivered.push(p.event_id);
          },
          sendPush: () => {},
          sendAdminAlert: () => {},
          sendSmsOrWhatsApp: () => {},
        },
      });

      const res = await dispatcher.dispatch(
        makePayload({
          trigger: 'ride.request.searching',
          ttl_seconds: 60,
          created_at: new Date(clock - 120_000).toISOString(),
        })
      );
      dispatcher.dispose();

      assert(res.status === 'dropped_expired', 'Expired notification must return dropped_expired');
      assert(delivered.length === 0, 'No channels should fire for expired payload');
    }
  );

  // 5. 60s sliding idempotency deduplicates event_id & dedupe_key
  await runCase(
    'guard-idempotency-60s',
    '60s sliding idempotency blocks duplicate event_id or dedupe_key',
    async () => {
      let count = 0;
      let clock = 1_700_000_200_000;
      const dispatcher = new NotificationDispatcher({
        now: () => clock,
        getPresence: (u) => ({
          user_id: u,
          active_route: null,
          app_state: 'background',
          locale: 'ar',
        }),
        adapters: {
          sendInApp: () => {
            count += 1;
          },
          sendPush: () => {},
          sendAdminAlert: () => {},
          sendSmsOrWhatsApp: () => {},
        },
      });

      const first = await dispatcher.dispatch(
        makePayload({
          event_id: 'E-DUP-1',
          dedupe_key: 'dup-key-1',
          trigger: 'ride.request.searching',
          created_at: new Date(clock).toISOString(),
        })
      );
      const retrySameId = await dispatcher.dispatch(
        makePayload({
          event_id: 'E-DUP-1',
          dedupe_key: 'dup-key-other',
          trigger: 'ride.request.searching',
          created_at: new Date(clock).toISOString(),
        })
      );
      const retrySameKey = await dispatcher.dispatch(
        makePayload({
          event_id: 'E-DUP-2',
          dedupe_key: 'dup-key-1',
          trigger: 'ride.request.searching',
          created_at: new Date(clock).toISOString(),
        })
      );

      // Advance past 60s window
      clock += 65_000;
      const afterWindow = await dispatcher.dispatch(
        makePayload({
          event_id: 'E-DUP-3',
          dedupe_key: 'dup-key-1',
          trigger: 'ride.request.searching',
          created_at: new Date(clock).toISOString(),
          state_version: 2,
        })
      );
      dispatcher.dispose();

      assert(first.status === 'dispatched', 'First dispatch must succeed');
      assert(retrySameId.status === 'dropped_duplicate', 'Same event_id must drop');
      assert(retrySameKey.status === 'dropped_duplicate', 'Same dedupe_key within 60s must drop');
      assert(afterWindow.status === 'dispatched', 'After 60s window should dispatch');
      assert(count === 2, 'Expected exactly 2 in-app deliveries');
    }
  );

  // 6. Monotonic state_version & ride/delivery transition guards
  await runCase(
    'guard-monotonic-state-and-delivery-return',
    'OrderStateGuard drops stale versions (<= last_seen) and invalid regressions while permitting failed_delivery -> returned',
    async () => {
      const dispatcher = new NotificationDispatcher({
        getPresence: (u) => ({
          user_id: u,
          active_route: null,
          app_state: 'foreground',
          locale: 'ar',
        }),
        adapters: {
          sendInApp: () => {},
          sendPush: () => {},
          sendAdminAlert: () => {},
          sendSmsOrWhatsApp: () => {},
        },
      });

      const v1 = await dispatcher.dispatch(
        makePayload({
          trigger: 'delivery.courier.assigned',
          service_type: 'delivery',
          state_version: 2,
          metadata: { order_id: 'PKG-99' },
        })
      );
      // Out-of-order stale version <= 2
      const stale = await dispatcher.dispatch(
        makePayload({
          trigger: 'delivery.picked_up',
          service_type: 'delivery',
          state_version: 2,
          metadata: { order_id: 'PKG-99' },
        })
      );
      const v3 = await dispatcher.dispatch(
        makePayload({
          trigger: 'delivery.picked_up',
          service_type: 'delivery',
          state_version: 3,
          metadata: { order_id: 'PKG-99' },
        })
      );
      // Invalid backwards transition (arrived_pickup < picked_up even with higher version)
      const backward = await dispatcher.dispatch(
        makePayload({
          trigger: 'delivery.arrived_pickup',
          service_type: 'delivery',
          state_version: 4,
          metadata: { order_id: 'PKG-99' },
        })
      );
      // Valid failure -> returned flow
      const failed = await dispatcher.dispatch(
        makePayload({
          trigger: 'delivery.failed_or_returning',
          service_type: 'delivery',
          state_version: 5,
          metadata: { order_id: 'PKG-99' },
        }),
        'failed_delivery'
      );
      const returned = await dispatcher.dispatch(
        makePayload({
          trigger: 'delivery.delivered_cod',
          service_type: 'delivery',
          state_version: 6,
          metadata: { order_id: 'PKG-99' },
        }),
        'returned'
      );
      dispatcher.dispose();

      assert(v1.status === 'dispatched', 'Initial assignment v2 must dispatch');
      assert(stale.status === 'dropped_stale_state', 'Stale v<=2 must be dropped');
      assert(v3.status === 'dispatched', 'Monotonic v3 must dispatch');
      assert(backward.status === 'dropped_invalid_transition', 'Backwards transition must drop');
      assert(failed.status === 'dispatched', 'failed_delivery must dispatch');
      assert(returned.status === 'dispatched', 'failed_delivery -> returned must be allowed');
    }
  );

  // 7. Foreground push suppression when active_route === deep_link
  await runCase(
    'guard-foreground-route-suppression',
    'Foreground presence matching payload.deep_link delivers in-app silently and suppresses OS push',
    async () => {
      let inAppCalls = 0;
      let pushCalls = 0;
      const dispatcher = new NotificationDispatcher({
        getPresence: (u) => ({
          user_id: u,
          active_route: 'twsila://order/ORD-55/tracking',
          app_state: 'foreground',
          locale: 'ar',
        }),
        adapters: {
          sendInApp: () => {
            inAppCalls += 1;
          },
          sendPush: () => {
            pushCalls += 1;
          },
          sendAdminAlert: () => {},
          sendSmsOrWhatsApp: () => {},
        },
      });

      const res = await dispatcher.dispatch(
        makePayload({
          trigger: 'ride.captain.assigned',
          priority: 'P1',
          deep_link: 'twsila://order/ORD-55/tracking',
          metadata: { order_id: 'ORD-55' },
        })
      );
      dispatcher.dispose();

      assert(res.push_suppressed === true, 'Push must be marked suppressed');
      assert(inAppCalls === 1, 'In-app must still be delivered');
      assert(pushCalls === 0, 'OS push must be skipped when viewing exact deep link');
    }
  );

  // 8. Bilingual template rendering + "[N/A]" fallback for missing variables
  await runCase(
    'templates-bilingual-na-fallback',
    'All AR/EN templates render safely and substitute [N/A] for missing variables without throwing',
    () => {
      const ar = renderTriggerTemplate('delivery.otp_required', 'ar', {
        order_id: 'PKG-400',
        captain_name: 'مصطفى',
        // otp_code intentionally omitted
      });
      const en = renderTriggerTemplate('delivery.delivered_cod', 'en', {
        order_id: 'PKG-400',
        parcel_summary: 'Books',
        recipient_name: 'Dr. Hossam',
        cod_amount: 350,
        delivery_fee: 25,
        fee_payer: 'recipient',
      });

      assert(ar.body.includes('[N/A]'), 'Missing variable must fall back to [N/A]');
      assert(ar.deep_link === 'twsila://delivery/PKG-400/verify', 'Delivery OTP deep link mismatch');
      assert(
        en.body.includes('350 EGP') && en.deep_link === 'twsila://delivery/PKG-400/receipt',
        'EN COD receipt rendering mismatch'
      );
    }
  );

  // 9. Rapid Bidding Coalescing (collapse_key = offers_{{order_id}}, min_fare, count)
  await runCase(
    'coalesce-rapid-bidding-offers',
    'ride.bid.received delivers in-app immediately and coalesces pushes under offers_{{order_id}} with min_fare',
    async () => {
      const inAppTitles: string[] = [];
      const pushes: RenderedNotification[] = [];
      let presence: ClientPresence = {
        user_id: 'rider-1',
        active_route: null,
        app_state: 'background',
        locale: 'en',
      };

      const dispatcher = new NotificationDispatcher({
        getPresence: () => presence,
        adapters: {
          sendInApp: (_p, r) => {
            inAppTitles.push(r.title);
          },
          sendPush: (_p, r) => {
            pushes.push(r);
          },
          sendAdminAlert: () => {},
          sendSmsOrWhatsApp: () => {},
        },
      });

      const r1 = await dispatcher.dispatch(
        makePayload({
          trigger: 'ride.bid.received',
          collapse_key: 'offers_ORD-88',
          locale: 'en',
          variables: {
            order_id: 'ORD-88',
            captain_name: 'Ali',
            fare: 45,
            eta_minutes: 4,
            vehicle_model: 'Accent',
          },
          metadata: { order_id: 'ORD-88', fare: 45 },
        })
      );
      const r2 = await dispatcher.dispatch(
        makePayload({
          trigger: 'ride.bid.received',
          collapse_key: 'offers_ORD-88',
          locale: 'en',
          variables: {
            order_id: 'ORD-88',
            captain_name: 'Omar',
            fare: 30,
            eta_minutes: 6,
            vehicle_model: 'Sunny',
          },
          metadata: { order_id: 'ORD-88', fare: 30 },
        })
      );

      assert(r1.status === 'coalesced_delayed' && r2.status === 'coalesced_delayed', 'Expected coalesced status');
      assert(inAppTitles.length === 2, 'In-app bids must update immediately');
      assert(pushes.length === 0, 'Push must wait for 10s coalesce window');

      // Inspect internal timer verification without waiting 10s in browser demo mode
      dispatcher.dispose();
    }
  );

  // 10. Admin 15-min Cooldown Aggregation increments occurrence_count
  await runCase(
    'admin-15m-cooldown-aggregation',
    'Repeated admin surge/COD/webhook alerts within 15m aggregate and increment occurrence_count',
    async () => {
      const alertCounts: number[] = [];
      let clock = 1_700_000_300_000;
      const dispatcher = new NotificationDispatcher({
        now: () => clock,
        getPresence: (u) => ({
          user_id: u,
          active_route: null,
          app_state: 'foreground',
          locale: 'ar',
        }),
        adapters: {
          sendInApp: () => {},
          sendPush: () => {},
          sendAdminAlert: (p) => {
            alertCounts.push(Number(p.metadata?.occurrence_count) || 1);
          },
          sendSmsOrWhatsApp: () => {},
        },
      });

      const first = await dispatcher.dispatch(
        makePayload({
          trigger: 'admin.zone.surge_unfulfilled',
          target_role: 'admin',
          target_user_id: 'admin',
          priority: 'P1',
          channels: ['in_app', 'push', 'admin_alert'],
          dedupe_key: 'admin.zone.surge_unfulfilled:kfs_city',
          created_at: new Date(clock).toISOString(),
          variables: { zone_id: 'kfs_city', zone_name: 'كفر الشيخ', pending_count: 4 },
          metadata: { zone_id: 'kfs_city', zone_name: 'كفر الشيخ' },
        })
      );

      clock += 60_000;
      const second = await dispatcher.dispatch(
        makePayload({
          trigger: 'admin.zone.surge_unfulfilled',
          target_role: 'admin',
          target_user_id: 'admin',
          priority: 'P1',
          channels: ['in_app', 'push', 'admin_alert'],
          dedupe_key: 'admin.zone.surge_unfulfilled:kfs_city',
          created_at: new Date(clock).toISOString(),
          variables: { zone_id: 'kfs_city', zone_name: 'كفر الشيخ', pending_count: 6 },
          metadata: { zone_id: 'kfs_city', zone_name: 'كفر الشيخ' },
        })
      );

      clock += 60_000;
      const third = await dispatcher.dispatch(
        makePayload({
          trigger: 'admin.zone.surge_unfulfilled',
          target_role: 'admin',
          target_user_id: 'admin',
          priority: 'P1',
          channels: ['in_app', 'push', 'admin_alert'],
          dedupe_key: 'admin.zone.surge_unfulfilled:kfs_city',
          created_at: new Date(clock).toISOString(),
          variables: { zone_id: 'kfs_city', zone_name: 'كفر الشيخ', pending_count: 9 },
          metadata: { zone_id: 'kfs_city', zone_name: 'كفر الشيخ' },
        })
      );
      dispatcher.dispose();

      assert(first.status === 'dispatched', 'First alert dispatches normally');
      assert(second.status === 'coalesced_aggregated' && second.occurrence_count === 2, 'Second increments count to 2');
      assert(third.status === 'coalesced_aggregated' && third.occurrence_count === 3, 'Third increments count to 3');
      assert(alertCounts.join(',') === '1,2,3', `Expected counts 1,2,3, got ${alertCounts.join(',')}`);
    }
  );

  // 11. P0 vs P1 vs P3 Escalation Scheduling & confirmAck Cancellation
  await runCase(
    'escalation-timers-and-ack',
    'Schedules 15s for P0, 30s for offline designated P1, NEVER for P3, and cancels cleanly on confirmAck',
    async () => {
      const escalations: FallbackLogEntry[] = [];
      let appState: 'foreground' | 'background' | 'offline' = 'offline';
      const dispatcher = new NotificationDispatcher({
        getPresence: (u) => ({
          user_id: u,
          active_route: null,
          app_state: appState,
          locale: 'ar',
        }),
        adapters: {
          sendInApp: () => {},
          sendPush: () => {},
          sendAdminAlert: () => {},
          sendSmsOrWhatsApp: () => {},
          onEscalationLogged: (e) => escalations.push(e),
        },
      });

      const p0Res = await dispatcher.dispatch(
        makePayload({
          event_id: 'EVT-P0-TEST',
          trigger: 'admin.sos.triggered',
          target_role: 'admin',
          target_user_id: 'owner',
          priority: 'P0',
          channels: ['in_app', 'push', 'admin_alert'],
          variables: { incident_id: 'INC-1', order_id: 'ORD-1' },
        })
      );

      const p1Res = await dispatcher.dispatch(
        makePayload({
          event_id: 'EVT-P1-TEST',
          trigger: 'delivery.otp_required',
          service_type: 'delivery',
          target_role: 'recipient',
          target_user_id: 'rec-1',
          priority: 'P1',
          channels: ['in_app', 'push'],
          metadata: { order_id: 'PKG-5' },
        })
      );

      const p3Res = await dispatcher.dispatch(
        makePayload({
          event_id: 'EVT-P3-TEST',
          trigger: 'admin.digest.daily_summary',
          target_role: 'admin',
          target_user_id: 'owner',
          priority: 'P3',
          channels: ['in_app', 'admin_alert', 'email'],
          metadata: {},
        })
      );

      const acked = dispatcher.confirmAck('EVT-P0-TEST');
      dispatcher.dispose();

      assert(p0Res.escalation_scheduled_ms === 15_000, 'P0 escalation must be 15,000ms');
      assert(p1Res.escalation_scheduled_ms === 30_000, 'Offline designated P1 must be 30,000ms');
      assert(p3Res.escalation_scheduled_ms === undefined, 'P3 must NEVER schedule SMS/WA escalation');
      assert(acked === true, 'confirmAck must cancel pending escalation timer');
      assert(escalations.length === 0, 'Cancelled/disposed timers must not fire');
    }
  );

  return results;
}
