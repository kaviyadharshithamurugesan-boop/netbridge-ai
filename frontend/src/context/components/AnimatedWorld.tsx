import React from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { useApp } from '../context/AppContext';

/**
 * Continuous Animated Travel World Background.
 * Layered parallax scenery: soft sunlit sky, drifting clouds, flying birds,
 * distant misty peaks, rolling sage hills, swaying trees, winding road,
 * and a continuously walking backpacker.
 *
 * Uses optimized CSS keyframes + GPU-composited transforms so it glides
 * smoothly at 60 FPS without obstructing foreground UI cards.
 */
export const AnimatedWorld: React.FC<{ variant?: 'global' | 'hero' }> = ({ variant = 'global' }) => {
  const { theme } = useApp();
  const { scrollYProgress } = useScroll();
  const peakY = useTransform(scrollYProgress, [0, 1], [0, -32]);
  const hillMidY = useTransform(scrollYProgress, [0, 1], [0, -56]);
  const hillNearY = useTransform(scrollYProgress, [0, 1], [0, -28]);

  if (!theme.showAnimatedWorld && variant === 'global') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background: 'linear-gradient(180deg, var(--bg-cream) 0%, #eff5ed 55%, var(--bg-beige) 100%)',
        }}
      />
    );
  }

  const isHero = variant === 'hero';

  return (
    <div
      aria-hidden="true"
      className={
        isHero
          ? 'pointer-events-none relative h-56 w-full overflow-hidden rounded-[28px] border border-sage-400/20 sm:h-64'
          : 'pointer-events-none fixed inset-0 -z-10 overflow-hidden'
      }
      style={{
        background: isHero
          ? 'linear-gradient(180deg, #EAF3EA 0%, #F6F4E8 48%, #DCECE0 100%)'
          : 'linear-gradient(180deg, var(--bg-cream) 0%, #F0F6EE 48%, #E6EFE3 78%, var(--bg-beige) 100%)',
      }}
    >
      {/* Warm soft morning sun glow */}
      <div
        className="absolute right-[10%] top-[6%] h-44 w-44 rounded-full blur-2xl"
        style={{
          background: 'radial-gradient(circle, rgba(255,244,210,0.88) 0%, rgba(255,244,210,0) 70%)',
        }}
      />
      <svg
        viewBox="0 0 120 120"
        className={`absolute ${isHero ? 'right-10 top-5 h-16 w-16' : 'right-[12%] top-[7%] h-24 w-24'} opacity-75`}
      >
        <circle cx="60" cy="60" r="28" fill="#F9EBC4" />
        <circle cx="60" cy="60" r="40" fill="#F9EBC4" opacity="0.28" />
      </svg>

      {/* Layer 1: Drifting clouds */}
      <div className={`absolute ${isHero ? 'top-6' : 'top-[9%]'} left-0 cloud-slow opacity-75`}>
        <svg width="150" height="48" viewBox="0 0 150 48" fill="none">
          <path
            d="M24 40h96a14 14 0 0 0 2-27.8A20 20 0 0 0 84 10a24 24 0 0 0-46 6 12 12 0 0 0-14 24Z"
            fill="#FFFFFF"
            fillOpacity="0.82"
          />
        </svg>
      </div>
      <div className={`absolute ${isHero ? 'top-14' : 'top-[17%]'} left-0 cloud-medium opacity-60`} style={{ animationDelay: '-18s' }}>
        <svg width="118" height="38" viewBox="0 0 118 38" fill="none">
          <path
            d="M18 32h78a11 11 0 0 0 1-22 16 16 0 0 0-30-3 18 18 0 0 0-34 5 10 10 0 0 0-15 20Z"
            fill="#FFFFFF"
            fillOpacity="0.72"
          />
        </svg>
      </div>
      {!isHero && (
        <div className="absolute left-0 top-[28%] cloud-fast opacity-45" style={{ animationDelay: '-10s' }}>
          <svg width="96" height="30" viewBox="0 0 96 30" fill="none">
            <path
              d="M14 25h64a9 9 0 0 0 2-17.8A13 13 0 0 0 56 6a14 14 0 0 0-28 3 8 8 0 0 0-14 16Z"
              fill="#FFFFFF"
              fillOpacity="0.65"
            />
          </svg>
        </div>
      )}

      {/* Layer 2: Flying birds */}
      <div className={`absolute ${isHero ? 'top-11' : 'top-[15%]'} left-0 bird-fly-1`}>
        <svg width="46" height="18" viewBox="0 0 46 18" fill="none">
          <path className="bird-wing" d="M2 10 Q9 2 14 10 Q19 2 26 10" stroke="#47684C" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          <path className="bird-wing" d="M24 14 Q29 8 33 14 Q37 8 42 14" stroke="#5D8463" strokeWidth="1.4" strokeLinecap="round" fill="none" style={{ animationDelay: '0.15s' }} />
        </svg>
      </div>
      <div className={`absolute ${isHero ? 'top-16' : 'top-[22%]'} left-0 bird-fly-2`}>
        <svg width="28" height="14" viewBox="0 0 28 14" fill="none">
          <path className="bird-wing" d="M2 9 Q8 2 13 9 Q18 2 25 9" stroke="#3E7B78" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </svg>
      </div>

      {/* Layer 3: Distant misty mountains */}
      <motion.svg
        style={isHero ? undefined : { y: peakY }}
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className={`absolute bottom-0 left-0 w-full ${isHero ? 'h-[82%]' : 'h-[48vh]'}`}
      >
        <path
          d="M0,190 L130,115 L250,165 L395,78 L540,148 L700,62 L855,142 L1010,82 L1175,150 L1320,96 L1440,152 L1440,320 L0,320 Z"
          fill="#CFE0D3"
          opacity={isHero ? '0.8' : '0.45'}
        />
        <path
          d="M395,78 L428,108 L404,114 L384,104 L362,116 Z"
          fill="#FFFFFF"
          opacity="0.48"
        />
        <path
          d="M700,62 L738,98 L708,106 L686,94 L662,108 Z"
          fill="#FFFFFF"
          opacity="0.5"
        />
        <path
          d="M1010,82 L1042,110 L1016,116 L995,104 L976,116 Z"
          fill="#FFFFFF"
          opacity="0.42"
        />
      </motion.svg>

      {/* Layer 4: Rolling sage green hills */}
      <motion.svg
        style={isHero ? undefined : { y: hillMidY }}
        viewBox="0 0 1440 260"
        preserveAspectRatio="none"
        className={`absolute bottom-0 left-0 w-full ${isHero ? 'h-[62%]' : 'h-[36vh]'}`}
      >
        <path
          d="M0,120 C210,48 410,170 670,96 C910,30 1180,142 1440,86 L1440,260 L0,260 Z"
          fill="#B2CFB5"
          opacity={isHero ? '0.85' : '0.52'}
        />
      </motion.svg>

      {/* Layer 5: Near warm meadow hill & winding road */}
      <motion.div
        style={isHero ? undefined : { y: hillNearY }}
        className={`absolute bottom-0 left-0 right-0 ${isHero ? 'h-[44%]' : 'h-[26vh]'}`}
      >
        <svg viewBox="0 0 1440 220" preserveAspectRatio="none" className="h-full w-full">
          <path
            d="M0,84 C260,138 490,44 790,104 C1060,158 1240,66 1440,100 L1440,220 L0,220 Z"
            fill="#98BE9B"
            opacity={isHero ? '0.92' : '0.55'}
          />
          {/* Winding beige road */}
          <path
            d="M-20,164 C240,128 450,188 730,152 C1020,116 1220,166 1460,138 L1460,176 C1220,204 1020,154 730,188 C450,222 240,166 -20,200 Z"
            fill="#EFE3CC"
            opacity={isHero ? '0.95' : '0.68'}
          />
          {/* Animated road center dashes */}
          <path
            d="M-20,182 C240,147 450,205 730,170 C1020,135 1220,185 1460,157"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="18 22"
            className="road-dash"
            opacity="0.82"
          />
        </svg>

        {/* Swaying stylized trees along the horizon */}
        <div className="pointer-events-none absolute inset-x-0 bottom-[26%] flex items-end justify-around px-6 opacity-85">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <svg
              key={i}
              width={i % 2 === 0 ? 34 : 26}
              height={i % 2 === 0 ? 52 : 42}
              viewBox="0 0 36 54"
              className={`tree-sway ${isHero ? '' : 'hidden sm:block'}`}
              style={{
                animationDelay: `${i * 0.65}s`,
                transformOrigin: 'bottom center',
                marginBottom: `${(i % 3) * 6}px`,
              }}
            >
              <rect x="16" y="34" width="4" height="18" rx="2" fill="#7D6B53" opacity="0.7" />
              <ellipse cx="18" cy="24" rx="13" ry="15" fill={i % 2 === 0 ? '#5D8463' : '#3E7B78'} opacity={isHero ? '0.88' : '0.52'} />
              <ellipse cx="14" cy="20" rx="6" ry="7" fill="#A3CCA9" opacity="0.45" />
            </svg>
          ))}
        </div>

        {/* Continuously walking backpacker traveller along the road */}
        <div
          className={`pointer-events-none absolute left-0 traveller-track ${
            isHero ? 'bottom-[18%]' : 'bottom-[12%] opacity-80'
          }`}
        >
          <div className="traveller-bob">
            <svg width="46" height="54" viewBox="0 0 46 54" fill="none">
              {/* Ground shadow */}
              <ellipse cx="22" cy="50" rx="10" ry="2.6" fill="#35503A" opacity="0.24" />
              {/* Backpack with natural bounce */}
              <g className="pack-bounce">
                <rect x="7" y="18" width="11" height="16" rx="4" fill="#D96B52" />
                <rect x="8.5" y="21" width="8" height="4" rx="1.5" fill="#F29E88" opacity="0.75" />
                <circle cx="12.5" cy="18" r="2.2" fill="#E6C591" />
              </g>
              {/* Legs */}
              <g className="leg-a">
                <line x1="20" y1="30" x2="20" y2="46" stroke="#2B5B58" strokeWidth="4.2" strokeLinecap="round" />
                <ellipse cx="22" cy="47.5" rx="3.4" ry="1.8" fill="#4E4235" />
              </g>
              <g className="leg-b">
                <line x1="20" y1="30" x2="20" y2="46" stroke="#3E7B78" strokeWidth="4.2" strokeLinecap="round" />
                <ellipse cx="22" cy="47.5" rx="3.4" ry="1.8" fill="#635444" />
              </g>
              {/* Jacket body */}
              <rect x="15" y="17" width="12" height="16" rx="5.5" fill="#3E7B78" />
              {/* Flowing scarf */}
              <path d="M18 19 Q12 20 8 23" stroke="#F4D59D" strokeWidth="3" strokeLinecap="round" />
              {/* Head */}
              <circle cx="21.5" cy="11" r="6.2" fill="#F4CFB2" />
              {/* Explorer cap */}
              <path d="M15.3 10.2 C15.3 5.5 27.6 5.5 27.6 10.2 Z" fill="#47684C" />
              <path d="M22 9.8 L30.5 10.6" stroke="#35503A" strokeWidth="2.2" strokeLinecap="round" />
              {/* Friendly eye */}
              <circle cx="24" cy="11.2" r="1" fill="#23332C" />
              {/* Signal ping sparkle above hat */}
              <path
                d="M31 4 Q35 2 37 6"
                stroke="#3E7B78"
                strokeWidth="1.4"
                strokeLinecap="round"
                fill="none"
                opacity="0.7"
              />
            </svg>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
