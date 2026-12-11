import React, { useMemo, useRef, useState } from 'react';
import {
  Clock,
  Crosshair,
  Loader2,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Route,
  ZoomOut,
} from 'lucide-react';
import {
  KFS_ADMIN_CENTERS_VECTOR,
  KFS_LAKE_BURULLUS_GEO,
  KFS_MEDITERRANEAN_GEO,
  KFS_SVG_HEIGHT,
  KFS_SVG_WIDTH,
  KfsAdminCenterPolygon,
  KfsZoneNode,
  geoPolygonToSvgPoints,
  getGeoPolygonBoundingViewBox,
  getZonesByCenterId,
  projectKfsLatLngToSvg,
} from '../data/kfsVectorZones';
import { KfsPlaceSuggestion } from '../data/kfsPlaces';
import { Driver } from '../types';

export interface KafrElSheikhVectorMapProps {
  mode?: 'rider' | 'captain';
  pickup?: KfsPlaceSuggestion | null;
  dropoff?: KfsPlaceSuggestion | null;
  captainLocation?: {
    lat: number;
    lng: number;
    centerId?: string;
    zoneId?: string;
    label?: string;
  } | null;
  captainRadiusKm?: number;
  distanceKm?: number | null;
  estimatedMinutes?: number | null;
  estimatedFare?: number | null;
  onlineDrivers?: Driver[];
  isBidding?: boolean;
  isActiveTrip?: boolean;
  compactMobile?: boolean;
  selectionTarget?: 'pickup' | 'dropoff';
  onChangeSelectionTarget?: (target: 'pickup' | 'dropoff') => void;
  onSelectZoneNode?: (node: KfsZoneNode, target: 'pickup' | 'dropoff' | 'captain') => void;
  onQuickGps?: () => void;
  isLocatingGps?: boolean;
}

interface HighwayRoute {
  id: string;
  label: string;
  primary?: boolean;
  points: [number, number][];
}

const KFS_HIGHWAYS: HighwayRoute[] = [
  {
    id: 'hwy_coastal',
    label: 'الطريق الدولي الساحلي',
    primary: true,
    points: [
      [31.42, 30.48],
      [31.47, 30.58],
      [31.56, 30.72],
      [31.58, 30.95],
      [31.555, 31.095],
      [31.48, 31.23],
    ],
  },
  {
    id: 'hwy_kfs_hamoul_baltim',
    label: 'محور كفر الشيخ – الحامول – بلطيم',
    primary: true,
    points: [
      [31.1107, 30.9388],
      [31.2335, 30.9468],
      [31.3125, 31.1485],
      [31.43, 31.13],
      [31.555, 31.095],
    ],
  },
  {
    id: 'hwy_kfs_desouk_metobas',
    label: 'طريق كفر الشيخ – دسوق – مطوبس',
    primary: true,
    points: [
      [31.1107, 30.9388],
      [31.08, 30.82],
      [31.131, 30.646],
      [31.2028, 30.546],
      [31.292, 30.521],
    ],
  },
  {
    id: 'hwy_kfs_biela_hamoul',
    label: 'طريق كفر الشيخ – بيلا – الحامول',
    points: [
      [31.1107, 30.9388],
      [31.175, 31.221],
      [31.3125, 31.1485],
    ],
  },
  {
    id: 'hwy_kfs_sidi_salem',
    label: 'طريق كفر الشيخ – سيدي سالم',
    points: [
      [31.1107, 30.9388],
      [31.20, 30.85],
      [31.2725, 30.7865],
      [31.41, 30.86],
    ],
  },
  {
    id: 'hwy_kfs_qellin',
    label: 'طريق كفر الشيخ – قلين',
    points: [
      [31.1107, 30.9388],
      [31.0465, 30.855],
    ],
  },
];

// Fine-tuned overview label nudges (in SVG units) so none of the 10 center badges overlap
const CENTER_LABEL_OFFSETS: Record<string, { dx: number; dy: number }> = {
  baltim: { dx: 12, dy: -6 },
  hamoul: { dx: 10, dy: 0 },
  biela: { dx: 14, dy: 10 },
  kfs_city: { dx: 12, dy: 14 },
  riyadh: { dx: 0, dy: -10 },
  sidi_salem: { dx: -4, dy: -4 },
  qellin: { dx: -10, dy: 12 },
  desouk: { dx: 2, dy: 8 },
  fouah: { dx: -24, dy: -2 },
  metobas: { dx: -10, dy: -8 },
};

interface LabelBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function boxesOverlap(a: LabelBox, b: LabelBox, margin = 3): boolean {
  return !(
    a.x2 + margin < b.x1 ||
    a.x1 - margin > b.x2 ||
    a.y2 + margin < b.y1 ||
    a.y1 - margin > b.y2
  );
}

interface PlacedZoneLabel {
  zone: KfsZoneNode;
  pt: { x: number; y: number };
  labelOffset: { dx: number; dy: number };
  width: number;
  height: number;
  showLabel: boolean;
  shortLabel: string;
}

export const KafrElSheikhVectorMap: React.FC<KafrElSheikhVectorMapProps> = ({
  mode = 'rider',
  pickup = null,
  dropoff = null,
  captainLocation = null,
  captainRadiusKm = 10,
  distanceKm = null,
  estimatedMinutes = null,
  estimatedFare = null,
  onlineDrivers = [],
  isBidding = false,
  isActiveTrip = false,
  compactMobile = false,
  selectionTarget = 'pickup',
  onChangeSelectionTarget,
  onSelectZoneNode,
  onQuickGps,
  isLocatingGps = false,
}) => {
  const [focusedCenterId, setFocusedCenterId] = useState<string | null>(
    mode === 'captain' && captainLocation?.centerId ? captainLocation.centerId : null
  );
  const [hoveredCenterId, setHoveredCenterId] = useState<string | null>(null);
  const [hoveredZoneId, setHoveredZoneId] = useState<string | null>(null);

  // Interactive Zoom & Pan state
  const [userZoom, setUserZoom] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Pointer Pan & Pinch Tracking Refs
  const stageRef = useRef<HTMLDivElement | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panAnchorRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  } | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const suppressClickRef = useRef<boolean>(false);

  const focusedCenter = useMemo(
    () =>
      focusedCenterId
        ? KFS_ADMIN_CENTERS_VECTOR.find((c) => c.center_id === focusedCenterId) || null
        : null,
    [focusedCenterId]
  );

  // Base viewBox before userZoom / panOffset
  const baseViewBox = useMemo(() => {
    if (!focusedCenter) {
      return { x: 0, y: 0, w: KFS_SVG_WIDTH, h: KFS_SVG_HEIGHT };
    }
    return getGeoPolygonBoundingViewBox(focusedCenter.geoPolygon, 42);
  }, [focusedCenter]);

  // Combined viewBox applying userZoom & panOffset clamped cleanly inside canvas bounds
  const computedBox = useMemo(() => {
    const w = baseViewBox.w / userZoom;
    const h = baseViewBox.h / userZoom;
    const centerX = baseViewBox.x + baseViewBox.w / 2 + panOffset.x;
    const centerY = baseViewBox.y + baseViewBox.h / 2 + panOffset.y;

    const minX = -40;
    const minY = -30;
    const maxX = KFS_SVG_WIDTH + 40 - w;
    const maxY = KFS_SVG_HEIGHT + 30 - h;

    const x = Math.max(minX, Math.min(maxX, centerX - w / 2));
    const y = Math.max(minY, Math.min(maxY, centerY - h / 2));
    return { x, y, w, h };
  }, [baseViewBox, userZoom, panOffset]);

  const viewBox = `${Math.round(computedBox.x * 10) / 10} ${
    Math.round(computedBox.y * 10) / 10
  } ${Math.round(computedBox.w * 10) / 10} ${Math.round(computedBox.h * 10) / 10}`;

  const totalZoomScale = useMemo(
    () => Math.max(1, KFS_SVG_WIDTH / computedBox.w),
    [computedBox.w]
  );
  const strokeScale = 1 / Math.sqrt(totalZoomScale);

  const visibleZones = useMemo<KfsZoneNode[]>(() => {
    if (!focusedCenterId) return [];
    return getZonesByCenterId(focusedCenterId);
  }, [focusedCenterId]);

  const medPoints = useMemo(() => geoPolygonToSvgPoints(KFS_MEDITERRANEAN_GEO), []);
  const lakePoints = useMemo(() => geoPolygonToSvgPoints(KFS_LAKE_BURULLUS_GEO), []);

  // Nile Rosetta branch west border path
  const nilePath = useMemo(() => {
    const pts: [number, number][] = [
      [31.51, 30.38],
      [31.34, 30.42],
      [31.24, 30.48],
      [31.18, 30.49],
      [31.11, 30.56],
      [31.02, 30.67],
    ];
    return pts
      .map(([lat, lng], idx) => {
        const { x, y } = projectKfsLatLngToSvg(lat, lng);
        return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
      })
      .join(' ');
  }, []);

  // Highway paths projected into SVG
  const highwayPaths = useMemo(() => {
    return KFS_HIGHWAYS.map((hwy) => {
      const d = hwy.points
        .map(([lat, lng], idx) => {
          const { x, y } = projectKfsLatLngToSvg(lat, lng);
          return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
        })
        .join(' ');
      return { ...hwy, d };
    });
  }, []);

  // Sort 3D center tiles North-to-South for realistic isometric stacking, keeping hovered/focused on top
  const sortedCenters = useMemo<KfsAdminCenterPolygon[]>(() => {
    const base = [...KFS_ADMIN_CENTERS_VECTOR].sort(
      (a, b) => b.center_lat - a.center_lat
    );
    return base.sort((a, b) => {
      const aPri =
        a.center_id === hoveredCenterId ? 2 : a.center_id === focusedCenterId ? 1 : 0;
      const bPri =
        b.center_id === hoveredCenterId ? 2 : b.center_id === focusedCenterId ? 1 : 0;
      return aPri - bPri;
    });
  }, [hoveredCenterId, focusedCenterId]);

  const pickupSvg = useMemo(
    () => (pickup ? projectKfsLatLngToSvg(pickup.lat, pickup.lng) : null),
    [pickup]
  );
  const dropoffSvg = useMemo(
    () => (dropoff ? projectKfsLatLngToSvg(dropoff.lat, dropoff.lng) : null),
    [dropoff]
  );

  // 3D Curved glowing arc + elevation ground shadow arc
  const routeArc = useMemo(() => {
    if (!pickupSvg || !dropoffSvg) return null;
    const dx = dropoffSvg.x - pickupSvg.x;
    const dy = dropoffSvg.y - pickupSvg.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return null;

    const midX = (pickupSvg.x + dropoffSvg.x) / 2;
    const midY = (pickupSvg.y + dropoffSvg.y) / 2;
    const nx = -dy / dist;
    const ny = dx / dist;
    // Arc rises upward visually on 3D plane
    const archHeight = Math.min(54, Math.max(18, dist * 0.24));
    const ctrlX = midX + nx * Math.min(26, dist * 0.12);
    const ctrlY = midY + ny * Math.min(26, dist * 0.12) - archHeight;

    const labelX = 0.25 * pickupSvg.x + 0.5 * ctrlX + 0.25 * dropoffSvg.x;
    const labelY = 0.25 * pickupSvg.y + 0.5 * ctrlY + 0.25 * dropoffSvg.y;

    const shadowCtrlX = midX + nx * Math.min(18, dist * 0.08);
    const shadowCtrlY = midY + ny * Math.min(18, dist * 0.08) + 6;

    return {
      d: `M ${pickupSvg.x} ${pickupSvg.y} Q ${ctrlX} ${ctrlY} ${dropoffSvg.x} ${dropoffSvg.y}`,
      shadowD: `M ${pickupSvg.x} ${pickupSvg.y + 3} Q ${shadowCtrlX} ${shadowCtrlY} ${
        dropoffSvg.x
      } ${dropoffSvg.y + 3}`,
      labelX,
      labelY,
    };
  }, [pickupSvg, dropoffSvg]);

  // Captain active marker & dispatch radius circle in SVG pixels
  const captainSvg = useMemo(() => {
    if (!captainLocation) return null;
    const pt = projectKfsLatLngToSvg(captainLocation.lat, captainLocation.lng);
    const edgePt = projectKfsLatLngToSvg(
      captainLocation.lat + captainRadiusKm / 111.32,
      captainLocation.lng
    );
    const radiusPx = Math.max(16, Math.abs(pt.y - edgePt.y));
    return { ...pt, radiusPx };
  }, [captainLocation, captainRadiusKm]);

  // Smart Non-Overlapping Label Solver for zoomed-in center villages
  const placedZoneLabels = useMemo<PlacedZoneLabel[]>(() => {
    if (!focusedCenter || visibleZones.length === 0) return [];

    const placedBoxes: LabelBox[] = [];
    // Reserve boxes around active Pickup / Dropoff / Captain labels so villages don't collide with pins
    if (pickupSvg) {
      placedBoxes.push({
        x1: pickupSvg.x - 45 * strokeScale,
        y1: pickupSvg.y - 34 * strokeScale,
        x2: pickupSvg.x + 45 * strokeScale,
        y2: pickupSvg.y + 10 * strokeScale,
      });
    }
    if (dropoffSvg) {
      placedBoxes.push({
        x1: dropoffSvg.x - 45 * strokeScale,
        y1: dropoffSvg.y - 10 * strokeScale,
        x2: dropoffSvg.x + 45 * strokeScale,
        y2: dropoffSvg.y + 34 * strokeScale,
      });
    }
    if (captainSvg) {
      placedBoxes.push({
        x1: captainSvg.x - 48 * strokeScale,
        y1: captainSvg.y - 32 * strokeScale,
        x2: captainSvg.x + 48 * strokeScale,
        y2: captainSvg.y + 10 * strokeScale,
      });
    }

    // Sort priority: hovered > selected pickup/dropoff/captain > town/city > village > landmark
    const prioritized = [...visibleZones].sort((a, b) => {
      const score = (z: KfsZoneNode) => {
        if (hoveredZoneId === z.zone_id) return 100;
        if (pickup?.id === z.zone_id || dropoff?.id === z.zone_id) return 90;
        if (captainLocation?.zoneId === z.zone_id) return 85;
        if (z.category === 'city') return 50;
        if (z.category === 'village') return 30;
        return 10;
      };
      return score(b) - score(a);
    });

    const boxH = 14 * strokeScale;

    return prioritized.map((zone) => {
      const pt = projectKfsLatLngToSvg(zone.lat, zone.lng);
      const cleanName = zone.name_ar
        .replace(/\s*\(.*?\)\s*/g, '')
        .replace(/^قرية\s+/, '')
        .trim();
      const shortLabel =
        cleanName.length > 14 ? `${cleanName.slice(0, 13)}..` : cleanName;
      const boxW = Math.max(46, Math.min(84, shortLabel.length * 4.9 + 14)) * strokeScale;

      const candidateOffsets = [
        { dx: 0, dy: -16 * strokeScale }, // top
        { dx: 0, dy: 16 * strokeScale }, // bottom
        { dx: boxW * 0.62, dy: 0 }, // right
        { dx: -boxW * 0.62, dy: 0 }, // left
        { dx: boxW * 0.45, dy: -17 * strokeScale },
        { dx: -boxW * 0.45, dy: -17 * strokeScale },
        { dx: boxW * 0.45, dy: 17 * strokeScale },
        { dx: -boxW * 0.45, dy: 17 * strokeScale },
      ];

      const forceShow =
        hoveredZoneId === zone.zone_id ||
        pickup?.id === zone.zone_id ||
        dropoff?.id === zone.zone_id ||
        captainLocation?.zoneId === zone.zone_id;

      let chosenOffset = candidateOffsets[0];
      let showLabel = false;

      for (const off of candidateOffsets) {
        const cand: LabelBox = {
          x1: pt.x + off.dx - boxW / 2,
          y1: pt.y + off.dy - boxH / 2,
          x2: pt.x + off.dx + boxW / 2,
          y2: pt.y + off.dy + boxH / 2,
        };
        if (!placedBoxes.some((b) => boxesOverlap(cand, b, 2.5 * strokeScale))) {
          chosenOffset = off;
          placedBoxes.push(cand);
          showLabel = true;
          break;
        }
      }

      if (!showLabel && forceShow) {
        showLabel = true;
      }

      return {
        zone,
        pt,
        labelOffset: chosenOffset,
        width: boxW,
        height: boxH,
        showLabel,
        shortLabel,
      };
    });
  }, [
    focusedCenter,
    visibleZones,
    pickupSvg,
    dropoffSvg,
    captainSvg,
    strokeScale,
    hoveredZoneId,
    pickup?.id,
    dropoff?.id,
    captainLocation?.zoneId,
  ]);

  const handleResetView = () => {
    setFocusedCenterId(null);
    setUserZoom(1);
    setPanOffset({ x: 0, y: 0 });
  };

  const handleZoomStep = (factor: number) => {
    setUserZoom((prev) => Math.max(1, Math.min(4.2, Math.round(prev * factor * 100) / 100)));
  };

  const handleCenterTap = (centerId: string) => {
    if (suppressClickRef.current) return;
    setFocusedCenterId(centerId);
    setUserZoom(1);
    setPanOffset({ x: 0, y: 0 });
  };

  const handleZoneTap = (node: KfsZoneNode) => {
    if (suppressClickRef.current) return;
    if (mode === 'captain') {
      onSelectZoneNode?.(node, 'captain');
    } else {
      onSelectZoneNode?.(node, selectionTarget);
    }
  };

  // Pointer Pan & Pinch-to-Zoom Handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    suppressClickRef.current = false;

    if (activePointersRef.current.size === 1) {
      panAnchorRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: panOffset.x,
        startPanY: panOffset.y,
        moved: false,
      };
      pinchStartDistRef.current = null;
    } else if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      pinchStartDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartZoomRef.current = userZoom;
      panAnchorRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Pinch-to-Zoom with 2 fingers
    if (activePointersRef.current.size === 2 && pinchStartDistRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (dist > 10 && pinchStartDistRef.current > 10) {
        const nextZoom = Math.max(
          1,
          Math.min(4.2, pinchStartZoomRef.current * (dist / pinchStartDistRef.current))
        );
        setUserZoom(Math.round(nextZoom * 100) / 100);
        suppressClickRef.current = true;
      }
      return;
    }

    // Single-pointer drag to pan
    const anchor = panAnchorRef.current;
    if (!anchor || anchor.pointerId !== e.pointerId) return;

    const dxPx = e.clientX - anchor.startClientX;
    const dyPx = e.clientY - anchor.startClientY;
    if (Math.hypot(dxPx, dyPx) > 6) {
      anchor.moved = true;
      suppressClickRef.current = true;
    }
    if (!anchor.moved || !stageRef.current) return;

    const rect = stageRef.current.getBoundingClientRect();
    const scaleX = computedBox.w / Math.max(1, rect.width);
    const scaleY = computedBox.h / Math.max(1, rect.height);
    setPanOffset({
      x: anchor.startPanX - dxPx * scaleX,
      y: anchor.startPanY - dyPx * scaleY,
    });
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartDistRef.current = null;
    }
    if (panAnchorRef.current?.pointerId === e.pointerId) {
      panAnchorRef.current = null;
    }
    if (suppressClickRef.current) {
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    }
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaY) < 4) return;
    e.preventDefault();
    handleZoomStep(e.deltaY < 0 ? 1.16 : 0.86);
  };

  return (
    <div
      className={`relative w-full overflow-hidden bg-[#060A13] select-none flex flex-col lg:rounded-[28px] lg:border lg:border-slate-800/90 lg:shadow-2xl ${
        compactMobile ? 'h-[370px]' : 'h-full min-h-[600px]'
      }`}
    >
      {/* Top Interactive Map Control Header */}
      <div className="relative z-20 px-3 py-2 bg-[#0B0F19]/95 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {focusedCenter ? (
            <button
              type="button"
              onClick={handleResetView}
              className="min-h-[36px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
            >
              <ZoomOut className="w-3.5 h-3.5 text-[#A6E22E]" />
              <span>كل المحافظة</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-white whitespace-nowrap">
              <Navigation className="w-3.5 h-3.5 text-[#A6E22E]" />
              <span>خريطة كفر الشيخ ثلاثية الأبعاد</span>
            </span>
          )}

          {focusedCenter && (
            <span className="text-xs font-black text-[#A6E22E] truncate">
              {focusedCenter.name_ar} · {visibleZones.length} منطقة
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {mode === 'rider' && !isBidding && !isActiveTrip && onChangeSelectionTarget && (
            <div className="flex items-center p-0.5 bg-slate-800 rounded-xl border border-slate-700">
              <button
                type="button"
                onClick={() => onChangeSelectionTarget('pickup')}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-black transition-colors cursor-pointer whitespace-nowrap ${
                  selectionTarget === 'pickup'
                    ? 'bg-[#A6E22E] text-[#0B0F19]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                من (انطلاق)
              </button>
              <button
                type="button"
                onClick={() => onChangeSelectionTarget('dropoff')}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-black transition-colors cursor-pointer whitespace-nowrap ${
                  selectionTarget === 'dropoff'
                    ? 'bg-white text-[#0B0F19]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                إلى (وجهة)
              </button>
            </div>
          )}

          {onQuickGps && !isBidding && !isActiveTrip && (
            <button
              type="button"
              onClick={onQuickGps}
              disabled={isLocatingGps}
              title="تحديد موقعي الحالي GPS"
              className="min-h-[34px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[#A6E22E] text-[11px] font-black flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {isLocatingGps ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Crosshair className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">GPS</span>
            </button>
          )}
        </div>
      </div>

      {/* 3D Isometric / Flyover Perspective Viewport */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onWheel={handleWheelZoom}
        className="kfs-3d-stage relative flex-1 min-h-0 overflow-hidden bg-[radial-gradient(ellipse_at_top,#132238_0%,#080E1A_62%,#050912_100%)] touch-none cursor-grab active:cursor-grabbing"
      >
        {/* Subtle Horizon Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-sky-500/10 to-transparent z-10"
        />

        {/* Tilted 3D Map Plane */}
        <div className="kfs-3d-plane w-full h-full">
          <svg
            viewBox={viewBox}
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full block transition-all duration-300 ease-out"
            role="img"
            aria-label="خريطة محافظة كفر الشيخ ثلاثية الأبعاد"
          >
            <defs>
              {/* Deep Oceanic & Lake Gradients */}
              <linearGradient id="kfsOceanGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#071E3D" />
                <stop offset="55%" stopColor="#0B2E59" />
                <stop offset="100%" stopColor="#0E3A6E" />
              </linearGradient>

              <linearGradient id="kfsBurullusGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#09274D" />
                <stop offset="50%" stopColor="#0E3A6E" />
                <stop offset="100%" stopColor="#124A87" />
              </linearGradient>

              {/* Dark-Mode Cartographic Terrain Gradients */}
              <linearGradient id="kfsTerrainGrad" x1="0" y1="0" x2="0.4" y2="1">
                <stop offset="0%" stopColor="#1E293B" />
                <stop offset="55%" stopColor="#162032" />
                <stop offset="100%" stopColor="#111927" />
              </linearGradient>

              <linearGradient id="kfsTerrainHoverGrad" x1="0" y1="0" x2="0.4" y2="1">
                <stop offset="0%" stopColor="#263B24" />
                <stop offset="60%" stopColor="#1A2B1F" />
                <stop offset="100%" stopColor="#111C19" />
              </linearGradient>

              <linearGradient id="kfsTerrainActiveGrad" x1="0" y1="0" x2="0.3" y2="1">
                <stop offset="0%" stopColor="#2A441A" />
                <stop offset="55%" stopColor="#1B2E1B" />
                <stop offset="100%" stopColor="#121E18" />
              </linearGradient>

              {/* Subtle Topographic Contour Pattern */}
              <pattern
                id="kfsTopoPattern"
                width="44"
                height="44"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M0 22 Q 11 14, 22 22 T 44 22 M0 8 Q 14 2, 26 9 T 44 8 M0 36 Q 12 29, 24 36 T 44 36"
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth="0.45"
                  opacity="0.09"
                />
              </pattern>

              {/* Subtle Cartographic Grid */}
              <pattern
                id="kfsGridPattern"
                width="36"
                height="36"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 36 0 L 0 0 0 36"
                  fill="none"
                  stroke="#1E293B"
                  strokeWidth="0.55"
                  opacity="0.35"
                />
              </pattern>

              {/* Soft Multi-Layer Drop Shadow Filter */}
              <filter id="kfsTileShadow" x="-15%" y="-15%" width="135%" height="145%">
                <feDropShadow
                  dx="0"
                  dy="8"
                  stdDeviation="5"
                  floodColor="#020617"
                  floodOpacity="0.82"
                />
              </filter>

              {/* Glowing #A6E22E Neon Rim Ambient Glow */}
              <filter id="kfsNeonGlow" x="-25%" y="-25%" width="150%" height="160%">
                <feDropShadow
                  dx="0"
                  dy="6"
                  stdDeviation="7"
                  floodColor="#A6E22E"
                  floodOpacity="0.42"
                />
                <feDropShadow
                  dx="0"
                  dy="12"
                  stdDeviation="8"
                  floodColor="#020617"
                  floodOpacity="0.85"
                />
              </filter>
            </defs>

            {/* Deep Canvas Backdrop */}
            <rect
              x="-60"
              y="-40"
              width={KFS_SVG_WIDTH + 120}
              height={KFS_SVG_HEIGHT + 80}
              fill="#060B15"
            />
            <rect
              x="0"
              y="0"
              width={KFS_SVG_WIDTH}
              height={KFS_SVG_HEIGHT}
              fill="url(#kfsGridPattern)"
            />

            {/* Northern Mediterranean Sea (البحر المتوسط) with Oceanic Depth & Shimmer */}
            <g>
              <polygon
                points={medPoints}
                fill="url(#kfsOceanGrad)"
                stroke="#38BDF8"
                strokeOpacity="0.32"
                strokeWidth={1.6 * strokeScale}
              />
              {/* Coastal Foam / Wave Shimmer Lines */}
              <g className="kfs-water-shimmer" pointerEvents="none">
                <path
                  d="M 110 24 Q 210 17, 310 25 T 510 23 T 690 28"
                  fill="none"
                  stroke="#7DD3FC"
                  strokeWidth={1.1 * strokeScale}
                  strokeDasharray={`${14 * strokeScale} ${10 * strokeScale}`}
                  opacity="0.38"
                />
                <path
                  d="M 160 40 Q 270 33, 380 41 T 610 38"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth={0.9 * strokeScale}
                  strokeDasharray={`${10 * strokeScale} ${12 * strokeScale}`}
                  opacity="0.28"
                />
              </g>
              {!focusedCenter && (
                <text
                  x="395"
                  y="27"
                  textAnchor="middle"
                  fill="#7DD3FC"
                  fontSize="13"
                  fontWeight="800"
                  opacity="0.9"
                >
                  البحر المتوسط
                </text>
              )}
            </g>

            {/* Rosetta Branch of the Nile (فرع رشيد) along Western Border */}
            <g pointerEvents="none">
              <path
                d={nilePath}
                fill="none"
                stroke="#071E3D"
                strokeWidth={10 * strokeScale}
                strokeLinecap="round"
                opacity="0.85"
              />
              <path
                d={nilePath}
                fill="none"
                stroke="#0E4A80"
                strokeWidth={5.5 * strokeScale}
                strokeLinecap="round"
              />
              <path
                d={nilePath}
                fill="none"
                stroke="#38BDF8"
                strokeWidth={1.5 * strokeScale}
                strokeLinecap="round"
                strokeDasharray={`${10 * strokeScale} ${8 * strokeScale}`}
                className="kfs-highway-flow"
                opacity="0.72"
              />
              {!focusedCenter && (
                <text
                  x={projectKfsLatLngToSvg(31.26, 30.43).x - 6}
                  y={projectKfsLatLngToSvg(31.26, 30.43).y}
                  textAnchor="middle"
                  fill="#7DD3FC"
                  fontSize="9.5"
                  fontWeight="800"
                  opacity="0.85"
                >
                  فرع رشيد
                </text>
              )}
            </g>

            {/* 10 Extruded 3D Administrative Center Tiles */}
            {sortedCenters.map((center) => {
              const isFocused = focusedCenterId === center.center_id;
              const isHovered = hoveredCenterId === center.center_id;
              const hasPickup =
                pickup?.centerId === center.center_id ||
                (pickup?.centerId === 'sidi_ghazi' && center.center_id === 'kfs_city');
              const hasDropoff =
                dropoff?.centerId === center.center_id ||
                (dropoff?.centerId === 'sidi_ghazi' && center.center_id === 'kfs_city');
              const isCaptainCenter = captainLocation?.centerId === center.center_id;

              const isElevated = isFocused || isHovered;
              const hasActivity = hasPickup || hasDropoff || isCaptainCenter;

              const polyPoints = geoPolygonToSvgPoints(center.geoPolygon);
              const labelBase = projectKfsLatLngToSvg(center.center_lat, center.center_lng);
              const nudge = CENTER_LABEL_OFFSETS[center.center_id] ?? { dx: 0, dy: 0 };
              const labelX = labelBase.x + nudge.dx;
              const labelY = labelBase.y + nudge.dy;
              const zoneCount = getZonesByCenterId(center.center_id).length;

              const wallThickness = (isElevated ? 10 : 7.5) * strokeScale;
              const liftOffset = isElevated ? -6 * strokeScale : 0;

              const terrainFill = isFocused
                ? 'url(#kfsTerrainActiveGrad)'
                : isHovered
                ? 'url(#kfsTerrainHoverGrad)'
                : hasActivity
                ? 'url(#kfsTerrainHoverGrad)'
                : 'url(#kfsTerrainGrad)';

              const wallDeep = isElevated ? '#2A440A' : '#050912';
              const wallMid = isElevated ? '#3F6610' : '#0A1220';
              const wallRim = isElevated ? '#65A30D' : '#121E33';

              const topStroke = isElevated
                ? '#A6E22E'
                : hasActivity
                ? '#84CC16'
                : '#3B4D6B';

              return (
                <g
                  key={center.center_id}
                  onClick={() => handleCenterTap(center.center_id)}
                  onMouseEnter={() => setHoveredCenterId(center.center_id)}
                  onMouseLeave={() => setHoveredCenterId(null)}
                  filter={isElevated ? 'url(#kfsNeonGlow)' : 'url(#kfsTileShadow)'}
                  className="kfs-3d-tile cursor-pointer"
                  transform={`translate(0, ${liftOffset})`}
                >
                  {/* Multi-stepped 3D Extruded Architectural Side Walls / Bevels */}
                  <polygon
                    points={polyPoints}
                    transform={`translate(0, ${wallThickness})`}
                    fill={wallDeep}
                    stroke={wallDeep}
                    strokeWidth={1.2 * strokeScale}
                    strokeLinejoin="round"
                  />
                  <polygon
                    points={polyPoints}
                    transform={`translate(0, ${wallThickness * 0.66})`}
                    fill={wallMid}
                    stroke={wallMid}
                    strokeWidth={1 * strokeScale}
                    strokeLinejoin="round"
                  />
                  <polygon
                    points={polyPoints}
                    transform={`translate(0, ${wallThickness * 0.33})`}
                    fill={wallRim}
                    stroke={wallRim}
                    strokeWidth={0.9 * strokeScale}
                    strokeLinejoin="round"
                  />

                  {/* Top Cartographic Terrain Surface */}
                  <polygon
                    points={polyPoints}
                    fill={terrainFill}
                    stroke={topStroke}
                    strokeWidth={(isElevated ? 2.4 : 1.25) * strokeScale}
                    strokeLinejoin="round"
                  />

                  {/* Subtle Topographic Contour Overlay */}
                  <polygon
                    points={polyPoints}
                    fill="url(#kfsTopoPattern)"
                    pointerEvents="none"
                  />

                  {/* Crisp Top Inner Specular Rim Highlight */}
                  <polygon
                    points={polyPoints}
                    fill="none"
                    stroke={isElevated ? '#D9F99D' : '#94A3B8'}
                    strokeOpacity={isElevated ? 0.5 : 0.14}
                    strokeWidth={0.8 * strokeScale}
                    strokeLinejoin="round"
                    pointerEvents="none"
                  />

                  {/* Center Non-Overlapping Label Plate (Overview) */}
                  {!focusedCenter && (
                    <g transform={`translate(${labelX}, ${labelY})`}>
                      <circle
                        r={3.8}
                        fill={isElevated || hasActivity ? '#A6E22E' : '#CBD5E1'}
                        stroke="#0B0F19"
                        strokeWidth={1.5}
                      />
                      <rect
                        x={-45}
                        y={-27}
                        width={90}
                        height={20}
                        rx={7}
                        fill={isHovered ? '#A6E22E' : 'rgba(8, 13, 24, 0.92)'}
                        stroke={
                          isHovered || hasActivity
                            ? '#A6E22E'
                            : 'rgba(148, 163, 184, 0.32)'
                        }
                        strokeWidth={isHovered ? 1.2 : 0.85}
                      />
                      <text
                        x={0}
                        y={-13.5}
                        textAnchor="middle"
                        fill={isHovered ? '#0B0F19' : '#F8FAFC'}
                        fontSize="10.2"
                        fontWeight="800"
                      >
                        {center.short_ar}
                      </text>
                      <text
                        x={0}
                        y={13}
                        textAnchor="middle"
                        fill="#94A3B8"
                        fontSize="8.2"
                        fontWeight="700"
                      >
                        {zoneCount} منطقة
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Lake Burullus (بحيرة البرلس) recessed into the northern terrain */}
            <g pointerEvents="none">
              <polygon
                points={lakePoints}
                transform={`translate(0, ${2.5 * strokeScale})`}
                fill="#041226"
              />
              <polygon
                points={lakePoints}
                fill="url(#kfsBurullusGrad)"
                stroke="#7DD3FC"
                strokeOpacity="0.45"
                strokeWidth={1.4 * strokeScale}
                strokeLinejoin="round"
              />
              <path
                d={`M ${projectKfsLatLngToSvg(31.49, 30.65).x} ${
                  projectKfsLatLngToSvg(31.49, 30.65).y
                } Q ${projectKfsLatLngToSvg(31.51, 30.82).x} ${
                  projectKfsLatLngToSvg(31.51, 30.82).y
                }, ${projectKfsLatLngToSvg(31.46, 30.98).x} ${
                  projectKfsLatLngToSvg(31.46, 30.98).y
                }`}
                fill="none"
                stroke="#7DD3FC"
                strokeWidth={1 * strokeScale}
                strokeDasharray={`${8 * strokeScale} ${7 * strokeScale}`}
                className="kfs-water-shimmer"
                opacity="0.45"
              />
              <text
                x={projectKfsLatLngToSvg(31.47, 30.82).x}
                y={projectKfsLatLngToSvg(31.47, 30.82).y}
                textAnchor="middle"
                fill="#BAE6FD"
                fontSize={10.5 * strokeScale}
                fontWeight="800"
                opacity="0.92"
              >
                بحيرة البرلس
              </text>
            </g>

            {/* Glowing Highway & Regional Road Network */}
            <g pointerEvents="none">
              {highwayPaths.map((hwy, idx) => (
                <g key={hwy.id}>
                  {/* Asphalt Casing */}
                  <path
                    d={hwy.d}
                    fill="none"
                    stroke="#020617"
                    strokeWidth={(hwy.primary ? 4.4 : 3.2) * strokeScale}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.82"
                  />
                  {/* Highway Core */}
                  <path
                    d={hwy.d}
                    fill="none"
                    stroke={hwy.primary ? '#F59E0B' : '#475569'}
                    strokeOpacity={hwy.primary ? 0.52 : 0.58}
                    strokeWidth={(hwy.primary ? 1.8 : 1.2) * strokeScale}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Subtle Animated Traffic Pulse Dots along Primary Highways */}
                  {hwy.primary && (
                    <path
                      d={hwy.d}
                      fill="none"
                      stroke="#FEF08A"
                      strokeOpacity="0.78"
                      strokeWidth={1.3 * strokeScale}
                      strokeDasharray={`${3 * strokeScale} ${24 * strokeScale}`}
                      strokeLinecap="round"
                      className="kfs-highway-flow"
                    />
                  )}
                  {hwy.primary && !focusedCenter && idx === 0 && (
                    <text
                      x={projectKfsLatLngToSvg(31.59, 30.84).x}
                      y={projectKfsLatLngToSvg(31.59, 30.84).y - 5}
                      textAnchor="middle"
                      fill="#FCD34D"
                      fontSize="7.5"
                      fontWeight="800"
                      opacity="0.82"
                    >
                      الدولي الساحلي
                    </text>
                  )}
                </g>
              ))}
            </g>

            {/* Captain Dispatch Radius Ring (Captain Mode) */}
            {captainSvg && (
              <g pointerEvents="none">
                <circle
                  cx={captainSvg.x}
                  cy={captainSvg.y}
                  r={captainSvg.radiusPx}
                  fill="rgba(166, 226, 46, 0.1)"
                  stroke="#A6E22E"
                  strokeWidth={1.7 * strokeScale}
                  strokeDasharray={`${6 * strokeScale} ${4 * strokeScale}`}
                />
              </g>
            )}

            {/* Zoomed-In Center Villages & Landmarks with Smart Non-Overlapping Labels */}
            {focusedCenter &&
              placedZoneLabels.map(
                ({
                  zone,
                  pt,
                  labelOffset,
                  width,
                  height,
                  showLabel,
                  shortLabel,
                }) => {
                  const isPickup = pickup?.id === zone.zone_id;
                  const isDropoff = dropoff?.id === zone.zone_id;
                  const isCaptainHere = captainLocation?.zoneId === zone.zone_id;
                  const isHover = hoveredZoneId === zone.zone_id;

                  return (
                    <g
                      key={zone.zone_id}
                      transform={`translate(${pt.x}, ${pt.y})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleZoneTap(zone);
                      }}
                      onMouseEnter={() => setHoveredZoneId(zone.zone_id)}
                      onMouseLeave={() => setHoveredZoneId(null)}
                      className="cursor-pointer"
                    >
                      {/* Accessible Hitbox Circle */}
                      <circle r={11 * strokeScale} fill="transparent" />

                      {/* Village Node Dot */}
                      <circle
                        r={
                          (isPickup || isDropoff || isCaptainHere || isHover
                            ? 5.8
                            : 3.8) * strokeScale
                        }
                        fill={
                          isPickup || isCaptainHere
                            ? '#A6E22E'
                            : isDropoff
                            ? '#FFFFFF'
                            : isHover
                            ? '#A6E22E'
                            : '#E2E8F0'
                        }
                        stroke="#0B0F19"
                        strokeWidth={1.6 * strokeScale}
                      />

                      {/* Non-Overlapping Label Badge */}
                      {showLabel && (
                        <g
                          transform={`translate(${labelOffset.dx}, ${labelOffset.dy})`}
                        >
                          <rect
                            x={-width / 2}
                            y={-height / 2}
                            width={width}
                            height={height}
                            rx={4.5 * strokeScale}
                            fill={
                              isPickup || isCaptainHere
                                ? '#A6E22E'
                                : isDropoff
                                ? '#FFFFFF'
                                : isHover
                                ? '#0B0F19'
                                : 'rgba(8, 13, 24, 0.92)'
                            }
                            stroke={
                              isHover || isPickup || isCaptainHere
                                ? '#A6E22E'
                                : 'rgba(148,163,184,0.42)'
                            }
                            strokeWidth={0.85 * strokeScale}
                          />
                          <text
                            x={0}
                            y={2.7 * strokeScale}
                            textAnchor="middle"
                            fill={
                              isPickup || isCaptainHere || isDropoff
                                ? '#0B0F19'
                                : '#F8FAFC'
                            }
                            fontSize={7.6 * strokeScale}
                            fontWeight="800"
                          >
                            {shortLabel}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                }
              )}

            {/* Nearby Online Captains (Rider Mode) */}
            {mode === 'rider' &&
              onlineDrivers.slice(0, 8).map((drv, idx) => {
                const cLat =
                  typeof drv.currentLat === 'number'
                    ? drv.currentLat
                    : 31.11 + ((idx % 3) - 1) * 0.025;
                const cLng =
                  typeof drv.currentLng === 'number'
                    ? drv.currentLng
                    : 30.94 + ((idx % 2) - 0.5) * 0.03;
                const pt = projectKfsLatLngToSvg(cLat, cLng);
                const icon =
                  drv.vehicleType === 'car'
                    ? '🚗'
                    : drv.vehicleType === 'toktok'
                    ? '🛺'
                    : '🏍️';
                return (
                  <g
                    key={drv.id}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    pointerEvents="none"
                  >
                    <ellipse
                      cx={0}
                      cy={4 * strokeScale}
                      rx={6.5 * strokeScale}
                      ry={3 * strokeScale}
                      fill="rgba(2, 6, 23, 0.7)"
                    />
                    <circle
                      r={7.5 * strokeScale}
                      fill="#0B0F19"
                      stroke={isBidding ? '#A6E22E' : '#64748B'}
                      strokeWidth={1.5 * strokeScale}
                    />
                    <text
                      x={0}
                      y={3.1 * strokeScale}
                      textAnchor="middle"
                      fontSize={8.2 * strokeScale}
                    >
                      {icon}
                    </text>
                  </g>
                );
              })}

            {/* 3D Curved Glowing Route Arc + Elevation Shadow */}
            {mode === 'rider' && routeArc && (
              <g pointerEvents="none">
                {/* Ground Shadow Arc */}
                <path
                  d={routeArc.shadowD}
                  fill="none"
                  stroke="#020617"
                  strokeWidth={6.5 * strokeScale}
                  strokeLinecap="round"
                  opacity="0.65"
                />
                {/* Elevated Neon Outer Glow */}
                <path
                  d={routeArc.d}
                  fill="none"
                  stroke="#A6E22E"
                  strokeWidth={6.5 * strokeScale}
                  strokeLinecap="round"
                  opacity="0.24"
                />
                {/* Elevated Dark Spine */}
                <path
                  d={routeArc.d}
                  fill="none"
                  stroke="#0B0F19"
                  strokeWidth={4.4 * strokeScale}
                  strokeLinecap="round"
                />
                {/* Animated Lime Dash Flow */}
                <path
                  d={routeArc.d}
                  fill="none"
                  stroke="#A6E22E"
                  strokeWidth={2.5 * strokeScale}
                  strokeDasharray={`${8 * strokeScale} ${6 * strokeScale}`}
                  strokeLinecap="round"
                  className="twsila-route-dash"
                />

                {/* Floating 3D Arc Badge: Distance · ETA · Fare */}
                {distanceKm !== null && (
                  <g transform={`translate(${routeArc.labelX}, ${routeArc.labelY})`}>
                    <rect
                      x={-68 * strokeScale}
                      y={-13 * strokeScale}
                      width={136 * strokeScale}
                      height={22 * strokeScale}
                      rx={8 * strokeScale}
                      fill="#0B0F19"
                      stroke="#A6E22E"
                      strokeWidth={1.4 * strokeScale}
                    />
                    <text
                      x={0}
                      y={1.8 * strokeScale}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={8.2 * strokeScale}
                      fontWeight="800"
                    >
                      {estimatedFare && estimatedMinutes
                        ? `${distanceKm} كم · ${estimatedMinutes} د · ${estimatedFare} ج.م`
                        : estimatedFare
                        ? `${distanceKm} كم · ${estimatedFare} ج.م`
                        : `${distanceKm} كم`}
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* 3D Floating Pickup Pin ("من" — Glowing #A6E22E + Pulsing Radar Rings) */}
            {mode === 'rider' && pickupSvg && pickup && (
              <g
                transform={`translate(${pickupSvg.x}, ${pickupSvg.y})`}
                pointerEvents="none"
              >
                {/* Ground Contact Shadow */}
                <ellipse
                  cx={0}
                  cy={2 * strokeScale}
                  rx={8 * strokeScale}
                  ry={3.8 * strokeScale}
                  fill="rgba(2, 6, 23, 0.78)"
                />
                {/* Dual Radar Pulse Rings */}
                <circle
                  r={8.5 * strokeScale}
                  fill="rgba(166, 226, 46, 0.25)"
                  stroke="#A6E22E"
                  strokeWidth={1.2 * strokeScale}
                  className="kfs-radar-ring"
                />
                <circle
                  r={8.5 * strokeScale}
                  fill="none"
                  stroke="#A6E22E"
                  strokeWidth={1 * strokeScale}
                  className="kfs-radar-ring-delayed"
                />
                {/* Floating 3D Teardrop Pin */}
                <g transform={`translate(0, ${-5 * strokeScale})`}>
                  <path
                    d={`M 0 ${4 * strokeScale} C ${-6 * strokeScale} ${
                      -2 * strokeScale
                    }, ${-9 * strokeScale} ${-8 * strokeScale}, ${
                      -9 * strokeScale
                    } ${-13 * strokeScale} A ${9 * strokeScale} ${
                      9 * strokeScale
                    } 0 1 1 ${9 * strokeScale} ${-13 * strokeScale} C ${
                      9 * strokeScale
                    } ${-8 * strokeScale}, ${6 * strokeScale} ${
                      -2 * strokeScale
                    }, 0 ${4 * strokeScale} Z`}
                    fill="#A6E22E"
                    stroke="#0B0F19"
                    strokeWidth={1.6 * strokeScale}
                  />
                  <circle
                    cx={0}
                    cy={-13 * strokeScale}
                    r={3.3 * strokeScale}
                    fill="#0B0F19"
                  />
                </g>
                {/* Floating Callout */}
                <g transform={`translate(0, ${-33 * strokeScale})`}>
                  <rect
                    x={-48 * strokeScale}
                    y={-10 * strokeScale}
                    width={96 * strokeScale}
                    height={16 * strokeScale}
                    rx={6 * strokeScale}
                    fill="#0B0F19"
                    stroke="#A6E22E"
                    strokeWidth={1.2 * strokeScale}
                  />
                  <text
                    x={0}
                    y={1 * strokeScale}
                    textAnchor="middle"
                    fill="#A6E22E"
                    fontSize={8 * strokeScale}
                    fontWeight="800"
                  >
                    من: {pickup.name.slice(0, 12)}
                  </text>
                </g>
              </g>
            )}

            {/* 3D Floating Drop-off Pin ("إلى" — Crisp White / Crimson Target Pin) */}
            {mode === 'rider' && dropoffSvg && dropoff && (
              <g
                transform={`translate(${dropoffSvg.x}, ${dropoffSvg.y})`}
                pointerEvents="none"
              >
                {/* Ground Shadow */}
                <ellipse
                  cx={0}
                  cy={2 * strokeScale}
                  rx={7.5 * strokeScale}
                  ry={3.5 * strokeScale}
                  fill="rgba(2, 6, 23, 0.8)"
                />
                {/* Elevated Stem + Target Head */}
                <line
                  x1={0}
                  y1={0}
                  x2={0}
                  y2={-16 * strokeScale}
                  stroke="#FFFFFF"
                  strokeWidth={2.2 * strokeScale}
                  strokeLinecap="round"
                />
                <circle
                  cx={0}
                  cy={-18 * strokeScale}
                  r={7.5 * strokeScale}
                  fill="#FFFFFF"
                  stroke="#0B0F19"
                  strokeWidth={1.8 * strokeScale}
                />
                <circle
                  cx={0}
                  cy={-18 * strokeScale}
                  r={4.2 * strokeScale}
                  fill="#EF4444"
                />
                <circle
                  cx={0}
                  cy={-18 * strokeScale}
                  r={1.6 * strokeScale}
                  fill="#FFFFFF"
                />
                {/* Dropoff Callout */}
                <g transform={`translate(0, ${17 * strokeScale})`}>
                  <rect
                    x={-48 * strokeScale}
                    y={-6 * strokeScale}
                    width={96 * strokeScale}
                    height={16 * strokeScale}
                    rx={6 * strokeScale}
                    fill="#FFFFFF"
                    stroke="#0B0F19"
                    strokeWidth={1.2 * strokeScale}
                  />
                  <text
                    x={0}
                    y={5 * strokeScale}
                    textAnchor="middle"
                    fill="#0B0F19"
                    fontSize={8 * strokeScale}
                    fontWeight="800"
                  >
                    إلى: {dropoff.name.slice(0, 12)}
                  </text>
                </g>
              </g>
            )}

            {/* Captain Active Location 3D Pin (Captain Mode) */}
            {mode === 'captain' && captainSvg && (
              <g
                transform={`translate(${captainSvg.x}, ${captainSvg.y})`}
                pointerEvents="none"
              >
                <ellipse
                  cx={0}
                  cy={2 * strokeScale}
                  rx={8 * strokeScale}
                  ry={3.8 * strokeScale}
                  fill="rgba(2, 6, 23, 0.78)"
                />
                <circle
                  r={8.5 * strokeScale}
                  fill="rgba(166, 226, 46, 0.24)"
                  stroke="#A6E22E"
                  strokeWidth={1.2 * strokeScale}
                  className="kfs-radar-ring"
                />
                <circle
                  r={6.8 * strokeScale}
                  fill="#A6E22E"
                  stroke="#0B0F19"
                  strokeWidth={2 * strokeScale}
                />
                <g transform={`translate(0, ${-17 * strokeScale})`}>
                  <rect
                    x={-50 * strokeScale}
                    y={-10 * strokeScale}
                    width={100 * strokeScale}
                    height={16 * strokeScale}
                    rx={6 * strokeScale}
                    fill="#0B0F19"
                    stroke="#A6E22E"
                    strokeWidth={1.2 * strokeScale}
                  />
                  <text
                    x={0}
                    y={1 * strokeScale}
                    textAnchor="middle"
                    fill="#A6E22E"
                    fontSize={8 * strokeScale}
                    fontWeight="800"
                  >
                    موقعي ({captainRadiusKm} كم)
                  </text>
                </g>
              </g>
            )}
          </svg>
        </div>

        {/* Floating Zoom (+ / -) & Reset View Controls (Accessible >=40px) */}
        <div className="absolute top-3 left-3 z-20 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => handleZoomStep(1.35)}
            aria-label="تكبير الخريطة"
            title="تكبير الخريطة"
            className="w-10 h-10 rounded-xl bg-[#0B0F19]/92 hover:bg-[#1E293B] border border-slate-700 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 text-[#A6E22E]" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomStep(0.74)}
            aria-label="تصغير الخريطة"
            title="تصغير الخريطة"
            className="w-10 h-10 rounded-xl bg-[#0B0F19]/92 hover:bg-[#1E293B] border border-slate-700 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors"
          >
            <Minus className="w-4 h-4" />
          </button>
          {(focusedCenter || userZoom > 1 || panOffset.x !== 0 || panOffset.y !== 0) && (
            <button
              type="button"
              onClick={handleResetView}
              aria-label="إعادة ضبط العرض"
              title="إعادة ضبط العرض"
              className="w-10 h-10 rounded-xl bg-[#0B0F19]/92 hover:bg-[#A6E22E] hover:text-[#0B0F19] border border-slate-700 text-[#A6E22E] flex items-center justify-center shadow-lg cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Floating Route / Captain Summary HUD inside Map Corner */}
        {mode === 'rider' &&
          pickup &&
          dropoff &&
          distanceKm !== null &&
          estimatedMinutes !== null && (
            <div className="absolute bottom-3 right-3 z-20 pointer-events-none bg-[#0B0F19]/92 text-white px-3 py-1.5 rounded-xl border border-[#A6E22E]/45 shadow-lg flex items-center gap-2.5 text-xs">
              <span className="flex items-center gap-1 font-black font-mono-num text-[#A6E22E]">
                <Route className="w-3.5 h-3.5" />
                {distanceKm} كم
              </span>
              <span className="w-px h-3 bg-white/20" />
              <span className="flex items-center gap-1 font-bold font-mono-num">
                <Clock className="w-3.5 h-3.5 text-slate-300" />
                {estimatedMinutes} د
              </span>
              {estimatedFare && (
                <>
                  <span className="w-px h-3 bg-white/20" />
                  <span className="font-black font-mono-num text-[#A6E22E]">
                    ~{estimatedFare} ج.م
                  </span>
                </>
              )}
            </div>
          )}

        {mode === 'captain' && captainLocation?.label && (
          <div className="absolute bottom-3 right-3 z-20 pointer-events-none bg-[#0B0F19]/92 text-white px-3 py-1.5 rounded-xl border border-[#A6E22E]/45 shadow-lg flex items-center gap-2 text-xs">
            <MapPin className="w-3.5 h-3.5 text-[#A6E22E]" />
            <span className="font-bold">{captainLocation.label}</span>
            <span className="text-[#A6E22E] font-mono-num font-black">
              · {captainRadiusKm} كم
            </span>
          </div>
        )}
      </div>

      {/* Dedicated Quick-Filter Strip Cleanly BELOW the Map Frame (Zero Map Label Overlap) */}
      {!isBidding && !isActiveTrip && (
        <div
          className={`relative z-20 bg-[#0B0F19] border-t border-slate-800 px-3 py-2 ${
            compactMobile ? 'pb-7' : ''
          }`}
        >
          {focusedCenter ? (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {visibleZones.map((zone) => {
                const isSelected =
                  mode === 'captain'
                    ? captainLocation?.zoneId === zone.zone_id
                    : selectionTarget === 'pickup'
                    ? pickup?.id === zone.zone_id
                    : dropoff?.id === zone.zone_id;
                return (
                  <button
                    key={zone.zone_id}
                    type="button"
                    onClick={() => handleZoneTap(zone)}
                    className={`min-h-[36px] px-3 rounded-xl text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                      isSelected
                        ? 'bg-[#A6E22E] text-[#0B0F19] border-[#A6E22E]'
                        : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-700'
                    }`}
                  >
                    {zone.name_ar}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {KFS_ADMIN_CENTERS_VECTOR.map((c) => {
                const isSelectedCenter =
                  hoveredCenterId === c.center_id ||
                  pickup?.centerId === c.center_id ||
                  dropoff?.centerId === c.center_id ||
                  captainLocation?.centerId === c.center_id;
                return (
                  <button
                    key={c.center_id}
                    type="button"
                    onClick={() => handleCenterTap(c.center_id)}
                    className={`min-h-[36px] px-3 rounded-xl text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                      isSelectedCenter
                        ? 'bg-[#A6E22E]/20 text-[#A6E22E] border-[#A6E22E]/60 hover:bg-[#A6E22E] hover:text-[#0B0F19]'
                        : 'bg-slate-900 hover:bg-[#A6E22E] text-white hover:text-[#0B0F19] border-slate-700'
                    }`}
                  >
                    {c.short_ar}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
