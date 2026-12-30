import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, ExternalLink, RefreshCw, ShieldAlert } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { HonestyNotice, SectionHeader } from '../../components/ui/Primitives';

const STATUS_STYLE: Record<string, string> = {
  Sending: 'bg-sky-50 text-sky-800 border-sky-200',
  Sent: 'bg-[#E2F0EF] text-teal-deep border-teal-muted/30',
  Delivered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-900 border-amber-300',
  Failed: 'bg-coral-soft text-coral-deep border-coral/40',
};

export const EmergencyHistoryPage: React.FC = () => {
  const { alerts, retryPendingAlerts, retrySingleAlert } = useApp();
  const pending = alerts.filter((a) => a.status === 'Pending' || a.status === 'Failed').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionHeader
          eyebrow="Audit &amp; Retry Queue"
          title="Emergency History"
          subtitle="Every SOS, pre-emptive alert, check-in and network-restored notice with honest delivery statuses."
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void retryPendingAlerts()}
            className="inline-flex items-center gap-1.5 rounded-full border border-sage-400/30 bg-white px-4 py-2 text-xs font-bold text-teal-deep hover:bg-sage-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Pending ({pending})
          </button>
          <Link
            to="/emergency-sos"
            className="inline-flex items-center gap-1.5 rounded-full bg-coral px-4 py-2 text-xs font-bold text-white shadow-sm"
          >
            <ShieldAlert className="h-3.5 w-3.5" /> SOS Console
          </Link>
        </div>
      </div>

      <HonestyNotice>
        Notice that demo entries show <strong>Sent</strong> or <strong>Pending</strong> — never fabricated{' '}
        <strong>Delivered</strong> confirmations, because verified delivery requires real FCM / SMS carrier receipts.
      </HonestyNotice>

      <div className="space-y-3">
        {alerts.map((al) => (
          <div key={al.id} className="nb-card rounded-3xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                    al.type === 'SOS'
                      ? 'bg-coral-soft text-coral-deep'
                      : al.type === 'Network Restored'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-sage-100 text-teal-deep'
                  }`}
                >
                  <Activity className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-display text-base font-bold text-ink">{al.type}</p>
                  <p className="text-[11px] text-ink-muted">
                    {al.timestamp} · Channel: {al.channel} · Attempts: {al.attempts}
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-[11px] font-bold ${
                  STATUS_STYLE[al.status] || 'bg-beige text-ink'
                }`}
              >
                {al.status}
              </span>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-ink">{al.message}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-ink-soft">
              <span className="rounded-lg bg-sage-50 px-2.5 py-1">Area: {al.locationLabel}</span>
              <span className="rounded-lg bg-sage-50 px-2.5 py-1">Source: {al.locationSource}</span>
              {al.accuracyMeters && (
                <span className="rounded-lg bg-sage-50 px-2.5 py-1">±{al.accuracyMeters} m</span>
              )}
              {al.networkStatus && (
                <span className="rounded-lg bg-sage-50 px-2.5 py-1">Net: {al.networkStatus}</span>
              )}
              <span className="rounded-lg bg-sage-50 px-2.5 py-1">
                Battery: {al.batteryPct != null ? `${al.batteryPct}%` : 'Unavailable'}
              </span>
              {al.journeyStatus && (
                <span className="rounded-lg bg-sage-50 px-2.5 py-1">{al.journeyStatus}</span>
              )}
              <span className="rounded-lg bg-beige px-2.5 py-1">
                To: {al.recipients.length ? al.recipients.join(', ') : 'No active SOS contacts'}
              </span>
              {al.mapsUrl && (
                <a
                  href={al.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#E2F0EF] px-2.5 py-1 font-semibold text-teal-deep hover:underline"
                >
                  <ExternalLink className="h-3 w-3" /> Google Maps
                </a>
              )}
              {(al.status === 'Pending' || al.status === 'Failed') && (
                <button
                  type="button"
                  onClick={() => void retrySingleAlert(al.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-teal-muted/35 bg-white px-2.5 py-1 font-bold text-teal-deep hover:bg-sage-50"
                >
                  <RefreshCw className="h-3 w-3" /> Retry Now
                </button>
              )}
            </div>
            <p className="mt-2 text-[11px] italic text-ink-muted">{al.honestNote}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
