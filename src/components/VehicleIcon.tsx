import React from 'react';
import { VehicleType } from '../types';

interface VehicleIconProps {
  type: VehicleType;
  className?: string;
  selected?: boolean;
  interactive?: boolean;
}

const VEHICLE_ICON_ASSETS: Record<
  VehicleType,
  { file: string; label: string }
> = {
  toktok: { file: 'assets/vehicles/toktok.png', label: 'توك توك' },
  motorcycle: { file: 'assets/vehicles/motorcycle.png', label: 'موتوسيكل' },
  car: { file: 'assets/vehicles/car.png', label: 'سيارة ملاكي' },
};

/**
 * Custom branded Twsilh vehicle illustrations for Car (سيارة),
 * Motorcycle (موتوسيكل), and Tuk-Tuk (توك توك).
 */
export const VehicleIcon: React.FC<VehicleIconProps> = ({
  type,
  className = 'w-6 h-6',
  selected = false,
  interactive = false,
}) => {
  const wrapperClass = [
    'inline-flex items-center justify-center relative shrink-0',
    interactive ? 'twsila-vehicle-art' : '',
    selected ? 'twsila-vehicle-cruise drop-shadow-[0_4px_10px_rgba(181,243,41,0.45)]' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const asset = VEHICLE_ICON_ASSETS[type] ?? VEHICLE_ICON_ASSETS.car;
  const src = `${import.meta.env.BASE_URL}${asset.file}`;

  return (
    <span className={wrapperClass}>
      <img
        src={src}
        alt={asset.label}
        draggable={false}
        className="w-full h-full object-contain select-none pointer-events-none"
      />
    </span>
  );
};

/**
 * Top-down custom Twsila SVG marker HTML for Leaflet live map vehicles.
 * Smoothly rotates along `headingDeg` so online captains glide like Uber / DiDi.
 */
export function buildMapVehicleMarkerHtml(
  type: VehicleType,
  headingDeg: number,
  isBidding: boolean
): string {
  const ringColor = isBidding ? '#A6E22E' : '#FFFFFF';
  const halo = isBidding
    ? 'box-shadow:0 0 0 3px rgba(166,226,46,0.35),0 6px 14px rgba(15,23,42,0.55);'
    : 'box-shadow:0 4px 10px rgba(15,23,42,0.45);';

  let innerSvg = '';
  if (type === 'car') {
    innerSvg = `
      <svg width="24" height="24" viewBox="0 0 32 32" fill="none" style="transform:rotate(${headingDeg}deg);transition:transform 0.6s cubic-bezier(0.22,1,0.36,1);">
        <rect x="8" y="3.5" width="16" height="25" rx="6" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.8"/>
        <rect x="10.2" y="7.5" width="11.6" height="6.5" rx="2.5" fill="#0F172A"/>
        <rect x="11" y="15.5" width="10" height="7" rx="2" fill="#A6E22E"/>
        <rect x="10.2" y="4.8" width="3.2" height="1.5" rx="0.7" fill="#A6E22E"/>
        <rect x="18.6" y="4.8" width="3.2" height="1.5" rx="0.7" fill="#A6E22E"/>
      </svg>
    `;
  } else if (type === 'toktok') {
    innerSvg = `
      <svg width="24" height="24" viewBox="0 0 32 32" fill="none" style="transform:rotate(${headingDeg}deg);transition:transform 0.6s cubic-bezier(0.22,1,0.36,1);">
        <path d="M16 4C20.5 4 23.5 8 23.5 14V24C23.5 26 22 27.5 20 27.5H12C10 27.5 8.5 26 8.5 24V14C8.5 8 11.5 4 16 4Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.8"/>
        <path d="M11 12.5C11 9.5 13 7.5 16 7.5C19 7.5 21 9.5 21 12.5V22.5H11V12.5Z" fill="#A6E22E"/>
        <rect x="12.5" y="13.5" width="7" height="4.5" rx="1.5" fill="#0F172A"/>
        <circle cx="16" cy="5.8" r="1.4" fill="#A6E22E"/>
      </svg>
    `;
  } else {
    innerSvg = `
      <svg width="24" height="24" viewBox="0 0 32 32" fill="none" style="transform:rotate(${headingDeg}deg);transition:transform 0.6s cubic-bezier(0.22,1,0.36,1);">
        <rect x="12.5" y="4" width="7" height="24" rx="3.5" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.6"/>
        <rect x="8.5" y="9" width="15" height="2.8" rx="1.4" fill="#0F172A"/>
        <rect x="13.8" y="12" width="4.4" height="8" rx="1.8" fill="#A6E22E"/>
        <circle cx="16" cy="5.8" r="1.5" fill="#A6E22E"/>
      </svg>
    `;
  }

  return `<div style="width:34px;height:34px;border-radius:9999px;background:rgba(15,23,42,0.92);border:1.5px solid ${ringColor};display:flex;align-items:center;justify-content:center;${halo}">${innerSvg}</div>`;
}
