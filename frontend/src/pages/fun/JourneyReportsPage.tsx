import React from 'react';
import { Download, FileBarChart2, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SectionHeader } from '../../components/ui/Primitives';

export const JourneyReportsPage: React.FC = () => {
  const { diary, activeRoute } = useApp();

  const downloadJson = (filename: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Exportable Summaries"
        title="Journey Network &amp; Safety Reports"
        subtitle="Download structured JSON reports summarizing coverage, dead zones and safety checkpoints."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {diary.map((item) => (
          <div key={item.id} className="nb-card rounded-3xl p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sage-100 text-teal-deep">
                  <FileBarChart2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-ink">{item.title}</h3>
                  <p className="text-[11px] text-ink-muted">{item.routeName} · {item.date}</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-800">
                <ShieldCheck className="h-3 w-3" /> Completed
              </span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-sage-50 p-3 text-center text-xs">
              <div><strong className="block text-ink">{item.distanceKm} km</strong><span className="text-[10px] text-ink-muted">Distance</span></div>
              <div><strong className="block text-teal-deep">{item.availabilityPct}%</strong><span className="text-[10px] text-ink-muted">Availability</span></div>
              <div><strong className="block text-coral-deep">{item.deadZonesCrossed}</strong><span className="text-[10px] text-ink-muted">Dead Zones</span></div>
            </div>
            <button
              type="button"
              onClick={() => downloadJson(`netbridge-report-${item.id}.json`, { ...item, gpsUsed: false, activeCorridorNote: activeRoute.name })}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-sage-400/25 bg-white py-2.5 text-xs font-bold text-teal-deep hover:bg-sage-50"
            >
              <Download className="h-4 w-4" /> Download JSON Report
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
