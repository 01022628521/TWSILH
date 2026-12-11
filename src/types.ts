export type AppRole = 'passenger' | 'driver' | 'admin';

export type VehicleType = 'toktok' | 'motorcycle' | 'car';

export type TripScope = 'internal' | 'intercity';

export type TripStatus =
  | 'bidding'
  | 'driver_assigned'
  | 'arrived'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type RevenueModel = 'percentage' | 'subscription';

export type SubscriptionCadence = 'daily' | 'monthly';

export type DriverAccountStatus = 'active' | 'suspended';

export type TopUpMethod = 'فودافون كاش' | 'إنستاباي' | 'نقدي بالمقر' | 'تسوية إدارية';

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
  status: DriverAccountStatus;
  isOnline: boolean;
}

export interface DriverOffer {
  id: string;
  requestId: string;
  driverId: string;
  driverName: string;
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
}

export interface RideRequest {
  id: string;
  passengerName: string;
  passengerRating: number;
  tripScope: TripScope;
  pickupCenterId: string;
  pickupDistrict: string;
  pickupLandmark: string;
  dropoffCenterId: string;
  dropoffDistrict: string;
  dropoffLandmark: string;
  vehicleType: VehicleType;
  distanceKm: number;
  estimatedMinutes: number;
  fairPrice: number;
  offeredFare: number;
  notes: string;
  status: TripStatus;
  createdAt: string;
  isFromPassengerMode: boolean;
  assignedDriverId?: string;
  assignedOffer?: DriverOffer;
  finalFare?: number;
  chatMessages: ChatMessage[];
  ratingSubmitted?: number;
  ratingComment?: string;
}

export interface CompletedTrip {
  id: string;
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
  finalFare: number;
  revenueModel: RevenueModel;
  commissionRate: number;
  platformProfit: number;
  driverNetProfit: number;
  paymentMethod: 'كاش';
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

export interface PlatformSettings {
  revenueModel: RevenueModel;
  commissionRate: number;
  minWalletLimit: number;
  welcomeBonus: number;
  subscriptionCadence: SubscriptionCadence;
  subscriptionDailyFee: number;
  subscriptionMonthlyFee: number;
}

export interface TripReceipt {
  tripId: string;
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
