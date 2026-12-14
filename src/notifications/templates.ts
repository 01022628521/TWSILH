import { Channel, NotificationLocale, Priority, ServiceType, TargetRole } from './types';

export interface LocalizedTemplate {
  title: string;
  body: string;
}

export interface TriggerSpec {
  trigger: string;
  priority: Priority;
  service_type: ServiceType;
  target_role: TargetRole;
  ttl_seconds: number;
  deep_link_template: string;
  ar: LocalizedTemplate;
  en: LocalizedTemplate;
}

export function getDefaultChannelsForPriority(
  priority: Priority,
  targetRole: TargetRole
): Channel[] {
  if (priority === 'P0') {
    return ['in_app', 'push', 'admin_alert'];
  }
  if (priority === 'P1') {
    return targetRole === 'admin' ? ['in_app', 'push', 'admin_alert'] : ['in_app', 'push'];
  }
  if (priority === 'P2') {
    return targetRole === 'admin' ? ['in_app', 'admin_alert'] : ['in_app', 'push'];
  }
  return targetRole === 'admin' ? ['in_app', 'admin_alert', 'email'] : ['in_app'];
}

export const TRIGGER_SPECS: Record<string, TriggerSpec> = {
  // =========================================================================
  // A. ACCOUNT REGISTRATION STATUS (All Applicants)
  // =========================================================================
  'user.registration.submitted': {
    trigger: 'user.registration.submitted',
    priority: 'P2',
    service_type: 'account',
    target_role: 'sender_rider',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://account/pending-approval',
    ar: {
      title: 'تم استلام طلب التسجيل — بانتظار موافقة المالك',
      body: 'شكراً {{full_name}}! طلب تسجيلك كـ ({{requested_role}}) برقم #{{approval_request_id}} قيد المراجعة اليدوية ولن يُفعّل الحساب إلا بعد اعتماد المالك.',
    },
    en: {
      title: 'Registration received — Pending owner approval',
      body: 'Hi {{full_name}}, your {{requested_role}} registration (#{{approval_request_id}}) is awaiting manual owner review.',
    },
  },
  'user.registration.approved': {
    trigger: 'user.registration.approved',
    priority: 'P1',
    service_type: 'account',
    target_role: 'sender_rider',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://home',
    ar: {
      title: 'تمت الموافقة على حسابك وتفعيله!',
      body: 'مبارك {{full_name}}! اعتمد المالك حسابك ({{requested_role}}) برقم #{{approval_request_id}} ويمكنك استخدام TAWSELA الآن.',
    },
    en: {
      title: 'Account approved and activated!',
      body: 'Congratulations {{full_name}}! The owner approved your {{requested_role}} account (#{{approval_request_id}}). You now have access.',
    },
  },
  'user.registration.rejected': {
    trigger: 'user.registration.rejected',
    priority: 'P1',
    service_type: 'account',
    target_role: 'sender_rider',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://account/status',
    ar: {
      title: 'تعذر اعتماد طلب التسجيل',
      body: 'مرحباً {{full_name}}، تم رفض طلب التسجيل #{{approval_request_id}} من قبل المالك. السبب: {{reason}}.',
    },
    en: {
      title: 'Registration request declined',
      body: 'Hi {{full_name}}, your registration (#{{approval_request_id}}) was declined by the owner. Reason: {{reason}}.',
    },
  },

  // =========================================================================
  // B. RIDER / SENDER & RECIPIENT NOTIFICATIONS
  // =========================================================================
  'ride.request.searching': {
    trigger: 'ride.request.searching',
    priority: 'P2',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 600,
    deep_link_template: 'twsila://order/{{order_id}}/bidding',
    ar: {
      title: 'جاري البحث عن كابتن قريب',
      body: 'تم إرسال طلبك من {{pickup_summary}} بسعر {{fare}} ج.م. ستصلك عروض الكباتن خلال لحظات.',
    },
    en: {
      title: 'Searching for nearby captains',
      body: 'Your request from {{pickup_summary}} at {{fare}} EGP is live. Offers arriving shortly.',
    },
  },
  'ride.searching.started': {
    trigger: 'ride.searching.started',
    priority: 'P2',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 600,
    deep_link_template: 'twsila://order/{{order_id}}/bidding',
    ar: {
      title: 'جاري البحث عن كابتن قريب',
      body: 'تم إرسال طلبك من {{pickup_summary}} بسعر {{fare}} ج.م. ستصلك العروض خلال لحظات.',
    },
    en: {
      title: 'Searching for nearby captains',
      body: 'Your request from {{pickup_summary}} at {{fare}} EGP is live. Offers arriving shortly.',
    },
  },
  'ride.bid.received': {
    trigger: 'ride.bid.received',
    priority: 'P2',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 300,
    deep_link_template: 'twsila://order/{{order_id}}/offers',
    ar: {
      title: 'عرض جديد من كابتن {{captain_name}}',
      body: 'عرض توصيل بسعر {{fare}} ج.م · يصل خلال {{eta_minutes}} دقائق ({{vehicle_model}}).',
    },
    en: {
      title: 'New offer from Captain {{captain_name}}',
      body: 'Bid {{fare}} EGP · ETA {{eta_minutes}} mins ({{vehicle_model}}).',
    },
  },
  'ride.bid.counter_updated': {
    trigger: 'ride.bid.counter_updated',
    priority: 'P2',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 300,
    deep_link_template: 'twsila://order/{{order_id}}/offers',
    ar: {
      title: 'تحديث على السعر المقترح',
      body: 'تم تعديل السعر المقترح للطلب #{{order_id}} إلى {{fare}} ج.م.',
    },
    en: {
      title: 'Counter-offer updated',
      body: 'Proposed fare for order #{{order_id}} updated to {{fare}} EGP.',
    },
  },
  'ride.captain.assigned': {
    trigger: 'ride.captain.assigned',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 900,
    deep_link_template: 'twsila://order/{{order_id}}/tracking',
    ar: {
      title: 'الكابتن في الطريق إليك',
      body: 'كابتن {{captain_name}} ({{vehicle_model}} · {{plate_number}}) قبل طلبك بسعر {{fare}} ج.م.',
    },
    en: {
      title: 'Captain is on the way',
      body: 'Captain {{captain_name}} ({{vehicle_model}} · {{plate_number}}) accepted at {{fare}} EGP.',
    },
  },
  'ride.captain.arrived': {
    trigger: 'ride.captain.arrived',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 600,
    deep_link_template: 'twsila://order/{{order_id}}/tracking',
    ar: {
      title: 'الكابتن وصل نقطة الانطلاق',
      body: 'كابتن {{captain_name}} في انتظارك عند {{pickup_summary}} ({{plate_number}}).',
    },
    en: {
      title: 'Captain has arrived',
      body: 'Captain {{captain_name}} is waiting at {{pickup_summary}} ({{plate_number}}).',
    },
  },
  'ride.trip.started': {
    trigger: 'ride.trip.started',
    priority: 'P2',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 3600,
    deep_link_template: 'twsila://order/{{order_id}}/tracking',
    ar: {
      title: 'بدأت الرحلة الآن',
      body: 'أنت الآن في طريقك إلى {{dropoff_summary}}. نتمنى لك رحلة آمنة.',
    },
    en: {
      title: 'Trip started',
      body: 'You are on your way to {{dropoff_summary}}. Have a safe ride.',
    },
  },
  'ride.trip.milestone_dropoff': {
    trigger: 'ride.trip.milestone_dropoff',
    priority: 'P2',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 1800,
    deep_link_template: 'twsila://order/{{order_id}}/tracking',
    ar: {
      title: 'اقتراب الوصول إلى الوجهة',
      body: 'اقتربت رحلتك #{{order_id}} من {{dropoff_summary}} مع كابتن {{captain_name}}.',
    },
    en: {
      title: 'Approaching drop-off',
      body: 'Your trip #{{order_id}} is nearing {{dropoff_summary}} with Captain {{captain_name}}.',
    },
  },
  'ride.trip.completed': {
    trigger: 'ride.trip.completed',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://order/{{order_id}}/receipt',
    ar: {
      title: 'تم الوصول وإتمام المشوار',
      body: 'حمداً لله على السلامة! الأجرة النهائية {{fare}} ج.م كاش. قيّم تجربتك مع كابتن {{captain_name}}.',
    },
    en: {
      title: 'Trip completed',
      body: 'Final fare {{fare}} EGP cash. Please rate your trip with Captain {{captain_name}}.',
    },
  },
  'ride.request.cancelled': {
    trigger: 'ride.request.cancelled',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 3600,
    deep_link_template: 'twsila://order/{{order_id}}/summary',
    ar: {
      title: 'تم إلغاء الطلب',
      body: 'تم إلغاء الطلب #{{order_id}} ({{cancel_reason}}). يمكنك إعادة الطلب في أي وقت.',
    },
    en: {
      title: 'Request cancelled',
      body: 'Order #{{order_id}} was cancelled ({{cancel_reason}}).',
    },
  },
  'ride.ride.cancelled': {
    trigger: 'ride.ride.cancelled',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 3600,
    deep_link_template: 'twsila://order/{{order_id}}/summary',
    ar: {
      title: 'تم إلغاء الطلب',
      body: 'تم إلغاء الطلب #{{order_id}} ({{cancel_reason}}). يمكنك إعادة الطلب في أي وقت.',
    },
    en: {
      title: 'Request cancelled',
      body: 'Order #{{order_id}} was cancelled ({{cancel_reason}}).',
    },
  },
  'ride.captain.reassigned_no_movement': {
    trigger: 'ride.captain.reassigned_no_movement',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 900,
    deep_link_template: 'twsila://order/{{order_id}}/bidding',
    ar: {
      title: 'جاري البحث عن كابتن آخر تلقائياً (مجاناً)',
      body: 'لم يتحرك الكابتن السابق خلال 3 دقائق للطلب #{{order_id}}. أعدنا فتح طلبك لاستقبال عروض جديدة فوراً بدون أي رسوم.',
    },
    en: {
      title: 'Searching for another captain automatically',
      body: 'Previous captain did not move within 3 minutes for #{{order_id}}. Your order is open again with zero fee.',
    },
  },
  'ride.captain.cancelled_reopened': {
    trigger: 'ride.captain.cancelled_reopened',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 900,
    deep_link_template: 'twsila://order/{{order_id}}/bidding',
    ar: {
      title: 'اعتذر الكابتن — أعدنا فتح طلبك للبحث عن بديل',
      body: 'ألغى الكابتن {{captain_name}} الطلب #{{order_id}} ({{cancel_reason}}). طلبك مفتوح الآن مجاناً لكباتن كفر الشيخ.',
    },
    en: {
      title: 'Captain cancelled — order reopened',
      body: 'Captain {{captain_name}} cancelled #{{order_id}}. Your request is reopened for free.',
    },
  },
  'rider.wallet.updated': {
    trigger: 'rider.wallet.updated',
    priority: 'P2',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://wallet/history',
    ar: {
      title: 'تحديث رصيد المحفظة',
      body: 'تمت إضافة/تسوية {{amount}} ج.م ({{reason}}). رصيدك الحالي: {{balance_after}} ج.م.',
    },
    en: {
      title: 'Wallet updated',
      body: '{{amount}} EGP ({{reason}}). New balance: {{balance_after}} EGP.',
    },
  },
  'delivery.searching.started': {
    trigger: 'delivery.searching.started',
    priority: 'P2',
    service_type: 'delivery',
    target_role: 'sender_rider',
    ttl_seconds: 900,
    deep_link_template: 'twsila://delivery/{{order_id}}/bidding',
    ar: {
      title: 'جاري البحث عن مندوب لتوصيل الطرد',
      body: 'طرد ({{parcel_summary}}) من {{pickup_summary}} إلى {{dropoff_summary}} بأجرة {{fare}} ج.م.',
    },
    en: {
      title: 'Searching for parcel courier',
      body: 'Parcel ({{parcel_summary}}) from {{pickup_summary}} to {{dropoff_summary}} at {{fare}} EGP.',
    },
  },
  'delivery.courier.assigned': {
    trigger: 'delivery.courier.assigned',
    priority: 'P1',
    service_type: 'delivery',
    target_role: 'sender_rider',
    ttl_seconds: 1800,
    deep_link_template: 'twsila://delivery/{{order_id}}/tracking',
    ar: {
      title: 'تم تعيين كابتن لاستلام الطرد',
      body: 'كابتن {{captain_name}} في طريقه لاستلام الطرد ({{parcel_summary}}) بأجرة {{fare}} ج.م.',
    },
    en: {
      title: 'Courier assigned for pickup',
      body: 'Captain {{captain_name}} is heading to pick up ({{parcel_summary}}) for {{fare}} EGP.',
    },
  },
  'delivery.arrived_pickup': {
    trigger: 'delivery.arrived_pickup',
    priority: 'P1',
    service_type: 'delivery',
    target_role: 'sender_rider',
    ttl_seconds: 900,
    deep_link_template: 'twsila://delivery/{{order_id}}/tracking',
    ar: {
      title: 'الكابتن وصل لاستلام الطرد',
      body: 'كابتن {{captain_name}} في نقطة الاستلام ({{pickup_summary}}) لتسلم الأمانة.',
    },
    en: {
      title: 'Courier arrived at pickup',
      body: 'Captain {{captain_name}} arrived at {{pickup_summary}} to collect the parcel.',
    },
  },
  'delivery.picked_up': {
    trigger: 'delivery.picked_up',
    priority: 'P1',
    service_type: 'delivery',
    target_role: 'sender_rider',
    ttl_seconds: 3600,
    deep_link_template: 'twsila://delivery/{{order_id}}/tracking',
    ar: {
      title: 'تم استلام الطرد بنجاح',
      body: 'الطرد ({{parcel_summary}}) في عهدة كابتن {{captain_name}} الآن ومتجه إلى {{dropoff_summary}}.',
    },
    en: {
      title: 'Parcel picked up',
      body: 'Parcel ({{parcel_summary}}) collected by Captain {{captain_name}}, heading to {{dropoff_summary}}.',
    },
  },
  'delivery.in_transit': {
    trigger: 'delivery.in_transit',
    priority: 'P2',
    service_type: 'delivery',
    target_role: 'sender_rider',
    ttl_seconds: 3600,
    deep_link_template: 'twsila://delivery/{{order_id}}/tracking',
    ar: {
      title: 'الطرد في الطريق للمستلم',
      body: 'كابتن {{captain_name}} تحرك بالطرد نحو {{dropoff_summary}} (المسافة {{distance_km}} كم).',
    },
    en: {
      title: 'Parcel in transit',
      body: 'Captain {{captain_name}} is on the way to {{dropoff_summary}} ({{distance_km}} km).',
    },
  },
  'delivery.otp_required': {
    trigger: 'delivery.otp_required',
    priority: 'P1',
    service_type: 'delivery',
    target_role: 'recipient',
    ttl_seconds: 1800,
    deep_link_template: 'twsila://delivery/{{order_id}}/verify',
    ar: {
      title: 'الكابتن وصل للمستلم · رمز التسليم {{otp_code}}',
      body: 'كابتن {{captain_name}} وصل عند {{dropoff_area}} لتسليم الطرد. كود التأكيد (PIN): {{otp_code}} · التحصيل: {{cod_amount}} ج.م.',
    },
    en: {
      title: 'Courier arrived · Delivery PIN {{otp_code}}',
      body: 'Captain {{captain_name}} arrived at {{dropoff_area}}. 4-digit PIN: {{otp_code}} · COD: {{cod_amount}} EGP.',
    },
  },
  'delivery.delivered_cod': {
    trigger: 'delivery.delivered_cod',
    priority: 'P1',
    service_type: 'delivery',
    target_role: 'sender_rider',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://delivery/{{order_id}}/receipt',
    ar: {
      title: 'تم تسليم الطرد بنجاح للمستلم',
      body: 'تم تسليم الطرد ({{parcel_summary}}) إلى {{recipient_name}}. قيمة COD: {{cod_amount}} ج.م · رسوم التوصيل: {{delivery_fee}} ج.م (على {{fee_payer}}).',
    },
    en: {
      title: 'Parcel delivered successfully',
      body: 'Delivered ({{parcel_summary}}) to {{recipient_name}}. COD: {{cod_amount}} EGP · Fee: {{delivery_fee}} EGP (payer: {{fee_payer}}).',
    },
  },
  'delivery.failed_or_returning': {
    trigger: 'delivery.failed_or_returning',
    priority: 'P1',
    service_type: 'delivery',
    target_role: 'sender_rider',
    ttl_seconds: 7200,
    deep_link_template: 'twsila://delivery/{{order_id}}/issue',
    ar: {
      title: 'تعذر تسليم الطرد — جاري الإرجاع',
      body: 'تعذر التسليم للمستلم ({{fail_reason}}). بدأ مسار إرجاع الطرد للمرسل · رسوم الإرجاع {{return_fee}} ج.م.',
    },
    en: {
      title: 'Delivery failed — returning parcel',
      body: 'Delivery failed ({{fail_reason}}). Return flow started · Return fee: {{return_fee}} EGP.',
    },
  },
  'trip.chat.message_received': {
    trigger: 'trip.chat.message_received',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'sender_rider',
    ttl_seconds: 900,
    deep_link_template: 'twsila://order/{{order_id}}/chat',
    ar: {
      title: 'رسالة جديدة من {{sender_name}}',
      body: '{{message_preview}}',
    },
    en: {
      title: 'New message from {{sender_name}}',
      body: '{{message_preview}}',
    },
  },

  // =========================================================================
  // C. CAPTAIN / DRIVER NOTIFICATIONS
  // =========================================================================
  'captain.request.matched': {
    trigger: 'captain.request.matched',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 180,
    deep_link_template: 'twsila://driver/requests/{{order_id}}',
    ar: {
      title: 'طلب {{service_label}} جديد قريب في {{zone_name}}',
      body: 'من {{pickup_summary}} إلى {{dropoff_summary}} ({{distance_km}} كم) بسعر {{fare}} ج.م · {{cod_indicator}}.',
    },
    en: {
      title: 'New {{service_type}} request in {{zone_name}}',
      body: 'From {{pickup_summary}} to {{dropoff_summary}} ({{distance_km}} km) at {{fare}} EGP · {{cod_indicator}}.',
    },
  },
  'captain.delivery.matched': {
    trigger: 'captain.delivery.matched',
    priority: 'P1',
    service_type: 'delivery',
    target_role: 'captain',
    ttl_seconds: 300,
    deep_link_template: 'twsila://driver/requests/{{order_id}}',
    ar: {
      title: 'طلب توصيل طرد جديد في {{zone_name}}',
      body: 'طرد ({{parcel_summary}}) · {{pickup_summary}} ← {{dropoff_summary}} · أجرة {{fare}} ج.م (COD: {{cod_amount}} ج.م).',
    },
    en: {
      title: 'New parcel delivery in {{zone_name}}',
      body: 'Parcel ({{parcel_summary}}) · {{pickup_summary}} -> {{dropoff_summary}} · Fee {{fare}} EGP (COD: {{cod_amount}} EGP).',
    },
  },
  'captain.bid.accepted': {
    trigger: 'captain.bid.accepted',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 900,
    deep_link_template: 'twsila://driver/active-trip/{{order_id}}',
    ar: {
      title: 'وافق العميل على عرضك!',
      body: 'العميل {{passenger_name}} قبل عرضك ({{fare}} ج.م) للطلب #{{order_id}}. توجه لنقطة الانطلاق.',
    },
    en: {
      title: 'Your bid was accepted!',
      body: '{{passenger_name}} accepted your {{fare}} EGP bid for #{{order_id}}. Head to pickup.',
    },
  },
  'captain.bid.lost': {
    trigger: 'captain.bid.lost',
    priority: 'P3',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 300,
    deep_link_template: 'twsila://driver/feed',
    ar: {
      title: 'اختار العميل كابتن آخر',
      body: 'تم إسناد الطلب #{{order_id}} لكابتن آخر. استعرض الطلبات المفتوحة الآن.',
    },
    en: {
      title: 'Another captain was selected',
      body: 'Order #{{order_id}} was assigned to another captain.',
    },
  },
  'captain.bid.outbid': {
    trigger: 'captain.bid.outbid',
    priority: 'P3',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 300,
    deep_link_template: 'twsila://driver/feed',
    ar: {
      title: 'اختار العميل كابتن آخر',
      body: 'تم إسناد الطلب #{{order_id}} لكابتن آخر. استعرض الطلبات المفتوحة في كفر الشيخ.',
    },
    en: {
      title: 'Another captain was selected',
      body: 'Order #{{order_id}} was assigned to another captain.',
    },
  },
  'captain.ride.cancelled': {
    trigger: 'captain.ride.cancelled',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 1800,
    deep_link_template: 'twsila://driver/feed',
    ar: {
      title: 'ألغى العميل الطلب',
      body: 'تم إلغاء الطلب #{{order_id}} من قبل العميل {{passenger_name}}. {{fee_note}}',
    },
    en: {
      title: 'Order cancelled by customer',
      body: 'Order #{{order_id}} was cancelled by {{passenger_name}}. {{fee_note}}',
    },
  },
  'captain.trip.cancelled': {
    trigger: 'captain.trip.cancelled',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 1800,
    deep_link_template: 'twsila://driver/feed',
    ar: {
      title: 'ألغى العميل الطلب',
      body: 'تم إلغاء الطلب #{{order_id}} من قبل العميل {{passenger_name}}. {{fee_note}}',
    },
    en: {
      title: 'Order cancelled by customer',
      body: 'Order #{{order_id}} was cancelled by {{passenger_name}}. {{fee_note}}',
    },
  },
  'captain.trip.started': {
    trigger: 'captain.trip.started',
    priority: 'P2',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 3600,
    deep_link_template: 'twsila://driver/active-trip/{{order_id}}',
    ar: {
      title: 'تم بدء الرحلة #{{order_id}}',
      body: 'الرحلة نشطة الآن باتجاه {{dropoff_summary}}. قيادة آمنة!',
    },
    en: {
      title: 'Trip #{{order_id}} started',
      body: 'Trip is now active heading to {{dropoff_summary}}.',
    },
  },
  'captain.trip.completed': {
    trigger: 'captain.trip.completed',
    priority: 'P2',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://driver/trips/{{order_id}}',
    ar: {
      title: 'اكتملت الرحلة #{{order_id}}',
      body: 'تم تحصيل {{fare}} ج.م كاش · صافي ربحك {{driver_net}} ج.م.',
    },
    en: {
      title: 'Trip #{{order_id}} completed',
      body: 'Collected {{fare}} EGP cash · Net payout {{driver_net}} EGP.',
    },
  },
  'captain.delivery.cod_settlement': {
    trigger: 'captain.delivery.cod_settlement',
    priority: 'P1',
    service_type: 'delivery',
    target_role: 'captain',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://driver/wallet',
    ar: {
      title: 'تسوية تحصيل الطرد (COD) #{{order_id}}',
      body: 'عهدة الكاش: {{cod_amount}} ج.م · صافي التعديل: {{net_change}} ج.م · المتاح من سقف COD: {{remaining_cod_limit}} ج.م.',
    },
    en: {
      title: 'Parcel COD settlement #{{order_id}}',
      body: 'COD cash: {{cod_amount}} EGP · Net adjustment: {{net_change}} EGP · Remaining COD limit: {{remaining_cod_limit}} EGP.',
    },
  },
  'captain.delivery.return_initiated': {
    trigger: 'captain.delivery.return_initiated',
    priority: 'P1',
    service_type: 'delivery',
    target_role: 'captain',
    ttl_seconds: 7200,
    deep_link_template: 'twsila://driver/active-trip/{{order_id}}',
    ar: {
      title: 'بدء مسار إرجاع الطرد #{{order_id}}',
      body: 'أعد الطرد إلى نقطة الاستلام ({{pickup_area}}). رسوم الإرجاع المقررة: {{return_fee}} ج.م.',
    },
    en: {
      title: 'Parcel return initiated #{{order_id}}',
      body: 'Return parcel to {{pickup_area}}. Return fee: {{return_fee}} EGP.',
    },
  },
  'captain.wallet.updated': {
    trigger: 'captain.wallet.updated',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://driver/wallet',
    ar: {
      title: 'تحديث محفظة الكابتن',
      body: 'حركة بقيمة {{amount}} ج.م ({{method}}). رصيدك الحالي: {{balance_after}} ج.م.',
    },
    en: {
      title: 'Captain wallet updated',
      body: 'Transaction {{amount}} EGP ({{method}}). Balance: {{balance_after}} EGP.',
    },
  },
  'captain.wallet.credited': {
    trigger: 'captain.wallet.credited',
    priority: 'P2',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://driver/wallet',
    ar: {
      title: 'تم شحن رصيد محفظتك',
      body: 'تمت إضافة +{{amount}} ج.م ({{method}}) لمحفظتك. رصيدك الآن {{balance_after}} ج.م.',
    },
    en: {
      title: 'Wallet credited',
      body: '+{{amount}} EGP ({{method}}) credited. Balance: {{balance_after}} EGP.',
    },
  },
  'captain.wallet.low_blocked': {
    trigger: 'captain.wallet.low_blocked',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://driver/wallet',
    ar: {
      title: 'رصيد المحفظة أقل من الحد الأدنى',
      body: 'رصيدك الحالي ({{balance_after}} ج.م) أقل من الحد ({{min_limit}} ج.م). اشحن عبر 01022628521 لاستقبال الطلبات.',
    },
    en: {
      title: 'Wallet below minimum limit',
      body: 'Your balance ({{balance_after}} EGP) is below {{min_limit}} EGP. Top up to continue receiving orders.',
    },
  },
  'captain.delivery.cod_limit_warning': {
    trigger: 'captain.delivery.cod_limit_warning',
    priority: 'P1',
    service_type: 'delivery',
    target_role: 'captain',
    ttl_seconds: 43200,
    deep_link_template: 'twsila://driver/wallet',
    ar: {
      title: 'تنبيه سقف عهدة التحصيل (COD)',
      body: 'إجمالي عهدة الكاش لديك {{cod_held}} ج.م من أصل {{cod_limit}} ج.م. يرجى التوريد عبر 01022628521.',
    },
    en: {
      title: 'COD cash limit warning',
      body: 'You hold {{cod_held}} EGP out of {{cod_limit}} EGP limit. Please settle promptly.',
    },
  },
  'captain.docs.status_changed': {
    trigger: 'captain.docs.status_changed',
    priority: 'P1',
    service_type: 'account',
    target_role: 'captain',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://driver/documents',
    ar: {
      title: 'تحديث حالة مستندات الكابتن',
      body: 'حالة المستندات الخاصة بكابتن {{captain_name}}: {{doc_status_label}}. {{doc_note}}',
    },
    en: {
      title: 'Captain document status changed',
      body: 'Document status for Captain {{captain_name}}: {{doc_status_label}}. {{doc_note}}',
    },
  },
  'captain.doc.verified': {
    trigger: 'captain.doc.verified',
    priority: 'P1',
    service_type: 'account',
    target_role: 'captain',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://driver/documents',
    ar: {
      title: 'تم توثيق رخصتك واعتماد حسابك',
      body: 'مبارك كابتن {{captain_name}}! تم اعتماد مستنداتك وتفعيل حسابك للعمل بكفر الشيخ.',
    },
    en: {
      title: 'Documents verified',
      body: 'Congratulations Captain {{captain_name}}! Your account is verified.',
    },
  },
  'captain.doc.action_required': {
    trigger: 'captain.doc.action_required',
    priority: 'P1',
    service_type: 'account',
    target_role: 'captain',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://driver/documents',
    ar: {
      title: 'مطلوب مراجعة مستندات الكابتن',
      body: 'تم إيقاف الحساب مؤقتاً لحين تحديث صورة الرخصة أو تسوية الملاحظة الإدارية.',
    },
    en: {
      title: 'Document action required',
      body: 'Account temporarily paused pending document update.',
    },
  },
  'captain.policy_zone.updated': {
    trigger: 'captain.policy_zone.updated',
    priority: 'P3',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://driver/updates/{{update_id}}',
    ar: {
      title: 'تحديث سياسة التشغيل والمناطق',
      body: '{{policy_summary}} (نطاق {{zone_name}}).',
    },
    en: {
      title: 'Zone & policy update',
      body: '{{policy_summary}} ({{zone_name}}).',
    },
  },
  'captain.no_movement.warning': {
    trigger: 'captain.no_movement.warning',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'captain',
    ttl_seconds: 300,
    deep_link_template: 'twsila://driver/active-trip/{{order_id}}',
    ar: {
      title: 'تنبيه عاجل: تحرك نحو نقطة الانطلاق!',
      body: 'تحرك نحو نقطة الانطلاق خلال 3 دقائق للطلب #{{order_id}} أو سيتم تحويل الطلب تلقائياً لكابتن آخر.',
    },
    en: {
      title: 'Move toward pickup immediately',
      body: 'Move toward pickup for #{{order_id}} or the order will be reassigned automatically.',
    },
  },
  'captain.penalty.deducted': {
    trigger: 'captain.penalty.deducted',
    priority: 'P1',
    service_type: 'account',
    target_role: 'captain',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://driver/profile',
    ar: {
      title: 'تنبيه خصم نقاط التزام (-{{points_deducted}} نقطة)',
      body: 'تم تسجيل -{{points_deducted}} نقطة على حسابك ({{reason_label}}). رصيد الالتزام الحالي: {{reliability_score}}% · نقاط الخصم: {{total_penalty_points}}.',
    },
    en: {
      title: 'Penalty points deducted (-{{points_deducted}} pts)',
      body: '-{{points_deducted}} pts recorded ({{reason_label}}). Reliability score: {{reliability_score}}%.',
    },
  },

  // =========================================================================
  // D. ADMIN / OWNER OPERATIONS NOTIFICATIONS
  // =========================================================================
  'admin.registration.approval_required': {
    trigger: 'admin.registration.approval_required',
    priority: 'P0',
    service_type: 'account',
    target_role: 'admin',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://admin/approvals/{{approval_request_id}}',
    ar: {
      title: 'موافقة المالك مطلوبة — طلب تسجيل موظف/إدارة #{{approval_request_id}}',
      body: 'تقدّم {{full_name}} ({{phone_or_email}}) بطلب حساب إداري. الحساب معطّل تماماً (pending_approval) لحين المراجعة والاعتماد اليدوي.',
    },
    en: {
      title: 'CRITICAL: Admin registration approval required #{{approval_request_id}}',
      body: '{{full_name}} ({{phone_or_email}}) requested admin access. Account locked (pending_approval) until explicit owner approval.',
    },
  },
  'admin.user.pending_review': {
    trigger: 'admin.user.pending_review',
    priority: 'P1',
    service_type: 'account',
    target_role: 'admin',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://admin/registrations/{{approval_request_id}}',
    ar: {
      title: 'طلب تسجيل جديد بانتظار المراجعة ({{requested_role_ar}})',
      body: 'سجّل {{full_name}} ({{phone_or_email}}) طلب انضمام #{{approval_request_id}} · {{details_summary}}. يرجى مراجعة البيانات وتفعيل الحساب.',
    },
    en: {
      title: 'New {{requested_role}} registration awaiting review',
      body: '{{full_name}} ({{phone_or_email}}) submitted #{{approval_request_id}} ({{details_summary}}). Pending manual owner approval.',
    },
  },
  'admin.driver.pending_review': {
    trigger: 'admin.driver.pending_review',
    priority: 'P1',
    service_type: 'account',
    target_role: 'admin',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://admin/registrations/{{approval_request_id}}',
    ar: {
      title: 'كابتن جديد بانتظار المراجعة والاعتماد',
      body: 'انضم الكابتن {{captain_name}} ({{center_name}} · {{vehicle_model}}) وأرفق مستنداته للمراجعة اليدوية.',
    },
    en: {
      title: 'New captain pending review',
      body: 'Captain {{captain_name}} ({{center_name}} · {{vehicle_model}}) awaiting manual review.',
    },
  },
  'admin.sos.triggered': {
    trigger: 'admin.sos.triggered',
    priority: 'P0',
    service_type: 'ride',
    target_role: 'admin',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://admin/sos/{{incident_id}}',
    ar: {
      title: 'بلاغ طوارئ عاجل SOS — حادث #{{incident_id}} (طلب #{{order_id}})',
      body: 'أطلق العميل {{passenger_name}} تنبيه طوارئ! الكابتن: {{captain_name}} ({{plate_number}}) · المسار: {{pickup_summary}} ← {{dropoff_summary}}.',
    },
    en: {
      title: 'CRITICAL SOS Alert — Incident #{{incident_id}}',
      body: '{{passenger_name}} triggered SOS on #{{order_id}}! Captain: {{captain_name}} ({{plate_number}}).',
    },
  },
  'admin.trip.stalled_or_delayed': {
    trigger: 'admin.trip.stalled_or_delayed',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'admin',
    ttl_seconds: 7200,
    deep_link_template: 'twsila://admin/trips/{{order_id}}',
    ar: {
      title: 'تنبيه رحلة متوقفة أو متأخرة #{{order_id}}',
      body: 'لم يتم تحديث حالة الطلب #{{order_id}} منذ {{stalled_minutes}} دقيقة. يرجى متابعة الكابتن {{captain_name}}.',
    },
    en: {
      title: 'Stalled or delayed order #{{order_id}}',
      body: 'No state update for {{stalled_minutes}} mins. Follow up with Captain {{captain_name}}.',
    },
  },
  'admin.quality.repeated_issues': {
    trigger: 'admin.quality.repeated_issues',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'admin',
    ttl_seconds: 14400,
    deep_link_template: 'twsila://admin/users/{{account_id}}',
    ar: {
      title: 'تنبيه جودة: إلغاءات أو شكاوى متكررة للحساب #{{account_id}}',
      body: 'رصد النظام {{issue_count}} حالات متكررة على حساب {{account_name}} ({{issue_detail}}).',
    },
    en: {
      title: 'Quality flag: repeated issues on #{{account_id}}',
      body: '{{issue_count}} repeated incidents detected for {{account_name}} ({{issue_detail}}).',
    },
  },
  'admin.zone.surge_unfulfilled': {
    trigger: 'admin.zone.surge_unfulfilled',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'admin',
    ttl_seconds: 3600,
    deep_link_template: 'twsila://admin/zones/{{zone_id}}',
    ar: {
      title: 'ضغط طلبات في {{zone_name}}',
      body: 'يوجد {{pending_count}} طلبات دون كباتن متاحين في نطاق {{zone_name}}.',
    },
    en: {
      title: 'Zone demand surge in {{zone_name}}',
      body: '{{pending_count}} unfulfilled requests in {{zone_name}}.',
    },
  },
  'admin.finance.flagged_tx': {
    trigger: 'admin.finance.flagged_tx',
    priority: 'P1',
    service_type: 'ride',
    target_role: 'admin',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://admin/finance/disputes/{{tx_id}}',
    ar: {
      title: 'مراجعة مالية مطلوبة للعملية #{{tx_id}}',
      body: 'تم تعليق العملية المالية #{{tx_id}} بقيمة {{amount}} ج.م ({{reason}}) لحين مراجعة الإدارة.',
    },
    en: {
      title: 'Flagged financial transaction #{{tx_id}}',
      body: 'Transaction #{{tx_id}} for {{amount}} EGP flagged ({{reason}}).',
    },
  },
  'admin.delivery.cod_dispute_or_limit': {
    trigger: 'admin.delivery.cod_dispute_or_limit',
    priority: 'P1',
    service_type: 'delivery',
    target_role: 'admin',
    ttl_seconds: 14400,
    deep_link_template: 'twsila://admin/delivery/cod/{{order_id}}',
    ar: {
      title: 'تنبيه تحصيل COD أو فشل رمز تسليم #{{order_id}}',
      body: 'الطلب #{{order_id}} (كابتن {{captain_name}}): {{issue_detail}} · قيمة COD: {{cod_amount}} ج.م.',
    },
    en: {
      title: 'COD dispute or OTP lock #{{order_id}}',
      body: 'Order #{{order_id}} (Captain {{captain_name}}): {{issue_detail}} · COD {{cod_amount}} EGP.',
    },
  },
  'admin.security.suspicious_account': {
    trigger: 'admin.security.suspicious_account',
    priority: 'P0',
    service_type: 'account',
    target_role: 'admin',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://admin/security/{{account_id}}',
    ar: {
      title: 'تحذير أمني P0 — محاولات تسجيل مشبوهة ({{account_id}})',
      body: 'رصد النظام {{attempt_count}} محاولات تسجيل إداري غير مصرح بها من الجهاز ({{device_info}}) وIP ({{ip_address}}).',
    },
    en: {
      title: 'CRITICAL Security Alert — Suspicious registration attempts ({{account_id}})',
      body: 'Detected {{attempt_count}} repeated unauthorized admin sign-up attempts from device {{device_info}} (IP {{ip_address}}).',
    },
  },
  'admin.digest.daily_summary': {
    trigger: 'admin.digest.daily_summary',
    priority: 'P3',
    service_type: 'ride',
    target_role: 'admin',
    ttl_seconds: 86400,
    deep_link_template: 'twsila://admin/reports/daily/{{date}}',
    ar: {
      title: 'ملخص التشغيل اليومي ({{date}}) — TAWSELA كفر الشيخ',
      body: 'المنفذ: {{total_trips}} طلب · GMV المشاوير: {{ride_gmv}} ج.م · GMV الطرود: {{delivery_gmv}} ج.م · إجمالي COD المُسوّى: {{total_cod_settled}} ج.م · صافي الربح: {{net_profit}} ج.م.',
    },
    en: {
      title: 'Daily operations digest ({{date}})',
      body: 'Completed: {{total_trips}} · Ride GMV: {{ride_gmv}} EGP · Delivery GMV: {{delivery_gmv}} EGP · Total COD settled: {{total_cod_settled}} EGP · Net profit: {{net_profit}} EGP.',
    },
  },
  'admin.system.webhook_failed': {
    trigger: 'admin.system.webhook_failed',
    priority: 'P0',
    service_type: 'ride',
    target_role: 'admin',
    ttl_seconds: 14400,
    deep_link_template: 'twsila://admin/integrations/logs',
    ar: {
      title: 'تعذر المزامنة مع Google Sheets Webhook',
      body: 'فشل إرسال الحدث ({{failed_event}}) إلى رابط Webhook. تم الحفظ احتياطياً محلياً.',
    },
    en: {
      title: 'Webhook sync failure',
      body: 'Failed sending ({{failed_event}}) to webhook. Saved locally as fallback.',
    },
  },
  'admin.support.new_message': {
    trigger: 'admin.support.new_message',
    priority: 'P1',
    service_type: 'account',
    target_role: 'admin',
    ttl_seconds: 14400,
    deep_link_template: 'twsila://admin/support/{{thread_id}}',
    ar: {
      title: 'رسالة دعم جديدة من {{user_role_ar}} ({{user_name}})',
      body: '{{subject_category}} — "{{message_preview}}" (طلب: {{order_label}})',
    },
    en: {
      title: 'New support message from {{user_role}} ({{user_name}})',
      body: '{{subject_category}} — "{{message_preview}}" (Order: {{order_label}})',
    },
  },
  'user.support.admin_replied': {
    trigger: 'user.support.admin_replied',
    priority: 'P1',
    service_type: 'account',
    target_role: 'sender_rider',
    ttl_seconds: 14400,
    deep_link_template: 'twsila://support/{{thread_id}}',
    ar: {
      title: 'رد جديد من إدارة TAWSELA',
      body: 'بخصوص "{{subject_category}}": {{message_preview}}',
    },
    en: {
      title: 'New reply from TAWSELA Support',
      body: 'Regarding "{{subject_category}}": {{message_preview}}',
    },
  },
};

export function interpolateTemplate(
  template: string,
  vars: Record<string, unknown>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const raw = vars[key];
    if (raw === undefined || raw === null || raw === '') {
      return '[N/A]';
    }
    return String(raw);
  });
}

export function renderTriggerTemplate(
  trigger: string,
  locale: NotificationLocale,
  vars: Record<string, unknown>,
  fallbackTitle?: string,
  fallbackBody?: string,
  fallbackDeepLink?: string
): {
  title: string;
  body: string;
  deep_link: string;
} {
  const spec = TRIGGER_SPECS[trigger];
  if (!spec) {
    return {
      title: interpolateTemplate(fallbackTitle || trigger, vars),
      body: interpolateTemplate(fallbackBody || '', vars),
      deep_link: interpolateTemplate(fallbackDeepLink || 'twsila://home', vars),
    };
  }
  const tpl = locale === 'en' ? spec.en : spec.ar;
  return {
    title: interpolateTemplate(tpl.title, vars),
    body: interpolateTemplate(tpl.body, vars),
    deep_link: interpolateTemplate(spec.deep_link_template, vars),
  };
}
