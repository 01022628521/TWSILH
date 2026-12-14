import {
  CompletedTrip,
  Driver,
  PlatformSettings,
  RideRequest,
  VehiclePricingConfig,
  WalletTransaction,
} from '../types';

export const DEFAULT_VEHICLE_PRICING: VehiclePricingConfig = {
  toktok: { baseFare: 20, perKm: 3.4 },
  motorcycle: { baseFare: 15, perKm: 2.6 },
  car: { baseFare: 30, perKm: 4.5 },
  delivery: { baseFare: 20, perKm: 3.5 },
};

export const INITIAL_SETTINGS: PlatformSettings = {
  revenueModel: 'percentage',
  commissionRate: 10,
  minWalletLimit: 0,
  welcomeBonus: 20,
  subscriptionCadence: 'daily',
  subscriptionDailyFee: 100,
  subscriptionMonthlyFee: 2000,
  captainMatchRadiusKm: 10,
  brandLogoUrl: '',
  gsheetWebhookUrl: (
    (typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_GSHEET_WEBHOOK_URL
      : '') ?? ''
  ).trim(),
  unjustifiedCancelPenaltyPoints: 10,
  complaintPenaltyPoints: 15,
  penaltySuspendThreshold: 50,
  complaintSuspendCountThreshold: 3,
  vodafoneCashNumber: '01022628521',
  instapayNumber: '01022628521',
  vehiclePricing: {
    toktok: { ...DEFAULT_VEHICLE_PRICING.toktok },
    motorcycle: { ...DEFAULT_VEHICLE_PRICING.motorcycle },
    car: { ...DEFAULT_VEHICLE_PRICING.car },
    delivery: { ...DEFAULT_VEHICLE_PRICING.delivery },
  },
};

export const INITIAL_DRIVERS: Driver[] = [];

export const INITIAL_COMPLETED_TRIPS: CompletedTrip[] = [];

export const INITIAL_TRANSACTIONS: WalletTransaction[] = [];

export const INITIAL_OPEN_REQUESTS: RideRequest[] = [];
