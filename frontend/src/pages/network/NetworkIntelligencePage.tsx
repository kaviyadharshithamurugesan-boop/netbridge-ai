import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, BrainCircuit, Database, Radio, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { api, ModelMetricsResponse } from '../../services/api';
import { HonestyNotice, SectionHeader, SignalBadge, SourceTag } from '../../components/ui/Primitives';

const BLACKSPOTS = [
  { name: 'Monkey Falls Shadow Canyon', route: 'Valparai Hills', avgDbm: -121, reports: 48, risk: 'Critical' },
  { name: 'Dum Dum Rock Bend', route: 'Kodaikanal Ghat', avgDbm: -120, reports: 37, risk: 'Critical' },
  { name: 'Sholayar Forest Dip', route: 'Valparai Hills', avgDbm: -119, reports: 29, risk: 'High' },
  { name: 'Burliar Hairpin Belt', route: 'Ooty Coonoor Rd', avgDbm: -102, reports: 22, risk: 'Moderate' },
];

const HEATMAP_MATRIX = [
  { zone: 'Plains (0–25 km)', Airtel: 92, Jio: 94, BSNL: 78, Vi: 84 },
  { zone: 'Foothills (25–45 km)', Airtel: 84, Jio: 81, BSNL: 76, Vi: 64 },
  { zone: 'Hairpins (45–65 km)', Airtel: 42, Jio: 39, BSNL: 58, Vi: 22 },
  { zone: 'Forest Ridge (65–85 km)', Airtel: 56, Jio: 49, BSNL: 64, Vi: 31 },
  { zone: 'Hill Town (85–102 km)', Airtel: 91, Jio: 88, BSNL: 86, Vi: 74 },
];

export const NetworkIntelligencePage: React.FC = () => {
  const { activeRoute, currentSegment } = useApp();
  const [liveMetrics, setLiveMetrics] = useState<ModelMetricsResponse | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getModelMetrics()
      .then((res) => {
        if (active) setLiveMetrics(res);
      })
      .catch(() => {
        // Leave empty when backend is offline — never display stale hardcoded metrics as live
      });
    return () => {
      active = false;
    };
  }, []);

  const modelMetricCards = [
    {
      label: 'Precision',
      value: liveMetrics?.precision != null ? liveMetrics.precision.toFixed(4) : '—',
      note: 'Dead-zone class',
    },
    {
      label: 'Recall',
      value: liveMetrics?.recall != null ? liveMetrics.recall.toFixed(4) : '—',
      note: 'Dead-zone class',
    },
    {
      label: 'F1-Score',
      value: liveMetrics?.f1_score != null ? liveMetrics.f1_score.toFixed(4) : '—',
      note: 'Balanced metric',
    },
    {
      label: 'Accuracy',
      value: liveMetrics?.accuracy != null ? `${(liveMetrics.accuracy * 100).toFixed(2)}%` : '—',
      note: liveMetrics?.samples_test != null ? `${liveMetrics.samples_test} test rows` : 'Awaiting backend',
    },
    {
      label: 'MAE',
      value: liveMetrics?.mae_dbm != null ? `${liveMetrics.mae_dbm.toFixed(3)} dBm` : '—',
      note: 'Signal regression',
    },
    {
      label: 'RMSE',
      value: liveMetrics?.rmse_dbm != null ? `${liveMetrics.rmse_dbm.toFixed(3)} dBm` : '—',
      note: 'Signal regression',
    },
  ];

  const heatColor = (val: number) =>
    val >= 80
      ? 'bg-[#CFE7D4] text-[#234B35]'
      : val >= 60
      ? 'bg-[#E2F0EF] text-[#2B5B58]'
      : val >= 40
      ? 'bg-[#FAF0DE] text-[#8A5A20]'
      : 'bg-[#FBEAE5] text-[#9E3E29]';

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="AI Prediction Engine"
        title="Network Intelligence"
        subtitle="Coverage forecasts, network change detection, risk heatmap, blackspot database and model metrics."
        actionTo="/network-analytics"
        actionLabel="Open Full Charts"
      />

      {/* AI Model Evaluation Strip (Real output from backend/ml/pipeline.py run!) */}
      <div className="nb-card rounded-[28px] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#E2F0EF] text-teal-deep">
              <BrainCircuit className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-ink">AI Model Pipeline Evaluation</h3>
              <p className="text-xs text-ink-soft">
                {liveMetrics?.model_name
                  ? `Live output of backend/ml/pipeline.py: ${liveMetrics.model_name}.`
                  : 'Fetching live evaluation output from backend/ml/pipeline.py (never hardcoded).'}
              </p>
            </div>
          </div>
          <SourceTag label="Synthetic Demo Dataset (NOT Real Field Data)" tone="predicted" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {modelMetricCards.map((m) => (
            <div key={m.label} className="rounded-2xl border border-sage-400/15 bg-sage-50/75 p-3.5 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">{m.label}</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-teal-deep">{m.value}</p>
              <p className="text-[10px] text-ink-soft">{m.note}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Network Risk Heatmap */}
      <div className="nb-card rounded-[28px] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-xl font-bold text-ink">Network Risk &amp; Reliability Heatmap (%)</h3>
          <span className="text-xs text-ink-muted">Higher = more reliable connectivity</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-separate border-spacing-2 text-xs">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-ink-muted">
                <th className="px-2 py-1">Corridor Zone</th>
                <th className="px-2 py-1 text-center">Airtel</th>
                <th className="px-2 py-1 text-center">Jio</th>
                <th className="px-2 py-1 text-center">BSNL</th>
                <th className="px-2 py-1 text-center">Vi</th>
              </tr>
            </thead>
            <tbody>
              {HEATMAP_MATRIX.map((row) => (
                <tr key={row.zone}>
                  <td className="rounded-xl bg-white/80 px-3 py-2.5 font-semibold text-ink">{row.zone}</td>
                  {(['Airtel', 'Jio', 'BSNL', 'Vi'] as const).map((op) => (
                    <td key={op} className={`rounded-xl px-3 py-2.5 text-center font-bold tabular-nums ${heatColor(row[op])}`}>
                      {row[op]}%
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Blackspot Database + Alternative Network Suggestion */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="nb-card rounded-[28px] p-5 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex items-center gap-2">
            <Database className="h-5 w-5 text-coral" />
            <h3 className="font-display text-xl font-bold text-ink">Network Blackspot Database</h3>
          </div>
          <div className="space-y-3">
            {BLACKSPOTS.map((bs) => (
              <div key={bs.name} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sage-400/15 bg-white/80 p-3.5">
                <div>
                  <p className="text-sm font-bold text-ink">{bs.name}</p>
                  <p className="text-[11px] text-ink-soft">{bs.route} · {bs.reports} demo reports · Avg {bs.avgDbm} dBm</p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-[10px] font-bold ${
                    bs.risk === 'Critical'
                      ? 'bg-coral-soft text-coral-deep'
                      : bs.risk === 'High'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-sage-100 text-sage-700'
                  }`}
                >
                  {bs.risk}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="nb-card rounded-[28px] p-5">
            <div className="flex items-center gap-2 text-teal-deep">
              <Radio className="h-5 w-5" />
              <h3 className="font-display text-lg font-bold text-ink">Alternative Network Suggestion</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              On <strong className="text-ink">{activeRoute.name}</strong> near{' '}
              <strong className="text-ink">{currentSegment.name}</strong>, our demo model suggests keeping{' '}
              <strong className="text-teal-deep">BSNL</strong> as a secondary SIM for lingering 2G/3G voice coverage
              through hairpins while using <strong className="text-teal-deep">Airtel</strong> for primary data.
            </p>
            <div className="mt-3">
              <SignalBadge quality={currentSegment.quality} showMood />
            </div>
          </div>

          <div className="nb-card rounded-[28px] p-5">
            <div className="flex items-center gap-2 text-amber-800">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-display text-lg font-bold text-ink">Network Change Detection</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              Monitors transitions across 5G → 4G → 3G → 2G → No Signal. Rapid drops trigger pre-emptive alerts before
              data packets time out.
            </p>
            <div className="mt-3 flex gap-2">
              <Link to="/dead-zones" className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-3 py-1.5 text-[11px] font-bold text-teal-deep">
                <Activity className="h-3.5 w-3.5" /> Dead Zone Explorer
              </Link>
              <Link to="/signal-recovery" className="inline-flex items-center gap-1 rounded-full bg-beige px-3 py-1.5 text-[11px] font-bold text-ink">
                <ShieldCheck className="h-3.5 w-3.5" /> Recovery Forecast
              </Link>
            </div>
          </div>
        </div>
      </div>

      <HonestyNotice>
        Predictions shown here come from a synthetic demo dataset. Plug in validated OpenCelliD or consented field
        telemetry CSVs in <code>backend/ml/pipeline.py</code> to train production models.
      </HonestyNotice>
    </div>
  );
};
