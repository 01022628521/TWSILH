import { ServiceType, TargetRole } from './types';

export type OrderLifecycleStatus =
  | 'bidding'
  | 'driver_assigned'
  | 'arrived'
  | 'in_progress'
  | 'completed'
  | 'arrived_pickup'
  | 'picked_up'
  | 'in_transit'
  | 'arrived_dropoff'
  | 'delivered'
  | 'failed_delivery'
  | 'returned'
  | 'cancelled';

interface OrderGuardEntry {
  serviceType: ServiceType;
  lastVersion: number;
  lastStatus: OrderLifecycleStatus;
  roleLastVersion: Partial<Record<TargetRole, number>>;
}

const RIDE_RANK: Partial<Record<OrderLifecycleStatus, number>> = {
  bidding: 0,
  driver_assigned: 1,
  arrived: 2,
  in_progress: 3,
  completed: 4,
  cancelled: 99,
};

const DELIVERY_RANK: Partial<Record<OrderLifecycleStatus, number>> = {
  bidding: 0,
  driver_assigned: 1,
  arrived_pickup: 2,
  picked_up: 3,
  in_transit: 4,
  arrived_dropoff: 5,
  delivered: 6,
  failed_delivery: 5,
  returned: 6,
  cancelled: 99,
};

const TRIGGER_IMPLIED_STATUS: Record<string, OrderLifecycleStatus> = {
  'ride.request.searching': 'bidding',
  'ride.searching.started': 'bidding',
  'ride.bid.received': 'bidding',
  'ride.bid.counter_updated': 'bidding',
  'ride.captain.assigned': 'driver_assigned',
  'ride.captain.arrived': 'arrived',
  'ride.trip.started': 'in_progress',
  'ride.trip.milestone_dropoff': 'in_progress',
  'ride.trip.completed': 'completed',
  'ride.request.cancelled': 'cancelled',
  'ride.ride.cancelled': 'cancelled',
  'ride.captain.reassigned_no_movement': 'bidding',
  'ride.captain.cancelled_reopened': 'bidding',

  'delivery.searching.started': 'bidding',
  'delivery.courier.assigned': 'driver_assigned',
  'delivery.arrived_pickup': 'arrived_pickup',
  'delivery.picked_up': 'picked_up',
  'delivery.in_transit': 'in_transit',
  'delivery.otp_required': 'arrived_dropoff',
  'delivery.delivered_cod': 'delivered',
  'delivery.failed_or_returning': 'failed_delivery',

  'captain.request.matched': 'bidding',
  'captain.delivery.matched': 'bidding',
  'captain.bid.accepted': 'driver_assigned',
  'captain.bid.lost': 'driver_assigned',
  'captain.bid.outbid': 'driver_assigned',
  'captain.trip.started': 'in_progress',
  'captain.trip.completed': 'completed',
  'captain.ride.cancelled': 'cancelled',
  'captain.trip.cancelled': 'cancelled',
};

const SAME_VERSION_ALLOWED_TRIGGERS = new Set([
  'ride.bid.received',
  'ride.bid.counter_updated',
  'ride.trip.milestone_dropoff',
  'captain.request.matched',
  'captain.delivery.matched',
  'captain.bid.lost',
  'captain.bid.outbid',
]);

export interface StateValidationOutcome {
  allowed: boolean;
  reason?: 'stale_version' | 'invalid_transition';
}

export class OrderStateGuard {
  private readonly orders = new Map<string, OrderGuardEntry>();

  public validateAndCommit(params: {
    orderId?: string;
    serviceType: ServiceType;
    stateVersion: number;
    trigger: string;
    targetRole?: TargetRole;
    explicitStatus?: OrderLifecycleStatus;
  }): StateValidationOutcome {
    const {
      orderId,
      serviceType,
      stateVersion,
      trigger,
      targetRole,
      explicitStatus,
    } = params;

    if (!orderId || serviceType === 'account' || trigger.startsWith('admin.')) {
      return { allowed: true };
    }

    const nextStatus = explicitStatus ?? TRIGGER_IMPLIED_STATUS[trigger];
    const existing = this.orders.get(orderId);

    if (!existing) {
      const roleLastVersion: Partial<Record<TargetRole, number>> = {};
      if (targetRole) {
        roleLastVersion[targetRole] = stateVersion;
      }
      this.orders.set(orderId, {
        serviceType,
        lastVersion: stateVersion,
        lastStatus: nextStatus ?? 'bidding',
        roleLastVersion,
      });
      return { allowed: true };
    }

    const isBurstOrNonTransition = SAME_VERSION_ALLOWED_TRIGGERS.has(trigger);

    // Global strict out-of-order check: older version than already processed order version
    if (stateVersion < existing.lastVersion) {
      return { allowed: false, reason: 'stale_version' };
    }

    // Strict monotonic check per (order_id, target_role): drop incoming_version <= last_seen_version
    if (targetRole && !isBurstOrNonTransition) {
      const rolePrevVersion = existing.roleLastVersion[targetRole];
      if (rolePrevVersion !== undefined && stateVersion <= rolePrevVersion) {
        return { allowed: false, reason: 'stale_version' };
      }
    } else if (!targetRole && !isBurstOrNonTransition && stateVersion <= existing.lastVersion) {
      return { allowed: false, reason: 'stale_version' };
    }

    if (nextStatus) {
      const rankMap = serviceType === 'delivery' ? DELIVERY_RANK : RIDE_RANK;
      const prevRank = rankMap[existing.lastStatus];
      const nextRank = rankMap[nextStatus];

      // Allow failed_delivery -> returned progression explicitly
      const isFailureToReturn =
        existing.lastStatus === 'failed_delivery' && nextStatus === 'returned';

      // Allow explicit order reopen back to bidding when captain fails to move or cancels before trip start
      const isExplicitReopen =
        nextStatus === 'bidding' &&
        (existing.lastStatus === 'driver_assigned' ||
          existing.lastStatus === 'arrived' ||
          existing.lastStatus === 'arrived_pickup') &&
        (trigger === 'ride.captain.reassigned_no_movement' ||
          trigger === 'ride.captain.cancelled_reopened');

      // Cannot revert or advance from terminal states
      const isPrevTerminal =
        existing.lastStatus === 'completed' ||
        existing.lastStatus === 'delivered' ||
        existing.lastStatus === 'returned' ||
        existing.lastStatus === 'cancelled';

      if (isPrevTerminal && nextStatus !== existing.lastStatus) {
        return { allowed: false, reason: 'invalid_transition' };
      }

      if (
        !isFailureToReturn &&
        !isExplicitReopen &&
        prevRank !== undefined &&
        nextRank !== undefined &&
        nextRank < prevRank
      ) {
        return { allowed: false, reason: 'invalid_transition' };
      }
    }

    const updatedRoleVersions = { ...existing.roleLastVersion };
    if (targetRole) {
      updatedRoleVersions[targetRole] = Math.max(
        updatedRoleVersions[targetRole] ?? -Infinity,
        stateVersion
      );
    }

    this.orders.set(orderId, {
      serviceType,
      lastVersion: Math.max(existing.lastVersion, stateVersion),
      lastStatus: nextStatus ?? existing.lastStatus,
      roleLastVersion: updatedRoleVersions,
    });

    return { allowed: true };
  }

  public resetOrder(orderId: string): void {
    this.orders.delete(orderId);
  }

  public clearAll(): void {
    this.orders.clear();
  }
}
