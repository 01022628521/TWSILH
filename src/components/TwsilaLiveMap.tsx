import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Check,
  Clock,
  Crosshair,
  Edit3,
  Globe,
  Loader2,
  Map as MapIcon,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Route,
  User,
  X,
} from 'lucide-react';
import { KFS_CENTERS } from '../data/kfsLocations';
import {
  KFS_DEFAULT_CENTER,
  KfsPlaceSuggestion,
  buildImmediateLocalPlace,
  reverseGeocodeKfs,
} from '../data/kfsPlaces';
import { Driver, RideRequest, VehicleType } from '../types';
import { buildMapVehicleMarkerHtml } from './VehicleIcon';

export type MapLayerStyle = 'street' | 'satellite';

export interface TwsilaLiveMapProps {
  mode?: 'rider' | 'captain' | 'admin';
  pickup?: KfsPlaceSuggestion | null;
  dropoff?: KfsPlaceSuggestion | null;
  routeGeometry?: [number, number][] | null;
  routeSource?: 'osrm' | 'haversine' | null;
  liveGpsCoords?: { lat: number; lng: number } | null;
  captainLocation?: {
    lat: number;
    lng: number;
    centerId?: string;
    zoneId?: string;
    label?: string;
  } | null;
  trackedCaptainInfo?: {
    name: string;
    vehicleType: VehicleType;
    plateNumber?: string;
    updatedAt?: string;
  } | null;
  onManualRefresh?: () => void;
  captainRadiusKm?: number;
  nearbyOrders?: RideRequest[];
  activeTripPickup?: { lat: number; lng: number; label: string } | null;
  activeTripDropoff?: { lat: number; lng: number; label: string } | null;
  distanceKm?: number | null;
  estimatedMinutes?: number | null;
  estimatedFare?: number | null;
  onlineDrivers?: Driver[];
  isBidding?: boolean;
  isActiveTrip?: boolean;
  compactMobile?: boolean;
  selectionTarget?: 'pickup' | 'dropoff';
  onChangeSelectionTarget?: (target: 'pickup' | 'dropoff') => void;
  onPinMoveSelect?: (
    place: KfsPlaceSuggestion,
    target: 'pickup' | 'dropoff' | 'captain'
  ) => void;
  onQuickGps?: () => void;
  isLocatingGps?: boolean;
  gpsFocusNonce?: number;
  focusTarget?: { lat: number; lng: number; nonce: number; zoom?: number } | null;
  allowPinDrag?: boolean;
  inDriveFullScreen?: boolean;
  onSaveCustomPickupLabel?: (
    customLabel: string,
    centerCoords?: { lat: number; lng: number }
  ) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

function hasMapSize(map: L.Map): boolean {
  const container = map.getContainer();
  if (!container || container.clientWidth <= 0 || container.clientHeight <= 0) {
    return false;
  }
  const size = map.getSize();
  return Number.isFinite(size.x) && Number.isFinite(size.y) && size.x > 0 && size.y > 0;
}

function safeFlyTo(
  map: L.Map,
  lat: number,
  lng: number,
  zoom: number,
  duration = 0.7,
  programmaticRef?: React.MutableRefObject<boolean>
): boolean {
  if (!isValidLatLng(lat, lng)) return false;
  map.invalidateSize({ animate: false });
  if (!hasMapSize(map)) {
    if (programmaticRef) programmaticRef.current = true;
    map.setView([lat, lng], zoom, { animate: false });
    if (programmaticRef) programmaticRef.current = false;
    return false;
  }
  if (programmaticRef) programmaticRef.current = true;
  map.flyTo([lat, lng], zoom, { duration });
  return true;
}

function safeFitBounds(
  map: L.Map,
  points: [number, number][],
  options: L.FitBoundsOptions = { padding: [48, 48], maxZoom: 15, animate: true },
  programmaticRef?: React.MutableRefObject<boolean>
): boolean {
  const validPoints = points.filter(([lat, lng]) => isValidLatLng(lat, lng));
  if (validPoints.length === 0) return false;
  if (validPoints.length === 1) {
    return safeFlyTo(
      map,
      validPoints[0][0],
      validPoints[0][1],
      options.maxZoom ?? 15,
      0.6,
      programmaticRef
    );
  }
  map.invalidateSize({ animate: false });
  if (!hasMapSize(map)) {
    if (programmaticRef) programmaticRef.current = false;
    return false;
  }
  const bounds = L.latLngBounds(validPoints);
  if (!bounds.isValid()) {
    if (programmaticRef) programmaticRef.current = false;
    return false;
  }
  if (programmaticRef) programmaticRef.current = true;
  map.fitBounds(bounds, options);
  return true;
}

function computeBearingDeg(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const lat1 = toRad(fromLat);
  const lat2 = toRad(toLat);
  const dLng = toRad(toLng - fromLng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

/**
 * Offline / tile-blocked interactive dark Kafr El Sheikh grid canvas fallback.
 * Ensures users never see broken tiles or third-party watermarks.
 */
function createKafrElSheikhFallbackGridLayer(
  map: L.Map,
  isLightTheme = false
): L.GridLayer {
  const FallbackGrid = L.GridLayer.extend({
    createTile(coords: L.Coords) {
      const tile = document.createElement('canvas');
      const size = this.getTileSize();
      tile.width = size.x;
      tile.height = size.y;
      const ctx = tile.getContext('2d');
      if (!ctx) return tile;

      // Light cartographic surface for Captain light UI, deep charcoal for Rider dark fallback
      ctx.fillStyle = isLightTheme ? '#F8FAFC' : '#0F172A';
      ctx.fillRect(0, 0, size.x, size.y);

      // Subtle sub-grid lines
      ctx.strokeStyle = isLightTheme
        ? 'rgba(15, 23, 42, 0.06)'
        : 'rgba(166, 226, 46, 0.09)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= size.x; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, size.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(size.x, i);
        ctx.stroke();
      }

      // Tile border
      ctx.strokeStyle = isLightTheme
        ? 'rgba(148, 163, 184, 0.28)'
        : 'rgba(148, 163, 184, 0.14)';
      ctx.strokeRect(0, 0, size.x, size.y);

      // Project Kafr El Sheikh road network arteries & center nodes into this tile's pixel space
      const originX = coords.x * size.x;
      const originY = coords.y * size.y;
      const toTilePx = (lat: number, lng: number) => {
        const pt = map.project([lat, lng], coords.z);
        return { x: pt.x - originX, y: pt.y - originY };
      };

      const capital = KFS_CENTERS[0];
      if (capital) {
        const capPx = toTilePx(capital.lat, capital.lng);
        ctx.strokeStyle = isLightTheme
          ? 'rgba(101, 163, 13, 0.35)'
          : 'rgba(166, 226, 46, 0.22)';
        ctx.lineWidth = 2;
        KFS_CENTERS.slice(1).forEach((center) => {
          const cPx = toTilePx(center.lat, center.lng);
          ctx.beginPath();
          ctx.moveTo(capPx.x, capPx.y);
          ctx.lineTo(cPx.x, cPx.y);
          ctx.stroke();
        });
      }

      // Draw center markers & labels inside tile bounds
      ctx.font = 'bold 11px Cairo, sans-serif';
      ctx.textAlign = 'center';
      KFS_CENTERS.forEach((center) => {
        const px = toTilePx(center.lat, center.lng);
        if (px.x >= -80 && px.x <= size.x + 80 && px.y >= -30 && px.y <= size.y + 30) {
          ctx.fillStyle = isLightTheme ? '#B5F329' : '#A6E22E';
          ctx.beginPath();
          ctx.arc(px.x, px.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          if (isLightTheme) {
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }

          ctx.fillStyle = isLightTheme ? '#0F172A' : 'rgba(248, 250, 252, 0.85)';
          ctx.fillText(center.name, px.x, px.y - 9);
        }
      });

      return tile;
    },
  });

  return new (FallbackGrid as unknown as new () => L.GridLayer)();
}

export const TwsilaLiveMap: React.FC<TwsilaLiveMapProps> = ({
  mode = 'rider',
  pickup = null,
  dropoff = null,
  routeGeometry = null,
  routeSource = null,
  liveGpsCoords = null,
  captainLocation = null,
  trackedCaptainInfo = null,
  onManualRefresh,
  captainRadiusKm = 10,
  nearbyOrders = [],
  activeTripPickup = null,
  activeTripDropoff = null,
  distanceKm = null,
  estimatedMinutes = null,
  estimatedFare = null,
  onlineDrivers = [],
  isBidding = false,
  isActiveTrip = false,
  compactMobile = false,
  selectionTarget = 'pickup',
  onChangeSelectionTarget,
  onPinMoveSelect,
  onQuickGps,
  isLocatingGps = false,
  gpsFocusNonce = 0,
  focusTarget = null,
  allowPinDrag = true,
  inDriveFullScreen = false,
  onSaveCustomPickupLabel,
}) => {
  const [layerStyle, setLayerStyle] = useState<MapLayerStyle>('street');
  const [isResolvingPin, setIsResolvingPin] = useState(false);
  const [usingOfflineGrid, setUsingOfflineGrid] = useState(false);
  const [pinDragActive, setPinDragActive] = useState<boolean>(
    allowPinDrag && mode !== 'admin' && !isBidding && !isActiveTrip
  );
  const [editingPinLabel, setEditingPinLabel] = useState(false);
  const [draftPinLabel, setDraftPinLabel] = useState('');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const activeStreetLayerRef = useRef<L.Layer | null>(null);
  const satelliteLayerRef = useRef<L.TileLayer | null>(null);

  const overlaysGroupRef = useRef<L.LayerGroup | null>(null);
  const vehicleGroupRef = useRef<L.LayerGroup | null>(null);
  const routeGroupRef = useRef<L.LayerGroup | null>(null);
  const gpsGroupRef = useRef<L.LayerGroup | null>(null);

  // Persistent driver markers + heading cache for smooth Uber-like movement & rotation
  const driverMarkersRef = useRef<Record<string, L.Marker>>({});
  const driverHeadingRef = useRef<
    Record<string, { lat: number; lng: number; heading: number }>
  >({});

  const programmaticMoveRef = useRef<boolean>(false);
  const userDragRef = useRef<boolean>(false);
  const pinMoveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCenteredKeyRef = useRef<string>('');
  const lastPinResolvedCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastGpsFlyKeyRef = useRef<string>('');

  const propsRef = useRef({
    mode,
    selectionTarget,
    onPinMoveSelect,
    pinDragActive,
    isBidding,
    isActiveTrip,
  });
  propsRef.current = {
    mode,
    selectionTarget,
    onPinMoveSelect,
    pinDragActive,
    isBidding,
    isActiveTrip,
  };

  useEffect(() => {
    setPinDragActive(allowPinDrag && mode !== 'admin' && !isBidding && !isActiveTrip);
  }, [mode, isBidding, isActiveTrip, allowPinDrag]);

  useEffect(() => {
    if (mode !== 'admin') return;
    const t = setTimeout(() => {
      mapInstanceRef.current?.invalidateSize({ animate: false });
    }, 180);
    return () => clearTimeout(t);
  }, [mode]);

  useEffect(() => {
    if (!pinDragActive || selectionTarget !== 'pickup') {
      setEditingPinLabel(false);
    }
  }, [pinDragActive, selectionTarget]);

  // 1. Initialize Leaflet Map Once (100% Free OSM Primary + Smart Fallback Chain, ZERO Carto)
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const initialCenter: [number, number] =
      mode === 'captain' &&
      captainLocation &&
      isValidLatLng(captainLocation.lat, captainLocation.lng)
        ? [captainLocation.lat, captainLocation.lng]
        : pickup && isValidLatLng(pickup.lat, pickup.lng)
        ? [pickup.lat, pickup.lng]
        : KFS_DEFAULT_CENTER;

    const map = L.map(container, {
      center: initialCenter,
      zoom: 14,
      zoomControl: false,
      attributionControl: true,
    });
    map.attributionControl.setPrefix(false);

    // Street Layer Chain: OpenStreetMap -> OSM.de -> Esri World Street Map -> Offline KFS Grid Canvas
    const osmPrimary = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors',
      }
    );

    const osmDeFallback = L.tileLayer(
      'https://a.tile.openstreetmap.de/{z}/{x}/{y}.png',
      {
        maxZoom: 18,
        attribution: '© OpenStreetMap contributors',
      }
    );

    const esriStreetFallback = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: '© Esri, OpenStreetMap',
      }
    );

    const offlineKfsGrid = createKafrElSheikhFallbackGridLayer(map, mode === 'captain');

    const satelliteEsri = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: '© Esri World Imagery',
      }
    );

    const streetChain: L.Layer[] = [
      osmPrimary,
      osmDeFallback,
      esriStreetFallback,
      offlineKfsGrid,
    ];
    let chainIdx = 0;

    const attachFallbackHandler = (layer: L.TileLayer, idx: number) => {
      let errCount = 0;
      layer.on('tileerror', () => {
        errCount += 1;
        if (errCount >= 3 && chainIdx === idx && idx + 1 < streetChain.length) {
          const nextIdx = idx + 1;
          chainIdx = nextIdx;
          const nextLayer = streetChain[nextIdx];
          if (map.hasLayer(layer)) {
            map.removeLayer(layer);
          }
          activeStreetLayerRef.current = nextLayer;
          if (!map.hasLayer(satelliteEsri)) {
            nextLayer.addTo(map);
          }
          if (nextIdx === streetChain.length - 1) {
            setUsingOfflineGrid(true);
          }
        }
      });
    };

    attachFallbackHandler(osmPrimary, 0);
    attachFallbackHandler(osmDeFallback, 1);
    attachFallbackHandler(esriStreetFallback, 2);

    // Satellite fallback to offline grid if blocked completely
    let satErrCount = 0;
    satelliteEsri.on('tileerror', () => {
      satErrCount += 1;
      if (satErrCount >= 4 && map.hasLayer(satelliteEsri)) {
        map.removeLayer(satelliteEsri);
        offlineKfsGrid.addTo(map);
        setUsingOfflineGrid(true);
      }
    });

    activeStreetLayerRef.current = osmPrimary;
    osmPrimary.addTo(map);

    const routeGroup = L.layerGroup().addTo(map);
    const overlaysGroup = L.layerGroup().addTo(map);
    const vehicleGroup = L.layerGroup().addTo(map);
    const gpsGroup = L.layerGroup().addTo(map);

    satelliteLayerRef.current = satelliteEsri;
    routeGroupRef.current = routeGroup;
    overlaysGroupRef.current = overlaysGroup;
    vehicleGroupRef.current = vehicleGroup;
    gpsGroupRef.current = gpsGroup;
    mapInstanceRef.current = map;

    const resolveCenterPin = (lat: number, lng: number) => {
      const current = propsRef.current;
      if (!current.pinDragActive || !current.onPinMoveSelect) return;
      if (!isValidLatLng(lat, lng)) return;

      lastPinResolvedCoordsRef.current = { lat, lng };
      if (pinMoveTimerRef.current) {
        clearTimeout(pinMoveTimerRef.current);
      }
      setIsResolvingPin(true);
      pinMoveTimerRef.current = setTimeout(async () => {
        try {
          const resolved = await reverseGeocodeKfs(lat, lng, 'pin');
          lastPinResolvedCoordsRef.current = { lat: resolved.lat, lng: resolved.lng };
          const target =
            current.mode === 'captain' ? 'captain' : current.selectionTarget;
          current.onPinMoveSelect?.(resolved, target);
        } finally {
          setIsResolvingPin(false);
        }
      }, 320);
    };

    map.on('dragstart', () => {
      if (!programmaticMoveRef.current) {
        userDragRef.current = true;
      }
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const current = propsRef.current;
      if (!current.pinDragActive || current.isBidding || current.isActiveTrip) return;
      if (!isValidLatLng(e.latlng.lat, e.latlng.lng) || !hasMapSize(map)) return;
      userDragRef.current = true;
      map.panTo(e.latlng, { animate: true });
    });

    map.on('moveend', () => {
      if (programmaticMoveRef.current) {
        programmaticMoveRef.current = false;
        userDragRef.current = false;
        return;
      }
      if (!userDragRef.current) return;
      userDragRef.current = false;

      const center = map.getCenter();
      if (!isValidLatLng(center.lat, center.lng)) return;
      resolveCenterPin(center.lat, center.lng);
    });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (container.clientWidth > 0 && container.clientHeight > 0) {
          map.invalidateSize({ animate: false });
        }
      });
      resizeObserver.observe(container);
    }

    return () => {
      if (pinMoveTimerRef.current) clearTimeout(pinMoveTimerRef.current);
      resizeObserver?.disconnect();
      driverMarkersRef.current = {};
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // 2. Street / Satellite Layer Switcher
  useEffect(() => {
    const map = mapInstanceRef.current;
    const street = activeStreetLayerRef.current;
    const sat = satelliteLayerRef.current;
    if (!map || !street || !sat) return;

    if (layerStyle === 'satellite') {
      if (map.hasLayer(street)) map.removeLayer(street);
      if (!map.hasLayer(sat)) sat.addTo(map);
    } else {
      if (map.hasLayer(sat)) map.removeLayer(sat);
      if (!map.hasLayer(street)) street.addTo(map);
    }
  }, [layerStyle]);

  // 3. Render Live Pulsing GPS Dot & Fly Smoothly When GPS Updates
  useEffect(() => {
    const map = mapInstanceRef.current;
    const gpsGroup = gpsGroupRef.current;
    if (!map || !gpsGroup) return;
    gpsGroup.clearLayers();

    if (!liveGpsCoords || !isValidLatLng(liveGpsCoords.lat, liveGpsCoords.lng)) return;

    const gpsIcon = L.divIcon({
      className: 'twsila-div-icon',
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      html: `
        <div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center;">
          <span class="twsila-gps-pulse-ring" style="position:absolute;width:24px;height:24px;border-radius:9999px;background:rgba(166,226,46,0.35);border:1.5px solid #A6E22E;"></span>
          <span style="position:relative;width:13px;height:13px;border-radius:9999px;background:#A6E22E;border:2.5px solid #0F172A;box-shadow:0 2px 6px rgba(15,23,42,0.6);"></span>
        </div>
      `,
    });

    L.marker([liveGpsCoords.lat, liveGpsCoords.lng], {
      icon: gpsIcon,
      interactive: false,
      zIndexOffset: 500,
    }).addTo(gpsGroup);

    const gpsKey = `${liveGpsCoords.lat.toFixed(4)}_${liveGpsCoords.lng.toFixed(4)}`;
    if (!lastGpsFlyKeyRef.current && !pickup && !dropoff && !isActiveTrip && gpsFocusNonce === 0) {
      if (safeFlyTo(map, liveGpsCoords.lat, liveGpsCoords.lng, 15, 0.75, programmaticMoveRef)) {
        lastGpsFlyKeyRef.current = gpsKey;
      }
    }
  }, [liveGpsCoords, pickup, dropoff, isActiveTrip, gpsFocusNonce]);

  // 3b. Immediate Zoom-17 Centering on Explicit "تحديد موقعي الحالي" GPS Capture
  const lastHandledGpsFocusNonceRef = useRef<number>(0);
  const gpsZoomLockUntilRef = useRef<number>(0);
  const lastHandledSearchFocusNonceRef = useRef<number>(0);
  const searchFlyLockUntilRef = useRef<number>(0);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || gpsFocusNonce <= 0 || gpsFocusNonce === lastHandledGpsFocusNonceRef.current) {
      return;
    }
    if (!liveGpsCoords || !isValidLatLng(liveGpsCoords.lat, liveGpsCoords.lng)) {
      return;
    }

    lastHandledGpsFocusNonceRef.current = gpsFocusNonce;
    lastPinResolvedCoordsRef.current = null;
    gpsZoomLockUntilRef.current = Date.now() + 2500;
    lastCenteredKeyRef.current = `gps_${liveGpsCoords.lat.toFixed(5)}_${liveGpsCoords.lng.toFixed(5)}`;
    lastGpsFlyKeyRef.current = `${liveGpsCoords.lat.toFixed(4)}_${liveGpsCoords.lng.toFixed(4)}`;

    safeFlyTo(map, liveGpsCoords.lat, liveGpsCoords.lng, 17, 0.65, programmaticMoveRef);
  }, [gpsFocusNonce, liveGpsCoords]);

  // 3c. Immediate Zoom-16 flyTo when the user selects any place/street from search
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (
      !map ||
      !focusTarget ||
      focusTarget.nonce <= 0 ||
      focusTarget.nonce === lastHandledSearchFocusNonceRef.current
    ) {
      return;
    }
    if (!isValidLatLng(focusTarget.lat, focusTarget.lng)) {
      return;
    }

    lastHandledSearchFocusNonceRef.current = focusTarget.nonce;
    gpsZoomLockUntilRef.current = Date.now() + 2000;
    searchFlyLockUntilRef.current = Date.now() + 1800;
    lastPinResolvedCoordsRef.current = null;
    lastCenteredKeyRef.current = `search_${focusTarget.lat.toFixed(5)}_${focusTarget.lng.toFixed(5)}`;

    safeFlyTo(
      map,
      focusTarget.lat,
      focusTarget.lng,
      focusTarget.zoom ?? 16,
      0.65,
      programmaticMoveRef
    );
  }, [focusTarget]);

  // 4. Smoothly Glide & Rotate Online Vehicle Markers along Road Heading
  useEffect(() => {
    const vehicleGroup = vehicleGroupRef.current;
    if (!vehicleGroup) return;

    if (mode !== 'rider') {
      vehicleGroup.clearLayers();
      driverMarkersRef.current = {};
      return;
    }

    const activeSet = new Set<string>();
    onlineDrivers.slice(0, 12).forEach((drv, idx) => {
      const dLat = drv.currentLat;
      const dLng = drv.currentLng;
      if (
        typeof dLat !== 'number' ||
        typeof dLng !== 'number' ||
        !isValidLatLng(dLat, dLng)
      ) {
        return;
      }
      activeSet.add(drv.id);

      const prev = driverHeadingRef.current[drv.id];
      let heading = prev?.heading ?? (idx * 65 + 35) % 360;
      if (
        prev &&
        (Math.abs(prev.lat - dLat) > 0.00005 || Math.abs(prev.lng - dLng) > 0.00005)
      ) {
        heading = computeBearingDeg(prev.lat, prev.lng, dLat, dLng);
      }
      driverHeadingRef.current[drv.id] = { lat: dLat, lng: dLng, heading };

      const markerHtml = buildMapVehicleMarkerHtml(drv.vehicleType, heading, isBidding);
      const icon = L.divIcon({
        className: 'twsila-div-icon twsila-map-vehicle-icon',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        html: markerHtml,
      });

      const existing = driverMarkersRef.current[drv.id];
      if (existing) {
        existing.setLatLng([dLat, dLng]);
        existing.setIcon(icon);
      } else {
        const created = L.marker([dLat, dLng], { icon, zIndexOffset: 450 })
          .bindTooltip(`${escapeHtml(drv.name)} (${escapeHtml(drv.carModel)})`, {
            direction: 'top',
          })
          .addTo(vehicleGroup);
        driverMarkersRef.current[drv.id] = created;
      }
    });

    // Remove drivers no longer online
    Object.keys(driverMarkersRef.current).forEach((id) => {
      if (!activeSet.has(id)) {
        vehicleGroup.removeLayer(driverMarkersRef.current[id]);
        delete driverMarkersRef.current[id];
      }
    });
  }, [mode, onlineDrivers, isBidding]);

  // 5. Render Pins, Radar Waves, Radius Rings & OSRM Real Road Polyline
  useEffect(() => {
    const map = mapInstanceRef.current;
    const overlays = overlaysGroupRef.current;
    const routeLayer = routeGroupRef.current;
    if (!map || !overlays || !routeLayer) return;

    overlays.clearLayers();
    routeLayer.clearLayers();

    if (mode === 'rider') {
      const validPickup = pickup && isValidLatLng(pickup.lat, pickup.lng) ? pickup : null;
      const validDropoff = dropoff && isValidLatLng(dropoff.lat, dropoff.lng) ? dropoff : null;
      const hideRedundantCenterPickup =
        inDriveFullScreen &&
        pinDragActive &&
        selectionTarget === 'pickup' &&
        !validDropoff &&
        !isBidding &&
        !isActiveTrip;

      // Pickup Pin ("من"): Rounded-square #A6E22E Twsila pin + concentric radar pulse + search waves during bidding
      if (validPickup && !hideRedundantCenterPickup) {
        const searchWavesHtml = isBidding
          ? `
            <span class="twsila-radar-wave" style="position:absolute;bottom:-6px;width:54px;height:54px;border-radius:9999px;border:2px solid #A6E22E;background:rgba(166,226,46,0.22);pointer-events:none;"></span>
            <span class="twsila-radar-wave-delayed" style="position:absolute;bottom:-6px;width:54px;height:54px;border-radius:9999px;border:2px solid #A6E22E;background:rgba(166,226,46,0.14);pointer-events:none;"></span>
            <span class="twsila-radar-wave-late" style="position:absolute;bottom:-6px;width:54px;height:54px;border-radius:9999px;border:1.5px solid #A6E22E;pointer-events:none;"></span>
          `
          : `
            <span class="twsila-gps-pulse-ring" style="position:absolute;bottom:2px;width:28px;height:28px;border-radius:9999px;background:rgba(166,226,46,0.4);pointer-events:none;"></span>
          `;

        const canDragMarkers = !isBidding && !isActiveTrip && Boolean(propsRef.current.onPinMoveSelect);

        const pIcon = L.divIcon({
          className: 'twsila-div-icon',
          iconSize: [160, 62],
          iconAnchor: [80, 52],
          html: `
            <div class="twsila-pin-bounce" style="position:relative;display:flex;flex-direction:column;align-items:center;cursor:${
              canDragMarkers ? 'grab' : 'default'
            };">
              <div style="background:#0F172A;color:#A6E22E;border:1.5px solid #A6E22E;border-radius:10px;padding:3px 9px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(15,23,42,0.5);max-width:152px;overflow:hidden;text-overflow:ellipsis;">
                من: ${escapeHtml(validPickup.name)}
              </div>
              <div style="position:relative;margin-top:4px;width:26px;height:26px;display:flex;align-items:center;justify-content:center;">
                ${searchWavesHtml}
                <div style="position:relative;width:20px;height:20px;border-radius:7px;background:#A6E22E;border:2.5px solid #0F172A;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(15,23,42,0.5);">
                  <div style="width:6px;height:6px;border-radius:2px;background:#0F172A;"></div>
                </div>
              </div>
            </div>
          `,
        });
        const pickupMarker = L.marker([validPickup.lat, validPickup.lng], {
          icon: pIcon,
          zIndexOffset: 720,
          draggable: canDragMarkers,
        }).addTo(overlays);

        if (canDragMarkers) {
          pickupMarker.on('dragend', async () => {
            const pos = pickupMarker.getLatLng();
            if (!isValidLatLng(pos.lat, pos.lng)) return;
            lastPinResolvedCoordsRef.current = { lat: pos.lat, lng: pos.lng };
            const immediate = buildImmediateLocalPlace(pos.lat, pos.lng, 'pin');
            propsRef.current.onPinMoveSelect?.(immediate, 'pickup');
            setIsResolvingPin(true);
            try {
              const resolved = await reverseGeocodeKfs(pos.lat, pos.lng, 'pin');
              lastPinResolvedCoordsRef.current = { lat: resolved.lat, lng: resolved.lng };
              propsRef.current.onPinMoveSelect?.(resolved, 'pickup');
            } finally {
              setIsResolvingPin(false);
            }
          });
        }
      }

      // Dropoff Pin ("إلى"): Bold #0F172A geometric pin with #A6E22E core & snap ripple
      if (validDropoff) {
        const canDragDropoff = !isBidding && !isActiveTrip && Boolean(propsRef.current.onPinMoveSelect);
        const dIcon = L.divIcon({
          className: 'twsila-div-icon',
          iconSize: [160, 62],
          iconAnchor: [80, 52],
          html: `
            <div class="twsila-pin-bounce" style="position:relative;display:flex;flex-direction:column;align-items:center;cursor:${
              canDragDropoff ? 'grab' : 'default'
            };">
              <div style="background:#FFFFFF;color:#0F172A;border:2px solid #0F172A;border-radius:10px;padding:3px 9px;font-size:11px;font-weight:900;white-space:nowrap;box-shadow:0 4px 12px rgba(15,23,42,0.45);max-width:152px;overflow:hidden;text-overflow:ellipsis;">
                إلى: ${escapeHtml(validDropoff.name)}
              </div>
              <div style="position:relative;margin-top:4px;width:26px;height:26px;display:flex;align-items:center;justify-content:center;">
                <span class="twsila-gps-pulse-ring" style="position:absolute;width:24px;height:24px;border-radius:9999px;border:1.5px solid #0F172A;background:rgba(15,23,42,0.2);"></span>
                <svg width="24" height="26" viewBox="0 0 24 26" fill="none" style="position:relative;filter:drop-shadow(0 3px 6px rgba(15,23,42,0.5));">
                  <path d="M12 1C6.5 1 2 5.4 2 10.9C2 17.7 12 25 12 25C12 25 22 17.7 22 10.9C22 5.4 17.5 1 12 1Z" fill="#0F172A" stroke="#FFFFFF" stroke-width="1.8"/>
                  <rect x="8.5" y="7.5" width="7" height="7" rx="2" fill="#A6E22E"/>
                </svg>
              </div>
            </div>
          `,
        });
        const dropoffMarker = L.marker([validDropoff.lat, validDropoff.lng], {
          icon: dIcon,
          zIndexOffset: 720,
          draggable: canDragDropoff,
        }).addTo(overlays);

        if (canDragDropoff) {
          dropoffMarker.on('dragend', async () => {
            const pos = dropoffMarker.getLatLng();
            if (!isValidLatLng(pos.lat, pos.lng)) return;
            lastPinResolvedCoordsRef.current = { lat: pos.lat, lng: pos.lng };
            const immediate = buildImmediateLocalPlace(pos.lat, pos.lng, 'pin');
            propsRef.current.onPinMoveSelect?.(immediate, 'dropoff');
            setIsResolvingPin(true);
            try {
              const resolved = await reverseGeocodeKfs(pos.lat, pos.lng, 'pin');
              lastPinResolvedCoordsRef.current = { lat: resolved.lat, lng: resolved.lng };
              propsRef.current.onPinMoveSelect?.(resolved, 'dropoff');
            } finally {
              setIsResolvingPin(false);
            }
          });
        }
      }

      // Draw OSRM Real Road Route (or fallback line)
      const validRoutePts = (routeGeometry || []).filter(
        ([lat, lng]) => isValidLatLng(lat, lng)
      );
      const polyPoints: [number, number][] | null =
        validRoutePts.length >= 2
          ? validRoutePts
          : validPickup && validDropoff
          ? [
              [validPickup.lat, validPickup.lng],
              [validDropoff.lat, validDropoff.lng],
            ]
          : null;

      if (polyPoints && polyPoints.length >= 2) {
        L.polyline(polyPoints, {
          color: '#0F172A',
          weight: 8.5,
          opacity: 0.88,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(routeLayer);

        L.polyline(polyPoints, {
          color: '#A6E22E',
          weight: 4.5,
          opacity: 1,
          lineCap: 'round',
          lineJoin: 'round',
          dashArray: routeSource === 'haversine' ? '8 8' : undefined,
        }).addTo(routeLayer);

        const isFromPinDrag = (pt?: { lat: number; lng: number } | null) => {
          const pin = lastPinResolvedCoordsRef.current;
          if (!pt || !pin) return false;
          return (
            Math.abs(pt.lat - pin.lat) < 0.00035 &&
            Math.abs(pt.lng - pin.lng) < 0.00035
          );
        };
        const pinTriggeredRoute = isFromPinDrag(validPickup) || isFromPinDrag(validDropoff);

        const gpsZoomLocked =
          Date.now() < gpsZoomLockUntilRef.current ||
          Date.now() < searchFlyLockUntilRef.current;
        const fitKey = `route_${validPickup?.lat.toFixed(4)}_${validPickup?.lng.toFixed(4)}_${validDropoff?.lat.toFixed(4)}_${validDropoff?.lng.toFixed(4)}_${polyPoints.length}`;
        if (lastCenteredKeyRef.current !== fitKey) {
          if (!pinTriggeredRoute && !gpsZoomLocked) {
            if (
              safeFitBounds(
                map,
                polyPoints,
                {
                  padding: [48, 48],
                  maxZoom: 15,
                  animate: true,
                },
                programmaticMoveRef
              )
            ) {
              lastCenteredKeyRef.current = fitKey;
            }
          } else {
            lastCenteredKeyRef.current = fitKey;
          }
        }
      } else if (validPickup && !validDropoff) {
        const key = `p_${validPickup.lat.toFixed(4)}_${validPickup.lng.toFixed(4)}`;
        const pin = lastPinResolvedCoordsRef.current;
        const fromPin =
          pin &&
          Math.abs(validPickup.lat - pin.lat) < 0.00035 &&
          Math.abs(validPickup.lng - pin.lng) < 0.00035;
        const gpsZoomLocked =
          Date.now() < gpsZoomLockUntilRef.current ||
          Date.now() < searchFlyLockUntilRef.current;
        if (lastCenteredKeyRef.current !== key) {
          if (!fromPin && !gpsZoomLocked) {
            if (safeFlyTo(map, validPickup.lat, validPickup.lng, 15, 0.7, programmaticMoveRef)) {
              lastCenteredKeyRef.current = key;
            }
          } else {
            lastCenteredKeyRef.current = key;
          }
        }
      } else if (validDropoff && !validPickup) {
        const key = `d_${validDropoff.lat.toFixed(4)}_${validDropoff.lng.toFixed(4)}`;
        const pin = lastPinResolvedCoordsRef.current;
        const fromPin =
          pin &&
          Math.abs(validDropoff.lat - pin.lat) < 0.00035 &&
          Math.abs(validDropoff.lng - pin.lng) < 0.00035;
        if (lastCenteredKeyRef.current !== key) {
          if (!fromPin) {
            if (safeFlyTo(map, validDropoff.lat, validDropoff.lng, 15, 0.7, programmaticMoveRef)) {
              lastCenteredKeyRef.current = key;
            }
          } else {
            lastCenteredKeyRef.current = key;
          }
        }
      }
    } else if (mode === 'admin') {
      const adminPickup =
        activeTripPickup && isValidLatLng(activeTripPickup.lat, activeTripPickup.lng)
          ? activeTripPickup
          : pickup && isValidLatLng(pickup.lat, pickup.lng)
          ? { lat: pickup.lat, lng: pickup.lng, label: pickup.name }
          : null;
      const adminDropoff =
        activeTripDropoff && isValidLatLng(activeTripDropoff.lat, activeTripDropoff.lng)
          ? activeTripDropoff
          : dropoff && isValidLatLng(dropoff.lat, dropoff.lng)
          ? { lat: dropoff.lat, lng: dropoff.lng, label: dropoff.name }
          : null;
      const validCaptainLoc =
        captainLocation && isValidLatLng(captainLocation.lat, captainLocation.lng)
          ? captainLocation
          : null;

      if (adminPickup) {
        const pIcon = L.divIcon({
          className: 'twsila-div-icon',
          iconSize: [164, 58],
          iconAnchor: [82, 48],
          html: `
            <div style="display:flex;flex-direction:column;align-items:center;">
              <div style="background:#0F172A;color:#B5F329;border:1.5px solid #B5F329;border-radius:10px;padding:3px 9px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(15,23,42,0.45);max-width:158px;overflow:hidden;text-overflow:ellipsis;">
                انطلاق: ${escapeHtml(adminPickup.label)}
              </div>
              <div style="position:relative;margin-top:4px;width:22px;height:22px;display:flex;align-items:center;justify-content:center;">
                <span class="twsila-gps-pulse-ring" style="position:absolute;width:26px;height:26px;border-radius:9999px;background:rgba(181,243,41,0.4);"></span>
                <div style="position:relative;width:18px;height:18px;border-radius:6px;background:#B5F329;border:2.5px solid #0F172A;"></div>
              </div>
            </div>
          `,
        });
        L.marker([adminPickup.lat, adminPickup.lng], {
          icon: pIcon,
          zIndexOffset: 700,
        }).addTo(overlays);
      }

      if (adminDropoff) {
        const dIcon = L.divIcon({
          className: 'twsila-div-icon',
          iconSize: [164, 58],
          iconAnchor: [82, 48],
          html: `
            <div style="display:flex;flex-direction:column;align-items:center;">
              <div style="background:#FFFFFF;color:#0F172A;border:2px solid #0F172A;border-radius:10px;padding:3px 9px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(15,23,42,0.28);max-width:158px;overflow:hidden;text-overflow:ellipsis;">
                وصول: ${escapeHtml(adminDropoff.label)}
              </div>
              <div style="width:18px;height:18px;margin-top:4px;border-radius:9999px;background:#0F172A;border:2.5px solid #B5F329;"></div>
            </div>
          `,
        });
        L.marker([adminDropoff.lat, adminDropoff.lng], {
          icon: dIcon,
          zIndexOffset: 680,
        }).addTo(overlays);
      }

      const validRoutePts = (routeGeometry || []).filter(
        ([lat, lng]) => isValidLatLng(lat, lng)
      );
      const polyPts: [number, number][] =
        validRoutePts.length >= 2
          ? validRoutePts
          : adminPickup && adminDropoff
          ? [
              [adminPickup.lat, adminPickup.lng],
              [adminDropoff.lat, adminDropoff.lng],
            ]
          : [];

      if (polyPts.length >= 2) {
        const isFallback = validRoutePts.length < 2 || routeSource === 'haversine';
        L.polyline(polyPts, {
          color: '#0F172A',
          weight: 8,
          opacity: 0.85,
          lineCap: 'round',
        }).addTo(routeLayer);
        L.polyline(polyPts, {
          color: '#B5F329',
          weight: 4.5,
          opacity: 1,
          lineCap: 'round',
          dashArray: isFallback ? '10 8' : undefined,
        }).addTo(routeLayer);
      }

      if (validCaptainLoc) {
        const capIdKey = 'admin_tracked_captain';
        const prev = driverHeadingRef.current[capIdKey];
        let heading = prev?.heading ?? 0;
        if (
          prev &&
          (Math.abs(prev.lat - validCaptainLoc.lat) > 0.00004 ||
            Math.abs(prev.lng - validCaptainLoc.lng) > 0.00004)
        ) {
          heading = computeBearingDeg(
            prev.lat,
            prev.lng,
            validCaptainLoc.lat,
            validCaptainLoc.lng
          );
        }
        driverHeadingRef.current[capIdKey] = {
          lat: validCaptainLoc.lat,
          lng: validCaptainLoc.lng,
          heading,
        };
        const vehicleHtml = buildMapVehicleMarkerHtml(
          trackedCaptainInfo?.vehicleType || 'toktok',
          heading,
          true
        );
        const capLabel = trackedCaptainInfo?.name
          ? `كابتن ${trackedCaptainInfo.name}`
          : validCaptainLoc.label || 'موقع الكابتن';
        const capIcon = L.divIcon({
          className: 'twsila-div-icon',
          iconSize: [164, 68],
          iconAnchor: [82, 46],
          html: `
            <div style="display:flex;flex-direction:column;align-items:center;">
              <div style="background:#B5F329;color:#0F172A;border:2px solid #0F172A;border-radius:10px;padding:2px 9px;font-size:11px;font-weight:900;white-space:nowrap;box-shadow:0 4px 12px rgba(15,23,42,0.35);max-width:158px;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(capLabel)}
              </div>
              <div style="position:relative;margin-top:3px;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
                <span class="twsila-gps-pulse-ring" style="position:absolute;width:38px;height:38px;border-radius:9999px;background:rgba(181,243,41,0.5);"></span>
                <div style="position:relative;">${vehicleHtml}</div>
              </div>
            </div>
          `,
        });
        L.marker([validCaptainLoc.lat, validCaptainLoc.lng], {
          icon: capIcon,
          zIndexOffset: 900,
        }).addTo(overlays);
      }

      const fitPts: [number, number][] = [...polyPts];
      if (adminPickup && polyPts.length === 0) fitPts.push([adminPickup.lat, adminPickup.lng]);
      if (adminDropoff && polyPts.length === 0) fitPts.push([adminDropoff.lat, adminDropoff.lng]);
      if (validCaptainLoc) fitPts.push([validCaptainLoc.lat, validCaptainLoc.lng]);

      const adminFitKey = `admin_${adminPickup ? `${adminPickup.lat.toFixed(4)}_${adminPickup.lng.toFixed(4)}` : 'np'}_${adminDropoff ? `${adminDropoff.lat.toFixed(4)}_${adminDropoff.lng.toFixed(4)}` : 'nd'}_${polyPts.length}`;
      if (fitPts.length > 0 && lastCenteredKeyRef.current !== adminFitKey) {
        if (
          safeFitBounds(
            map,
            fitPts,
            { padding: [54, 54], maxZoom: 15, animate: true },
            programmaticMoveRef
          )
        ) {
          lastCenteredKeyRef.current = adminFitKey;
        }
      }
    } else {
      // CAPTAIN MODE
      const validCaptainLoc =
        captainLocation && isValidLatLng(captainLocation.lat, captainLocation.lng)
          ? captainLocation
          : null;
      const validTripPickup =
        activeTripPickup && isValidLatLng(activeTripPickup.lat, activeTripPickup.lng)
          ? activeTripPickup
          : null;
      const validTripDropoff =
        activeTripDropoff && isValidLatLng(activeTripDropoff.lat, activeTripDropoff.lng)
          ? activeTripDropoff
          : null;

      if (validCaptainLoc) {
        if (!isActiveTrip) {
          L.circle([validCaptainLoc.lat, validCaptainLoc.lng], {
            radius: Math.max(1, captainRadiusKm) * 1000,
            color: '#A6E22E',
            weight: 2,
            opacity: 0.85,
            fillColor: '#A6E22E',
            fillOpacity: 0.1,
            dashArray: '6 6',
          }).addTo(overlays);
        }

        const capIcon = L.divIcon({
          className: 'twsila-div-icon',
          iconSize: [148, 52],
          iconAnchor: [74, 44],
          html: `
            <div style="display:flex;flex-direction:column;align-items:center;">
              <div style="background:#FFFFFF;color:#0F172A;border:2px solid #B5F329;border-radius:10px;padding:2px 9px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 3px 10px rgba(15,23,42,0.18);">
                موقعي (${captainRadiusKm} كم)
              </div>
              <div style="position:relative;margin-top:4px;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
                <span class="twsila-gps-pulse-ring" style="position:absolute;width:24px;height:24px;border-radius:9999px;background:rgba(181,243,41,0.45);"></span>
                <div style="position:relative;width:18px;height:18px;border-radius:6px;background:#B5F329;border:2.5px solid #0F172A;box-shadow:0 2px 8px rgba(15,23,42,0.25);"></div>
              </div>
            </div>
          `,
        });
        L.marker([validCaptainLoc.lat, validCaptainLoc.lng], {
          icon: capIcon,
          zIndexOffset: 750,
        }).addTo(overlays);
      }

      if (!isActiveTrip) {
        nearbyOrders.forEach((ord) => {
          const pLat = ord.pickupLat;
          const pLng = ord.pickupLng;
          if (typeof pLat !== 'number' || typeof pLng !== 'number' || !isValidLatLng(pLat, pLng)) {
            return;
          }
          const ordIcon = L.divIcon({
            className: 'twsila-div-icon',
            iconSize: [90, 32],
            iconAnchor: [45, 16],
            html: `
              <div style="background:#FFFFFF;color:#0F172A;border:2px solid #A6E22E;border-radius:12px;padding:2px 8px;font-size:11px;font-weight:900;text-align:center;box-shadow:0 3px 8px rgba(15,23,42,0.4);white-space:nowrap;">
                ${ord.offeredFare} ج.م
              </div>
            `,
          });
          L.marker([pLat, pLng], { icon: ordIcon })
            .bindTooltip(
              `${escapeHtml(ord.pickupDistrict)} ← ${escapeHtml(ord.dropoffDistrict)}`,
              { direction: 'top' }
            )
            .addTo(overlays);
        });
      }

      if (isActiveTrip && validTripPickup) {
        const pIcon = L.divIcon({
          className: 'twsila-div-icon',
          iconSize: [148, 48],
          iconAnchor: [74, 42],
          html: `
            <div class="twsila-pin-bounce" style="display:flex;flex-direction:column;align-items:center;">
              <div style="background:#FFFFFF;color:#0F172A;border:1.5px solid #0F172A;border-radius:9px;padding:2px 8px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 3px 8px rgba(0,0,0,0.4);">
                الراكب: ${escapeHtml(validTripPickup.label)}
              </div>
              <div style="width:16px;height:16px;margin-top:3px;border-radius:5px;background:#A6E22E;border:2.5px solid #0F172A;"></div>
            </div>
          `,
        });
        L.marker([validTripPickup.lat, validTripPickup.lng], {
          icon: pIcon,
          zIndexOffset: 700,
        }).addTo(overlays);

        if (validTripDropoff) {
          const dIcon = L.divIcon({
            className: 'twsila-div-icon',
            iconSize: [148, 48],
            iconAnchor: [74, 42],
            html: `
              <div class="twsila-pin-bounce" style="display:flex;flex-direction:column;align-items:center;">
                <div style="background:#FFFFFF;color:#0F172A;border:2px solid #0F172A;border-radius:9px;padding:2px 8px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 3px 8px rgba(15,23,42,0.18);">
                  الوجهة: ${escapeHtml(validTripDropoff.label)}
                </div>
                <div style="width:16px;height:16px;margin-top:3px;border-radius:9999px;background:#0F172A;border:2.5px solid #B5F329;"></div>
              </div>
            `,
          });
          L.marker([validTripDropoff.lat, validTripDropoff.lng], {
            icon: dIcon,
            zIndexOffset: 680,
          }).addTo(overlays);
        }

        const validRoutePts = (routeGeometry || []).filter(
          ([lat, lng]) => isValidLatLng(lat, lng)
        );
        const capToPickup =
          validRoutePts.length >= 2
            ? validRoutePts
            : validCaptainLoc
            ? ([
                [validCaptainLoc.lat, validCaptainLoc.lng],
                [validTripPickup.lat, validTripPickup.lng],
              ] as [number, number][])
            : null;

        if (capToPickup && capToPickup.length >= 2) {
          L.polyline(capToPickup, {
            color: '#0F172A',
            weight: 8,
            opacity: 0.85,
            lineCap: 'round',
          }).addTo(routeLayer);
          L.polyline(capToPickup, {
            color: '#A6E22E',
            weight: 4.5,
            opacity: 1,
            lineCap: 'round',
          }).addTo(routeLayer);

          const fitPts = validTripDropoff
            ? [...capToPickup, [validTripDropoff.lat, validTripDropoff.lng] as [number, number]]
            : capToPickup;
          const fitKey = `cap_trip_${validTripPickup.lat.toFixed(4)}_${capToPickup.length}`;
          if (lastCenteredKeyRef.current !== fitKey) {
            if (
              safeFitBounds(
                map,
                fitPts,
                {
                  padding: [48, 48],
                  maxZoom: 15,
                  animate: true,
                },
                programmaticMoveRef
              )
            ) {
              lastCenteredKeyRef.current = fitKey;
            }
          }
        }
      } else if (validCaptainLoc) {
        const pin = lastPinResolvedCoordsRef.current;
        const fromPin =
          pin &&
          Math.abs(validCaptainLoc.lat - pin.lat) < 0.00035 &&
          Math.abs(validCaptainLoc.lng - pin.lng) < 0.00035;
        const gpsZoomLocked = Date.now() < gpsZoomLockUntilRef.current;
        const capKey = `cap_${validCaptainLoc.lat.toFixed(4)}_${validCaptainLoc.lng.toFixed(4)}_${captainRadiusKm}`;
        if (lastCenteredKeyRef.current !== capKey) {
          if (!fromPin && !gpsZoomLocked) {
            const targetZoom = captainRadiusKm <= 5 ? 13 : captainRadiusKm <= 10 ? 12 : 11;
            if (
              safeFlyTo(
                map,
                validCaptainLoc.lat,
                validCaptainLoc.lng,
                targetZoom,
                0.65,
                programmaticMoveRef
              )
            ) {
              lastCenteredKeyRef.current = capKey;
            }
          } else {
            lastCenteredKeyRef.current = capKey;
          }
        }
      }
    }
  }, [
    mode,
    pickup,
    dropoff,
    routeGeometry,
    routeSource,
    isBidding,
    isActiveTrip,
    captainLocation,
    captainRadiusKm,
    nearbyOrders,
    activeTripPickup,
    activeTripDropoff,
    trackedCaptainInfo,
    inDriveFullScreen,
    pinDragActive,
    selectionTarget,
  ]);

  const handleFlyToGps = () => {
    lastPinResolvedCoordsRef.current = null;
    if (onQuickGps) {
      onQuickGps();
      return;
    }
    if (
      liveGpsCoords &&
      isValidLatLng(liveGpsCoords.lat, liveGpsCoords.lng) &&
      mapInstanceRef.current
    ) {
      safeFlyTo(
        mapInstanceRef.current,
        liveGpsCoords.lat,
        liveGpsCoords.lng,
        17,
        0.7,
        programmaticMoveRef
      );
    }
  };

  const handleFitFullRoute = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const pts: [number, number][] =
      routeGeometry && routeGeometry.length >= 2
        ? [...routeGeometry]
        : activeTripPickup && activeTripDropoff
        ? [
            [activeTripPickup.lat, activeTripPickup.lng],
            [activeTripDropoff.lat, activeTripDropoff.lng],
          ]
        : pickup && dropoff
        ? [
            [pickup.lat, pickup.lng],
            [dropoff.lat, dropoff.lng],
          ]
        : [];
    if (
      mode === 'admin' &&
      captainLocation &&
      isValidLatLng(captainLocation.lat, captainLocation.lng)
    ) {
      pts.push([captainLocation.lat, captainLocation.lng]);
    }
    if (pts.length >= 2) {
      safeFitBounds(
        map,
        pts,
        {
          padding: [48, 48],
          maxZoom: 15,
          animate: true,
        },
        programmaticMoveRef
      );
    }
  };

  const handleFocusTrackedCaptain = () => {
    const map = mapInstanceRef.current;
    if (
      !map ||
      !captainLocation ||
      !isValidLatLng(captainLocation.lat, captainLocation.lng)
    ) {
      return;
    }
    safeFlyTo(
      map,
      captainLocation.lat,
      captainLocation.lng,
      16,
      0.7,
      programmaticMoveRef
    );
  };

  const handleZoom = (delta: number) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    programmaticMoveRef.current = true;
    if (delta > 0) map.zoomIn();
    else map.zoomOut();
  };

  const isCaptainLight = mode === 'captain';

  return (
    <div
      className={`relative w-full overflow-hidden select-none flex flex-col ${
        isCaptainLight ? 'bg-white' : 'bg-[#0F172A]'
      } ${
        inDriveFullScreen
          ? 'h-full w-full'
          : `lg:rounded-[28px] lg:border ${
              isCaptainLight
                ? 'rounded-2xl border border-slate-200 shadow-sm lg:border-slate-200 lg:shadow-sm'
                : 'lg:border-slate-800/90 lg:shadow-2xl'
            } ${compactMobile ? 'h-[360px]' : 'h-full min-h-[580px]'}`
      }`}
    >
      {/* Top Interactive Bar (hidden in clean inDrive full-screen rider view) */}
      {!inDriveFullScreen && (
        <div
          className={`relative z-20 px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 ${
            isCaptainLight
              ? 'bg-white border-slate-200'
              : 'bg-[#0F172A]/95 border-slate-800/90'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                isCaptainLight
                  ? 'bg-[#B5F329] text-[#0F172A]'
                  : 'text-[#B5F329]'
              }`}
            >
              <Navigation className="w-3.5 h-3.5 shrink-0" />
            </span>
            <span
              className={`text-xs font-black truncate ${
                isCaptainLight ? 'text-[#0F172A]' : 'text-white'
              }`}
            >
              {mode === 'admin'
                ? 'المتابعة المباشرة للرحلة على الخريطة'
                : mode === 'captain'
                ? isActiveTrip
                  ? 'مسار التوجه لنقطة الراكب'
                  : 'خريطة تغطية الكابتن المباشرة'
                : 'خريطة كفر الشيخ الحية (OSRM)'}
            </span>
            {routeSource === 'osrm' && (
              <span
                className={`hidden sm:inline-block px-2 py-0.5 rounded-md text-[10px] font-black ${
                  isCaptainLight
                    ? 'bg-[#B5F329]/30 text-[#0F172A]'
                    : 'bg-[#B5F329]/20 text-[#B5F329]'
                }`}
              >
                مسار طرق حقيقي
              </span>
            )}
            {usingOfflineGrid && layerStyle === 'street' && (
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                  isCaptainLight
                    ? 'bg-[#F8FAFC] text-slate-600 border-slate-200'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                وضع الشبكة المحلية
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Street vs Satellite Toggle */}
            <div
              className={`flex items-center p-0.5 rounded-xl border ${
                isCaptainLight
                  ? 'bg-[#F8FAFC] border-slate-200'
                  : 'bg-slate-800 border-slate-700'
              }`}
            >
              <button
                type="button"
                onClick={() => setLayerStyle('street')}
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-black flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  layerStyle === 'street'
                    ? 'bg-[#B5F329] text-[#0F172A]'
                    : isCaptainLight
                    ? 'text-slate-600 hover:text-[#0F172A]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>خريطة الشوارع</span>
              </button>
              <button
                type="button"
                onClick={() => setLayerStyle('satellite')}
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-black flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  layerStyle === 'satellite'
                    ? isCaptainLight
                      ? 'bg-white text-[#0F172A] border border-slate-200 shadow-xs'
                      : 'bg-white text-[#0F172A]'
                    : isCaptainLight
                    ? 'text-slate-600 hover:text-[#0F172A]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>قمر صناعي</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Leaflet Interactive Map Canvas */}
      <div className="relative flex-1 min-h-0">
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        {/* Fixed Center Draggable Pin Overlay */}
        {pinDragActive && !isBidding && !isActiveTrip && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            {inDriveFullScreen && mode === 'rider' && selectionTarget === 'pickup' ? (
              <div className="flex flex-col items-center -translate-y-12">
                {/* White Floating Card above Fixed Black Rider Pin (1-tap editable) */}
                <div className="pointer-events-auto mb-2.5 w-[245px] sm:w-[275px] rounded-2xl bg-white border border-slate-200/95 shadow-[0_10px_30px_rgba(15,23,42,0.18)] p-2.5 text-right">
                  {editingPinLabel ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = draftPinLabel.trim();
                        if (trimmed && onSaveCustomPickupLabel) {
                          const center = mapInstanceRef.current?.getCenter();
                          onSaveCustomPickupLabel(
                            trimmed,
                            center && isValidLatLng(center.lat, center.lng)
                              ? { lat: center.lat, lng: center.lng }
                              : undefined
                          );
                        }
                        setEditingPinLabel(false);
                      }}
                      className="space-y-1.5"
                    >
                      <div className="text-[10px] font-black text-[#4D7805]">
                        اكتب علامة مميزة لنقطة الانطلاق
                      </div>
                      <input
                        type="text"
                        autoFocus
                        value={draftPinLabel}
                        onChange={(e) => setDraftPinLabel(e.target.value)}
                        placeholder="مثال: بجوار مسجد حامول العرب"
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingPinLabel(false)}
                          className="h-7 px-2 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold flex items-center gap-0.5 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>إلغاء</span>
                        </button>
                        <button
                          type="submit"
                          className="h-7 px-2.5 rounded-lg bg-[#B5F329] text-[#0F172A] text-[11px] font-black flex items-center gap-0.5 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>حفظ</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftPinLabel(pickup?.name || '');
                        setEditingPinLabel(true);
                      }}
                      className="w-full text-right flex items-center justify-between gap-2 cursor-pointer group"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-extrabold text-slate-500 flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-[#B5F329] border border-[#0F172A] inline-block shrink-0" />
                          <span>نقطة انطلاق الرحلة</span>
                        </div>
                        <div className="text-xs font-black text-[#0F172A] truncate mt-0.5">
                          {isResolvingPin || isLocatingGps ? (
                            <span className="inline-flex items-center gap-1 text-slate-600">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>جاري تحديد العنوان الدقيق...</span>
                            </span>
                          ) : (
                            pickup?.name || 'حرّك الخريطة لتحديد موقعك'
                          )}
                        </div>
                      </div>
                      <span className="w-7 h-7 rounded-xl bg-slate-100 group-hover:bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0 transition-colors">
                        <Edit3 className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  )}
                </div>

                {/* Fixed Center Black Rider Pin */}
                <div className="relative flex items-center justify-center">
                  <span className="twsila-gps-pulse-ring absolute w-11 h-11 rounded-full bg-[#B5F329]/45" />
                  <div className="relative w-10 h-10 rounded-2xl bg-[#0F172A] border-[2.5px] border-[#B5F329] text-white flex items-center justify-center shadow-[0_8px_20px_rgba(15,23,42,0.4)]">
                    <User className="w-5 h-5 text-white stroke-[2.4]" />
                  </div>
                </div>
                <div className="w-1 h-3 bg-[#0F172A] rounded-b-full -mt-0.5 shadow" />
                <div className="w-2.5 h-1 rounded-full bg-[#0F172A]/40 mt-0.5" />
              </div>
            ) : (
              <div className="flex flex-col items-center -translate-y-5">
                <div
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black shadow-md mb-1 whitespace-nowrap flex items-center gap-1.5 ${
                    mode === 'captain'
                      ? 'bg-white text-[#0F172A] border border-slate-200'
                      : mode === 'rider' && selectionTarget === 'dropoff'
                      ? 'bg-white text-[#0F172A] border border-[#0F172A]'
                      : 'bg-[#0F172A] text-[#B5F329] border border-[#B5F329]'
                  }`}
                >
                  {isResolvingPin ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>جاري تحديد العنوان...</span>
                    </>
                  ) : mode === 'captain' ? (
                    <span>حرّك الخريطة لتحديد مكانك بدقة</span>
                  ) : selectionTarget === 'pickup' ? (
                    <span>حرّك الخريطة لتحديد نقطة «من»</span>
                  ) : (
                    <span>حرّك الخريطة لتحديد وجهة «إلى»</span>
                  )}
                </div>
                <div className="relative flex items-center justify-center">
                  <span
                    className={`twsila-gps-pulse-ring absolute w-8 h-8 rounded-full ${
                      mode === 'rider' && selectionTarget === 'dropoff'
                        ? 'bg-slate-900/25'
                        : 'bg-[#B5F329]/40'
                    }`}
                  />
                  <div
                    className={`relative w-8 h-8 rounded-xl flex items-center justify-center shadow-xl border-2 ${
                      mode === 'rider' && selectionTarget === 'dropoff'
                        ? 'bg-[#0F172A] border-white text-[#B5F329]'
                        : 'bg-[#B5F329] border-[#0F172A] text-[#0F172A]'
                    }`}
                  >
                    <MapPin className="w-4 h-4" />
                  </div>
                </div>
                <div className="w-1.5 h-2.5 bg-[#0F172A] rounded-b-full -mt-0.5 shadow" />
              </div>
            )}
          </div>
        )}

        {/* Top-Right Pin Controls (non-full-screen mode OR route fit button) */}
        {!inDriveFullScreen && mode === 'rider' && !isBidding && !isActiveTrip && (
          <div className="absolute top-3 right-3 z-20 flex flex-wrap items-center gap-1.5">
            {onChangeSelectionTarget && (
              <div className="flex items-center p-0.5 bg-[#0F172A]/92 rounded-xl border border-slate-700 shadow-lg">
                <button
                  type="button"
                  onClick={() => {
                    onChangeSelectionTarget('pickup');
                    setPinDragActive(true);
                  }}
                  className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-black cursor-pointer transition-colors ${
                    selectionTarget === 'pickup'
                      ? 'bg-[#B5F329] text-[#0F172A]'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  تحديد من
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeSelectionTarget('dropoff');
                    setPinDragActive(true);
                  }}
                  className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-black cursor-pointer transition-colors ${
                    selectionTarget === 'dropoff'
                      ? 'bg-white text-[#0F172A]'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  تحديد إلى
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setPinDragActive((v) => !v)}
              className={`min-h-[38px] px-2.5 rounded-xl border text-[11px] font-black shadow-lg cursor-pointer transition-colors ${
                pinDragActive
                  ? 'bg-[#B5F329] text-[#0F172A] border-[#B5F329]'
                  : 'bg-[#0F172A]/92 text-white border-slate-700'
              }`}
            >
              {pinDragActive ? 'دبوس الخريطة مفعل' : 'تفعيل الدبوس'}
            </button>
            {pickup && dropoff && (
              <button
                type="button"
                onClick={handleFitFullRoute}
                className="min-h-[38px] px-2.5 rounded-xl bg-[#0F172A]/92 hover:bg-slate-800 border border-slate-700 text-[#B5F329] text-[11px] font-black shadow-lg flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Route className="w-3.5 h-3.5" />
                <span>عرض المسار</span>
              </button>
            )}
          </div>
        )}

        {mode === 'captain' && !isActiveTrip && (
          <div className="absolute top-3 right-3 z-20 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPinDragActive((v) => !v)}
              className={`min-h-[38px] px-2.5 rounded-xl border text-[11px] font-black shadow-sm flex items-center gap-1 cursor-pointer transition-colors ${
                pinDragActive
                  ? 'bg-[#B5F329] text-[#0F172A] border-[#9FE01E]'
                  : 'bg-white text-[#0F172A] border-slate-200 hover:bg-[#F8FAFC]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>{pinDragActive ? 'تثبيت مكاني بالدبوس مفعل' : 'تحديد مكاني على الخريطة'}</span>
            </button>
          </div>
        )}

        {mode === 'admin' && (
          <div className="absolute top-3 right-3 z-20 flex flex-wrap items-center gap-1.5">
            {captainLocation &&
              isValidLatLng(captainLocation.lat, captainLocation.lng) && (
                <button
                  type="button"
                  onClick={handleFocusTrackedCaptain}
                  className="min-h-[36px] px-2.5 rounded-xl bg-[#B5F329] hover:bg-[#a6e61a] border border-[#0F172A] text-[#0F172A] text-[11px] font-black shadow-lg flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>تركيز على الكابتن</span>
                </button>
              )}
            <button
              type="button"
              onClick={handleFitFullRoute}
              className="min-h-[36px] px-2.5 rounded-xl bg-[#0F172A]/92 hover:bg-slate-800 border border-slate-700 text-[#B5F329] text-[11px] font-black shadow-lg flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Route className="w-3.5 h-3.5" />
              <span>عرض المسار</span>
            </button>
            {onManualRefresh && (
              <button
                type="button"
                onClick={onManualRefresh}
                className="min-h-[36px] px-2.5 rounded-xl bg-white/95 hover:bg-white border border-slate-200 text-[#0F172A] text-[11px] font-black shadow-lg flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>تحديث الموقع</span>
              </button>
            )}
          </div>
        )}

        {/* Floating Zoom (+ / -), Satellite Toggle (in full-screen), & Floating "حدد موقعي" Button */}
        {inDriveFullScreen ? (
          <div className="absolute top-[64px] left-3 z-20 flex flex-col items-end gap-2">
            {onQuickGps && !isBidding && !isActiveTrip && (
              <button
                type="button"
                onClick={handleFlyToGps}
                disabled={isLocatingGps}
                title="حدد موقعي بدقة (GPS)"
                aria-label="حدد موقعي بدقة GPS"
                className="relative min-h-[44px] px-3.5 rounded-2xl bg-[#B5F329] hover:bg-[#a6e61a] active:scale-95 disabled:opacity-90 border-2 border-[#0F172A] text-[#0F172A] flex items-center justify-center gap-1.5 shadow-[0_6px_20px_rgba(15,23,42,0.28)] cursor-pointer transition-transform text-xs font-black whitespace-nowrap"
              >
                <span className="relative flex items-center justify-center">
                  {liveGpsCoords && !isLocatingGps && (
                    <span className="twsila-gps-pulse-ring absolute inset-0 rounded-full bg-emerald-600/35" />
                  )}
                  {isLocatingGps ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Crosshair className="w-4 h-4 relative" />
                  )}
                </span>
                <span>{isLocatingGps ? 'جاري التحديد...' : 'حدد موقعي'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLayerStyle((s) => (s === 'street' ? 'satellite' : 'street'))}
              title={layerStyle === 'street' ? 'التبديل إلى القمر الصناعي' : 'التبديل إلى الشوارع'}
              aria-label="تبديل نوع الخريطة"
              className="w-10 h-10 rounded-2xl bg-white/95 hover:bg-white border border-slate-200 text-[#0F172A] flex items-center justify-center shadow-lg cursor-pointer transition-colors"
            >
              {layerStyle === 'street' ? (
                <Globe className="w-4 h-4" />
              ) : (
                <MapIcon className="w-4 h-4" />
              )}
            </button>

            <div className="flex flex-col rounded-2xl overflow-hidden bg-white/95 border border-slate-200 shadow-lg">
              <button
                type="button"
                onClick={() => handleZoom(1)}
                aria-label="تكبير الخريطة"
                title="تكبير الخريطة"
                className="w-10 h-10 hover:bg-slate-100 text-[#0F172A] flex items-center justify-center border-b border-slate-200 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleZoom(-1)}
                aria-label="تصغير الخريطة"
                title="تصغير الخريطة"
                className="w-10 h-10 hover:bg-slate-100 text-[#0F172A] flex items-center justify-center cursor-pointer transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
            </div>

            {pickup && dropoff && (
              <button
                type="button"
                onClick={handleFitFullRoute}
                title="عرض المسار بالكامل"
                className="min-h-[38px] px-2.5 rounded-2xl bg-[#0F172A]/95 text-[#B5F329] text-[11px] font-black shadow-lg flex items-center gap-1 cursor-pointer"
              >
                <Route className="w-3.5 h-3.5" />
                <span>المسار</span>
              </button>
            )}
          </div>
        ) : (
          <div className="absolute top-3 left-3 z-20 flex flex-col items-start gap-1.5">
            {onQuickGps && !isBidding && !isActiveTrip && (
              <button
                type="button"
                onClick={handleFlyToGps}
                disabled={isLocatingGps}
                title="تحديد موقعي الحالي (GPS)"
                aria-label="تحديد موقعي الحالي GPS"
                className="relative min-h-[44px] px-3 rounded-xl bg-[#B5F329] hover:bg-[#a6e61a] active:scale-95 disabled:opacity-90 border border-[#0F172A]/20 text-[#0F172A] flex items-center justify-center gap-1.5 shadow-lg cursor-pointer transition-transform text-[11px] font-black whitespace-nowrap"
              >
                <span className="relative flex items-center justify-center">
                  {liveGpsCoords && !isLocatingGps && (
                    <span className="twsila-gps-pulse-ring absolute inset-0 rounded-full bg-emerald-600/35" />
                  )}
                  {isLocatingGps ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Crosshair className="w-4 h-4 relative" />
                  )}
                </span>
                <span>
                  {isLocatingGps ? 'جاري تحديد موقعك بدقة...' : 'تحديد موقعي الحالي'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleZoom(1)}
              aria-label="تكبير الخريطة"
              title="تكبير الخريطة"
              className={`w-11 h-11 rounded-xl border flex items-center justify-center shadow-sm cursor-pointer transition-colors ${
                isCaptainLight
                  ? 'bg-white hover:bg-[#F8FAFC] border-slate-200 text-[#0F172A]'
                  : 'bg-[#0F172A]/92 hover:bg-[#1E293B] border-slate-700 text-white'
              }`}
            >
              <Plus className={`w-4 h-4 ${isCaptainLight ? 'text-[#0F172A]' : 'text-[#B5F329]'}`} />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(-1)}
              aria-label="تصغير الخريطة"
              title="تصغير الخريطة"
              className={`w-11 h-11 rounded-xl border flex items-center justify-center shadow-sm cursor-pointer transition-colors ${
                isCaptainLight
                  ? 'bg-white hover:bg-[#F8FAFC] border-slate-200 text-[#0F172A]'
                  : 'bg-[#0F172A]/92 hover:bg-[#1E293B] border-slate-700 text-white'
              }`}
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Bottom Floating Route Summary HUD */}
        {!inDriveFullScreen &&
          mode === 'rider' &&
          pickup &&
          dropoff &&
          distanceKm !== null &&
          estimatedMinutes !== null && (
            <div
              className={`absolute ${
                compactMobile ? 'bottom-8' : 'bottom-3'
              } right-3 z-20 pointer-events-none bg-[#0F172A]/92 text-white px-3 py-1.5 rounded-xl border border-[#B5F329]/50 shadow-xl flex items-center gap-2.5 text-xs`}
            >
              <span className="flex items-center gap-1 font-black font-mono-num text-[#B5F329]">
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
                  <span className="font-black font-mono-num text-[#B5F329]">
                    ~{estimatedFare} ج.م
                  </span>
                </>
              )}
            </div>
          )}

        {mode === 'captain' && isActiveTrip && activeTripPickup && (
          <div
            className={`absolute ${
              compactMobile ? 'bottom-4' : 'bottom-3'
            } right-3 z-20 pointer-events-none bg-white/95 text-[#0F172A] px-3 py-1.5 rounded-xl border border-slate-200 shadow-md flex items-center gap-2 text-xs`}
          >
            <span className="w-5 h-5 rounded-md bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0">
              <Route className="w-3.5 h-3.5" />
            </span>
            <span className="font-bold truncate max-w-[150px]">
              إلى {activeTripPickup.label}
            </span>
            {distanceKm !== null && (
              <span className="px-1.5 py-0.5 rounded-md bg-[#B5F329]/35 text-[#0F172A] font-mono-num font-black shrink-0">
                {distanceKm} كم
              </span>
            )}
            {estimatedMinutes !== null && (
              <span className="text-slate-600 font-mono-num font-bold shrink-0">
                ({estimatedMinutes} د)
              </span>
            )}
          </div>
        )}

        {mode === 'captain' && !isActiveTrip && captainLocation?.label && (
          <div
            className={`absolute ${
              compactMobile ? 'bottom-4' : 'bottom-3'
            } right-3 z-20 pointer-events-none bg-white/95 text-[#0F172A] px-3 py-1.5 rounded-xl border border-slate-200 shadow-md flex items-center gap-2 text-xs`}
          >
            <span className="w-5 h-5 rounded-md bg-[#B5F329] text-[#0F172A] flex items-center justify-center shrink-0">
              <MapPin className="w-3.5 h-3.5" />
            </span>
            <span className="font-bold truncate max-w-[190px]">{captainLocation.label}</span>
            <span className="px-1.5 py-0.5 rounded-md bg-[#B5F329]/35 text-[#0F172A] font-mono-num font-black shrink-0">
              {captainRadiusKm} كم
            </span>
          </div>
        )}

        {mode === 'admin' && (
          <div
            className={`absolute ${
              compactMobile ? 'bottom-4' : 'bottom-3'
            } right-3 left-3 sm:left-auto z-20 pointer-events-none bg-[#0F172A]/92 text-white px-3 py-2 rounded-xl border border-[#B5F329]/45 shadow-xl flex flex-wrap items-center gap-2 text-[11px]`}
          >
            <span className="inline-flex items-center gap-1 font-bold">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#B5F329] inline-block" />
              <span>نقطة الانطلاق</span>
            </span>
            <span className="text-slate-500">·</span>
            <span className="inline-flex items-center gap-1 font-bold">
              <span className="w-2.5 h-2.5 rounded-full bg-white border border-[#B5F329] inline-block" />
              <span>نقطة الوصول</span>
            </span>
            <span className="text-slate-500">·</span>
            {captainLocation &&
            isValidLatLng(captainLocation.lat, captainLocation.lng) ? (
              <span className="inline-flex items-center gap-1 font-black text-[#B5F329]">
                <span className="w-2 h-2 rounded-full bg-[#B5F329] animate-pulse inline-block" />
                <span>
                  {trackedCaptainInfo?.name
                    ? `موقع كابتن ${trackedCaptainInfo.name} مباشر`
                    : 'موقع الكابتن مباشر'}
                </span>
              </span>
            ) : (
              <span className="text-amber-300 font-bold">
                {trackedCaptainInfo?.name
                  ? 'لم يتم بث إحداثيات GPS للكابتن بعد'
                  : 'بانتظار قبول كابتن للرحلة'}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
