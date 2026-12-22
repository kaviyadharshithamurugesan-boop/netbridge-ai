import React from 'react';
import { motion } from 'framer-motion';
import { NetBuddyMood } from '../types';

interface NetBuddyProps {
  mood?: NetBuddyMood;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  message?: string;
  compact?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 56,
  md: 84,
  lg: 118,
  xl: 148,
};

/**
 * NetBuddy — Friendly animated travel companion character.
 * Consistent illustrated design across the entire app, switching
 * seamlessly to a serious, calm posture during Emergency SOS mode.
 */
export const NetBuddyAvatar: React.FC<{ mood: NetBuddyMood; size?: 'sm' | 'md' | 'lg' | 'xl' }> = ({
  mood,
  size = 'md',
}) => {
  const px = SIZE_MAP[size];
  const isEmergency = mood === 'emergency';
  const isWarning = mood === 'warning';
  const isCelebrate = mood === 'celebrate';
  const isMap = mood === 'map';

  const jacketColor = isEmergency ? '#B84B34' : isWarning ? '#3E7B78' : '#47684C';
  const badgeBg = isEmergency ? '#FBEAE5' : isWarning ? '#FAF0DE' : isCelebrate ? '#E0F1E5' : '#E7F3EA';
  const ringColor = isEmergency ? '#D96B52' : isWarning ? '#E0B263' : '#7A9E7E';

  return (
    <motion.div
      animate={
        isCelebrate
          ? { y: [0, -7, 0], rotate: [0, -3, 3, 0] }
          : isWarning
          ? { x: [0, -2, 2, 0] }
          : isEmergency
          ? { scale: [1, 1.03, 1] }
          : { y: [0, -4, 0] }
      }
      transition={{
        duration: isCelebrate ? 1.4 : isWarning ? 2.2 : 3.2,
        repeat: Infinity,
        ease: 'easeInOut',
      }}
      style={{ width: px, height: px }}
      className="relative flex-shrink-0 select-none"
      aria-label={`NetBuddy companion (${mood})`}
    >
      <svg viewBox="0 0 120 120" className="h-full w-full drop-shadow-sm">
        {/* Soft halo backdrop */}
        <circle cx="60" cy="60" r="54" fill={badgeBg} stroke={ringColor} strokeWidth="2.5" strokeOpacity="0.45" />

        {/* Subtle landscape curve */}
        <path d="M16 90 Q60 72 104 90 A46 46 0 0 1 16 90 Z" fill="#C7E2CC" opacity={isEmergency ? 0.35 : 0.75} />

        {/* Explorer backpack behind body */}
        <rect x="28" y="54" width="22" height="32" rx="9" fill={isEmergency ? '#8C3A28' : '#D96B52'} />
        <rect x="31" y="61" width="16" height="7" rx="3" fill="#F5A792" opacity="0.65" />
        <circle cx="39" cy="52" r="4" fill="#F4D59D" />

        {/* Torso / travel jacket */}
        <rect x="42" y="58" width="38" height="34" rx="16" fill={jacketColor} />
        {/* Jacket lapel / strap */}
        <path d="M48 60 L54 88" stroke="#F4D59D" strokeWidth="4" strokeLinecap="round" opacity="0.9" />
        <circle cx="68" cy="73" r="4.5" fill="#F9EBC4" opacity="0.9" />

        {/* Right arm / prop */}
        {isMap ? (
          <g>
            <rect x="73" y="63" width="26" height="20" rx="3" fill="#FAF6EE" stroke="#3E7B78" strokeWidth="2" transform="rotate(-8 86 73)" />
            <path d="M77 74 L84 68 L90 76 L95 70" stroke="#3E7B78" strokeWidth="2" fill="none" strokeLinecap="round" />
          </g>
        ) : isWarning || isEmergency ? (
          <g>
            <circle cx="91" cy="57" r="11" fill={isEmergency ? '#D96B52' : '#E0B263'} />
            <rect x="89.5" y="50" width="3" height="9" rx="1.5" fill="#FFFFFF" />
            <circle cx="91" cy="63" r="1.8" fill="#FFFFFF" />
          </g>
        ) : isCelebrate ? (
          <g>
            <circle cx="94" cy="40" r="4" fill="#E0B263" />
            <circle cx="28" cy="36" r="3.5" fill="#5E9894" />
            <path d="M84 48 L92 46" stroke="#3E7B78" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M78 63 Q89 54 90 48" stroke={jacketColor} strokeWidth="8" strokeLinecap="round" />
          </g>
        ) : (
          <motion.path
            d="M78 66 Q89 60 92 52"
            stroke={jacketColor}
            strokeWidth="8"
            strokeLinecap="round"
            animate={{ rotate: [0, -10, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            style={{ originX: '78px', originY: '66px' }}
          />
        )}

        {/* Scarf */}
        <path d="M44 58 Q61 65 78 58" stroke="#F4D59D" strokeWidth="7" strokeLinecap="round" fill="none" />
        <path d="M45 61 Q39 69 40 76" stroke="#F4D59D" strokeWidth="5.5" strokeLinecap="round" fill="none" />

        {/* Friendly rounded head */}
        <circle cx="61" cy="40" r="20" fill="#F5D3B8" />
        {/* Warm rosy cheeks */}
        {!isEmergency && (
          <>
            <ellipse cx="51" cy="45" rx="3.4" ry="2" fill="#E8A28F" opacity="0.55" />
            <ellipse cx="71" cy="45" rx="3.4" ry="2" fill="#E8A28F" opacity="0.55" />
          </>
        )}

        {/* Explorer hat */}
        <path d="M40 36 C40 18 82 18 82 36 Z" fill={isEmergency ? '#8C3A28' : '#3E7B78'} />
        <rect x="37" y="33" width="48" height="6" rx="3" fill={isEmergency ? '#6E2B1C' : '#2B5B58'} />
        {/* Hat compass emblem */}
        <circle cx="61" cy="28" r="5" fill="#F9EBC4" />
        <path d="M61 25 L62.6 29.4 L61 28.4 L59.4 29.4 Z" fill={isEmergency ? '#B84B34' : '#3E7B78'} />

        {/* Expressive eyes & mouth */}
        <circle cx="53.5" cy="41.5" r="2.6" fill="#23332C" />
        <circle cx="68.5" cy="41.5" r="2.6" fill="#23332C" />
        {!isEmergency && (
          <>
            <circle cx="54.5" cy="40.5" r="0.9" fill="#FFFFFF" />
            <circle cx="69.5" cy="40.5" r="0.9" fill="#FFFFFF" />
          </>
        )}
        {isEmergency || isWarning ? (
          <path d="M55 50 Q61 48 67 50" stroke="#23332C" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        ) : isCelebrate ? (
          <path d="M53 47 Q61 56 69 47 Z" fill="#FFFFFF" stroke="#23332C" strokeWidth="2" />
        ) : (
          <path d="M54 48 Q61 54 68 48" stroke="#23332C" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        )}

        {/* Antenna signal ripple (only non-emergency) */}
        {!isEmergency && (
          <g opacity="0.8">
            <path d="M77 18 Q84 14 88 21" stroke="#3E7B78" strokeWidth="2" strokeLinecap="round" fill="none" />
            <path d="M80 12 Q91 7 96 18" stroke="#7A9E7E" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.65" />
          </g>
        )}
      </svg>
    </motion.div>
  );
};

export const NetBuddyCard: React.FC<NetBuddyProps> = ({
  mood = 'greeting',
  size = 'md',
  message,
  compact = false,
  className = '',
}) => {
  const isEmergency = mood === 'emergency';
  const isWarning = mood === 'warning';

  return (
    <div
      className={`flex items-center gap-4 rounded-3xl border p-4 transition-all ${
        isEmergency
          ? 'border-coral/50 bg-coral-soft/95 shadow-sos'
          : isWarning
          ? 'border-amber-300/70 bg-[#FFF8EA]/95 shadow-soft'
          : 'nb-card'
      } ${className}`}
    >
      <NetBuddyAvatar mood={mood} size={size} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`text-xs font-bold uppercase tracking-wider ${
              isEmergency ? 'text-coral-deep' : isWarning ? 'text-amber-800' : 'text-teal-muted'
            }`}
          >
            {isEmergency ? 'Safety Mode · NetBuddy' : 'NetBuddy Companion'}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              isEmergency
                ? 'bg-coral text-white'
                : isWarning
                ? 'bg-amber-200/80 text-amber-900'
                : 'bg-sage-100 text-sage-700'
            }`}
          >
            {mood.toUpperCase()}
          </span>
        </div>
        {message && (
          <p className={`mt-1 leading-relaxed text-ink ${compact ? 'text-xs' : 'text-sm font-medium'}`}>
            {message}
          </p>
        )}
      </div>
    </div>
  );
};
