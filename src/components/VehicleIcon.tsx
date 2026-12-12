import React, { useId } from 'react';
import { VehicleType } from '../types';

interface VehicleIconProps {
  type: VehicleType;
  className?: string;
  selected?: boolean;
  interactive?: boolean;
}

/**
 * Custom 3D-styled white / black / lime-green (#A6E22E) studio vector illustrations
 * for Twsila's three vehicle classes: Car (سيارة), Motorcycle (موتوسيكل), and Tuk-Tuk (توكتوك).
 */
export const VehicleIcon: React.FC<VehicleIconProps> = ({
  type,
  className = 'w-6 h-6',
  selected = false,
  interactive = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const wrapperClass = [
    'inline-flex items-center justify-center relative shrink-0',
    interactive ? 'twsila-vehicle-art' : '',
    selected ? 'twsila-vehicle-cruise' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (type === 'toktok') {
    const bodyGrad = `tt-body-${uid}`;
    const glassGrad = `tt-glass-${uid}`;
    const limeGrad = `tt-lime-${uid}`;
    return (
      <svg
        viewBox="0 0 64 56"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={wrapperClass}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bodyGrad} x1="12" y1="10" x2="48" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="65%" stopColor="#EEF2F6" />
            <stop offset="100%" stopColor="#DCE3EB" />
          </linearGradient>
          <linearGradient id={glassGrad} x1="34" y1="16" x2="48" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id={limeGrad} x1="12" y1="12" x2="50" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#BCEF4A" />
            <stop offset="100%" stopColor="#8FD11A" />
          </linearGradient>
        </defs>

        {/* Ground shadow */}
        <ellipse
          cx="32"
          cy="48"
          rx="22"
          ry="4.2"
          fill={selected ? '#A6E22E' : '#0F172A'}
          fillOpacity={selected ? 0.32 : 0.12}
        />

        {/* 3D White Cab Shell */}
        <path
          d="M13 36V19.5C13 13.7 17.7 9 23.5 9H39.5C44.4 9 48.6 12.2 50 16.9L53.5 31.2C54 33.4 52.3 36 50 36H13Z"
          fill={`url(#${bodyGrad})`}
          stroke="#0F172A"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Black & Lime Canopy Roof */}
        <path
          d="M15.5 16.5C16.8 12.1 20.6 9 25 9H39.2C43.2 9 46.7 11.4 48.2 15L49 17.2H15.2L15.5 16.5Z"
          fill="#0F172A"
        />
        <path
          d="M19.5 11.6H38.5C41.2 11.6 43.6 12.9 45 14.9H18C18.4 13.6 19 12.5 19.5 11.6Z"
          fill={`url(#${limeGrad})`}
        />

        {/* Side Cabin Opening & Dark Smoked Windshield */}
        <path
          d="M36 18.5H47.6L50 28.5H36V18.5Z"
          fill={`url(#${glassGrad})`}
          stroke="#0F172A"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M38.5 20.5H43.5L41.5 27H38.5V20.5Z" fill="#FFFFFF" fillOpacity="0.2" />
        <rect x="17" y="19.5" width="14.5" height="9" rx="2.6" fill="#0F172A" />
        <rect x="18.6" y="21" width="11.2" height="5.6" rx="1.6" fill="#334155" />

        {/* Side Twsila Lime Stripe + Glossy White Fender Skirt */}
        <path
          d="M10.5 34.5C10.5 32.3 12.3 30.5 14.5 30.5H51.5C53.7 30.5 55.5 32.3 55.5 34.5V37.2C55.5 38.9 54.1 40.2 52.5 40.2H13.5C11.8 40.2 10.5 38.9 10.5 37.2V34.5Z"
          fill={`url(#${limeGrad})`}
          stroke="#0F172A"
          strokeWidth="2"
        />
        <path d="M15 33.2H49" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="1.4" strokeLinecap="round" />

        {/* Front Headlight */}
        <circle cx="52.5" cy="28" r="2.7" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.6" />
        <circle cx="52.8" cy="28" r="1.2" fill="#A6E22E" />

        {/* Rear & Front 3D Wheels */}
        <g className="twsila-wheel-spin">
          <circle cx="19" cy="42" r="6.4" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="19" cy="42" r="2.6" fill="#A6E22E" />
        </g>
        <g className="twsila-wheel-spin">
          <circle cx="46" cy="42" r="6.4" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="46" cy="42" r="2.6" fill="#A6E22E" />
        </g>
      </svg>
    );
  }

  if (type === 'motorcycle') {
    const bodyGrad = `mc-body-${uid}`;
    const limeGrad = `mc-lime-${uid}`;
    return (
      <svg
        viewBox="0 0 64 56"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={wrapperClass}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bodyGrad} x1="16" y1="18" x2="48" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="70%" stopColor="#E9EEF4" />
            <stop offset="100%" stopColor="#CBD5E1" />
          </linearGradient>
          <linearGradient id={limeGrad} x1="20" y1="20" x2="46" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C1F252" />
            <stop offset="100%" stopColor="#8FD11A" />
          </linearGradient>
        </defs>

        <ellipse
          cx="32"
          cy="48"
          rx="22"
          ry="4"
          fill={selected ? '#A6E22E' : '#0F172A'}
          fillOpacity={selected ? 0.32 : 0.12}
        />

        {/* Rear & Front Wheels */}
        <g className="twsila-wheel-spin">
          <circle cx="15.5" cy="39.5" r="7.8" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.2" />
          <circle cx="15.5" cy="39.5" r="3.2" fill="#A6E22E" />
        </g>
        <g className="twsila-wheel-spin">
          <circle cx="48.5" cy="39.5" r="7.8" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.2" />
          <circle cx="48.5" cy="39.5" r="3.2" fill="#A6E22E" />
        </g>

        {/* Swingarm & Engine Block */}
        <path
          d="M15.5 38.5L28 36L35 28H23.5L15.5 38.5Z"
          fill="#0F172A"
          stroke="#0F172A"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <rect x="24" y="30" width="9" height="5.5" rx="2" fill="#334155" />

        {/* Glossy White Fairing + Lime Tank Accent */}
        <path
          d="M21 27C23.5 21.5 31.5 19.5 39 21.5L46.5 26.5L39 31.5H23.5L21 27Z"
          fill={`url(#${bodyGrad})`}
          stroke="#0F172A"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M27.5 23.2C31.5 22 36.2 22.4 40 24.5L37.2 28.4H26.5L27.5 23.2Z"
          fill={`url(#${limeGrad})`}
          stroke="#0F172A"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />

        {/* Black Ergonomic Saddle */}
        <path
          d="M12.5 25.5C15 23.8 20 23.8 24.5 26.8H14.5C12.5 26.8 11.6 26.1 12.5 25.5Z"
          fill="#0F172A"
          stroke="#0F172A"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />

        {/* Front Fork & Handlebars */}
        <path
          d="M38.5 16.5L44 18.8L48.5 38.5"
          stroke="#0F172A"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M35.5 16.5H40.5" stroke="#0F172A" strokeWidth="3.2" strokeLinecap="round" />

        {/* LED Headlight */}
        <ellipse cx="47.2" cy="24.5" rx="3.4" ry="2.8" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.8" />
        <circle cx="47.6" cy="24.5" r="1.4" fill="#A6E22E" />
      </svg>
    );
  }

  // Sedan / Car (3D White + Deep Black Cabin Glass + Twsila Lime-Green Accent)
  const bodyGrad = `car-body-${uid}`;
  const roofGrad = `car-roof-${uid}`;
  const glassGrad = `car-glass-${uid}`;
  const limeGrad = `car-lime-${uid}`;
  return (
    <svg
      viewBox="0 0 72 54"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={wrapperClass}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bodyGrad} x1="10" y1="20" x2="62" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#EFF3F8" />
          <stop offset="100%" stopColor="#D7E0EA" />
        </linearGradient>
        <linearGradient id={roofGrad} x1="18" y1="10" x2="50" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <linearGradient id={glassGrad} x1="22" y1="13" x2="48" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id={limeGrad} x1="10" y1="30" x2="62" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C1F252" />
          <stop offset="100%" stopColor="#94D61E" />
        </linearGradient>
      </defs>

      {/* Soft lime/charcoal ground shadow */}
      <ellipse
        cx="36"
        cy="45.5"
        rx="26.5"
        ry="4.2"
        fill={selected ? '#A6E22E' : '#0F172A'}
        fillOpacity={selected ? 0.34 : 0.13}
      />

      {/* Sculpted 3D White Roof & Cabin */}
      <path
        d="M17.5 25L23.5 14C24.7 11.8 27 10.5 29.5 10.5H43.5C46.3 10.5 48.8 12 50 14.5L55.2 25H17.5Z"
        fill={`url(#${roofGrad})`}
        stroke="#0F172A"
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* Deep Charcoal Tinted Windows with Crisp Reflection */}
      <path
        d="M21.5 23.5L25.5 15.2C26.2 13.8 27.5 13 29 13H35.5V23.5H21.5Z"
        fill={`url(#${glassGrad})`}
      />
      <path
        d="M38.2 13H43C44.6 13 46 13.8 46.8 15.2L51.2 23.5H38.2V13Z"
        fill={`url(#${glassGrad})`}
      />
      <path d="M25 22L28 15H31.5L28.5 22H25Z" fill="#FFFFFF" fillOpacity="0.16" />

      {/* Main White Sedan Body */}
      <path
        d="M8.5 29.5C8.5 26 11.3 23.5 14.8 23.5H56.5C60.8 23.5 64 26.8 64 31V35.2C64 37.5 62.1 39.2 59.8 39.2H12.5C10.3 39.2 8.5 37.5 8.5 35.2V29.5Z"
        fill={`url(#${bodyGrad})`}
        stroke="#0F172A"
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* Signature Twsila #A6E22E Lime-Green Side Trim & Bumper Accent */}
      <path
        d="M11 31.2H61.5V34.6H11V31.2Z"
        fill={`url(#${limeGrad})`}
        stroke="#0F172A"
        strokeWidth="1.2"
      />
      {/* White Top Highlight Ridge */}
      <path d="M15 26.5H54" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />

      {/* Door Handles & Side Mirror */}
      <rect x="29" y="27.5" width="4.5" height="1.8" rx="0.9" fill="#0F172A" />
      <rect x="42" y="27.5" width="4.5" height="1.8" rx="0.9" fill="#0F172A" />
      <rect x="49.5" y="21.2" width="4.8" height="3" rx="1.4" fill="#0F172A" />

      {/* LED Headlight & Tail Light */}
      <rect x="57.8" y="27.2" width="5" height="3.2" rx="1.4" fill="#A6E22E" stroke="#0F172A" strokeWidth="1.2" />
      <rect x="9.2" y="27.8" width="3.6" height="2.6" rx="1" fill="#0F172A" />

      {/* 3D Alloy Wheels */}
      <g className="twsila-wheel-spin">
        <circle cx="20.5" cy="39.5" r="6.8" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.2" />
        <circle cx="20.5" cy="39.5" r="2.8" fill="#A6E22E" />
      </g>
      <g className="twsila-wheel-spin">
        <circle cx="51.5" cy="39.5" r="6.8" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.2" />
        <circle cx="51.5" cy="39.5" r="2.8" fill="#A6E22E" />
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
