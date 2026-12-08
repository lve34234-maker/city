import React from 'react';
import { FpsWeaponId } from '../types/city';

interface FpsWeaponSilhouetteProps {
  id: FpsWeaponId;
  className?: string;
}

export const FpsWeaponSilhouette: React.FC<FpsWeaponSilhouetteProps> = ({
  id,
  className = 'w-9 h-5',
}) => {
  switch (id) {
    case 'pistol':
      return (
        <svg viewBox="0 0 36 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 6h21v4H13l-2 7H6l2-7H5V6Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M13 10h4l-.8 3h-3.6" />
          <path d="M26 7h4" />
        </svg>
      );
    case 'smg':
      return (
        <svg viewBox="0 0 42 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 9h5l2-2h14v4H11l-2 4H6l1-4H4V9Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M25 7.5h12v3H25V7.5Z" fill="currentColor" fillOpacity="0.3" />
          <path d="M17 11l2.2 6h2.8l-2-6" />
          <path d="M22 11v3.2" />
        </svg>
      );
    case 'rifle':
      return (
        <svg viewBox="0 0 42 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 9h9v4l-5 2v-4H3V9Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M12 8h16v4H12V8Z" fill="currentColor" fillOpacity="0.25" />
          <path d="M16 5h5v3h-5V5Z" />
          <path d="M20 12l2 6h3l-1.5-6" />
          <path d="M28 9.5h11" />
          <path d="M25 12v3.5" />
        </svg>
      );
    case 'shotgun':
      return (
        <svg viewBox="0 0 42 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10l8-2h11v4H12l-4 5H4l2-5H3v-2Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M22 8.5h17" />
          <path d="M22 11h14" />
          <path d="M24 10.5h7v2.5h-7v-2.5Z" fill="currentColor" fillOpacity="0.35" />
        </svg>
      );
    case 'sniper':
      return (
        <svg viewBox="0 0 44 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 10l9-1.5h13v3H12l-4 4H4l2-4H2v-1.5Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M13 5h10v2.5H13V5Z" fill="currentColor" fillOpacity="0.3" />
          <path d="M15 7.5v1M21 7.5v1" />
          <path d="M24 9.5h18" />
          <path d="M40 8v3" />
          <path d="M28 11.5l-2 4.5M30 11.5l2 4.5" />
        </svg>
      );
    case 'grenade_launcher':
      return (
        <svg viewBox="0 0 42 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10h7l2 5H9l-2-3H3v-2Z" fill="currentColor" fillOpacity="0.22" />
          <circle cx="17.5" cy="10.5" r="4.5" fill="currentColor" fillOpacity="0.26" />
          <circle cx="17.5" cy="10.5" r="1.4" />
          <path d="M22 8.5h14v4H22" fill="currentColor" fillOpacity="0.2" />
          <path d="M27 12.5v4" />
        </svg>
      );
    case 'rpg':
      return (
        <svg viewBox="0 0 42 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 9h26v3H4V9Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M30 8.5l8 2-8 2v-4Z" fill="currentColor" fillOpacity="0.35" />
          <path d="M14 12l-1 5M21 12l-1 5" />
          <path d="M3 8v5" />
        </svg>
      );
    case 'minigun':
      return (
        <svg viewBox="0 0 42 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="7" width="14" height="7" rx="1.5" fill="currentColor" fillOpacity="0.24" />
          <path d="M9 7V4.5h9V7" />
          <path d="M18 8h20M18 10.5h20M18 13h20" />
          <path d="M27 7.5v6M34 7.5v6" />
        </svg>
      );
    case 'flamethrower':
      return (
        <svg viewBox="0 0 42 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="10" width="9" height="5" rx="2" fill="currentColor" fillOpacity="0.28" />
          <path d="M10 8h18v3H10V8Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M28 9.5h6" />
          <path d="M35 8c2 .5 4 1.5 4 2.5s-2 2-4 2.5c1-1.5 1-3.5 0-5Z" fill="currentColor" fillOpacity="0.35" />
        </svg>
      );
    case 'railgun_fps':
      return (
        <svg viewBox="0 0 42 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 9l8-2h8v6h-8l-2 4H6l2-4H4V9Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M20 7.5h18M20 12.5h18" />
          <path d="M23 10h13" strokeDasharray="2 2" />
          <path d="M14 5h6v2h-6z" />
        </svg>
      );
    case 'plasma_pistol':
      return (
        <svg viewBox="0 0 38 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 7h22l3 3-3 2H14l-2 5H7l2-5H5V7Z" fill="currentColor" fillOpacity="0.24" />
          <circle cx="17" cy="9.5" r="2" fill="currentColor" fillOpacity="0.45" />
          <path d="M31 8.5l4 1-4 1" />
        </svg>
      );
    case 'shockwave_cannon':
      return (
        <svg viewBox="0 0 42 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8h16v4H4V8Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M20 7l9-2v10l-9-2V7Z" fill="currentColor" fillOpacity="0.3" />
          <path d="M32 6.5c2 2 2 5 0 7M36 5c2.5 3 2.5 7 0 10" />
        </svg>
      );
  }
};
