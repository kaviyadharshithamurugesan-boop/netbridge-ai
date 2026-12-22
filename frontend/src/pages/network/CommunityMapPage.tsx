import React, { useState } from 'react';
import { Award, Globe, Plus, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { OperatorName, SignalQuality } from '../../types';
import { RouteCoverageMap } from '../../components/RouteCoverageMap';
import { HonestyNotice, SectionHeader, SignalBadge } from '../../components/ui/Primitives';

export const CommunityMapPage: React.FC = () => {
  const {
    communityReports,
    activeRoute,
    privacy,
    updatePrivacy,
    addCommunityReport,
    currentSegment,
  } = useApp();

  const [operator, setOperator] = useState<OperatorName>('Airtel');
  const [tech, setTech] = useState('4G');
  const [quality, setQuality] = useState<SignalQuality>('moderate');
  const [areaLabel, setAreaLabel] = useState(currentSegment.name);
  const [signalDbm, setSignalDbm] = useState(-92);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!privacy.communityDataConsent) {
      setNotice('Please enable Community Data Consent first to protect your privacy.');
      return;
    }
    addCommunityReport({
      contributor: 'You (Explorer)',
      operator,
      tech,
      signalDbm: quality === 'no_signal' ? null : signalDbm,
      quality,
      throughputMbps: quality === 'excellent' ? 54 : quality === 'moderate' ? 12 : quality === 'weak' ? 1.2 : 0,
      latencyMs: quality === 'no_signal' ? null : quality === 'excellent' ? 24 : 58,
      packetLossPct: quality === 'no_signal' ? 100 : quality === 'weak' ? 8.5 : 0.7,
      areaLabel: areaLabel.trim() || currentSegment.name,
      dataQuality: 'Community Submitted',
      approxLat: Number(currentSegment.lat.toFixed(2)),
      approxLng: Number(currentSegment.lng.toFixed(2)),
    });
    setNotice('Report added using rounded approximate cell area (~1.1 km grid).');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Crowd-Sourced Network Mapping"
        title="Community Network Map"
        subtitle="Consent-first community signal reports that sharpen coverage predictions for fellow travellers."
      />

      <div className="nb-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex items-center gap-2.5 text-xs">
          <ShieldCheck className="h-5 w-5 text-teal-muted" />
          <div>
            <p className="font-bold text-ink">Explicit User Consent Required</p>
            <p className="text-ink-soft">No personal identity or precise GPS coordinates are collected.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => updatePrivacy({ communityDataConsent: !privacy.communityDataConsent })}
          className={`rounded-full px-4 py-2 text-xs font-bold ${
            privacy.communityDataConsent ? 'bg-teal-muted text-white' : 'bg-beige text-ink-soft'
          }`}
        >
          {privacy.communityDataConsent ? 'Consent Enabled' : 'Enable Consent'}
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="nb-card rounded-[28px] p-4">
            <RouteCoverageMap route={activeRoute} height="290px" />
          </div>

          <div className="space-y-2.5">
            {communityReports.map((r) => (
              <div key={r.id} className="nb-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink">{r.areaLabel}</span>
                    <span className="rounded-full bg-beige px-2 py-0.5 text-[10px] font-semibold text-ink-soft">
                      {r.dataQuality}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-soft">
                    {r.contributor} · {r.operator} {r.tech} · {r.signalDbm ? `${r.signalDbm} dBm` : 'No signal'} ·{' '}
                    {r.timestamp}
                  </p>
                  <p className="text-[10px] text-ink-muted">
                    Throughput: {r.throughputMbps ?? '—'} Mbps · Latency: {r.latencyMs ?? '—'} ms · Loss:{' '}
                    {r.packetLossPct ?? '—'}%
                  </p>
                </div>
                <SignalBadge quality={r.quality} />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <form onSubmit={handleSubmit} className="nb-card rounded-[28px] p-5">
            <div className="flex items-center gap-2 font-display text-lg font-bold text-ink">
              <Plus className="h-5 w-5 text-teal-muted" /> Contribute Measurement
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-bold text-ink-muted">Approximate Area / Landmark</label>
                <input
                  value={areaLabel}
                  onChange={(e) => setAreaLabel(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 outline-none focus:border-teal-muted"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-ink-muted">Operator</label>
                  <select
                    value={operator}
                    onChange={(e) => setOperator(e.target.value as OperatorName)}
                    className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5"
                  >
                    <option>Airtel</option>
                    <option>Jio</option>
                    <option>BSNL</option>
                    <option>Vi</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-ink-muted">Tech</label>
                  <select
                    value={tech}
                    onChange={(e) => setTech(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5"
                  >
                    <option>5G</option>
                    <option>4G</option>
                    <option>3G</option>
                    <option>2G</option>
                    <option>None</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold text-ink-muted">Signal Quality</label>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as SignalQuality)}
                  className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5"
                >
                  <option value="excellent">Excellent</option>
                  <option value="moderate">Moderate</option>
                  <option value="weak">Weak</option>
                  <option value="no_signal">No Signal</option>
                </select>
              </div>
              {quality !== 'no_signal' && (
                <div>
                  <label className="font-bold text-ink-muted">Approx. Signal (dBm): {signalDbm}</label>
                  <input
                    type="range"
                    min={-120}
                    max={-60}
                    value={signalDbm}
                    onChange={(e) => setSignalDbm(Number(e.target.value))}
                    className="w-full accent-[#3E7B78]"
                  />
                </div>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-teal-muted py-2.5 font-bold text-white transition hover:bg-teal-deep"
              >
                Submit Privacy-Safe Report
              </button>
              {notice && <p className="text-[11px] font-semibold text-teal-deep">{notice}</p>}
            </div>
          </form>

          <div className="nb-card rounded-[28px] p-5">
            <div className="flex items-center gap-2 font-display text-base font-bold text-ink">
              <Award className="h-5 w-5 text-amber-600" /> Top Contributors (Demo)
            </div>
            <div className="mt-3 space-y-2 text-xs">
              {[
                { name: 'Priya N.', count: 42 },
                { name: 'Surya K.', count: 31 },
                { name: 'Ananya M.', count: 27 },
              ].map((c, idx) => (
                <div key={c.name} className="flex items-center justify-between rounded-xl bg-sage-50 px-3 py-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-ink">
                    <Globe className="h-3.5 w-3.5 text-teal-muted" /> #{idx + 1} {c.name}
                  </span>
                  <span className="text-ink-muted">{c.count} reports</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <HonestyNotice>
        Coordinates are rounded to 2 decimal places (~1.1 km grid) before storage for privacy minimization.
      </HonestyNotice>
    </div>
  );
};
