import React from 'react';
import { Bike, Car } from 'lucide-react';
import { VehicleType } from '../types';

interface VehicleIconProps {
  type: VehicleType;
  className?: string;
}

export const VehicleIcon: React.FC<VehicleIconProps> = ({ type, className = 'w-5 h-5' }) => {
  if (type === 'toktok') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        {/* Auto-rickshaw / Toktok canopy & cabin */}
        <path d="M5 15V9.5C5 7.5 6.5 6 8.5 6H15c2 0 3.5 1.5 4 4l1 5H5Z" />
        <path d="M12 6v5h6.5" />
        <path d="M3.5 15h17" />
        {/* Front & rear wheels */}
        <circle cx="7" cy="17.5" r="2" />
        <circle cx="17.5" cy="17.5" r="2" />
      </svg>
    );
  }

  if (type === 'motorcycle') {
    return <Bike className={className} />;
  }

  return <Car className={className} />;
};
