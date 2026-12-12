import { NotificationDispatcher } from './dispatcher';
import { getDefaultChannelsForPriority } from './templates';
import { NotificationPayload } from './types';
import {
  RegistrationApprovalRequest,
  RegistrationAuditEntry,
  RegistrationRole,
} from '../types';

export const ADMIN_ABUSE_WINDOW_MS = 5 * 60_000;
export const ADMIN_ABUSE_THRESHOLD = 2;

export const ROLE_DEFAULT_PRIVILEGES: Record<RegistrationRole, string[]> = {
  rider: ['ride:create', 'delivery:create', 'bidding:negotiate', 'wallet:view'],
  captain: [
    'driver:feed',
    'driver:bid',
    'delivery:otp_verify',
    'delivery:cod_collect',
    'wallet:view',
  ],
  admin: [
    'admin:dashboard',
    'admin:review_drivers',
    'admin:manage_wallets',
    'admin:view_alerts',
  ],
};

export interface SubmitRegistrationInput {
  applicant_id?: string;
  requested_role: RegistrationRole;
  full_name: string;
  phone_or_email: string;
  avatar_url?: string;
  submitted_documents_or_details: RegistrationApprovalRequest['submitted_documents_or_details'];
  device_info: string;
  ip_address: string;
}

export interface AccessCheckResult {
  allowed: boolean;
  reason?: 'not_found' | 'pending_approval' | 'rejected';
  request?: RegistrationApprovalRequest;
}

export interface RegistrationGateOptions {
  dispatcher?: NotificationDispatcher;
  onEmitPayload?: (payload: NotificationPayload) => void;
  now?: () => number;
  initialRequests?: RegistrationApprovalRequest[];
  initialAuditLog?: RegistrationAuditEntry[];
}

export class RegistrationApprovalGate {
  private readonly dispatcher?: NotificationDispatcher;
  private readonly onEmitPayload?: (payload: NotificationPayload) => void;
  private readonly now: () => number;

  private readonly requests = new Map<string, RegistrationApprovalRequest>();
  private readonly auditLog: RegistrationAuditEntry[] = [];
  private readonly adminAttemptBuckets = new Map<string, number[]>();

  constructor(options: RegistrationGateOptions = {}) {
    this.dispatcher = options.dispatcher;
    this.onEmitPayload = options.onEmitPayload;
    this.now = options.now ?? (() => Date.now());

    if (options.initialRequests) {
      for (const req of options.initialRequests) {
        this.requests.set(req.approval_request_id, {
          ...req,
          privileges: [...req.privileges],
        });
      }
    }
    if (options.initialAuditLog) {
      this.auditLog.push(...options.initialAuditLog);
    }
  }

  private emit(payload: NotificationPayload): void {
    if (this.dispatcher) {
      void this.dispatcher.dispatch(payload);
    }
    this.onEmitPayload?.(payload);
  }

  private recordAudit(entry: Omit<RegistrationAuditEntry, 'audit_id' | 'timestamp'>): RegistrationAuditEntry {
    const currentMs = this.now();
    const record: RegistrationAuditEntry = {
      ...entry,
      audit_id: `AUD-${currentMs}-${Math.floor(100 + Math.random() * 899)}`,
      timestamp: new Date(currentMs).toISOString(),
    };
    // Append-only immutable audit entry (frozen copy stored)
    this.auditLog.unshift(Object.freeze({ ...record }));
    return record;
  }

  public submitRegistration(input: SubmitRegistrationInput): {
    request: RegistrationApprovalRequest;
    auditEntry: RegistrationAuditEntry;
    suspiciousSecurityTriggered: boolean;
  } {
    const currentMs = this.now();
    const approvalRequestId = `APR-${currentMs}-${Math.floor(100 + Math.random() * 899)}`;
    const applicantId =
      input.applicant_id ||
      `USR-${currentMs}-${Math.floor(1000 + Math.random() * 8999)}`;

    const resolvedAvatarUrl =
      input.avatar_url || input.submitted_documents_or_details.avatarUrl || undefined;

    // CRITICAL GATE: Always enforce pending_approval, is_active: false, privileges: [] for EVERY role
    const request: RegistrationApprovalRequest = {
      approval_request_id: approvalRequestId,
      applicant_id: applicantId,
      requested_role: input.requested_role,
      full_name: input.full_name.trim(),
      phone_or_email: input.phone_or_email.trim(),
      submitted_documents_or_details: {
        ...input.submitted_documents_or_details,
        ...(resolvedAvatarUrl ? { avatarUrl: resolvedAvatarUrl } : {}),
      },
      ...(resolvedAvatarUrl ? { avatar_url: resolvedAvatarUrl } : {}),
      device_info: input.device_info || 'Unknown Device',
      ip_address: input.ip_address || '127.0.0.1',
      submitted_at: new Date(currentMs).toISOString(),
      status: 'pending_approval',
      is_active: false,
      privileges: [],
    };

    this.requests.set(approvalRequestId, request);

    const auditEntry = this.recordAudit({
      approval_request_id: approvalRequestId,
      applicant_id: applicantId,
      requested_role: input.requested_role,
      action: 'submitted',
      actor_id: applicantId,
      reason: `Manual owner review required for ${input.requested_role}`,
      device_info: request.device_info,
      ip_address: request.ip_address,
    });

    const roleArabic =
      input.requested_role === 'admin'
        ? 'موظف / إدارة'
        : input.requested_role === 'captain'
        ? 'كابتن'
        : 'راكب';

    // 1. Notify Applicant (P2): received and awaiting manual owner review
    this.emit({
      event_id: `EVT-REG-SUB-${currentMs}-${Math.floor(Math.random() * 999)}`,
      trigger: 'user.registration.submitted',
      service_type: 'account',
      target_role:
        input.requested_role === 'captain' ? 'captain' : 'sender_rider',
      target_user_id: applicantId,
      state_version: 1,
      priority: 'P2',
      channels: getDefaultChannelsForPriority(
        'P2',
        input.requested_role === 'captain' ? 'captain' : 'sender_rider'
      ),
      dedupe_key: `reg_sub:${approvalRequestId}`,
      ttl_seconds: 86400,
      deep_link: 'twsila://account/pending-approval',
      created_at: new Date(currentMs).toISOString(),
      variables: {
        approval_request_id: approvalRequestId,
        applicant_id: applicantId,
        full_name: request.full_name,
        requested_role: roleArabic,
      },
      metadata: {
        approval_request_id: approvalRequestId,
      },
    });

    // 2. Immediately notify Owner: P0 for admin, P1 for rider & captain
    if (input.requested_role === 'admin') {
      this.emit({
        event_id: `EVT-ADM-APR-${currentMs}-${Math.floor(Math.random() * 999)}`,
        trigger: 'admin.registration.approval_required',
        service_type: 'account',
        target_role: 'admin',
        target_user_id: 'owner',
        state_version: 1,
        priority: 'P0',
        channels: getDefaultChannelsForPriority('P0', 'admin'),
        dedupe_key: `admin_apr:${approvalRequestId}`,
        ttl_seconds: 86400,
        deep_link: `twsila://admin/approvals/${approvalRequestId}`,
        created_at: new Date(currentMs).toISOString(),
        variables: {
          approval_request_id: approvalRequestId,
          applicant_id: applicantId,
          full_name: request.full_name,
          phone_or_email: request.phone_or_email,
          device_info: request.device_info,
          ip_address: request.ip_address,
        },
        metadata: {
          approval_request_id: approvalRequestId,
          account_id: applicantId,
        },
      });
    } else {
      this.emit({
        event_id: `EVT-USR-REV-${currentMs}-${Math.floor(Math.random() * 999)}`,
        trigger: 'admin.user.pending_review',
        service_type: 'account',
        target_role: 'admin',
        target_user_id: 'owner',
        state_version: 1,
        priority: 'P1',
        channels: getDefaultChannelsForPriority('P1', 'admin'),
        dedupe_key: `user_rev:${approvalRequestId}`,
        ttl_seconds: 86400,
        deep_link: `twsila://admin/registrations/${approvalRequestId}`,
        created_at: new Date(currentMs).toISOString(),
        variables: {
          approval_request_id: approvalRequestId,
          applicant_id: applicantId,
          full_name: request.full_name,
          phone_or_email: request.phone_or_email,
          requested_role: input.requested_role,
          requested_role_ar: roleArabic,
          details_summary:
            input.submitted_documents_or_details.summary || roleArabic,
        },
        metadata: {
          approval_request_id: approvalRequestId,
          account_id: applicantId,
        },
      });
    }

    // 3. Detect repeated unauthorized admin sign-up attempts from same IP/device/identifier
    let suspiciousSecurityTriggered = false;
    if (input.requested_role === 'admin') {
      const fingerprintKeys = [
        `ip:${request.ip_address}`,
        `dev:${request.device_info}`,
        `id:${request.phone_or_email.toLowerCase()}`,
      ];

      let maxAttempts = 1;
      for (const fp of fingerprintKeys) {
        const recent = (this.adminAttemptBuckets.get(fp) ?? []).filter(
          (ts) => currentMs - ts <= ADMIN_ABUSE_WINDOW_MS
        );
        recent.push(currentMs);
        this.adminAttemptBuckets.set(fp, recent);
        if (recent.length > maxAttempts) {
          maxAttempts = recent.length;
        }
      }

      if (maxAttempts >= ADMIN_ABUSE_THRESHOLD) {
        suspiciousSecurityTriggered = true;
        this.recordAudit({
          approval_request_id: approvalRequestId,
          applicant_id: applicantId,
          requested_role: 'admin',
          action: 'suspicious_admin_attempt_blocked',
          actor_id: 'security_gate',
          reason: `Repeated admin registration attempts (${maxAttempts} within 5m)`,
          device_info: request.device_info,
          ip_address: request.ip_address,
        });

        this.emit({
          event_id: `EVT-SEC-${currentMs}-${Math.floor(Math.random() * 999)}`,
          trigger: 'admin.security.suspicious_account',
          service_type: 'account',
          target_role: 'admin',
          target_user_id: 'owner',
          state_version: maxAttempts,
          priority: 'P0',
          channels: getDefaultChannelsForPriority('P0', 'admin'),
          dedupe_key: `sec_admin:${request.ip_address}:${maxAttempts}`,
          ttl_seconds: 86400,
          deep_link: `twsila://admin/security/${applicantId}`,
          created_at: new Date(currentMs).toISOString(),
          variables: {
            account_id: applicantId,
            attempt_count: maxAttempts,
            device_info: request.device_info,
            ip_address: request.ip_address,
          },
          metadata: {
            account_id: applicantId,
            occurrence_count: maxAttempts,
          },
        });
      }
    }

    return {
      request: { ...request, privileges: [...request.privileges] },
      auditEntry,
      suspiciousSecurityTriggered,
    };
  }

  public assertActiveAccess(approvalRequestId: string): AccessCheckResult {
    const req = this.requests.get(approvalRequestId);
    if (!req) {
      return { allowed: false, reason: 'not_found' };
    }
    if (req.status === 'rejected' || !req.is_active || req.privileges.length === 0) {
      return {
        allowed: false,
        reason: req.status === 'rejected' ? 'rejected' : 'pending_approval',
        request: { ...req, privileges: [...req.privileges] },
      };
    }
    return {
      allowed: true,
      request: { ...req, privileges: [...req.privileges] },
    };
  }

  public approveRegistration(
    approvalRequestId: string,
    ownerId: string
  ): {
    ok: boolean;
    error?: string;
    request?: RegistrationApprovalRequest;
    auditEntry?: RegistrationAuditEntry;
  } {
    const existing = this.requests.get(approvalRequestId);
    if (!existing) {
      return { ok: false, error: 'Approval request not found' };
    }
    if (!ownerId.trim()) {
      return { ok: false, error: 'Explicit ownerId is required to approve' };
    }
    if (existing.status === 'approved') {
      return {
        ok: true,
        request: { ...existing, privileges: [...existing.privileges] },
      };
    }

    const currentMs = this.now();
    const grantedPrivileges =
      existing.requested_role === 'admin' &&
      existing.submitted_documents_or_details.requestedPermission
        ? [
            ...ROLE_DEFAULT_PRIVILEGES.admin,
            `perm:${existing.submitted_documents_or_details.requestedPermission}`,
          ]
        : [...ROLE_DEFAULT_PRIVILEGES[existing.requested_role]];

    const updated: RegistrationApprovalRequest = {
      ...existing,
      status: 'approved',
      is_active: true,
      privileges: grantedPrivileges,
      reviewed_at: new Date(currentMs).toISOString(),
      reviewed_by: ownerId,
      rejection_reason: undefined,
    };
    this.requests.set(approvalRequestId, updated);

    const auditEntry = this.recordAudit({
      approval_request_id: approvalRequestId,
      applicant_id: existing.applicant_id,
      requested_role: existing.requested_role,
      action: 'approved',
      actor_id: ownerId,
      reason: `Explicitly approved by owner (${ownerId})`,
      device_info: existing.device_info,
      ip_address: existing.ip_address,
    });

    const roleArabic =
      existing.requested_role === 'admin'
        ? 'موظف / إدارة'
        : existing.requested_role === 'captain'
        ? 'كابتن'
        : 'راكب';

    this.emit({
      event_id: `EVT-REG-APP-${currentMs}-${Math.floor(Math.random() * 999)}`,
      trigger: 'user.registration.approved',
      service_type: 'account',
      target_role:
        existing.requested_role === 'captain'
          ? 'captain'
          : existing.requested_role === 'admin'
          ? 'admin'
          : 'sender_rider',
      target_user_id: existing.applicant_id,
      state_version: 2,
      priority: 'P1',
      channels: ['in_app', 'push', 'sms', 'whatsapp'],
      dedupe_key: `reg_app:${approvalRequestId}`,
      ttl_seconds: 86400,
      deep_link: 'twsila://home',
      created_at: new Date(currentMs).toISOString(),
      variables: {
        approval_request_id: approvalRequestId,
        applicant_id: existing.applicant_id,
        full_name: existing.full_name,
        requested_role: roleArabic,
      },
      metadata: {
        approval_request_id: approvalRequestId,
      },
    });

    return {
      ok: true,
      request: { ...updated, privileges: [...updated.privileges] },
      auditEntry,
    };
  }

  public rejectRegistration(
    approvalRequestId: string,
    ownerId: string,
    reason: string
  ): {
    ok: boolean;
    error?: string;
    request?: RegistrationApprovalRequest;
    auditEntry?: RegistrationAuditEntry;
  } {
    const existing = this.requests.get(approvalRequestId);
    if (!existing) {
      return { ok: false, error: 'Approval request not found' };
    }
    if (!ownerId.trim()) {
      return { ok: false, error: 'Explicit ownerId is required to reject' };
    }
    const cleanReason =
      reason.trim() || 'لم تستوفِ البيانات أو المستندات متطلبات المراجعة اليدوية.';
    const currentMs = this.now();

    const updated: RegistrationApprovalRequest = {
      ...existing,
      status: 'rejected',
      is_active: false,
      privileges: [],
      reviewed_at: new Date(currentMs).toISOString(),
      reviewed_by: ownerId,
      rejection_reason: cleanReason,
    };
    this.requests.set(approvalRequestId, updated);

    const auditEntry = this.recordAudit({
      approval_request_id: approvalRequestId,
      applicant_id: existing.applicant_id,
      requested_role: existing.requested_role,
      action: 'rejected',
      actor_id: ownerId,
      reason: cleanReason,
      device_info: existing.device_info,
      ip_address: existing.ip_address,
    });

    this.emit({
      event_id: `EVT-REG-REJ-${currentMs}-${Math.floor(Math.random() * 999)}`,
      trigger: 'user.registration.rejected',
      service_type: 'account',
      target_role:
        existing.requested_role === 'captain'
          ? 'captain'
          : existing.requested_role === 'admin'
          ? 'admin'
          : 'sender_rider',
      target_user_id: existing.applicant_id,
      state_version: 2,
      priority: 'P1',
      channels: ['in_app', 'push', 'sms', 'whatsapp'],
      dedupe_key: `reg_rej:${approvalRequestId}`,
      ttl_seconds: 86400,
      deep_link: 'twsila://account/status',
      created_at: new Date(currentMs).toISOString(),
      variables: {
        approval_request_id: approvalRequestId,
        applicant_id: existing.applicant_id,
        full_name: existing.full_name,
        reason: cleanReason,
      },
      metadata: {
        approval_request_id: approvalRequestId,
      },
    });

    return {
      ok: true,
      request: { ...updated, privileges: [] },
      auditEntry,
    };
  }

  public getRequestById(
    approvalRequestId: string
  ): RegistrationApprovalRequest | undefined {
    const req = this.requests.get(approvalRequestId);
    return req ? { ...req, privileges: [...req.privileges] } : undefined;
  }

  public getPendingRequests(): RegistrationApprovalRequest[] {
    return Array.from(this.requests.values())
      .filter((r) => r.status === 'pending_approval')
      .map((r) => ({ ...r, privileges: [...r.privileges] }));
  }

  public getAllRequests(): RegistrationApprovalRequest[] {
    return Array.from(this.requests.values()).map((r) => ({
      ...r,
      privileges: [...r.privileges],
    }));
  }

  public getAuditLog(): readonly RegistrationAuditEntry[] {
    return [...this.auditLog];
  }
}
