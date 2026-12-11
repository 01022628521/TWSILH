import { KFS_CENTERS, getCenterById } from './kfsLocations';
import {
  KFS_PLACES_DATASET,
  KfsPlaceSuggestion,
  findNearestKfsCenterId,
  haversineKm,
  normalizeArabicText,
} from './kfsPlaces';
import { Driver, RideRequest } from '../types';

export interface KfsZoneNode {
  zone_id: string;
  name_ar: string;
  center_id: string;
  center_name_ar: string;
  lat: number;
  lng: number;
  category: KfsPlaceSuggestion['category'];
  subtitle: string;
}

export interface KfsAdminCenterPolygon {
  center_id: string;
  name_ar: string;
  short_ar: string;
  center_lat: number;
  center_lng: number;
  /** Real geo polygon vertices [lat, lng][] projected onto SVG coordinates */
  geoPolygon: [number, number][];
}

export const KFS_SVG_WIDTH = 800;
export const KFS_SVG_HEIGHT = 600;

const GEO_LNG_MIN = 30.36;
const GEO_LNG_MAX = 31.28;
const GEO_LAT_MIN = 31.0;
const GEO_LAT_MAX = 31.64;

/**
 * Projects a Kafr El Sheikh (lat, lng) coordinate into our self-contained 800x600 SVG space.
 */
export function projectKfsLatLngToSvg(lat: number, lng: number): { x: number; y: number } {
  const padX = 36;
  const padTop = 48;
  const padBottom = 32;
  const usableW = KFS_SVG_WIDTH - padX * 2;
  const usableH = KFS_SVG_HEIGHT - padTop - padBottom;

  const clampedLng = Math.min(GEO_LNG_MAX, Math.max(GEO_LNG_MIN, lng));
  const clampedLat = Math.min(GEO_LAT_MAX, Math.max(GEO_LAT_MIN, lat));

  const x = padX + ((clampedLng - GEO_LNG_MIN) / (GEO_LNG_MAX - GEO_LNG_MIN)) * usableW;
  const y = padTop + ((GEO_LAT_MAX - clampedLat) / (GEO_LAT_MAX - GEO_LAT_MIN)) * usableH;

  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
  };
}

export function geoPolygonToSvgPoints(poly: [number, number][]): string {
  return poly
    .map(([lat, lng]) => {
      const { x, y } = projectKfsLatLngToSvg(lat, lng);
      return `${x},${y}`;
    })
    .join(' ');
}

export function getGeoPolygonBoundingViewBox(
  poly: [number, number][],
  padding = 46
): { x: number; y: number; w: number; h: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const [lat, lng] of poly) {
    const pt = projectKfsLatLngToSvg(lat, lng);
    minX = Math.min(minX, pt.x);
    minY = Math.min(minY, pt.y);
    maxX = Math.max(maxX, pt.x);
    maxY = Math.max(maxY, pt.y);
  }

  const rawW = Math.max(150, maxX - minX + padding * 2);
  const rawH = Math.max(120, maxY - minY + padding * 2);

  // Maintain 800:600 (4:3) aspect ratio cleanly so SVG text/markers never distort
  const targetAspect = KFS_SVG_WIDTH / KFS_SVG_HEIGHT;
  let w = rawW;
  let h = rawH;
  if (w / h > targetAspect) {
    h = w / targetAspect;
  } else {
    w = h * targetAspect;
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const x = Math.max(0, Math.min(KFS_SVG_WIDTH - w, cx - w / 2));
  const y = Math.max(0, Math.min(KFS_SVG_HEIGHT - h, cy - h / 2));

  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    w: Math.round(w * 10) / 10,
    h: Math.round(h * 10) / 10,
  };
}

/**
 * Northern Mediterranean coastline strip & Lake Burullus (بحيرة البرلس) vector shapes
 */
export const KFS_MEDITERRANEAN_GEO: [number, number][] = [
  [31.64, 30.36],
  [31.64, 31.28],
  [31.48, 31.28],
  [31.47, 31.24],
  [31.6, 31.21],
  [31.61, 31.02],
  [31.6, 30.93],
  [31.56, 30.68],
  [31.51, 30.58],
  [31.49, 30.38],
  [31.52, 30.36],
];

export const KFS_LAKE_BURULLUS_GEO: [number, number][] = [
  [31.51, 30.58],
  [31.56, 30.68],
  [31.55, 30.93],
  [31.48, 31.03],
  [31.41, 31.04],
  [31.39, 30.88],
  [31.4, 30.64],
  [31.45, 30.58],
];

/**
 * The 10 real Administrative Centers (المراكز) of Kafr El Sheikh Governorate
 */
export const KFS_ADMIN_CENTERS_VECTOR: KfsAdminCenterPolygon[] = [
  {
    center_id: 'metobas',
    name_ar: 'مركز مطوبس',
    short_ar: 'مطوبس',
    center_lat: 31.315,
    center_lng: 30.515,
    geoPolygon: [
      [31.49, 30.38],
      [31.45, 30.58],
      [31.4, 30.64],
      [31.25, 30.63],
      [31.24, 30.48],
      [31.34, 30.42],
      [31.45, 30.38],
    ],
  },
  {
    center_id: 'fouah',
    name_ar: 'مركز فوه',
    short_ar: 'فوه',
    center_lat: 31.2028,
    center_lng: 30.558,
    geoPolygon: [
      [31.25, 30.63],
      [31.17, 30.62],
      [31.15, 30.52],
      [31.2, 30.48],
      [31.24, 30.48],
    ],
  },
  {
    center_id: 'desouk',
    name_ar: 'مركز دسوق',
    short_ar: 'دسوق',
    center_lat: 31.145,
    center_lng: 30.675,
    geoPolygon: [
      [31.25, 30.63],
      [31.22, 30.74],
      [31.16, 30.76],
      [31.08, 30.76],
      [31.05, 30.66],
      [31.12, 30.56],
      [31.17, 30.62],
    ],
  },
  {
    center_id: 'qellin',
    name_ar: 'مركز قلين',
    short_ar: 'قلين',
    center_lat: 31.072,
    center_lng: 30.835,
    geoPolygon: [
      [31.16, 30.76],
      [31.15, 30.89],
      [31.02, 30.9],
      [31.01, 30.77],
      [31.08, 30.76],
    ],
  },
  {
    center_id: 'sidi_salem',
    name_ar: 'مركز سيدي سالم',
    short_ar: 'سيدي سالم',
    center_lat: 31.288,
    center_lng: 30.78,
    geoPolygon: [
      [31.4, 30.64],
      [31.39, 30.88],
      [31.22, 30.88],
      [31.16, 30.76],
      [31.22, 30.74],
      [31.25, 30.63],
    ],
  },
  {
    center_id: 'riyadh',
    name_ar: 'مركز الرياض',
    short_ar: 'الرياض',
    center_lat: 31.275,
    center_lng: 30.955,
    geoPolygon: [
      [31.39, 30.88],
      [31.41, 31.04],
      [31.2, 31.04],
      [31.18, 30.88],
      [31.22, 30.88],
    ],
  },
  {
    center_id: 'kfs_city',
    name_ar: 'مركز كفر الشيخ',
    short_ar: 'كفر الشيخ',
    center_lat: 31.115,
    center_lng: 30.975,
    geoPolygon: [
      [31.2, 31.04],
      [31.23, 31.11],
      [31.06, 31.12],
      [31.02, 30.9],
      [31.15, 30.89],
      [31.18, 30.88],
    ],
  },
  {
    center_id: 'biela',
    name_ar: 'مركز بيلا',
    short_ar: 'بيلا',
    center_lat: 31.16,
    center_lng: 31.18,
    geoPolygon: [
      [31.23, 31.11],
      [31.23, 31.26],
      [31.08, 31.25],
      [31.06, 31.12],
    ],
  },
  {
    center_id: 'hamoul',
    name_ar: 'مركز الحامول',
    short_ar: 'الحامول',
    center_lat: 31.335,
    center_lng: 31.145,
    geoPolygon: [
      [31.48, 31.03],
      [31.47, 31.24],
      [31.23, 31.26],
      [31.23, 31.11],
      [31.2, 31.04],
      [31.41, 31.04],
    ],
  },
  {
    center_id: 'baltim',
    name_ar: 'مركز بلطيم والبرلس',
    short_ar: 'بلطيم والبرلس',
    center_lat: 31.555,
    center_lng: 31.075,
    geoPolygon: [
      [31.61, 31.02],
      [31.6, 31.21],
      [31.47, 31.24],
      [31.48, 31.03],
      [31.55, 30.93],
      [31.56, 30.68],
      [31.59, 30.68],
      [31.6, 30.93],
    ],
  },
];

/**
 * Built-in Offline-Ready Geographic Database:
 * Maps every Center (center_id) -> Villages/Neighborhoods/Landmarks (zone_id, name_ar, lat, lng)
 */
export const KFS_VECTOR_ZONES: KfsZoneNode[] = KFS_PLACES_DATASET.map((p) => {
  const mappedCenterId = p.centerId === 'sidi_ghazi' ? 'kfs_city' : p.centerId;
  const centerObj =
    KFS_ADMIN_CENTERS_VECTOR.find((c) => c.center_id === mappedCenterId) ||
    KFS_ADMIN_CENTERS_VECTOR[6];
  return {
    zone_id: p.id,
    name_ar: p.name,
    center_id: mappedCenterId,
    center_name_ar: centerObj.short_ar,
    lat: p.lat,
    lng: p.lng,
    category: p.category,
    subtitle: p.subtitle,
  };
});

export function zoneNodeToPlaceSuggestion(node: KfsZoneNode): KfsPlaceSuggestion {
  return {
    id: node.zone_id,
    name: node.name_ar,
    subtitle: node.subtitle,
    centerId: node.center_id,
    centerName: node.center_name_ar,
    category: node.category,
    lat: node.lat,
    lng: node.lng,
    keywords: [node.name_ar, node.center_name_ar],
    source: 'local',
  };
}

export function getZonesByCenterId(centerId: string): KfsZoneNode[] {
  const normalizedId = centerId === 'sidi_ghazi' ? 'kfs_city' : centerId;
  return KFS_VECTOR_ZONES.filter((z) => z.center_id === normalizedId);
}

export function findZoneNodeById(zoneId?: string | null): KfsZoneNode | null {
  if (!zoneId) return null;
  return KFS_VECTOR_ZONES.find((z) => z.zone_id === zoneId) || null;
}

export function resolveCenterIdFromName(centerName?: string | null): string {
  if (!centerName) return 'kfs_city';
  const norm = normalizeArabicText(centerName);
  for (const c of KFS_CENTERS) {
    const cNorm = normalizeArabicText(c.name);
    if (norm.includes(cNorm) || cNorm.includes(norm)) {
      return c.id === 'sidi_ghazi' ? 'kfs_city' : c.id;
    }
  }
  for (const vc of KFS_ADMIN_CENTERS_VECTOR) {
    if (norm.includes(normalizeArabicText(vc.short_ar))) {
      return vc.center_id;
    }
  }
  return 'kfs_city';
}

export function resolveCaptainCoordinates(driver: Driver): {
  lat: number;
  lng: number;
  centerId: string;
  zoneId: string;
  zoneLabel: string;
} {
  const zone = findZoneNodeById(driver.current_zone_id);
  const explicitCenterId = driver.currentCenterId
    ? driver.currentCenterId === 'sidi_ghazi'
      ? 'kfs_city'
      : driver.currentCenterId
    : undefined;

  if (
    typeof driver.currentLat === 'number' &&
    Number.isFinite(driver.currentLat) &&
    typeof driver.currentLng === 'number' &&
    Number.isFinite(driver.currentLng)
  ) {
    const centerId =
      explicitCenterId ||
      zone?.center_id ||
      findNearestKfsCenterId(driver.currentLat, driver.currentLng);
    const normalizedCenterId = centerId === 'sidi_ghazi' ? 'kfs_city' : centerId;
    return {
      lat: driver.currentLat,
      lng: driver.currentLng,
      centerId: normalizedCenterId,
      zoneId: zone?.zone_id || driver.current_zone_id || normalizedCenterId,
      zoneLabel:
        driver.currentZoneName ||
        zone?.name_ar ||
        getCenterById(normalizedCenterId).name,
    };
  }

  if (zone) {
    return {
      lat: zone.lat,
      lng: zone.lng,
      centerId: zone.center_id,
      zoneId: zone.zone_id,
      zoneLabel: zone.name_ar,
    };
  }

  const centerId = resolveCenterIdFromName(driver.centerName);
  const center = getCenterById(centerId);
  return {
    lat: center.lat,
    lng: center.lng,
    centerId,
    zoneId: center.id,
    zoneLabel: center.name,
  };
}

export function resolveRequestPickupCoordinates(req: RideRequest): {
  lat: number;
  lng: number;
  centerId: string;
} {
  const reqCenterId = req.pickupCenterId === 'sidi_ghazi' ? 'kfs_city' : req.pickupCenterId;

  if (
    typeof req.pickupLat === 'number' &&
    Number.isFinite(req.pickupLat) &&
    typeof req.pickupLng === 'number' &&
    Number.isFinite(req.pickupLng)
  ) {
    return { lat: req.pickupLat, lng: req.pickupLng, centerId: reqCenterId };
  }

  const byZoneId = findZoneNodeById(req.pickupZoneId);
  if (byZoneId) {
    return { lat: byZoneId.lat, lng: byZoneId.lng, centerId: byZoneId.center_id };
  }

  // Try matching pickupDistrict against KFS_VECTOR_ZONES
  const normDist = normalizeArabicText(req.pickupDistrict || '');
  if (normDist.length >= 2) {
    const match = KFS_VECTOR_ZONES.find((z) => {
      const n = normalizeArabicText(z.name_ar);
      return n === normDist || normDist.includes(n) || n.includes(normDist);
    });
    if (match) {
      return { lat: match.lat, lng: match.lng, centerId: match.center_id };
    }
  }

  const center = getCenterById(req.pickupCenterId);
  return { lat: center.lat, lng: center.lng, centerId: reqCenterId };
}

export interface CaptainProximityResult {
  eligible: boolean;
  distanceKm: number;
  sameCenter: boolean;
  driverCenterId: string;
  pickupCenterId: string;
  driverZoneLabel: string;
}

/**
 * Strict Proximity Filtering for Captain Dispatch:
 * Eligible ONLY if captain is in the same administrative center (center_id)
 * OR within `maxRadiusKm` (default 10 km, admin-configurable to 5/10/15 km) from pickup.
 */
export function evaluateCaptainProximity(
  driver: Driver,
  request: RideRequest,
  maxRadiusKm = 10
): CaptainProximityResult {
  const radius =
    Number.isFinite(maxRadiusKm) && maxRadiusKm > 0 ? maxRadiusKm : 10;
  const drv = resolveCaptainCoordinates(driver);
  const pickup = resolveRequestPickupCoordinates(request);

  const rawKm = haversineKm(drv.lat, drv.lng, pickup.lat, pickup.lng);
  const distanceKm = Math.round(rawKm * 10) / 10;
  const sameCenter = drv.centerId === pickup.centerId;
  const eligible = sameCenter || distanceKm <= radius;

  return {
    eligible,
    distanceKm,
    sameCenter,
    driverCenterId: drv.centerId,
    pickupCenterId: pickup.centerId,
    driverZoneLabel: drv.zoneLabel,
  };
}
