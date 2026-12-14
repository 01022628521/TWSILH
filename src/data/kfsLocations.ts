import {
  KfsCenter,
  PricingVehicleKey,
  ServiceType,
  TripScope,
  VehicleOption,
  VehiclePricingConfig,
  VehicleType,
} from '../types';

export const KFS_CENTERS: KfsCenter[] = [
  {
    id: 'kfs_city',
    name: 'مدينة كفر الشيخ (العاصمة)',
    label: 'مدينة كفر الشيخ (العاصمة)',
    lat: 31.1107,
    lng: 30.9388,
    districts: [
      'موقف كفر الشيخ العمومي',
      'جامعة كفر الشيخ (البوابة الرئيسية / المستشفى الجامعي)',
      'شارع النبوي المهندس',
      'حي سخا',
      'محطة قطار كفر الشيخ',
      'تقسيم 2 / تقسيم المحافظة',
      'الاستاد الرياضي',
      'ميدان الـ 47',
      'القنطرة البيضاء',
      'منطقة الصوالحة',
    ],
  },
  {
    id: 'desouk',
    name: 'دسوق',
    label: 'مركز ومدينة دسوق',
    lat: 31.1326,
    lng: 30.6479,
    districts: [
      'ميدان سيدي إبراهيم الدسوقي',
      'موقف دسوق',
      'شارع الشركات',
      'الكوبري العلوي',
      'حي دحروج',
    ],
  },
  {
    id: 'biela',
    name: 'بيلا',
    label: 'مركز ومدينة بيلا',
    lat: 31.1753,
    lng: 31.2194,
    districts: [
      'موقف بيلا العمومي',
      'ميدان التحرير ببيلا',
      'محطة قطار بيلا',
      'شارع الجمهورية',
      'حي المستشفى ببيلا',
    ],
  },
  {
    id: 'hamoul',
    name: 'الحامول',
    label: 'مركز ومدينة الحامول',
    lat: 31.3094,
    lng: 31.1478,
    districts: [
      'موقف الحامول',
      'شارع العاشر من رمضان',
      'مصنع سكر الحامول',
      'المستشفى المركزي بالحامول',
      'حي الزهور',
    ],
  },
  {
    id: 'baltim',
    name: 'بلطيم (ومصيف بلطيم)',
    label: 'بلطيم ومصيف بلطيم',
    lat: 31.5514,
    lng: 31.0914,
    districts: [
      'موقف بلطيم العمومي',
      'كورنيش مصيف بلطيم (النرجس / الأمل)',
      'ميدان الفنار بمصيف بلطيم',
      'مستشفى بلطيم التخصصي',
      'سوق بلطيم الرئيسي',
    ],
  },
  {
    id: 'sidi_salem',
    name: 'سيدي سالم',
    label: 'مركز ومدينة سيدي سالم',
    lat: 31.2697,
    lng: 30.7850,
    districts: [
      'موقف سيدي سالم',
      'شارع 23 يوليو',
      'المستشفى المركزي بسيدي سالم',
      'ميدان مجلس المدينة',
      'كوبري سيدي سالم',
    ],
  },
  {
    id: 'qellin',
    name: 'قلين',
    label: 'مركز ومدينة قلين',
    lat: 31.0469,
    lng: 30.8556,
    districts: [
      'موقف قلين',
      'محطة قطار قلين',
      'قلين المحطة',
      'شارع جمال عبد الناصر',
      'حي المستشفى المركزي',
    ],
  },
  {
    id: 'fouah',
    name: 'فوه',
    label: 'مركز ومدينة فوه',
    lat: 31.2028,
    lng: 30.5494,
    districts: [
      'ميدان الكورنيش بفوه',
      'موقف فوه',
      'كوبري فوه العلوي',
      'شارع الفتح',
      'منطقة الساحل',
    ],
  },
  {
    id: 'metobas',
    name: 'مطوبس',
    label: 'مركز ومدينة مطوبس',
    lat: 31.2917,
    lng: 30.5206,
    districts: [
      'موقف مطوبس العمومي',
      'كوبري مطوبس العلوي',
      'شارع بورسعيد',
      'الجزيرة الخضراء',
      'برج مغيزل',
    ],
  },
  {
    id: 'riyadh',
    name: 'الرياض',
    label: 'مركز ومدينة الرياض',
    lat: 31.2367,
    lng: 30.9469,
    districts: [
      'موقف الرياض',
      'ميدان مجلس مدينة الرياض',
      'شارع المدارس',
      'قرية الحفير والأمل',
      'الرصيف',
    ],
  },
  {
    id: 'sidi_ghazi',
    name: 'سيدي غازي',
    label: 'مدينة سيدي غازي',
    lat: 31.1897,
    lng: 31.0725,
    districts: [
      'موقف سيدي غازي',
      'مسجد سيدي غازي',
      'السوق العمومي',
      'طريق كفر الشيخ - سيدي غازي',
    ],
  },
];

export const VEHICLE_OPTIONS: VehicleOption[] = [
  {
    id: 'toktok',
    name: 'توكتوك',
    shortName: 'توكتوك',
    subtitle: 'مشاوير داخلية سريعة في الأحياء والشوارع الضيقة',
    bestFor: 'مشاوير داخلية سريعة',
    internalMin: 20,
    internalMax: 35,
    baseFareInternal: 20,
    baseFareIntercity: 0,
    perKm: 3.4,
    capacity: '1–3 ركاب · داخلي فقط',
    allowIntercity: false,
  },
  {
    id: 'motorcycle',
    name: 'موتوسيكل',
    shortName: 'موتوسيكل',
    subtitle: 'فرد واحد أو توصيل طلبات وأوراق بسرعة',
    bestFor: 'فرد واحد أو توصيل طلبات سريعة',
    internalMin: 15,
    internalMax: 35,
    baseFareInternal: 15,
    baseFareIntercity: 25,
    perKm: 2.6,
    capacity: 'راكب واحد / طلبات',
    allowIntercity: true,
  },
  {
    id: 'car',
    name: 'سيارة ملاكي',
    shortName: 'سيارة ملاكي',
    subtitle: 'عائلات، شنط، ومشاوير مريحة داخل المدينة وبين المراكز',
    bestFor: 'عائلات، شنط، ومشاوير بين المراكز',
    internalMin: 30,
    internalMax: 55,
    baseFareInternal: 30,
    baseFareIntercity: 45,
    perKm: 4.5,
    capacity: '4 ركاب · داخلية وسفر',
    allowIntercity: true,
  },
];

export function getCenterById(centerId: string): KfsCenter {
  return KFS_CENTERS.find((c) => c.id === centerId) || KFS_CENTERS[0];
}

export function getVehicleOption(vehicleType: VehicleType): VehicleOption {
  return VEHICLE_OPTIONS.find((v) => v.id === vehicleType) || VEHICLE_OPTIONS[2];
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Estimates distance (km) and travel duration (minutes) across Kafr El-Sheikh centers & internal districts.
 */
export function estimateKfsRoute(params: {
  tripScope: TripScope;
  pickupCenterId: string;
  pickupDistrict: string;
  dropoffCenterId: string;
  dropoffDistrict: string;
}): {
  distanceKm: number;
  estimatedMinutes: number;
} {
  const { tripScope, pickupCenterId, pickupDistrict, dropoffCenterId, dropoffDistrict } =
    params;

  if (tripScope === 'internal' || pickupCenterId === dropoffCenterId) {
    // Deterministic realistic internal city distance (1.8 km to 4.8 km)
    if (pickupDistrict === dropoffDistrict) {
      return { distanceKm: 1.8, estimatedMinutes: 8 };
    }
    const center = getCenterById(pickupCenterId);
    const idxA = Math.max(0, center.districts.indexOf(pickupDistrict));
    const idxB = Math.max(0, center.districts.indexOf(dropoffDistrict));
    const span = Math.abs(idxA - idxB);
    const distanceKm = Math.round((2.0 + Math.min(3.2, span * 0.45)) * 10) / 10;
    const estimatedMinutes = Math.max(8, Math.round(distanceKm * 3.2));
    return { distanceKm, estimatedMinutes };
  }

  const from = getCenterById(pickupCenterId);
  const to = getCenterById(dropoffCenterId);

  const R = 6371;
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const straightKm = R * c;

  // Kafr El-Sheikh regional road network factor (~1.26x)
  const roadKm = Math.max(9.0, Math.round(straightKm * 1.26 * 10) / 10);
  // Regional highway average speed ~48 km/h + 5 min city exit/entry
  const estimatedMinutes = Math.max(18, Math.round((roadKm / 48) * 60 + 5));

  return {
    distanceKm: roadKm,
    estimatedMinutes,
  };
}

/**
 * Smart Kafr El-Sheikh Fair Fare Estimator Matrix (in EGP):
 * - Toktok (internal only): 20 – 35 ج.م
 * - Motorcycle: starts 15 ج.م internal, scales proportionally for medium/inter-city
 * - Car: starts 30 ج.م internal, 80 – 280 ج.م for inter-city routes across Kafr El-Sheikh
 */
export function calculateKfsFairPrice(
  distanceKm: number,
  vehicleType: VehicleType,
  tripScope: TripScope,
  options?: {
    serviceType?: ServiceType;
    vehiclePricing?: VehiclePricingConfig;
  }
): number {
  const safeDistance = Number.isFinite(distanceKm) && distanceKm > 0 ? distanceKm : 2.0;

  if (options?.vehiclePricing) {
    const key: PricingVehicleKey =
      options.serviceType === 'delivery' ? 'delivery' : vehicleType;
    const rule = options.vehiclePricing[key];
    if (rule && Number.isFinite(rule.baseFare) && Number.isFinite(rule.perKm)) {
      const base = Math.max(5, Number(rule.baseFare) || 0);
      const perKm = Math.max(0, Number(rule.perKm) || 0);
      const raw =
        tripScope === 'intercity' && options.serviceType !== 'delivery'
          ? base + safeDistance * perKm
          : base + Math.max(0, safeDistance - 1.5) * perKm;
      return Math.max(Math.round(base), Math.round(raw / 5) * 5);
    }
  }

  const vehicle = getVehicleOption(vehicleType);

  if (tripScope === 'internal') {
    const raw = vehicle.baseFareInternal + Math.max(0, safeDistance - 1.5) * vehicle.perKm;
    const clamped = Math.max(vehicle.internalMin, Math.min(vehicle.internalMax, raw));
    return Math.round(clamped / 5) * 5;
  }

  // Inter-city routes across Kafr El-Sheikh
  if (vehicleType === 'toktok') {
    return vehicle.internalMax;
  }

  if (vehicleType === 'motorcycle') {
    const raw = vehicle.baseFareIntercity + safeDistance * vehicle.perKm;
    const clamped = Math.max(45, Math.min(200, raw));
    return Math.round(clamped / 5) * 5;
  }

  // Car inter-city: 80 ج.م – 280 ج.م
  const rawCar = vehicle.baseFareIntercity + safeDistance * vehicle.perKm;
  const clampedCar = Math.max(80, Math.min(280, rawCar));
  return Math.round(clampedCar / 5) * 5;
}

/**
 * Checks whether a driver's wallet balance blocks accepting/offering rides.
 * If minWalletLimit === 0, balance <= 0 is blocked; otherwise balance < minWalletLimit is blocked.
 */
export function isDriverWalletBlocked(walletBalance: number, minWalletLimit: number): boolean {
  const bal = Number(walletBalance) || 0;
  const limit = Number(minWalletLimit) || 0;
  if (limit === 0) {
    return bal <= 0;
  }
  return bal < limit;
}

