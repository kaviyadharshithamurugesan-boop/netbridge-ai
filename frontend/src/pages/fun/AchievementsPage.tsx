import React from 'react';
import { Compass, Crown, Radio, Route, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NetBuddyCard } from '../../components/NetBuddy';
import { SectionHeader } from '../../components/ui/Primitives';

const ICON_MAP = {
  compass: Compass,
  shield: ShieldCheck,
  route: Route,
  radio: Radio,
  crown: Crown,
};

export const AchievementsPage: React.FC = () => {
  const { achievements } = useApp();
  const unlocked = achievements.filter((a) => a.unlocked).length;

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Badges &amp; Celebrations"
        title="Achievements"
        subtitle={`${unlocked} of ${achievements.length} badges unlocked. Keep exploring safely!`}
      />
      <NetBuddyCard
        mood="celebrate"
        size="md"
        message="Woohoo! You have already unlocked First Journey & Safe Traveller. Log one more community report for Network Explorer!"
      />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {achievements.map((b) => {
          const Icon = ICON_MAP[b.icon];
          const pct = Math.min(100, Math.round((b.progress / b.target) * 100));
          return (
            <div
              key={b.id}
              className={`rounded-3xl border p-6 transition ${
                b.unlocked
                  ? 'border-sage-300 bg-gradient-to-br from-sage-100 via-white to-cream shadow-soft'
                  : 'nb-card opacity-90'
              }`}
            >
              <div className="flex items-center justify-between">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                    b.unlocked ? 'bg-teal-muted text-white shadow-sm' : 'bg-beige text-ink-muted'
                  }`}
                >
                  <Icon className="h-6 w-6" />
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase ${
                    b.unlocked ? 'bg-emerald-100 text-emerald-800' : 'bg-beige text-ink-muted'
                  }`}
                >
                  {b.unlocked ? `Unlocked · ${b.unlockedAt}` : `${pct}%`}
                </span>
              </div>
              <h3 className="mt-4 font-display text-xl font-bold text-ink">{b.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-soft">{b.description}</p>
              <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-sage-100">
                <div
                  className={`h-full rounded-full ${b.unlocked ? 'bg-teal-muted' : 'bg-sage-400'}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] font-semibold text-ink-muted">
                Progress: {b.progress} / {b.target}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
