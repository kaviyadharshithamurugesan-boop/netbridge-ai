import React from 'react';
import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { ROUTE_CHALLENGES } from '../../data/mockData';
import { SectionHeader } from '../../components/ui/Primitives';

export const RouteChallengesPage: React.FC = () => (
  <div className="space-y-6">
    <SectionHeader
      eyebrow="Gamified Exploration"
      title="Route Explorer Challenges"
      subtitle="Discover weak-signal zones responsibly and earn Explorer XP while helping fellow travellers."
    />
    <div className="grid gap-4 md:grid-cols-3">
      {ROUTE_CHALLENGES.map((c) => {
        const pct = Math.round((c.progress / c.total) * 100);
        return (
          <div key={c.id} className="nb-card flex flex-col justify-between rounded-3xl p-5">
            <div>
              <div className="flex items-center justify-between">
                <Trophy className="h-5 w-5 text-amber-600" />
                <span className="rounded-full bg-sage-100 px-2.5 py-0.5 text-[10px] font-bold text-teal-deep">
                  {c.reward}
                </span>
              </div>
              <h3 className="mt-3 font-display text-xl font-bold text-ink">{c.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-soft">{c.desc}</p>
              <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-sage-100">
                <div className="h-full rounded-full bg-teal-muted" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-1.5 text-[11px] font-semibold text-ink-muted">
                {c.progress} / {c.total} completed · {c.difficulty}
              </p>
            </div>
            <Link
              to="/community-map"
              className="mt-4 rounded-xl bg-teal-muted py-2.5 text-center text-xs font-bold text-white"
            >
              Contribute &amp; Progress
            </Link>
          </div>
        );
      })}
    </div>
  </div>
);
