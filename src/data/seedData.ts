import {
  CompletedTrip,
  Driver,
  PlatformSettings,
  RideRequest,
  WalletTransaction,
} from '../types';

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
};

export const INITIAL_DRIVERS: Driver[] = [];

export const INITIAL_COMPLETED_TRIPS: CompletedTrip[] = [];

export const INITIAL_TRANSACTIONS: WalletTransaction[] = [];

export const INITIAL_OPEN_REQUESTS: RideRequest[] = [];
