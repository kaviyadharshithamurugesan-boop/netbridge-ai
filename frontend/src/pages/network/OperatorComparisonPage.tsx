import React from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { OPERATOR_STATS } from '../../data/mockData';
import { HonestyNotice, SectionHeader } from '../../components/ui/Primitives';

export const OperatorComparisonPage: React.FC = () => {
  const techData = OPERATOR_STATS.map((o) => ({
    operator: o.operator,
    ...o.techMix,
  }));

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Carrier Benchmarking"
        title="Operator Comparison"
        subtitle="Side-by-side comparison of Jio, Airtel, Vi and BSNL across hill corridors (demo dataset)."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {OPERATOR_STATS.map((op) => (
          <div key={op.operator} className="nb-card rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <span className="font-display text-2xl font-bold text-ink">{op.operator}</span>
              <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: op.color }} />
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-ink-muted">Avg Signal</span>
                <strong className="tabular-nums text-ink">{op.avgSignalDbm} dBm</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Availability</span>
                <strong className="tabular-nums text-teal-deep">{op.availabilityPct}%</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Hill Reliability</span>
                <strong className="tabular-nums text-ink">{op.hillReliability}%</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Avg Speed</span>
                <strong className="tabular-nums text-ink">{op.avgSpeedMbps} Mbps</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Avg Latency</span>
                <strong className="tabular-nums text-ink">{op.latencyMs} ms</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Dead Zones / 100 km</span>
                <strong className="tabular-nums text-coral-deep">{op.deadZonesPer100km}</strong>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="nb-card rounded-[28px] p-5 sm:p-6">
        <h3 className="font-display text-xl font-bold text-ink">2G / 3G / 4G / 5G / None Technology Mix (%)</h3>
        <div className="mt-4 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={techData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <XAxis dataKey="operator" tick={{ fontSize: 12, fill: '#35503A' }} />
              <YAxis tick={{ fontSize: 11, fill: '#5B6E65' }} />
              <Tooltip />
              <Bar dataKey="5G" stackId="a" fill="#2E6A4E" />
              <Bar dataKey="4G" stackId="a" fill="#5D8463" />
              <Bar dataKey="3G" stackId="a" fill="#8FB39A" />
              <Bar dataKey="2G" stackId="a" fill="#E0C38A" />
              <Bar dataKey="None" stackId="a" fill="#D96B52" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <HonestyNotice>
        Carrier figures represent illustrative hill-corridor demo profiles. In production, NetBridge AI aggregates
        consented community measurements and real drive-test data.
      </HonestyNotice>
    </div>
  );
};
