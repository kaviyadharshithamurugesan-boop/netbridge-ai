import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { OPERATOR_STATS, SIGNAL_HISTORY_SERIES, WEEKLY_EXPLORER_DATA } from '../../data/mockData';
import { OperatorName } from '../../types';
import { HonestyNotice, SectionHeader } from '../../components/ui/Primitives';

export const NetworkAnalyticsPage: React.FC = () => {
  const [operator, setOperator] = useState<'All' | OperatorName>('All');
  const [dateRange, setDateRange] = useState<'7d' | '30d' | '90d'>('7d');

  const activeOps = operator === 'All' ? OPERATOR_STATS : OPERATOR_STATS.filter((o) => o.operator === operator);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Interactive Visualizations"
        title="Network Analytics"
        subtitle="Filter by operator and date window to inspect signal strength, availability and dead-zone frequency."
      />

      {/* Filter Bar */}
      <div className="nb-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap gap-1.5">
          {(['All', 'Airtel', 'Jio', 'BSNL', 'Vi'] as const).map((op) => (
            <button
              key={op}
              type="button"
              onClick={() => setOperator(op)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                operator === op ? 'bg-teal-muted text-white' : 'bg-sage-50 text-ink-soft hover:bg-sage-100'
              }`}
            >
              {op}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          {(['7d', '30d', '90d'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDateRange(d)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                dateRange === d ? 'bg-sage-600 text-white' : 'bg-beige text-ink-soft'
              }`}
            >
              Last {d}
            </button>
          ))}
        </div>
      </div>

      {/* Signal History Chart */}
      <div className="nb-card rounded-[28px] p-5 sm:p-6">
        <h3 className="font-display text-xl font-bold text-ink">Signal Strength History (dBm)</h3>
        <p className="text-xs text-ink-soft">Corridor profile sampled along hill ascent ({dateRange} window · demo data).</p>
        <div className="mt-4 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={SIGNAL_HISTORY_SERIES} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(71,104,76,0.12)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5B6E65' }} />
              <YAxis domain={[-130, -65]} tick={{ fontSize: 11, fill: '#5B6E65' }} />
              <Tooltip />
              {activeOps.map((op) => (
                <Line
                  key={op.operator}
                  type="monotone"
                  dataKey={op.operator}
                  stroke={op.color}
                  strokeWidth={2.6}
                  dot={{ r: 3.5 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="nb-card rounded-[28px] p-5 sm:p-6">
          <h3 className="font-display text-lg font-bold text-ink">Average Speed &amp; Availability</h3>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activeOps} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <XAxis dataKey="operator" tick={{ fontSize: 11, fill: '#5B6E65' }} />
                <YAxis tick={{ fontSize: 11, fill: '#5B6E65' }} />
                <Tooltip />
                <Bar dataKey="availabilityPct" name="Availability %" fill="#3E7B78" radius={[8, 8, 0, 0]} />
                <Bar dataKey="hillReliability" name="Hill Reliability %" fill="#7A9E7E" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="nb-card rounded-[28px] p-5 sm:p-6">
          <h3 className="font-display text-lg font-bold text-ink">Weekly Safety Score Trend</h3>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={WEEKLY_EXPLORER_DATA} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#5B6E65' }} />
                <YAxis domain={[60, 100]} tick={{ fontSize: 11, fill: '#5B6E65' }} />
                <Tooltip />
                <Area type="monotone" dataKey="safetyScore" name="Safety Score" stroke="#47684C" fill="#C7E2CC" strokeWidth={2.2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <HonestyNotice>Charts visualize demo telemetry &amp; AI baseline predictions to showcase NetBridge AI’s full analytics suite.</HonestyNotice>
    </div>
  );
};
