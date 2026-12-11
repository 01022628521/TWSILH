import React from 'react';
import { Clock, MapPin, Route } from 'lucide-react';
import { getCenterById } from '../data/kfsLocations';
import { TripScope } from '../types';

interface RouteSchematicProps {
  tripScope: TripScope;
  pickupCenterId: string;
  pickupDistrict: string;
  pickupLandmark: string;
  dropoffCenterId: string;
  dropoffDistrict: string;
  dropoffLandmark: string;
  distanceKm: number;
  estimatedMinutes: number;
  isActiveTrip?: boolean;
}

export const RouteSchematic: React.FC<RouteSchematicProps> = ({
  tripScope,
  pickupCenterId,
  pickupDistrict,
  pickupLandmark,
  dropoffCenterId,
  dropoffDistrict,
  dropoffLandmark,
  distanceKm,
  estimatedMinutes,
  isActiveTrip = false,
}) => {
  const pickupCenter = getCenterById(pickupCenterId);
  const dropoffCenter = getCenterById(dropoffCenterId);

  return (
    <div className="bg-slate-900 text-white rounded-2xl p-4 border border-slate-800 overflow-hidden relative">
      {/* Kafr El-Sheikh Schematic Grid SVG (zero external map APIs) */}
      <svg
        aria-hidden="true"
        className="w-full h-24 rounded-xl bg-slate-950/70 border border-slate-800/80 mb-3"
        viewBox="0 0 400 100"
        preserveAspectRatio="none"
      >
        <defs>
          <pattern id="kfsGrid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="400" height="100" fill="url(#kfsGrid)" />
        {/* Stylized Rosetta branch / coastal delta water line */}
        <path
          d="M 40 0 C 52 38, 35 66, 48 100"
          fill="none"
          stroke="rgba(56,189,248,0.18)"
          strokeWidth="10"
        />
        {/* Route curve */}
        <path
          d="M 335 72 Q 200 18 75 44"
          fill="none"
          stroke={isActiveTrip ? '#10B981' : '#84CC16'}
          strokeWidth="3"
          strokeDasharray={isActiveTrip ? 'none' : '6 5'}
          strokeLinecap="round"
        />
        {/* Pickup Pin */}
        <circle cx="335" cy="72" r="8" fill="rgba(16,185,129,0.22)" />
        <circle cx="335" cy="72" r="4.5" fill="#10B981" />
        {/* Dropoff Pin */}
        <circle cx="75" cy="44" r="8" fill="rgba(245,158,11,0.22)" />
        <circle cx="75" cy="44" r="4.5" fill="#F59E0B" />
      </svg>

      {/* Scope Label */}
      <div className="mb-2.5 flex items-center justify-between text-[11px] text-slate-400">
        <span>نطاق المشوار</span>
        <span className="font-bold text-lime-400">
          {tripScope === 'internal'
            ? `مشوار داخلي — ${pickupCenter.name}`
            : `سفر بين مراكز كفر الشيخ`}
        </span>
      </div>

      {/* Origin & Destination Summary */}
      <div className="space-y-2.5 text-sm">
        <div className="flex items-start gap-2.5">
          <div className="mt-1 w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-white truncate">
              {pickupCenter.name} · {pickupDistrict}
            </div>
            <div className="text-xs text-slate-400 truncate">
              {pickupLandmark.trim() || 'نقطة الانطلاق المحددة'}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5">
          <MapPin className="mt-0.5 w-3.5 h-3.5 text-amber-400 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-white truncate">
              {dropoffCenter.name} · {dropoffDistrict}
            </div>
            <div className="text-xs text-slate-400 truncate">
              {dropoffLandmark.trim() || 'نقطة الوصول المحددة'}
            </div>
          </div>
        </div>
      </div>

      {/* Metrics Footer */}
      <div className="mt-3 pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-300">
        <span className="flex items-center gap-1.5 font-mono-num">
          <Route className="w-3.5 h-3.5 text-emerald-400" />
          {distanceKm} كم
        </span>
        <span className="flex items-center gap-1.5 font-mono-num">
          <Clock className="w-3.5 h-3.5 text-amber-400" />
          حوالي {estimatedMinutes} دقيقة
        </span>
      </div>
    </div>
  );
};
