import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Clock,
  Crosshair,
  Globe,
  Loader2,
  Map as MapIcon,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Route,
} from 'lucide-react';
import {
  KFS_DEFAULT_CENTER,
  KfsPlaceSuggestion,
  isWithinKafrElSheikh,
  reverseGeocodeKfs,
} from '../data/kfsPlaces';
import { Driver, RideRequest } from '../types';

export type MapLayerStyle = 'street' | 'satellite';

export interface TwsilaLiveMapProps {
  mode?: 'rider' | 'captain';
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
  allowPinDrag?: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const TwsilaLiveMap: React.FC<TwsilaLiveMapProps> = ({
  mode = 'rider',
  pickup = null,
  dropoff = null,
  routeGeometry = null,
  routeSource = null,
  liveGpsCoords = null,
  captainLocation = null,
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
  allowPinDrag = true,
}) => {
  const [layerStyle, setLayerStyle] = useState<MapLayerStyle>('street');
  const [isResolvingPin, setIsResolvingPin] = useState(false);
  const [pinDragActive, setPinDragActive] = useState<boolean>(
    allowPinDrag && !isBidding && !isActiveTrip
  );

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const streetLayerRef = useRef<L.TileLayer | null>(null);
  const osmFallbackLayerRef = useRef<L.TileLayer | null>(null);
  const satelliteLayerRef = useRef<L.TileLayer | null>(null);

  const overlaysGroupRef = useRef<L.LayerGroup | null>(null);
  const routeGroupRef = useRef<L.LayerGroup | null>(null);
  const gpsGroupRef = useRef<L.LayerGroup | null>(null);

  const programmaticMoveRef = useRef<boolean>(false);
  const userDragRef = useRef<boolean>(false);
  const pinMoveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCenteredKeyRef = useRef<string>('');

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

  // Update pinDragActive automatically if trip state changes
  useEffect(() => {
    if (isBidding || isActiveTrip || !allowPinDrag) {
      setPinDragActive(false);
    }
  }, [isBidding, isActiveTrip, allowPinDrag]);

  // 1. Initialize Leaflet Map Once
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const initialCenter: [number, number] =
      mode === 'captain' && captainLocation
        ? [captainLocation.lat, captainLocation.lng]
        : pickup
        ? [pickup.lat, pickup.lng]
        : KFS_DEFAULT_CENTER;

    const map = L.map(container, {
      center: initialCenter,
      zoom: 13,
      zoomControl: false,
      attributionControl: false,
    });

    const streetCarto = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
      {
        subdomains: 'abcd',
        maxZoom: 19,
      }
    );

    const osmStandard = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
      }
    );

    const satelliteEsri = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
      }
    );

    // Seamless fallback to OSM standard tiles if CartoDB has any tile error
    let cartoErrorCount = 0;
    streetCarto.on('tileerror', () => {
      cartoErrorCount += 1;
      if (cartoErrorCount >= 4 && map.hasLayer(streetCarto) && !map.hasLayer(osmStandard)) {
        map.removeLayer(streetCarto);
        osmStandard.addTo(map);
      }
    });

    streetCarto.addTo(map);

    const routeGroup = L.layerGroup().addTo(map);
    const overlaysGroup = L.layerGroup().addTo(map);
    const gpsGroup = L.layerGroup().addTo(map);

    streetLayerRef.current = streetCarto;
    osmFallbackLayerRef.current = osmStandard;
    satelliteLayerRef.current = satelliteEsri;
    routeGroupRef.current = routeGroup;
    overlaysGroupRef.current = overlaysGroup;
    gpsGroupRef.current = gpsGroup;
    mapInstanceRef.current = map;

    map.on('dragstart', () => {
      if (!programmaticMoveRef.current) {
        userDragRef.current = true;
      }
    });

    map.on('moveend', () => {
      if (programmaticMoveRef.current) {
        programmaticMoveRef.current = false;
        userDragRef.current = false;
        return;
      }
      if (!userDragRef.current) return;
      userDragRef.current = false;

      const current = propsRef.current;
      if (!current.pinDragActive || !current.onPinMoveSelect) return;

      const center = map.getCenter();
      if (!isWithinKafrElSheikh(center.lat, center.lng)) return;

      if (pinMoveTimerRef.current) {
        clearTimeout(pinMoveTimerRef.current);
      }
      setIsResolvingPin(true);
      pinMoveTimerRef.current = setTimeout(async () => {
        try {
          const resolved = await reverseGeocodeKfs(center.lat, center.lng, 'pin');
          const target =
            current.mode === 'captain' ? 'captain' : current.selectionTarget;
          current.onPinMoveSelect?.(resolved, target);
        } finally {
          setIsResolvingPin(false);
        }
      }, 420);
    });

    // ResizeObserver ensures map tiles fit cleanly when switching mobile/desktop or expanding containers
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      resizeObserver.observe(container);
    }

    return () => {
      if (pinMoveTimerRef.current) clearTimeout(pinMoveTimerRef.current);
      resizeObserver?.disconnect();
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // 2. Street / Satellite Layer Switcher
  useEffect(() => {
    const map = mapInstanceRef.current;
    const street = streetLayerRef.current;
    const osm = osmFallbackLayerRef.current;
    const sat = satelliteLayerRef.current;
    if (!map || !street || !osm || !sat) return;

    if (layerStyle === 'satellite') {
      if (map.hasLayer(street)) map.removeLayer(street);
      if (map.hasLayer(osm)) map.removeLayer(osm);
      if (!map.hasLayer(sat)) sat.addTo(map);
    } else {
      if (map.hasLayer(sat)) map.removeLayer(sat);
      if (!map.hasLayer(street) && !map.hasLayer(osm)) street.addTo(map);
    }
  }, [layerStyle]);

  // 3. Render Live Pulsing GPS Dot & Fly Smoothly When GPS Updates
  useEffect(() => {
    const map = mapInstanceRef.current;
    const gpsGroup = gpsGroupRef.current;
    if (!map || !gpsGroup) return;
    gpsGroup.clearLayers();

    if (!liveGpsCoords) return;

    const gpsIcon = L.divIcon({
      className: 'twsila-div-icon',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `
        <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
          <span class="twsila-gps-pulse-ring" style="position:absolute;width:22px;height:22px;border-radius:9999px;background:rgba(56,189,248,0.45);border:1.5px solid #A6E22E;"></span>
          <span style="position:relative;width:13px;height:13px;border-radius:9999px;background:#0EA5E9;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(2,6,23,0.6);"></span>
        </div>
      `,
    });

    L.marker([liveGpsCoords.lat, liveGpsCoords.lng], {
      icon: gpsIcon,
      interactive: false,
      zIndexOffset: 500,
    }).addTo(gpsGroup);
  }, [liveGpsCoords]);

  // 4. Render Markers, Radius Rings & OSRM Real Road Polyline
  useEffect(() => {
    const map = mapInstanceRef.current;
    const overlays = overlaysGroupRef.current;
    const routeLayer = routeGroupRef.current;
    if (!map || !overlays || !routeLayer) return;

    overlays.clearLayers();
    routeLayer.clearLayers();

    if (mode === 'rider') {
      // Online Captain Markers
      onlineDrivers.slice(0, 12).forEach((drv) => {
        if (typeof drv.currentLat !== 'number' || typeof drv.currentLng !== 'number') return;
        const emoji =
          drv.vehicleType === 'car'
            ? '🚗'
            : drv.vehicleType === 'toktok'
            ? '🛺'
            : '🏍️';
        const icon = L.divIcon({
          className: 'twsila-div-icon',
          iconSize: [30, 30],
          iconAnchor: [15, 15],
          html: `<div style="width:28px;height:28px;border-radius:9999px;background:#0B0F19;border:2px solid ${
            isBidding ? '#A6E22E' : '#94A3B8'
          };display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 3px 8px rgba(0,0,0,0.45);">${emoji}</div>`,
        });
        L.marker([drv.currentLat, drv.currentLng], { icon })
          .bindTooltip(`${escapeHtml(drv.name)} (${escapeHtml(drv.carModel)})`, {
            direction: 'top',
          })
          .addTo(overlays);
      });

      // Pickup Pin
      if (pickup) {
        const pIcon = L.divIcon({
          className: 'twsila-div-icon',
          iconSize: [140, 46],
          iconAnchor: [70, 42],
          html: `
            <div style="display:flex;flex-direction:column;align-items:center;pointer-events:none;">
              <div style="background:#0B0F19;color:#A6E22E;border:1.5px solid #A6E22E;border-radius:8px;padding:2px 8px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.45);max-width:136px;overflow:hidden;text-overflow:ellipsis;">
                من: ${escapeHtml(pickup.name)}
              </div>
              <div style="width:16px;height:16px;margin-top:3px;border-radius:9999px;background:#A6E22E;border:3px solid #0B0F19;box-shadow:0 2px 6px rgba(0,0,0,0.5);"></div>
            </div>
          `,
        });
        L.marker([pickup.lat, pickup.lng], { icon: pIcon, zIndexOffset: 700 }).addTo(overlays);
      }

      // Dropoff Pin
      if (dropoff) {
        const dIcon = L.divIcon({
          className: 'twsila-div-icon',
          iconSize: [140, 46],
          iconAnchor: [70, 42],
          html: `
            <div style="display:flex;flex-direction:column;align-items:center;pointer-events:none;">
              <div style="background:#FFFFFF;color:#0B0F19;border:1.5px solid #0B0F19;border-radius:8px;padding:2px 8px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.45);max-width:136px;overflow:hidden;text-overflow:ellipsis;">
                إلى: ${escapeHtml(dropoff.name)}
              </div>
              <div style="width:16px;height:16px;margin-top:3px;border-radius:9999px;background:#EF4444;border:3px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.5);"></div>
            </div>
          `,
        });
        L.marker([dropoff.lat, dropoff.lng], { icon: dIcon, zIndexOffset: 700 }).addTo(overlays);
      }

      // Draw OSRM Real Road Route (or fallback line)
      const polyPoints: [number, number][] | null =
        routeGeometry && routeGeometry.length >= 2
          ? routeGeometry
          : pickup && dropoff
          ? [
              [pickup.lat, pickup.lng],
              [dropoff.lat, dropoff.lng],
            ]
          : null;

      if (polyPoints && polyPoints.length >= 2) {
        // Dark casing + #A6E22E lime-green inner road path
        L.polyline(polyPoints, {
          color: '#0B0F19',
          weight: 8.5,
          opacity: 0.85,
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

        const fitKey = `route_${pickup?.lat.toFixed(4)}_${pickup?.lng.toFixed(4)}_${dropoff?.lat.toFixed(4)}_${dropoff?.lng.toFixed(4)}_${polyPoints.length}`;
        if (lastCenteredKeyRef.current !== fitKey) {
          lastCenteredKeyRef.current = fitKey;
          programmaticMoveRef.current = true;
          map.fitBounds(L.latLngBounds(polyPoints), {
            padding: [48, 48],
            maxZoom: 15,
            animate: true,
          });
        }
      } else if (pickup && !dropoff) {
        const key = `p_${pickup.lat.toFixed(4)}_${pickup.lng.toFixed(4)}`;
        if (lastCenteredKeyRef.current !== key) {
          lastCenteredKeyRef.current = key;
          programmaticMoveRef.current = true;
          map.flyTo([pickup.lat, pickup.lng], 15, { duration: 0.7 });
        }
      } else if (dropoff && !pickup) {
        const key = `d_${dropoff.lat.toFixed(4)}_${dropoff.lng.toFixed(4)}`;
        if (lastCenteredKeyRef.current !== key) {
          lastCenteredKeyRef.current = key;
          programmaticMoveRef.current = true;
          map.flyTo([dropoff.lat, dropoff.lng], 15, { duration: 0.7 });
        }
      }
    } else {
      // CAPTAIN MODE
      if (captainLocation) {
        // Proximity dispatch radius ring
        if (!isActiveTrip) {
          L.circle([captainLocation.lat, captainLocation.lng], {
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
          iconSize: [140, 44],
          iconAnchor: [70, 38],
          html: `
            <div style="display:flex;flex-direction:column;align-items:center;">
              <div style="background:#0B0F19;color:#A6E22E;border:1.5px solid #A6E22E;border-radius:8px;padding:2px 8px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.45);">
                موقعي (${captainRadiusKm} كم)
              </div>
              <div style="width:16px;height:16px;margin-top:3px;border-radius:9999px;background:#A6E22E;border:3px solid #0B0F19;box-shadow:0 2px 8px rgba(0,0,0,0.6);"></div>
            </div>
          `,
        });
        L.marker([captainLocation.lat, captainLocation.lng], {
          icon: capIcon,
          zIndexOffset: 750,
        }).addTo(overlays);
      }

      // Nearby Pending Orders on Captain Map
      if (!isActiveTrip) {
        nearbyOrders.forEach((ord) => {
          if (typeof ord.pickupLat !== 'number' || typeof ord.pickupLng !== 'number') return;
          const ordIcon = L.divIcon({
            className: 'twsila-div-icon',
            iconSize: [86, 30],
            iconAnchor: [43, 15],
            html: `
              <div style="background:#FFFFFF;color:#0B0F19;border:2px solid #A6E22E;border-radius:9999px;padding:2px 8px;font-size:11px;font-weight:900;text-align:center;box-shadow:0 3px 8px rgba(0,0,0,0.35);white-space:nowrap;">
                ${ord.offeredFare} ج.م
              </div>
            `,
          });
          L.marker([ord.pickupLat, ord.pickupLng], { icon: ordIcon })
            .bindTooltip(
              `${escapeHtml(ord.pickupDistrict)} ← ${escapeHtml(ord.dropoffDistrict)}`,
              { direction: 'top' }
            )
            .addTo(overlays);
        });
      }

      // Active Accepted Trip: Live Route from Captain Pin -> Pickup (+ Dropoff Pin)
      if (isActiveTrip && activeTripPickup) {
        const pIcon = L.divIcon({
          className: 'twsila-div-icon',
          iconSize: [140, 42],
          iconAnchor: [70, 38],
          html: `
            <div style="display:flex;flex-direction:column;align-items:center;">
              <div style="background:#FFFFFF;color:#0B0F19;border:1.5px solid #0B0F19;border-radius:8px;padding:2px 8px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 3px 8px rgba(0,0,0,0.4);">
                الراكب: ${escapeHtml(activeTripPickup.label)}
              </div>
              <div style="width:14px;height:14px;margin-top:3px;border-radius:9999px;background:#10B981;border:2.5px solid #FFFFFF;"></div>
            </div>
          `,
        });
        L.marker([activeTripPickup.lat, activeTripPickup.lng], {
          icon: pIcon,
          zIndexOffset: 700,
        }).addTo(overlays);

        if (activeTripDropoff) {
          const dIcon = L.divIcon({
            className: 'twsila-div-icon',
            iconSize: [140, 42],
            iconAnchor: [70, 38],
            html: `
              <div style="display:flex;flex-direction:column;align-items:center;">
                <div style="background:#0B0F19;color:#FFFFFF;border:1.5px solid #EF4444;border-radius:8px;padding:2px 8px;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 3px 8px rgba(0,0,0,0.4);">
                  الوجهة: ${escapeHtml(activeTripDropoff.label)}
                </div>
                <div style="width:14px;height:14px;margin-top:3px;border-radius:9999px;background:#EF4444;border:2.5px solid #FFFFFF;"></div>
              </div>
            `,
          });
          L.marker([activeTripDropoff.lat, activeTripDropoff.lng], {
            icon: dIcon,
            zIndexOffset: 680,
          }).addTo(overlays);
        }

        const capToPickup =
          routeGeometry && routeGeometry.length >= 2
            ? routeGeometry
            : captainLocation
            ? ([
                [captainLocation.lat, captainLocation.lng],
                [activeTripPickup.lat, activeTripPickup.lng],
              ] as [number, number][])
            : null;

        if (capToPickup && capToPickup.length >= 2) {
          L.polyline(capToPickup, {
            color: '#0B0F19',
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

          const fitPts = activeTripDropoff
            ? [...capToPickup, [activeTripDropoff.lat, activeTripDropoff.lng] as [number, number]]
            : capToPickup;
          const fitKey = `cap_trip_${activeTripPickup.lat.toFixed(4)}_${capToPickup.length}`;
          if (lastCenteredKeyRef.current !== fitKey) {
            lastCenteredKeyRef.current = fitKey;
            programmaticMoveRef.current = true;
            map.fitBounds(L.latLngBounds(fitPts), {
              padding: [48, 48],
              maxZoom: 15,
              animate: true,
            });
          }
        }
      } else if (captainLocation) {
        const capKey = `cap_${captainLocation.lat.toFixed(4)}_${captainLocation.lng.toFixed(4)}_${captainRadiusKm}`;
        if (lastCenteredKeyRef.current !== capKey) {
          lastCenteredKeyRef.current = capKey;
          programmaticMoveRef.current = true;
          const targetZoom = captainRadiusKm <= 5 ? 13 : captainRadiusKm <= 10 ? 12 : 11;
          map.flyTo([captainLocation.lat, captainLocation.lng], targetZoom, { duration: 0.65 });
        }
      }
    }
  }, [
    mode,
    pickup,
    dropoff,
    routeGeometry,
    routeSource,
    onlineDrivers,
    isBidding,
    isActiveTrip,
    captainLocation,
    captainRadiusKm,
    nearbyOrders,
    activeTripPickup,
    activeTripDropoff,
  ]);

  const handleFlyToGps = () => {
    if (liveGpsCoords && mapInstanceRef.current) {
      programmaticMoveRef.current = true;
      mapInstanceRef.current.flyTo([liveGpsCoords.lat, liveGpsCoords.lng], 16, {
        duration: 0.8,
      });
    }
    onQuickGps?.();
  };

  const handleZoom = (delta: number) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    programmaticMoveRef.current = true;
    if (delta > 0) map.zoomIn();
    else map.zoomOut();
  };

  return (
    <div
      className={`relative w-full overflow-hidden bg-[#0B0F19] select-none flex flex-col lg:rounded-[28px] lg:border lg:border-slate-800/90 lg:shadow-2xl ${
        compactMobile ? 'h-[360px]' : 'h-full min-h-[580px]'
      }`}
    >
      {/* Top Interactive Bar */}
      <div className="relative z-20 px-3 py-2 bg-[#0B0F19]/95 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Navigation className="w-3.5 h-3.5 text-[#A6E22E] shrink-0" />
          <span className="text-xs font-black text-white truncate">
            {mode === 'captain'
              ? isActiveTrip
                ? 'مسار التوجه لنقطة الراكب'
                : 'خريطة تغطية الكابتن المباشرة'
              : 'خريطة كفر الشيخ الحية (OSRM)'}
          </span>
          {routeSource === 'osrm' && (
            <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-[#A6E22E]/20 text-[#A6E22E] text-[10px] font-black">
              مسار طرق حقيقي
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Street vs Satellite Toggle */}
          <div className="flex items-center p-0.5 bg-slate-800 rounded-xl border border-slate-700">
            <button
              type="button"
              onClick={() => setLayerStyle('street')}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-black flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                layerStyle === 'street'
                  ? 'bg-[#A6E22E] text-[#0B0F19]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>خريطة الشوارع</span>
            </button>
            <button
              type="button"
              onClick={() => setLayerStyle('satellite')}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-black flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                layerStyle === 'satellite'
                  ? 'bg-white text-[#0B0F19]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>قمر صناعي</span>
            </button>
          </div>
        </div>
      </div>

      {/* Leaflet Interactive Map Canvas */}
      <div className="relative flex-1 min-h-0">
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        {/* Fixed Center Draggable Pin Overlay */}
        {pinDragActive && !isBidding && !isActiveTrip && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div className="flex flex-col items-center -translate-y-5">
              <div
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black shadow-lg mb-1 whitespace-nowrap flex items-center gap-1.5 ${
                  mode === 'rider' && selectionTarget === 'dropoff'
                    ? 'bg-white text-[#0B0F19] border border-[#0B0F19]'
                    : 'bg-[#0B0F19] text-[#A6E22E] border border-[#A6E22E]'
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
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center shadow-xl border-2 ${
                  mode === 'rider' && selectionTarget === 'dropoff'
                    ? 'bg-rose-500 border-white text-white'
                    : 'bg-[#A6E22E] border-[#0B0F19] text-[#0B0F19]'
                }`}
              >
                <MapPin className="w-4 h-4" />
              </div>
              <div className="w-1.5 h-2.5 bg-[#0B0F19] rounded-b-full -mt-0.5 shadow" />
            </div>
          </div>
        )}

        {/* Top-Right Pickup / Dropoff Pin Mode Switcher (Rider Booking Only) */}
        {mode === 'rider' && !isBidding && !isActiveTrip && (
          <div className="absolute top-3 right-3 z-20 flex flex-wrap items-center gap-1.5">
            {onChangeSelectionTarget && (
              <div className="flex items-center p-0.5 bg-[#0B0F19]/92 rounded-xl border border-slate-700 shadow-lg">
                <button
                  type="button"
                  onClick={() => {
                    onChangeSelectionTarget('pickup');
                    setPinDragActive(true);
                  }}
                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-black cursor-pointer transition-colors ${
                    selectionTarget === 'pickup'
                      ? 'bg-[#A6E22E] text-[#0B0F19]'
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
                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-black cursor-pointer transition-colors ${
                    selectionTarget === 'dropoff'
                      ? 'bg-white text-[#0B0F19]'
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
              className={`min-h-[36px] px-2.5 rounded-xl border text-[11px] font-black shadow-lg cursor-pointer transition-colors ${
                pinDragActive
                  ? 'bg-[#A6E22E] text-[#0B0F19] border-[#A6E22E]'
                  : 'bg-[#0B0F19]/92 text-white border-slate-700'
              }`}
            >
              {pinDragActive ? 'دبوس الخريطة مفعل' : 'تفعيل الدبوس'}
            </button>
          </div>
        )}

        {/* Floating Zoom (+ / -) & Live GPS Button */}
        <div className="absolute top-3 left-3 z-20 flex flex-col gap-1.5">
          {onQuickGps && !isBidding && !isActiveTrip && (
            <button
              type="button"
              onClick={handleFlyToGps}
              disabled={isLocatingGps}
              title="موقعي الحالي (GPS)"
              aria-label="موقعي الحالي GPS"
              className="w-10 h-10 rounded-xl bg-[#A6E22E] hover:bg-[#95ce24] border border-[#0B0F19]/20 text-[#0B0F19] flex items-center justify-center shadow-lg cursor-pointer transition-colors"
            >
              {isLocatingGps ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Crosshair className="w-4 h-4" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => handleZoom(1)}
            aria-label="تكبير الخريطة"
            title="تكبير الخريطة"
            className="w-10 h-10 rounded-xl bg-[#0B0F19]/92 hover:bg-[#1E293B] border border-slate-700 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 text-[#A6E22E]" />
          </button>
          <button
            type="button"
            onClick={() => handleZoom(-1)}
            aria-label="تصغير الخريطة"
            title="تصغير الخريطة"
            className="w-10 h-10 rounded-xl bg-[#0B0F19]/92 hover:bg-[#1E293B] border border-slate-700 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        {/* Bottom Floating Route Summary HUD */}
        {mode === 'rider' &&
          pickup &&
          dropoff &&
          distanceKm !== null &&
          estimatedMinutes !== null && (
            <div
              className={`absolute ${
                compactMobile ? 'bottom-8' : 'bottom-3'
              } right-3 z-20 pointer-events-none bg-[#0B0F19]/92 text-white px-3 py-1.5 rounded-xl border border-[#A6E22E]/50 shadow-xl flex items-center gap-2.5 text-xs`}
            >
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
          <div
            className={`absolute ${
              compactMobile ? 'bottom-4' : 'bottom-3'
            } right-3 z-20 pointer-events-none bg-[#0B0F19]/92 text-white px-3 py-1.5 rounded-xl border border-[#A6E22E]/50 shadow-xl flex items-center gap-2 text-xs`}
          >
            <MapPin className="w-3.5 h-3.5 text-[#A6E22E]" />
            <span className="font-bold truncate max-w-[190px]">{captainLocation.label}</span>
            <span className="text-[#A6E22E] font-mono-num font-black shrink-0">
              · {captainRadiusKm} كم
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
