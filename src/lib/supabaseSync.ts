import { getCenterById } from '../data/kfsLocations';
import {
  INITIAL_COMPLETED_TRIPS,
  INITIAL_DRIVERS,
  INITIAL_OPEN_REQUESTS,
  INITIAL_SETTINGS,
  INITIAL_TRANSACTIONS,
} from '../data/seedData';
import {
  ChatMessage,
  CompletedTrip,
  Driver,
  DriverAccountStatus,
  DriverOffer,
  FeePayer,
  PlatformSettings,
  RevenueModel,
  RideRequest,
  ServiceType,
  SubscriptionCadence,
  TripScope,
  TripStatus,
  VehicleType,
  WalletTransaction,
} from '../types';
import { supabase } from './supabase';

export type RowRecord = Record<string, unknown>;

export const SUPABASE_SETUP_SQL = `-- تشغيل هذا السكربت في Supabase SQL Editor لتفعيل القراءة والكتابة والمزامنة اللحظية
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.drivers,
  public.rides,
  public.ride_offers,
  public.wallet_transactions,
  public.platform_settings
TO anon, authenticated;

ALTER TABLE public.drivers DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.rides DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_offers DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings DISABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE
    public.drivers,
    public.rides,
    public.ride_offers,
    public.wallet_transactions,
    public.platform_settings;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;`;

function pickStr(row: RowRecord, keys: string[], fallback = ''): string {
  for (const k of keys) {
    const val = row[k];
    if (typeof val === 'string' && val.length > 0) return val;
    if (typeof val === 'number') return String(val);
  }
  return fallback;
}

function pickNum(row: RowRecord, keys: string[], fallback = 0): number {
  for (const k of keys) {
    const val = row[k];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
}

function pickBool(row: RowRecord, keys: string[], fallback = false): boolean {
  for (const k of keys) {
    const val = row[k];
    if (typeof val === 'boolean') return val;
    if (val === 'true' || val === 1) return true;
    if (val === 'false' || val === 0) return false;
  }
  return fallback;
}

function parseJsonField<T>(val: unknown): T | undefined {
  if (val == null) return undefined;
  if (typeof val === 'object') return val as T;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function mapRowToDriver(row: RowRecord): Driver {
  const vRaw = pickStr(row, ['vehicle_type', 'vehicleType'], 'toktok');
  const vehicleType: VehicleType =
    vRaw === 'toktok' || vRaw === 'motorcycle' || vRaw === 'car' ? vRaw : 'car';
  const statusRaw = pickStr(row, ['status'], 'active');
  const status: DriverAccountStatus = statusRaw === 'suspended' ? 'suspended' : 'active';

  return {
    id: pickStr(row, ['id'], `drv-${Date.now()}`),
    name: pickStr(row, ['name'], 'كابتن'),
    phone: pickStr(row, ['phone'], ''),
    centerName: pickStr(row, ['center_name', 'centerName'], 'مدينة كفر الشيخ (العاصمة)'),
    vehicleType,
    carModel: pickStr(row, ['car_model', 'carModel'], ''),
    plateNumber: pickStr(row, ['plate_number', 'plateNumber'], ''),
    carColor: pickStr(row, ['car_color', 'carColor'], 'أبيض'),
    rating: pickNum(row, ['rating'], 5.0),
    ratingCount: pickNum(row, ['rating_count', 'ratingCount'], 1),
    completedTrips: pickNum(row, ['completed_trips', 'completedTrips'], 0),
    walletBalance: Math.round(pickNum(row, ['wallet_balance', 'walletBalance'], 0) * 100) / 100,
    codCashHeld:
      row.cod_cash_held != null || row.codCashHeld != null
        ? Math.round(pickNum(row, ['cod_cash_held', 'codCashHeld'], 0) * 100) / 100
        : undefined,
    codCashLimit:
      row.cod_cash_limit != null || row.codCashLimit != null
        ? Math.round(pickNum(row, ['cod_cash_limit', 'codCashLimit'], 2000) * 100) / 100
        : undefined,
    status,
    isOnline: pickBool(row, ['is_online', 'isOnline'], true),
    current_zone_id:
      pickStr(row, ['current_zone_id', 'currentZoneId'], '') || undefined,
    currentZoneName:
      pickStr(row, ['current_zone_name', 'currentZoneName'], '') || undefined,
    currentLat:
      row.current_lat != null || row.currentLat != null
        ? pickNum(row, ['current_lat', 'currentLat'], 0)
        : undefined,
    currentLng:
      row.current_lng != null || row.currentLng != null
        ? pickNum(row, ['current_lng', 'currentLng'], 0)
        : undefined,
  };
}

export function mapDriverToRow(driver: Driver, camelCase = false): RowRecord {
  if (camelCase) {
    return { ...driver };
  }
  return {
    id: driver.id,
    name: driver.name,
    phone: driver.phone,
    center_name: driver.centerName,
    vehicle_type: driver.vehicleType,
    car_model: driver.carModel,
    plate_number: driver.plateNumber,
    car_color: driver.carColor,
    rating: driver.rating,
    rating_count: driver.ratingCount,
    completed_trips: driver.completedTrips,
    wallet_balance: driver.walletBalance,
    status: driver.status,
    is_online: driver.isOnline,
  };
}

export function mapRowToOffer(row: RowRecord): DriverOffer {
  const sRaw = pickStr(row, ['status'], 'pending');
  const status: DriverOffer['status'] =
    sRaw === 'accepted' || sRaw === 'rejected' ? sRaw : 'pending';
  const srcRaw = pickStr(row, ['source'], 'live_driver');
  const source: DriverOffer['source'] = srcRaw === 'simulated' ? 'simulated' : 'live_driver';

  return {
    id: pickStr(row, ['id'], `OFF-${Date.now()}`),
    requestId: pickStr(row, ['request_id', 'ride_id', 'requestId'], ''),
    driverId: pickStr(row, ['driver_id', 'driverId'], ''),
    driverName: pickStr(row, ['driver_name', 'driverName'], 'كابتن'),
    carModel: pickStr(row, ['car_model', 'carModel'], ''),
    plateNumber: pickStr(row, ['plate_number', 'plateNumber'], ''),
    carColor: pickStr(row, ['car_color', 'carColor'], ''),
    rating: pickNum(row, ['rating'], 4.9),
    totalTrips: pickNum(row, ['total_trips', 'totalTrips'], 0),
    etaMinutes: pickNum(row, ['eta_minutes', 'etaMinutes'], 3),
    proposedFare: pickNum(row, ['proposed_fare', 'proposedFare'], 15),
    isPassengerPrice: pickBool(row, ['is_passenger_price', 'isPassengerPrice'], false),
    status,
    createdAt: pickStr(row, ['created_at', 'createdAt'], 'الآن'),
    source,
  };
}

export function mapOfferToRow(offer: DriverOffer, camelCase = false): RowRecord {
  if (camelCase) {
    return { ...offer };
  }
  return {
    id: offer.id,
    request_id: offer.requestId,
    driver_id: offer.driverId,
    driver_name: offer.driverName,
    car_model: offer.carModel,
    plate_number: offer.plateNumber,
    car_color: offer.carColor,
    rating: offer.rating,
    total_trips: offer.totalTrips,
    eta_minutes: offer.etaMinutes,
    proposed_fare: offer.proposedFare,
    is_passenger_price: offer.isPassengerPrice,
    status: offer.status,
    created_at: offer.createdAt,
    source: offer.source,
  };
}

export function mapRowToRide(row: RowRecord): {
  ride: RideRequest;
  completedTrip?: CompletedTrip;
} {
  const scopeRaw = pickStr(row, ['trip_scope', 'tripScope'], 'internal');
  const tripScope: TripScope = scopeRaw === 'intercity' ? 'intercity' : 'internal';
  const serviceRaw = pickStr(row, ['service_type', 'serviceType'], 'ride');
  const serviceType: ServiceType = serviceRaw === 'delivery' ? 'delivery' : 'ride';
  const vRaw = pickStr(row, ['vehicle_type', 'vehicleType'], 'toktok');
  const vehicleType: VehicleType =
    vRaw === 'toktok' || vRaw === 'motorcycle' || vRaw === 'car' ? vRaw : 'toktok';
  const statusRaw = pickStr(row, ['status'], 'bidding');
  const validStatuses: TripStatus[] = [
    'bidding',
    'driver_assigned',
    'arrived',
    'in_progress',
    'completed',
    'arrived_pickup',
    'picked_up',
    'in_transit',
    'arrived_dropoff',
    'delivered',
    'failed_delivery',
    'returned',
    'cancelled',
  ];
  const status: TripStatus = validStatuses.includes(statusRaw as TripStatus)
    ? (statusRaw as TripStatus)
    : 'bidding';

  const assignedOfferRaw = parseJsonField<RowRecord>(row.assigned_offer ?? row.assignedOffer);
  const assignedOffer = assignedOfferRaw ? mapRowToOffer(assignedOfferRaw) : undefined;
  const chatMessages =
    parseJsonField<ChatMessage[]>(row.chat_messages ?? row.chatMessages) ?? [];

  const finalFareRaw = row.final_fare ?? row.finalFare;
  const finalFare =
    finalFareRaw != null ? pickNum(row, ['final_fare', 'finalFare'], 0) : undefined;

  const feePayerRaw = pickStr(row, ['fee_payer', 'feePayer'], 'sender');
  const feePayer: FeePayer = feePayerRaw === 'recipient' ? 'recipient' : 'sender';
  const codEnabled = pickBool(row, ['cod_enabled', 'codEnabled'], false);
  const codAmount =
    row.cod_amount != null || row.codAmount != null
      ? pickNum(row, ['cod_amount', 'codAmount'], 0)
      : undefined;

  const ride: RideRequest = {
    id: pickStr(row, ['id'], `REQ-${Date.now()}`),
    serviceType,
    stateVersion:
      row.state_version != null || row.stateVersion != null
        ? pickNum(row, ['state_version', 'stateVersion'], 1)
        : 1,
    passengerName: pickStr(row, ['passenger_name', 'passengerName'], 'راكب'),
    passengerPhone: pickStr(row, ['passenger_phone', 'passengerPhone'], '') || undefined,
    passengerRating: pickNum(row, ['passenger_rating', 'passengerRating'], 4.9),
    tripScope,
    pickupCenterId: pickStr(row, ['pickup_center_id', 'pickupCenterId'], 'kfs_city'),
    pickupDistrict: pickStr(row, ['pickup_district', 'pickupDistrict'], ''),
    pickupLandmark: pickStr(row, ['pickup_landmark', 'pickupLandmark'], ''),
    pickupZoneId: pickStr(row, ['pickup_zone_id', 'pickupZoneId'], '') || undefined,
    pickupLat:
      row.pickup_lat != null || row.pickupLat != null
        ? pickNum(row, ['pickup_lat', 'pickupLat'], 0)
        : undefined,
    pickupLng:
      row.pickup_lng != null || row.pickupLng != null
        ? pickNum(row, ['pickup_lng', 'pickupLng'], 0)
        : undefined,
    dropoffCenterId: pickStr(row, ['dropoff_center_id', 'dropoffCenterId'], 'kfs_city'),
    dropoffDistrict: pickStr(row, ['dropoff_district', 'dropoffDistrict'], ''),
    dropoffLandmark: pickStr(row, ['dropoff_landmark', 'dropoffLandmark'], ''),
    dropoffZoneId: pickStr(row, ['dropoff_zone_id', 'dropoffZoneId'], '') || undefined,
    dropoffLat:
      row.dropoff_lat != null || row.dropoffLat != null
        ? pickNum(row, ['dropoff_lat', 'dropoffLat'], 0)
        : undefined,
    dropoffLng:
      row.dropoff_lng != null || row.dropoffLng != null
        ? pickNum(row, ['dropoff_lng', 'dropoffLng'], 0)
        : undefined,
    vehicleType,
    distanceKm: pickNum(row, ['distance_km', 'distanceKm'], 2.5),
    estimatedMinutes: pickNum(row, ['estimated_minutes', 'estimatedMinutes'], 8),
    fairPrice: pickNum(row, ['fair_price', 'fairPrice'], 15),
    offeredFare: pickNum(row, ['offered_fare', 'offeredFare'], 15),
    notes: pickStr(row, ['notes'], ''),
    status,
    createdAt: pickStr(row, ['created_at', 'createdAt'], 'الآن'),
    isFromPassengerMode: pickBool(
      row,
      ['is_from_passenger_mode', 'isFromPassengerMode'],
      false
    ),
    assignedDriverId: pickStr(row, ['assigned_driver_id', 'assignedDriverId'], '') || undefined,
    assignedOffer,
    finalFare,
    chatMessages: Array.isArray(chatMessages) ? chatMessages : [],
    ratingSubmitted:
      row.rating_submitted != null || row.ratingSubmitted != null
        ? pickNum(row, ['rating_submitted', 'ratingSubmitted'], 5)
        : undefined,
    ratingComment: pickStr(row, ['rating_comment', 'ratingComment'], '') || undefined,
    parcelSummary: pickStr(row, ['parcel_summary', 'parcelSummary'], '') || undefined,
    recipientName: pickStr(row, ['recipient_name', 'recipientName'], '') || undefined,
    recipientPhone: pickStr(row, ['recipient_phone', 'recipientPhone'], '') || undefined,
    codEnabled,
    codAmount,
    feePayer: serviceType === 'delivery' ? feePayer : undefined,
    otpCode: pickStr(row, ['otp_code', 'otpCode'], '') || undefined,
    failedOtpAttempts:
      row.failed_otp_attempts != null || row.failedOtpAttempts != null
        ? pickNum(row, ['failed_otp_attempts', 'failedOtpAttempts'], 0)
        : undefined,
    failReason: pickStr(row, ['fail_reason', 'failReason'], '') || undefined,
    returnFee:
      row.return_fee != null || row.returnFee != null
        ? pickNum(row, ['return_fee', 'returnFee'], 0)
        : undefined,
  };

  let completedTrip: CompletedTrip | undefined;
  if (ride.status === 'completed' || ride.status === 'delivered' || ride.status === 'returned') {
    const pickupC = getCenterById(ride.pickupCenterId);
    const dropoffC = getCenterById(ride.dropoffCenterId);
    const revRaw = pickStr(row, ['revenue_model', 'revenueModel'], 'percentage');
    const revenueModel: RevenueModel = revRaw === 'subscription' ? 'subscription' : 'percentage';
    const fare = finalFare ?? ride.offeredFare;
    const rate = pickNum(row, ['commission_rate', 'commissionRate'], revenueModel === 'percentage' ? 10 : 0);
    const profit =
      row.platform_profit != null || row.platformProfit != null
        ? pickNum(row, ['platform_profit', 'platformProfit'], 0)
        : revenueModel === 'percentage'
        ? Math.round(((fare * rate) / 100) * 100) / 100
        : 0;
    const driverNet =
      row.driver_net_profit != null || row.driverNetProfit != null
        ? pickNum(row, ['driver_net_profit', 'driverNetProfit'], fare - profit)
        : Math.round((fare - profit) * 100) / 100;

    completedTrip = {
      id: pickStr(row, ['trip_code', 'tripCode', 'id'], ride.id),
      serviceType,
      dateTime: pickStr(row, ['completed_at', 'date_time', 'dateTime', 'created_at'], 'الآن'),
      tripScope: ride.tripScope,
      pickupLabel: pickStr(
        row,
        ['pickup_label', 'pickupLabel'],
        `${pickupC.name} · ${ride.pickupDistrict}`
      ),
      pickupLandmark: ride.pickupLandmark,
      dropoffLabel: pickStr(
        row,
        ['dropoff_label', 'dropoffLabel'],
        `${dropoffC.name} · ${ride.dropoffDistrict}`
      ),
      dropoffLandmark: ride.dropoffLandmark,
      distanceKm: ride.distanceKm,
      vehicleType: ride.vehicleType,
      passengerName: ride.passengerName,
      driverId: ride.assignedDriverId || ride.assignedOffer?.driverId || 'sim-driver',
      driverName:
        pickStr(row, ['driver_name', 'driverName'], '') ||
        ride.assignedOffer?.driverName ||
        'كابتن الشريك',
      finalFare: fare,
      codAmount: ride.codEnabled ? ride.codAmount : undefined,
      parcelSummary: ride.parcelSummary,
      recipientName: ride.recipientName,
      deliveryOutcome:
        serviceType === 'delivery'
          ? ride.status === 'returned'
            ? 'returned'
            : 'delivered'
          : undefined,
      revenueModel,
      commissionRate: rate,
      platformProfit: profit,
      driverNetProfit: driverNet,
      paymentMethod: 'كاش',
      passengerRating: ride.ratingSubmitted,
      passengerComment: ride.ratingComment,
    };
  }

  return { ride, completedTrip };
}

export function mapRideToRow(
  ride: RideRequest,
  extraCompleted?: CompletedTrip,
  camelCase = false
): RowRecord {
  if (camelCase) {
    return {
      ...ride,
      ...(extraCompleted
        ? {
            tripCode: extraCompleted.id,
            dateTime: extraCompleted.dateTime,
            pickupLabel: extraCompleted.pickupLabel,
            dropoffLabel: extraCompleted.dropoffLabel,
            driverName: extraCompleted.driverName,
            revenueModel: extraCompleted.revenueModel,
            commissionRate: extraCompleted.commissionRate,
            platformProfit: extraCompleted.platformProfit,
            driverNetProfit: extraCompleted.driverNetProfit,
          }
        : {}),
    };
  }

  return {
    id: ride.id,
    passenger_name: ride.passengerName,
    passenger_rating: ride.passengerRating,
    trip_scope: ride.tripScope,
    pickup_center_id: ride.pickupCenterId,
    pickup_district: ride.pickupDistrict,
    pickup_landmark: ride.pickupLandmark,
    dropoff_center_id: ride.dropoffCenterId,
    dropoff_district: ride.dropoffDistrict,
    dropoff_landmark: ride.dropoffLandmark,
    vehicle_type: ride.vehicleType,
    distance_km: ride.distanceKm,
    estimated_minutes: ride.estimatedMinutes,
    fair_price: ride.fairPrice,
    offered_fare: ride.offeredFare,
    notes: ride.notes,
    status: ride.status,
    created_at: ride.createdAt,
    is_from_passenger_mode: ride.isFromPassengerMode,
    assigned_driver_id: ride.assignedDriverId ?? null,
    assigned_offer: ride.assignedOffer ?? null,
    final_fare: ride.finalFare ?? null,
    chat_messages: ride.chatMessages,
    rating_submitted: ride.ratingSubmitted ?? null,
    rating_comment: ride.ratingComment ?? null,
    ...(extraCompleted
      ? {
          trip_code: extraCompleted.id,
          completed_at: extraCompleted.dateTime,
          driver_name: extraCompleted.driverName,
          revenue_model: extraCompleted.revenueModel,
          commission_rate: extraCompleted.commissionRate,
          platform_profit: extraCompleted.platformProfit,
          driver_net_profit: extraCompleted.driverNetProfit,
        }
      : {}),
  };
}

export function mapRowToTx(row: RowRecord): WalletTransaction {
  const tRaw = pickStr(row, ['type'], 'wallet_topup');
  const validTypes: WalletTransaction['type'][] = [
    'commission_deduction',
    'wallet_topup',
    'subscription_fee',
    'welcome_bonus',
  ];
  const type: WalletTransaction['type'] = validTypes.includes(tRaw as WalletTransaction['type'])
    ? (tRaw as WalletTransaction['type'])
    : 'wallet_topup';

  return {
    id: pickStr(row, ['id'], `TX-${Date.now()}`),
    dateTime: pickStr(row, ['date_time', 'dateTime', 'created_at'], 'الآن'),
    driverId: pickStr(row, ['driver_id', 'driverId'], ''),
    driverName: pickStr(row, ['driver_name', 'driverName'], 'كابتن'),
    type,
    label: pickStr(row, ['label'], 'حركة مالية'),
    amount: pickNum(row, ['amount'], 0),
    balanceAfter: pickNum(row, ['balance_after', 'balanceAfter'], 0),
    methodOrRef: pickStr(row, ['method_or_ref', 'methodOrRef'], ''),
    note: pickStr(row, ['note'], '') || undefined,
  };
}

export function mapTxToRow(tx: WalletTransaction, camelCase = false): RowRecord {
  if (camelCase) {
    return { ...tx };
  }
  return {
    id: tx.id,
    date_time: tx.dateTime,
    driver_id: tx.driverId,
    driver_name: tx.driverName,
    type: tx.type,
    label: tx.label,
    amount: tx.amount,
    balance_after: tx.balanceAfter,
    method_or_ref: tx.methodOrRef,
    note: tx.note ?? null,
  };
}

export function mapRowToSettings(row: RowRecord): PlatformSettings {
  const revRaw = pickStr(row, ['revenue_model', 'revenueModel'], 'percentage');
  const revenueModel: RevenueModel = revRaw === 'subscription' ? 'subscription' : 'percentage';
  const cadRaw = pickStr(row, ['subscription_cadence', 'subscriptionCadence'], 'daily');
  const subscriptionCadence: SubscriptionCadence = cadRaw === 'monthly' ? 'monthly' : 'daily';

  return {
    revenueModel,
    commissionRate: pickNum(row, ['commission_rate', 'commissionRate'], INITIAL_SETTINGS.commissionRate),
    minWalletLimit: pickNum(row, ['min_wallet_limit', 'minWalletLimit'], INITIAL_SETTINGS.minWalletLimit),
    welcomeBonus: pickNum(row, ['welcome_bonus', 'welcomeBonus'], INITIAL_SETTINGS.welcomeBonus),
    subscriptionCadence,
    subscriptionDailyFee: pickNum(
      row,
      ['subscription_daily_fee', 'subscriptionDailyFee'],
      INITIAL_SETTINGS.subscriptionDailyFee
    ),
    subscriptionMonthlyFee: pickNum(
      row,
      ['subscription_monthly_fee', 'subscriptionMonthlyFee'],
      INITIAL_SETTINGS.subscriptionMonthlyFee
    ),
    captainMatchRadiusKm: pickNum(
      row,
      ['captain_match_radius_km', 'captainMatchRadiusKm'],
      INITIAL_SETTINGS.captainMatchRadiusKm ?? 10
    ),
  };
}

export function mapSettingsToRow(
  settings: PlatformSettings,
  id: string | number = 'platform_config',
  camelCase = false
): RowRecord {
  if (camelCase) {
    return { id, ...settings };
  }
  return {
    id,
    revenue_model: settings.revenueModel,
    commission_rate: settings.commissionRate,
    min_wallet_limit: settings.minWalletLimit,
    welcome_bonus: settings.welcomeBonus,
    subscription_cadence: settings.subscriptionCadence,
    subscription_daily_fee: settings.subscriptionDailyFee,
    subscription_monthly_fee: settings.subscriptionMonthlyFee,
  };
}

export interface SupabaseSchemaHints {
  driversCamel: boolean;
  ridesCamel: boolean;
  offersCamel: boolean;
  txCamel: boolean;
  settingsCamel: boolean;
  settingsRowId: string | number;
}

export interface SupabaseFetchResult {
  ok: boolean;
  permissionDenied: boolean;
  drivers: Driver[];
  openRequests: RideRequest[];
  passengerActiveRequest: RideRequest | null;
  completedTrips: CompletedTrip[];
  offers: DriverOffer[];
  transactions: WalletTransaction[];
  settings: PlatformSettings | null;
  schemaHints: SupabaseSchemaHints;
}

export async function fetchAllSupabaseState(): Promise<SupabaseFetchResult> {
  const hints: SupabaseSchemaHints = {
    driversCamel: false,
    ridesCamel: false,
    offersCamel: false,
    txCamel: false,
    settingsCamel: false,
    settingsRowId: 'platform_config',
  };

  if (!supabase) {
    return {
      ok: false,
      permissionDenied: false,
      drivers: [],
      openRequests: [],
      passengerActiveRequest: null,
      completedTrips: [],
      offers: [],
      transactions: [],
      settings: null,
      schemaHints: hints,
    };
  }

  try {
    const [driversRes, ridesRes, offersRes, txRes, settingsRes] = await Promise.all([
      supabase.from('drivers').select('*'),
      supabase.from('rides').select('*'),
      supabase.from('ride_offers').select('*'),
      supabase.from('wallet_transactions').select('*'),
      supabase.from('platform_settings').select('*').limit(1),
    ]);

    const errors = [
      driversRes.error,
      ridesRes.error,
      offersRes.error,
      txRes.error,
      settingsRes.error,
    ].filter(Boolean);

    const permissionDenied = errors.some(
      (err) => err?.code === '42501' || err?.message?.includes('permission denied')
    );

    if (permissionDenied || errors.length === 5) {
      return {
        ok: false,
        permissionDenied,
        drivers: [],
        openRequests: [],
        passengerActiveRequest: null,
        completedTrips: [],
        offers: [],
        transactions: [],
        settings: null,
        schemaHints: hints,
      };
    }

    const driverRows = (driversRes.data || []) as RowRecord[];
    if (driverRows[0] && 'walletBalance' in driverRows[0]) hints.driversCamel = true;
    const drivers = driverRows.map(mapRowToDriver);

    const rideRows = (ridesRes.data || []) as RowRecord[];
    if (rideRows[0] && 'offeredFare' in rideRows[0]) hints.ridesCamel = true;

    const openRequests: RideRequest[] = [];
    const completedTrips: CompletedTrip[] = [];
    let passengerActiveRequest: RideRequest | null = null;

    for (const r of rideRows) {
      const { ride, completedTrip } = mapRowToRide(r);
      if (
        ride.status === 'completed' ||
        ride.status === 'delivered' ||
        ride.status === 'returned'
      ) {
        if (completedTrip) completedTrips.push(completedTrip);
      } else if (ride.status !== 'cancelled') {
        if (ride.isFromPassengerMode && !passengerActiveRequest) {
          passengerActiveRequest = ride;
        } else {
          openRequests.push(ride);
        }
      }
    }

    const offerRows = (offersRes.data || []) as RowRecord[];
    if (offerRows[0] && 'proposedFare' in offerRows[0]) hints.offersCamel = true;
    const offers = offerRows.map(mapRowToOffer);

    const txRows = (txRes.data || []) as RowRecord[];
    if (txRows[0] && 'balanceAfter' in txRows[0]) hints.txCamel = true;
    const transactions = txRows.map(mapRowToTx);

    const settingsRows = (settingsRes.data || []) as RowRecord[];
    if (settingsRows[0]) {
      if ('commissionRate' in settingsRows[0]) hints.settingsCamel = true;
      if (settingsRows[0].id !== undefined && settingsRows[0].id !== null) {
        hints.settingsRowId = settingsRows[0].id as string | number;
      }
    }
    const settings = settingsRows[0] ? mapRowToSettings(settingsRows[0]) : null;

    return {
      ok: true,
      permissionDenied: false,
      drivers,
      openRequests,
      passengerActiveRequest,
      completedTrips,
      offers,
      transactions,
      settings,
      schemaHints: hints,
    };
  } catch {
    return {
      ok: false,
      permissionDenied: false,
      drivers: [],
      openRequests: [],
      passengerActiveRequest: null,
      completedTrips: [],
      offers: [],
      transactions: [],
      settings: null,
      schemaHints: hints,
    };
  }
}

export async function seedEmptySupabaseTables(hints: SupabaseSchemaHints): Promise<void> {
  if (!supabase) return;
  try {
    await supabase
      .from('platform_settings')
      .upsert(mapSettingsToRow(INITIAL_SETTINGS, hints.settingsRowId, hints.settingsCamel));

    await supabase
      .from('drivers')
      .upsert(INITIAL_DRIVERS.map((d) => mapDriverToRow(d, hints.driversCamel)));

    const completedRidesPayload = INITIAL_COMPLETED_TRIPS.map((ct) => {
      const syntheticRide: RideRequest = {
        id: ct.id,
        passengerName: ct.passengerName,
        passengerRating: ct.passengerRating ?? 5,
        tripScope: ct.tripScope,
        pickupCenterId: 'kfs_city',
        pickupDistrict: ct.pickupLabel,
        pickupLandmark: ct.pickupLandmark,
        dropoffCenterId: 'desouk',
        dropoffDistrict: ct.dropoffLabel,
        dropoffLandmark: ct.dropoffLandmark,
        vehicleType: ct.vehicleType,
        distanceKm: ct.distanceKm,
        estimatedMinutes: 15,
        fairPrice: ct.finalFare,
        offeredFare: ct.finalFare,
        notes: '',
        status: 'completed',
        createdAt: ct.dateTime,
        isFromPassengerMode: false,
        assignedDriverId: ct.driverId,
        finalFare: ct.finalFare,
        chatMessages: [],
        ratingSubmitted: ct.passengerRating,
        ratingComment: ct.passengerComment,
      };
      return mapRideToRow(syntheticRide, ct, hints.ridesCamel);
    });

    await supabase.from('rides').upsert([
      ...INITIAL_OPEN_REQUESTS.map((r) => mapRideToRow(r, undefined, hints.ridesCamel)),
      ...completedRidesPayload,
    ]);

    await supabase
      .from('wallet_transactions')
      .upsert(INITIAL_TRANSACTIONS.map((tx) => mapTxToRow(tx, hints.txCamel)));
  } catch {
    // non-fatal background sync guard
  }
}

export async function syncUpsertDriver(driver: Driver, camel = false): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('drivers').upsert(mapDriverToRow(driver, camel));
  } catch {
    // ignore when offline / permissions restricted
  }
}

export async function syncUpsertRide(
  ride: RideRequest,
  completed?: CompletedTrip,
  camel = false
): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('rides').upsert(mapRideToRow(ride, completed, camel));
  } catch {
    // ignore when offline / permissions restricted
  }
}

export async function syncUpsertOffers(offers: DriverOffer[], camel = false): Promise<void> {
  if (!supabase || offers.length === 0) return;
  try {
    await supabase
      .from('ride_offers')
      .upsert(offers.map((o) => mapOfferToRow(o, camel)));
  } catch {
    // ignore when offline / permissions restricted
  }
}

export async function syncUpsertTransaction(tx: WalletTransaction, camel = false): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('wallet_transactions').upsert(mapTxToRow(tx, camel));
  } catch {
    // ignore when offline / permissions restricted
  }
}

export async function syncUpsertSettings(
  settings: PlatformSettings,
  rowId: string | number = 'platform_config',
  camel = false
): Promise<void> {
  if (!supabase) return;
  try {
    await supabase
      .from('platform_settings')
      .upsert(mapSettingsToRow(settings, rowId, camel));
  } catch {
    // ignore when offline / permissions restricted
  }
}
