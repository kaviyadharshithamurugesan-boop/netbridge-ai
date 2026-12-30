import React, { useState } from 'react';
import { Layers } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { OPERATOR_STATS } from '../../data/mockData';
import { OperatorName } from '../../types';
import { RouteCoverageMap } from '../../components/RouteCoverageMap';
import { SectionHeader, SignalBadge, SourceTag } from '../../components/ui/Primitives';

export const CoverageExplorerPage: React.FC = () => {
  const { activeRoute, sim, setSimSegment } = useApp();
  const [operator, setOperator] = useState<'Best' | OperatorName>('Best');

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Interactive Map Overlays"
        title="Coverage Explorer"
        subtitle="Inspect route segments, confidence scores, and clearly distinguish measured vs predicted data."
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-soft">
          <Layers className="h-4 w-4 text-teal-muted" /> Overlay:
        </span>
        {(['Best', ...OPERATOR_STATS.map((o) => o.operator)] as const).map((op) => (
          <button
            key={op}
            type="button"
            onClick={() => setOperator(op)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              operator === op ? 'bg-teal-muted text-white' : 'bg-white/85 text-ink-soft border border-sage-400/20'
            }`}
          >
            {op}
          </button>
        ))}
      </div>

      <div className="nb-card rounded-[28px] p-5">
        <RouteCoverageMap
          route={activeRoute}
          activeSegmentIndex={sim.segmentIndex}
          selectedOperator={operator}
          height="380px"
          onSelectSegment={(idx) => setSimSegment(idx)}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {activeRoute.segments.map((s) => {
          const eff = operator === 'Best' ? { quality: s.quality, dbm: s.signalDbm, tech: s.tech } : s.operatorScores[operator];
          return (
            <div key={s.id} className="nb-card rounded-3xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-bold text-ink">{s.name}</h3>
                <SignalBadge quality={eff.quality} />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <SourceTag label={s.source} tone={s.source.includes('Measured') ? 'measured' : 'predicted'} />
                <SourceTag
                  label={eff.quality === 'insufficient_data' ? 'No verified reading' : `Conf ${Math.round(s.confidence * 100)}%`}
                  tone="demo"
                />
                <SourceTag label={`${s.startKm}–${s.endKm} km`} tone="gpsfree" />
              </div>
              <p className="mt-2 text-xs text-ink-soft">
                {eff.quality === 'insufficient_data'
                  ? `No reading · Elevation ${s.elevationM} m. ${s.note}`
                  : `${eff.tech} · ${eff.dbm != null ? `${eff.dbm} dBm` : 'No reading'} · Elevation ${s.elevationM} m. ${s.note}`}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
