export type AppRole = 'passenger' | 'driver' | 'admin';

export type ServiceType = 'ride' | 'delivery';

export type VehicleType = 'toktok' | 'motorcycle' | 'car';

export type TripScope = 'internal' | 'intercity';

export type TripStatus =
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

export type FeePayer = 'sender' | 'recipient';

export type RevenueModel = 'percentage' | 'subscription';

export type SubscriptionCadence = 'daily' | 'monthly';

export type DriverAccountStatus = 'active' | 'suspended';

export type CaptainReliabilityStatus = 'active' | 'warning' | 'suspended_review';

export type TripPreferenceTag = 'ac' | 'luggage' | 'large_parcel' | 'round_trip';

export type OrderPaymentMethod = 'cash' | 'instapay_vodafone';

export type CashChangePreference = 'exact_change' | 'needs_change';

export type PenaltyReasonType =
  | 'captain_cancelled_no_reason'
  | 'rider_complaint'
  | 'captain_no_movement_3m'
  | 'admin_manual_adjustment';

export type RiderComplaintCategory =
  | 'تأخر أو عدم التزام'
  | 'طلب فلوس زيادة عن المتفق'
  | 'سلوك غير لائق'
  | 'إلغاء بدون سبب'
  | 'مشكلة في الطرد';

export type DriverDocStatus = 'pending_review' | 'verified' | 'rejected';

export type StaffPermission = 'review_drivers' | 'orders_and_wallets' | 'full_admin';

export type StaffRole = 'admin' | 'operator';

export type TopUpMethod = 'فودافون كاش' | 'إنستاباي' | 'نقدي بالمقر' | 'تسوية إدارية';

export type RegistrationRole = 'rider' | 'captain' | 'admin';

export type RegistrationStatus = 'pending_approval' | 'approved' | 'rejected';

export type AccountStatus = 'pending_approval' | 'approved' | 'suspended' | 'rejected';

export type UserAccountRole = 'rider' | 'captain' | 'admin' | 'owner';

export interface RegisteredAccount {
  id: string;
  role: UserAccountRole;
  status: AccountStatus;
  fullName: string;
  phone: string;
  centerName?: string;
  permission?: StaffPermission;
  passwordSalt: string;
  passwordHash: string;
  driverId?: string;
  approvalRequestId?: string;
  rejectionReason?: string;
  suspensionReason?: string;
  termsAccepted?: boolean;
  termsAcceptedAt?: string;
  termsVersion?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RegistrationApprovalRequest {
  approval_request_id: string;
  applicant_id: string;
  requested_role: RegistrationRole;
  full_name: string;
  phone_or_email: string;
  submitted_documents_or_details: {
    summary: string;
    centerName?: string;
    vehicleType?: VehicleType;
    carModel?: string;
    plateNumber?: string;
    carColor?: string;
    avatarUrl?: string;
    idFrontUrl?: string;
    idBackUrl?: string;
    idFrontFileName?: string;
    idBackFileName?: string;
    licenseFileName?: string;
    licenseImageDataUrl?: string;
    requestedPermission?: StaffPermission;
    notes?: string;
  };
  avatar_url?: string;
  device_info: string;
  ip_address: string;
  submitted_at: string;
  status: RegistrationStatus;
  is_active: boolean;
  privileges: string[];
  reviewed_at?: string;
  reviewed_by?: string;
  rejection_reason?: string;
}

export interface RegistrationAuditEntry {
  audit_id: string;
  approval_request_id: string;
  applicant_id: string;
  requested_role: RegistrationRole;
  action:
    | 'submitted'
    | 'approved'
    | 'rejected'
    | 'suspicious_admin_attempt_blocked';
  actor_id: string;
  reason?: string;
  device_info: string;
  ip_address: string;
  timestamp: string;
}

export interface PassengerProfile {
  name: string;
  phone: string;
  loggedInAt: string;
  defaultHidePhoneNumber?: boolean;
}

export interface RiderRecord {
  id: string;
  name: string;
  phone: string;
  centerName?: string;
  rating?: number;
  ratingCount?: number;
  passwordSalt?: string;
  passwordHash?: string;
  password?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface StaffRecord {
  id: string;
  staffCode: string;
  phone?: string;
  name: string;
  role: StaffRole;
  permission: StaffPermission;
  password?: string;
  passwordSalt?: string;
  passwordHash?: string;
  isActive: boolean;
  createdAt: string;
}

export interface StaffProfile {
  id: string;
  name: string;
  codeOrEmail: string;
  staffRole?: StaffRole;
  permission: StaffPermission;
  createdAt: string;
  isOwner?: boolean;
}

export interface AuthSession {
  isAuthenticated: boolean;
  role: AppRole;
  accountId?: string;
  accountStatus?: AccountStatus;
  passenger?: PassengerProfile;
  driverId?: string;
  staff?: StaffProfile;
  pendingApprovalRequestId?: string;
}

export interface KfsCenter {
  id: string;
  name: string;
  label: string;
  lat: number;
  lng: number;
  districts: string[];
}

export interface VehicleOption {
  id: VehicleType;
  name: string;
  shortName: string;
  subtitle: string;
  bestFor: string;
  internalMin: number;
  internalMax: number;
  baseFareInternal: number;
  baseFareIntercity: number;
  perKm: number;
  capacity: string;
  allowIntercity: boolean;
}

export interface Driver {
  id: string;
  name: string;
  phone: string;
  centerName: string;
  vehicleType: VehicleType;
  carModel: string;
  plateNumber: string;
  carColor: string;
  rating: number;
  ratingCount: number;
  completedTrips: number;
  walletBalance: number;
  codCashHeld?: number;
  codCashLimit?: number;
  status: DriverAccountStatus;
  isOnline: boolean;
  currentCenterId?: string;
  current_zone_id?: string;
  currentZoneName?: string;
  currentLat?: number;
  currentLng?: number;
  locationUpdatedAt?: string;
  searchRadiusKm?: number;
  avatarUrl?: string;
  idFrontUrl?: string;
  idBackUrl?: string;
  idFrontFileName?: string;
  idBackFileName?: string;
  licenseDocUrl?: string;
  licenseImageDataUrl?: string;
  licenseFileName?: string;
  docStatus?: DriverDocStatus;
  isVerified?: boolean;
  penaltyPoints?: number;
  reliabilityScore?: number;
  accountStatus?: CaptainReliabilityStatus;
  complaintsCount?: number;
  needsAdminReview?: boolean;
  passwordSalt?: string;
  passwordHash?: string;
  password?: string;
  createdAt?: string;
}

export interface CaptainPenaltyLog {
  id: string;
  captainId: string;
  captainName: string;
  orderId?: string;
  reasonType: PenaltyReasonType;
  pointsDeducted: number;
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface RiderComplaint {
  id: string;
  orderId: string;
  riderName: string;
  captainId: string;
  captainName: string;
  category: RiderComplaintCategory;
  details: string;
  status: 'pending' | 'penalty_applied' | 'dismissed';
  pointsDeducted?: number;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface DriverOffer {
  id: string;
  requestId: string;
  driverId: string;
  driverName: string;
  driverPhone?: string;
  avatarUrl?: string;
  carModel: string;
  plateNumber: string;
  carColor: string;
  rating: number;
  totalTrips: number;
  etaMinutes: number;
  proposedFare: number;
  isPassengerPrice: boolean;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
  source: 'simulated' | 'live_driver';
}

export interface ChatMessage {
  id: string;
  sender: 'passenger' | 'driver';
  senderName: string;
  text: string;
  timestamp: string;
  quickTag?: string;
  isRead?: boolean;
  senderId?: string;
  senderRole?: 'rider' | 'captain';
}

export interface OrderMessage {
  id: string;
  orderId: string;
  rideId?: string;
  senderId: string;
  senderRole: 'rider' | 'captain';
  senderName: string;
  receiverId?: string;
  receiverRole?: 'rider' | 'captain';
  messageText: string;
  quickTag?: string;
  createdAt: string;
  isRead: boolean;
}

export type SupportUserRole = 'rider' | 'captain';

export type SupportThreadStatus = 'open' | 'resolved';

export type SupportSenderRole = 'rider' | 'captain' | 'admin';

export interface SupportThread {
  id: string;
  userId: string;
  userRole: SupportUserRole;
  userName: string;
  userPhone: string;
  orderId?: string;
  subjectCategory: string;
  status: SupportThreadStatus;
  unreadForAdmin: number;
  unreadForUser: number;
  lastMessagePreview: string;
  lastMessageAt: string;
  createdAt: string;
}

export interface SupportMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderRole: SupportSenderRole;
  senderName?: string;
  messageText: string;
  attachmentUrl?: string;
  isRead: boolean;
  createdAt: string;
}

export interface RideRequest {
  id: string;
  serviceType?: ServiceType;
  stateVersion?: number;
  passengerName: string;
  passengerPhone?: string;
  hidePhoneNumber?: boolean;
  passengerRating: number;
  tripScope: TripScope;
  pickupCenterId: string;
  pickupDistrict: string;
  pickupLandmark: string;
  pickupZoneId?: string;
  pickupLat?: number;
  pickupLng?: number;
  dropoffCenterId: string;
  dropoffDistrict: string;
  dropoffLandmark: string;
  dropoffZoneId?: string;
  dropoffLat?: number;
  dropoffLng?: number;
  vehicleType: VehicleType;
  distanceKm: number;
  estimatedMinutes: number;
  fairPrice: number;
  offeredFare: number;
  notes: string;
  status: TripStatus;
  createdAt: string;
  createdAtIso?: string;
  isFromPassengerMode: boolean;
  assignedDriverId?: string;
  assignedOffer?: DriverOffer;
  finalFare?: number;
  chatMessages: ChatMessage[];
  ratingSubmitted?: number;
  ratingComment?: string;
  // Parcel Delivery & COD fields
  parcelSummary?: string;
  recipientName?: string;
  recipientPhone?: string;
  codEnabled?: boolean;
  codAmount?: number;
  feePayer?: FeePayer;
  otpCode?: string;
  failedOtpAttempts?: number;
  failReason?: string;
  returnFee?: number;
  // Trip preferences, payment, security PIN & 3-min movement tracking
  tripPreferences?: TripPreferenceTag[];
  paymentMethod?: OrderPaymentMethod;
  cashChangePreference?: CashChangePreference;
  tripPin?: string;
  assignedAt?: string;
  assignedCaptainLat?: number;
  assignedCaptainLng?: number;
  captainEnRouteConfirmed?: boolean;
  noMovementWarned?: boolean;
  noMovementWarningAt?: string;
  autoReopenedReason?: string;
}

export interface CompletedTrip {
  id: string;
  serviceType?: ServiceType;
  dateTime: string;
  tripScope: TripScope;
  pickupLabel: string;
  pickupLandmark: string;
  dropoffLabel: string;
  dropoffLandmark: string;
  distanceKm: number;
  vehicleType: VehicleType;
  passengerName: string;
  driverId: string;
  driverName: string;
  driverAvatarUrl?: string;
  finalFare: number;
  codAmount?: number;
  parcelSummary?: string;
  recipientName?: string;
  deliveryOutcome?: 'delivered' | 'returned';
  revenueModel: RevenueModel;
  commissionRate: number;
  platformProfit: number;
  driverNetProfit: number;
  paymentMethod: 'كاش' | 'إنستاباي / فودافون كاش';
  passengerRating?: number;
  passengerComment?: string;
}

export interface WalletTransaction {
  id: string;
  dateTime: string;
  driverId: string;
  driverName: string;
  type: 'commission_deduction' | 'wallet_topup' | 'subscription_fee' | 'welcome_bonus';
  label: string;
  amount: number;
  balanceAfter: number;
  methodOrRef: string;
  note?: string;
}

export type PricingVehicleKey = 'toktok' | 'motorcycle' | 'car' | 'delivery';

export interface VehiclePricingRule {
  baseFare: number;
  perKm: number;
}

export type VehiclePricingConfig = Record<PricingVehicleKey, VehiclePricingRule>;

export interface PlatformSettings {
  revenueModel: RevenueModel;
  commissionRate: number;
  minWalletLimit: number;
  welcomeBonus: number;
  subscriptionCadence: SubscriptionCadence;
  subscriptionDailyFee: number;
  subscriptionMonthlyFee: number;
  captainMatchRadiusKm?: number;
  brandLogoUrl?: string;
  gsheetWebhookUrl?: string;
  unjustifiedCancelPenaltyPoints?: number;
  complaintPenaltyPoints?: number;
  penaltySuspendThreshold?: number;
  complaintSuspendCountThreshold?: number;
  vodafoneCashNumber?: string;
  instapayNumber?: string;
  vehiclePricing?: VehiclePricingConfig;
}

export interface TripReceipt {
  tripId: string;
  orderId?: string;
  passengerName?: string;
  passengerPhone?: string;
  ratingSubmittedByCaptain?: boolean;
  serviceType?: ServiceType;
  driverName?: string;
  driverAvatarUrl?: string;
  codCollected?: number;
  totalCashCollected: number;
  commissionDeducted: number;
  commissionRate: number;
  revenueModel: RevenueModel;
  driverNetProfit: number;
  previousBalance: number;
  newWalletBalance: number;
  pickupLabel: string;
  dropoffLabel: string;
}

export interface TripReviewRecord {
  id: string;
  orderId: string;
  tripCode?: string;
  riderName: string;
  riderPhone?: string;
  captainId: string;
  captainName: string;
  riderToCaptainStars?: number;
  riderToCaptainNote?: string;
  riderToCaptainAt?: string;
  captainToRiderStars?: number;
  captainToRiderNote?: string;
  captainToRiderAt?: string;
  updatedAt: string;
}

export interface PasswordResetRequest {
  id: string;
  phone: string;
  fullName: string;
  role: UserAccountRole;
  otpCode: string;
  createdAt: string;
  expiresAt: string;
  consumed?: boolean;
}
