import React from 'react';
import { Palette } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ThemeSettings } from '../../types';
import { SectionHeader } from '../../components/ui/Primitives';

const PALETTES: Array<{ id: ThemeSettings['palette']; name: string; desc: string; swatches: string[] }> = [
  { id: 'cream', name: 'Soft Cream & Sage', desc: 'Warm editorial signature theme', swatches: ['#FAF6EE', '#7A9E7E', '#3E7B78', '#D96B52'] },
  { id: 'mist', name: 'Misty Teal Valley', desc: 'Cool eucalyptus mountain breeze', swatches: ['#F3F7F6', '#5C918D', '#2C7370', '#D96B52'] },
  { id: 'meadow', name: 'Sunlit Meadow Green', desc: 'Fresh botanical daylight palette', swatches: ['#F7F9F2', '#729C68', '#427D70', '#D96B52'] },
  { id: 'sand', name: 'Warm Sand & Pine', desc: 'Calm beige trail journal mood', swatches: ['#FBF5EA', '#8A9C76', '#4C7D78', '#D96B52'] },
];

export const ThemeSettingsPage: React.FC = () => {
  const { theme, updateTheme } = useApp();

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Visual Personalization &amp; Accessibility"
        title="Theme &amp; Motion Settings"
        subtitle="Light-theme natural palettes designed for daylight outdoor readability and calm travel safety."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {PALETTES.map((p) => {
          const active = theme.palette === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => updateTheme({ palette: p.id })}
              className={`nb-card rounded-3xl p-5 text-left transition ${
                active ? 'ring-2 ring-teal-muted' : 'hover:border-teal-muted/40'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Palette className="h-4 w-4 text-teal-muted" />
                  <h3 className="font-display text-lg font-bold text-ink">{p.name}</h3>
                </div>
                {active && (
                  <span className="rounded-full bg-teal-muted px-2.5 py-0.5 text-[10px] font-bold text-white">Active</span>
                )}
              </div>
              <p className="mt-1 text-xs text-ink-soft">{p.desc}</p>
              <div className="mt-4 flex gap-2">
                {p.swatches.map((hex) => (
                  <span key={hex} className="h-8 flex-1 rounded-xl border border-ink/10" style={{ backgroundColor: hex }} />
                ))}
              </div>
            </button>
          );
        })}
      </div>

      <div className="nb-card space-y-3 rounded-[28px] p-6">
        {[
          { key: 'reducedMotion' as const, label: 'Reduced Motion Mode', desc: 'Pauses clouds, birds, swaying trees and walking animations for accessibility & battery savings.' },
          { key: 'showAnimatedWorld' as const, label: 'Continuous Animated Travel World', desc: 'Show layered moving hills, winding road, clouds, birds & walking traveller.' },
          { key: 'showNetBuddy' as const, label: 'Show NetBuddy Companion', desc: 'Display friendly animated travel buddy messages across dashboard & modules.' },
          { key: 'showDemoBanner' as const, label: 'Show Demo Mode Notice Bar', desc: 'Display the transparent header strip explaining GPS-free demo data.' },
        ].map((item) => (
          <label key={item.key} className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl bg-sage-50/70 p-4">
            <div>
              <p className="text-sm font-bold text-ink">{item.label}</p>
              <p className="text-xs text-ink-soft">{item.desc}</p>
            </div>
            <input
              type="checkbox"
              checked={theme[item.key]}
              onChange={(e) => updateTheme({ [item.key]: e.target.checked })}
              className="h-5 w-5 accent-[#3E7B78]"
            />
          </label>
        ))}
      </div>
    </div>
  );
};
