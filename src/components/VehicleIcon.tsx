import React from 'react';
import { VehicleType } from '../types';

interface VehicleIconProps {
  type: VehicleType;
  className?: string;
  selected?: boolean;
  interactive?: boolean;
}

/**
 * Multi-layered 3D-isometric branded vector illustrations for Twsila vehicles
 * Strictly styled in Twsila palette (#A6E22E lime green, #0F172A deep charcoal, crisp white).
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
    selected ? 'twsila-vehicle-cruise' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (type === 'toktok') {
    return (
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={wrapperClass}
        aria-hidden="true"
      >
        {/* Soft lime ground shadow */}
        <ellipse
          cx="24"
          cy="40"
          rx="16"
          ry="3.2"
          fill={selected ? '#A6E22E' : '#0F172A'}
          fillOpacity={selected ? 0.35 : 0.14}
        />
        {/* Canopy roof & rear cab (3D layered) */}
        <path
          d="M11 29V16.5C11 12.9 13.9 10 17.5 10H31.5C34.8 10 37.6 12.2 38.4 15.4L41 26.5C41.3 27.8 40.3 29 39 29H11Z"
          fill="#0F172A"
        />
        {/* Lime-green Twsila canopy highlight */}
        <path
          d="M14.5 13.5C15.4 12.2 16.8 11.5 18.4 11.5H30.8C32.8 11.5 34.5 12.8 35.1 14.7L35.8 17H13.5L14.5 13.5Z"
          fill="#A6E22E"
        />
        {/* Front windshield & cabin window */}
        <path
          d="M27.5 17H36L37.8 23.5H27.5V17Z"
          fill="#FFFFFF"
          fillOpacity="0.92"
        />
        <rect x="14" y="18" width="10.5" height="6.5" rx="2" fill="#1E293B" />
        {/* Lower lime bumper & fender */}
        <path
          d="M8.5 29C8.5 27.6 9.6 26.5 11 26.5H40C41.4 26.5 42.5 27.6 42.5 29V31C42.5 32.1 41.6 33 40.5 33H10.5C9.4 33 8.5 32.1 8.5 31V29Z"
          fill="#A6E22E"
          stroke="#0F172A"
          strokeWidth="1.6"
        />
        {/* Headlight */}
        <circle cx="40.5" cy="24.5" r="2.1" fill="#A6E22E" stroke="#0F172A" strokeWidth="1.2" />
        {/* Rear & front wheels */}
        <g className="twsila-wheel-spin">
          <circle cx="15" cy="34.5" r="5" fill="#0F172A" stroke="#FFFFFF" strokeWidth="1.5" />
          <circle cx="15" cy="34.5" r="2" fill="#A6E22E" />
        </g>
        <g className="twsila-wheel-spin">
          <circle cx="35.5" cy="34.5" r="5" fill="#0F172A" stroke="#FFFFFF" strokeWidth="1.5" />
          <circle cx="35.5" cy="34.5" r="2" fill="#A6E22E" />
        </g>
      </svg>
    );
  }

  if (type === 'motorcycle') {
    return (
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={wrapperClass}
        aria-hidden="true"
      >
        <ellipse
          cx="24"
          cy="40"
          rx="16.5"
          ry="3"
          fill={selected ? '#A6E22E' : '#0F172A'}
          fillOpacity={selected ? 0.35 : 0.14}
        />
        {/* Rear & front wheels */}
        <g className="twsila-wheel-spin">
          <circle cx="12.5" cy="33" r="6" fill="#0F172A" stroke="#FFFFFF" strokeWidth="1.5" />
          <circle cx="12.5" cy="33" r="2.4" fill="#A6E22E" />
        </g>
        <g className="twsila-wheel-spin">
          <circle cx="36.5" cy="33" r="6" fill="#0F172A" stroke="#FFFFFF" strokeWidth="1.5" />
          <circle cx="36.5" cy="33" r="2.4" fill="#A6E22E" />
        </g>
        {/* Exhaust & engine block */}
        <path
          d="M12.5 31.5L22 29.5L27 23H18.5L12.5 31.5Z"
          fill="#1E293B"
          stroke="#0F172A"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Sculpted lime fuel tank & sport fairing */}
        <path
          d="M17 22.5C19 19 24.5 18 29 19.5L34.5 23L29 26.5H19L17 22.5Z"
          fill="#A6E22E"
          stroke="#0F172A"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Seat */}
        <path
          d="M10.5 21.5C12.5 20.5 16.5 20.5 19.5 22.5H12C10.5 22.5 9.8 21.8 10.5 21.5Z"
          fill="#0F172A"
        />
        {/* Fork & Handlebars */}
        <path
          d="M29 15L33 16.5L36.5 32"
          stroke="#0F172A"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="36" cy="21" r="2.3" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.4" />
        <circle cx="36.2" cy="21" r="1" fill="#A6E22E" />
      </svg>
    );
  }

  // Sedan / Car
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={wrapperClass}
      aria-hidden="true"
    >
      <ellipse
        cx="24"
        cy="39.5"
        rx="18"
        ry="3.2"
        fill={selected ? '#A6E22E' : '#0F172A'}
        fillOpacity={selected ? 0.35 : 0.14}
      />
      {/* Upper cabin & roof */}
      <path
        d="M13.5 21.5L17.5 13.5C18.3 12 19.8 11 21.5 11H29.5C31.3 11 32.9 12 33.7 13.6L37.2 21.5H13.5Z"
        fill="#0F172A"
      />
      {/* Crisp white cabin glass */}
      <path
        d="M16.2 20.5L19 14.5C19.5 13.6 20.4 13 21.4 13H24.5V20.5H16.2Z"
        fill="#FFFFFF"
        fillOpacity="0.92"
      />
      <path
        d="M26.5 13H29.4C30.4 13 31.3 13.6 31.8 14.5L34.5 20.5H26.5V13Z"
        fill="#FFFFFF"
        fillOpacity="0.92"
      />
      {/* Main sculpted chassis */}
      <path
        d="M6.5 25.5C6.5 22.8 8.7 20.8 11.4 20.8H37.8C40.7 20.8 43 23.1 43 26V29.5C43 31.2 41.6 32.5 39.9 32.5H9.5C7.8 32.5 6.5 31.2 6.5 29.5V25.5Z"
        fill="#0F172A"
      />
      {/* Twsila electric lime racing stripe & bumper accent */}
      <path
        d="M8.5 25.5H41V28.2H8.5V25.5Z"
        fill="#A6E22E"
      />
      {/* Headlight */}
      <rect x="39.5" y="23" width="3" height="2.4" rx="1.2" fill="#FFFFFF" />
      {/* Wheels */}
      <g className="twsila-wheel-spin">
        <circle cx="14" cy="33" r="5" fill="#0F172A" stroke="#FFFFFF" strokeWidth="1.6" />
        <circle cx="14" cy="33" r="2.1" fill="#A6E22E" />
      </g>
      <g className="twsila-wheel-spin">
        <circle cx="35.5" cy="33" r="5" fill="#0F172A" stroke="#FFFFFF" strokeWidth="1.6" />
        <circle cx="35.5" cy="33" r="2.1" fill="#A6E22E" />
      </g>
    </svg>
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
        <rect x="8" y="3.5" width="16" height="25" rx="6" fill="#0F172A" stroke="${ringColor}" stroke-width="1.8"/>
        <rect x="10.2" y="7.5" width="11.6" height="6.5" rx="2.5" fill="#FFFFFF"/>
        <rect x="11" y="15.5" width="10" height="7" rx="2" fill="#A6E22E"/>
        <rect x="10.2" y="4.8" width="3.2" height="1.5" rx="0.7" fill="#A6E22E"/>
        <rect x="18.6" y="4.8" width="3.2" height="1.5" rx="0.7" fill="#A6E22E"/>
      </svg>
    `;
  } else if (type === 'toktok') {
    innerSvg = `
      <svg width="24" height="24" viewBox="0 0 32 32" fill="none" style="transform:rotate(${headingDeg}deg);transition:transform 0.6s cubic-bezier(0.22,1,0.36,1);">
        <path d="M16 4C20.5 4 23.5 8 23.5 14V24C23.5 26 22 27.5 20 27.5H12C10 27.5 8.5 26 8.5 24V14C8.5 8 11.5 4 16 4Z" fill="#0F172A" stroke="${ringColor}" stroke-width="1.8"/>
        <path d="M11 12.5C11 9.5 13 7.5 16 7.5C19 7.5 21 9.5 21 12.5V22.5H11V12.5Z" fill="#A6E22E"/>
        <rect x="12.5" y="13.5" width="7" height="4.5" rx="1.5" fill="#0F172A"/>
        <circle cx="16" cy="5.8" r="1.4" fill="#FFFFFF"/>
      </svg>
    `;
  } else {
    innerSvg = `
      <svg width="24" height="24" viewBox="0 0 32 32" fill="none" style="transform:rotate(${headingDeg}deg);transition:transform 0.6s cubic-bezier(0.22,1,0.36,1);">
        <rect x="12.5" y="4" width="7" height="24" rx="3.5" fill="#0F172A" stroke="${ringColor}" stroke-width="1.6"/>
        <rect x="8.5" y="9" width="15" height="2.8" rx="1.4" fill="#A6E22E"/>
        <rect x="13.8" y="12" width="4.4" height="8" rx="1.8" fill="#A6E22E"/>
        <circle cx="16" cy="5.8" r="1.5" fill="#FFFFFF"/>
      </svg>
    `;
  }

  return `<div style="width:34px;height:34px;border-radius:9999px;background:rgba(15,23,42,0.92);border:1.5px solid ${ringColor};display:flex;align-items:center;justify-content:center;${halo}">${innerSvg}</div>`;
}
