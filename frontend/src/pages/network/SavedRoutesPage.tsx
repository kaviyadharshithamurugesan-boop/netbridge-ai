import React from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Clock, Navigation, ShieldCheck, SignalZero } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SectionHeader } from '../../components/ui/Primitives';

export const SavedRoutesPage: React.FC = () => {
  const { routes, toggleSaveRoute, setActiveRouteId } = useApp();
  const saved = routes.filter((r) => r.saved);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Offline Cached Corridors"
        title="Saved Routes &amp; Comparison"
        subtitle="Compare previously travelled routes side by side and launch cached coverage reports."
        actionTo="/route-planner"
        actionLabel="Plan New Route"
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {saved.map((rt) => (
          <div key={rt.id} className="nb-card flex flex-col justify-between rounded-3xl p-5">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-muted">
                  <Bookmark className="h-3.5 w-3.5 fill-current" /> Saved
                </span>
                <button
                  type="button"
                  onClick={() => toggleSaveRoute(rt.id)}
                  className="text-[11px] font-semibold text-ink-muted hover:text-coral-deep"
                >
                  Remove
                </button>
              </div>
              <h3 className="mt-2 font-display text-lg font-bold text-ink">{rt.name}</h3>
              <p className="text-xs text-ink-soft">{rt.terrain}</p>
              <div className="mt-4 space-y-2 text-xs text-ink-soft">
                <div className="flex justify-between">
                  <span className="inline-flex items-center gap-1"><Navigation className="h-3.5 w-3.5" /> Distance</span>
                  <strong className="text-ink">{rt.distanceKm} km</strong>
                </div>
                <div className="flex justify-between">
                  <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> ETA</span>
                  <strong className="text-ink">{rt.etaMinutes} min</strong>
                </div>
                <div className="flex justify-between">
                  <span className="inline-flex items-center gap-1"><SignalZero className="h-3.5 w-3.5 text-coral" /> Dead Zones</span>
                  <strong className="text-coral-deep">{rt.deadZoneCount}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-sage-600" /> Safety Score</span>
                  <strong className="text-teal-deep">{rt.safetyScore}/100</strong>
                </div>
              </div>
            </div>
            <Link
              to="/route-planner"
              onClick={() => setActiveRouteId(rt.id)}
              className="mt-5 rounded-xl bg-teal-muted py-2.5 text-center text-xs font-bold text-white transition hover:bg-teal-deep"
            >
              Open on Route Map
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
};
