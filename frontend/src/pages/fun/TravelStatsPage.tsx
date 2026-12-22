import React from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CheckCircle2, Compass, Radio, Signal, SignalZero } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { WEEKLY_EXPLORER_DATA } from '../../data/mockData';
import { SectionHeader } from '../../components/ui/Primitives';

export const TravelStatsPage: React.FC = () => {
  const { diary } = useApp();
  const totalKm = Math.round(diary.reduce((acc, d) => acc + d.distanceKm, 132.6));
  const avgAvail = diary.length
    ? Math.round(diary.reduce((acc, d) => acc + d.availabilityPct, 0) / diary.length)
    : 86;

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Explorer Telemetry"
        title="My Travel Statistics"
        subtitle="Track cumulative distance, completed safe journeys, availability and dead zones discovered."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: 'Total Distance', value: `${totalKm} km`, icon: Compass },
          { label: 'Total Journeys', value: `${diary.length + 9}`, icon: CheckCircle2 },
          { label: 'Network Avail.', value: `${avgAvail}%`, icon: Signal },
          { label: 'No-Signal Found', value: '9 zones', icon: SignalZero },
          { label: 'Completed Safely', value: `${diary.length + 9}`, icon: Radio },
        ].map((st) => {
          const Icon = st.icon;
          return (
            <div key={st.label} className="nb-card rounded-3xl p-5">
              <Icon className="h-5 w-5 text-teal-muted" />
              <p className="mt-3 font-display text-2xl font-bold tabular-nums text-ink">{st.value}</p>
              <p className="text-xs text-ink-soft">{st.label}</p>
            </div>
          );
        })}
      </div>

      <div className="nb-card rounded-[28px] p-6">
        <h3 className="font-display text-xl font-bold text-ink">Distance &amp; Signal Availability (This Week)</h3>
        <div className="mt-4 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={WEEKLY_EXPLORER_DATA} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#35503A' }} />
              <YAxis tick={{ fontSize: 11, fill: '#5B6E65' }} />
              <Tooltip />
              <Bar dataKey="km" name="Distance (km)" fill="#7A9E7E" radius={[8, 8, 0, 0]} />
              <Bar dataKey="availability" name="Availability %" fill="#3E7B78" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
