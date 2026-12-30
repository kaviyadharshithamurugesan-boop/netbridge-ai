import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Battery,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { readBatteryPctIfSupported } from '../../utils/sosHelper';
import { CommChannel, EmergencyAlertRecord } from '../../types';
import { NetBuddyCard } from '../../components/NetBuddy';
import { HonestyNotice, SectionHeader, SourceTag } from '../../components/ui/Primitives';

const CHANNEL_PRIORITY: Array<{
  channel: CommChannel;
  priority: number;
  availability: 'Web Ready (Demo)' | 'Native Android Required' | 'Carrier Dependent' | 'Always Available';
  desc: string;
}> = [
  {
    channel: 'Mobile Internet',
    priority: 1,
    availability: 'Web Ready (Demo)',
    desc: 'Primary encrypted alert relay over 4G/5G/3G/2G mobile data to FastAPI & FCM.',
  },
  {
    channel: 'Wi-Fi Internet',
    priority: 2,
    availability: 'Web Ready (Demo)',
    desc: 'Automatic fallback when roadside cafe, home, or lodge Wi-Fi is reachable.',
  },
  {
    channel: 'SMS (Carrier / Android Layer)',
    priority: 3,
    availability: 'Native Android Required',
    desc: 'Low-bandwidth carrier SMS when cellular voice exists. Requires native Android SEND_SMS permission.',
  },
  {
    channel: 'Secondary SIM (Android Layer)',
    priority: 4,
    availability: 'Native Android Required',
    desc: 'Attempts alternate operator SIM (e.g., BSNL fallback) when primary SIM drops out.',
  },
  {
    channel: 'Wi-Fi Calling (Carrier)',
    priority: 5,
    availability: 'Carrier Dependent',
    desc: 'Uses carrier-supported VoWiFi emergency paths where provisioned on device.',
  },
  {
    channel: 'Local Offline Retry Queue',
    priority: 6,
    availability: 'Always Available',
    desc: 'Stores alert locally in offline storage and retries automatically the moment any path returns.',
  },
];

export const EmergencySosPage: React.FC = () => {
  const {
    profile,
    contacts,
    currentSegment,
    locationEstimate,
    sim,
    alerts,
    triggerSos,
    resolveSos,
    retryPendingAlerts,
    toggleOfflineMode,
  } = useApp();

  const [message, setMessage] = useState('');
  const [selectedChannel, setSelectedChannel] = useState<CommChannel>('Mobile Internet');
  const [lastRecord, setLastRecord] = useState<EmergencyAlertRecord | null>(null);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [isSending, setIsSending] = useState(false);
  const countdownTimerRef = useRef<number | null>(null);

  const browserOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const isBlackout = !browserOnline || sim.isOfflineSimulated || currentSegment.quality === 'no_signal';
  const pendingAlerts = alerts.filter((a) => a.status === 'Pending' || a.status === 'Failed');

  useEffect(() => {
    void readBatteryPctIfSupported().then(setBatteryPct);
    return () => {
      if (countdownTimerRef.current !== null) window.clearInterval(countdownTimerRef.current);
    };
  }, []);

  const dispatchSosNow = async () => {
    setIsSending(true);
    try {
      const rec = await triggerSos(message, selectedChannel);
      setLastRecord(rec);
    } finally {
      setIsSending(false);
    }
  };

  // 5-second cancellation countdown before dispatching SOS (prevents accidental triggers)
  const handleSosClick = () => {
    if (isSending) return;
    if (countdown !== null) return;
    setCountdown(5);
    countdownTimerRef.current = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev === null || prev <= 1) {
          if (countdownTimerRef.current !== null) {
            window.clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          void dispatchSosNow();
          return null;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleCancelCountdown = () => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
  };

  const handleRetry = async () => {
    const count = await retryPendingAlerts();
    setRetryFeedback(
      count > 0
        ? `Retried ${count} queued alert(s) over internet notification path (NOT SMS).`
        : 'Still offline or no queued alerts ready — alerts remain safely queued locally.',
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Emergency SOS Console"
        title="Multi-Channel Emergency Communication"
        subtitle="Serious safety interface with honest fallback delivery status — never fabricates delivery during blackouts."
      />

      {/* Serious NetBuddy emergency posture */}
      <NetBuddyCard
        mood={sim.isSosActive || isBlackout ? 'emergency' : 'warning'}
        size="md"
        message={
          sim.isSosActive
            ? 'SOS active. Stay calm and conserve battery. Your alert queue is being tracked below.'
            : isBlackout
            ? 'Complete signal blackout detected. Remote messages cannot leave the device until a network path returns.'
            : 'Ready to dispatch an emergency alert with your approximate cell area and timestamp.'
        }
      />

      <HonestyNotice variant="warning" title="Critical Technical Honesty:">
        Cloud servers cannot overcome a complete communication blackout, and this app does <strong>not</strong>{' '}
        promise unsupported satellite or hidden radio links. When no network path exists, SOS alerts are saved
        honestly as <strong>Pending</strong> in the local offline queue and retried automatically once connectivity returns.
      </HonestyNotice>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Prominent SOS Action Card */}
        <div className="rounded-[28px] border-2 border-coral/40 bg-gradient-to-b from-white via-[#FFF7F4] to-coral-soft p-6 shadow-soft lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SourceTag
              label={isBlackout ? 'NO SIGNAL PATH (BLACKOUT)' : 'DATA PATH AVAILABLE (DEMO)'}
              tone={isBlackout ? 'external' : 'measured'}
            />
            <button
              type="button"
              onClick={toggleOfflineMode}
              className="inline-flex items-center gap-1.5 rounded-full border border-sage-400/30 bg-white px-3 py-1 text-[11px] font-semibold text-ink-soft hover:bg-sage-50"
            >
              {isBlackout ? <Wifi className="h-3.5 w-3.5 text-emerald-700" /> : <WifiOff className="h-3.5 w-3.5 text-coral" />}
              {isBlackout ? 'Restore Signal' : 'Test Blackout'}
            </button>
          </div>

          <div className="my-6 flex flex-col items-center text-center">
            <button
              type="button"
              onClick={handleSosClick}
              disabled={isSending}
              className="sos-pulse flex h-40 w-40 flex-col items-center justify-center rounded-full border-[6px] border-white bg-gradient-to-b from-coral to-coral-deep text-white shadow-sos transition active:scale-95 disabled:opacity-75"
            >
              {countdown !== null ? (
                <>
                  <span className="font-display text-5xl font-bold tabular-nums">{countdown}</span>
                  <span className="mt-1 text-[10px] font-semibold uppercase tracking-widest opacity-90">
                    Sending SOS…
                  </span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-12 w-12" />
                  <span className="mt-1 font-display text-2xl font-bold tracking-wide">
                    {isSending ? 'SENDING' : 'SOS'}
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-widest opacity-90">
                    {isSending ? 'Please Wait' : '5s Countdown'}
                  </span>
                </>
              )}
            </button>
            {countdown !== null && (
              <button
                type="button"
                onClick={handleCancelCountdown}
                className="mt-4 inline-flex items-center gap-1.5 rounded-full border-2 border-ink/20 bg-white px-5 py-2 text-xs font-bold text-ink shadow-sm transition hover:bg-sage-50"
              >
                <X className="h-4 w-4 text-coral-deep" /> Cancel SOS ({countdown}s)
              </button>
            )}
            <p className="mt-4 max-w-sm text-xs text-ink-soft">
              Includes <strong className="text-ink">{profile.name}</strong>, timestamp, live GPS (if permitted) or
              last known area (<strong className="text-ink">{locationEstimate.label}</strong>), Google Maps link when
              available, and network status.
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-[10px] font-semibold text-ink-muted">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1">
                {browserOnline && !sim.isOfflineSimulated ? <Wifi className="h-3 w-3 text-teal-muted" /> : <WifiOff className="h-3 w-3 text-coral" />}
                {browserOnline && !sim.isOfflineSimulated ? 'Internet Online' : 'Offline / Blackout'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1">
                <Battery className="h-3 w-3 text-teal-muted" />
                Battery: {batteryPct != null ? `${batteryPct}%` : 'Unavailable'}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Optional Emergency Note
              </label>
              <textarea
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="e.g., Flat tyre near Aliyar bend, need roadside assistance."
                className="mt-1 w-full rounded-2xl border border-sage-400/25 bg-white p-3 text-xs outline-none focus:border-coral"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sim.isSosActive && (
                <button
                  type="button"
                  onClick={resolveSos}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sage-600 px-4 py-2.5 text-xs font-bold text-white"
                >
                  <CheckCircle2 className="h-4 w-4" /> Mark Safe / Resolve SOS
                </button>
              )}
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-teal-muted/35 bg-white px-4 py-2.5 text-xs font-bold text-teal-deep hover:bg-sage-50"
              >
                <RefreshCw className="h-4 w-4" /> Retry Queue ({pendingAlerts.length})
              </button>
            </div>
            {retryFeedback && (
              <p className="rounded-xl bg-white/90 p-2.5 text-center text-[11px] font-semibold text-ink-soft">
                {retryFeedback}
              </p>
            )}
          </div>

          {lastRecord && (
            <div className="mt-4 rounded-2xl border border-coral/30 bg-white/95 p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-ink">Latest Alert Status:</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    lastRecord.status === 'Pending'
                      ? 'bg-amber-100 text-amber-900'
                      : lastRecord.status === 'Failed'
                        ? 'bg-coral-soft text-coral-deep'
                        : lastRecord.status === 'Sending'
                          ? 'bg-sky-50 text-sky-800'
                          : 'bg-teal-muted/15 text-teal-deep'
                  }`}
                >
                  {lastRecord.status} · {lastRecord.channel}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-ink-soft">{lastRecord.honestNote}</p>
              {lastRecord.mapsUrl && (
                <a
                  href={lastRecord.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-teal-deep hover:underline"
                >
                  <ExternalLink className="h-3 w-3" /> Open Shared Location in Google Maps
                </a>
              )}
            </div>
          )}
        </div>

        {/* Multi-Channel Fallback Priority Stack */}
        <div className="nb-card rounded-[28px] p-6 lg:col-span-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-teal-muted">
                Fallback Architecture
              </p>
              <h3 className="font-display text-xl font-bold text-ink">Communication Priority Order</h3>
            </div>
            <Smartphone className="h-5 w-5 text-teal-muted" />
          </div>
          <p className="mt-1 text-xs text-ink-soft">
            Select a preferred dispatch channel to inspect how web demo vs native Android layers behave.
          </p>

          <div className="mt-4 space-y-2.5">
            {CHANNEL_PRIORITY.map((ch) => {
              const selected = selectedChannel === ch.channel;
              return (
                <button
                  key={ch.channel}
                  type="button"
                  onClick={() => setSelectedChannel(ch.channel)}
                  className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-teal-muted bg-[#EDF5F3]'
                      : 'border-sage-400/20 bg-white/80 hover:bg-sage-50/70'
                  }`}
                >
                  <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-sage-100 text-xs font-bold text-teal-deep">
                    {ch.priority}
                  </span>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">{ch.channel}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          ch.availability === 'Native Android Required'
                            ? 'bg-amber-50 text-amber-900'
                            : ch.availability === 'Always Available'
                            ? 'bg-sage-100 text-sage-700'
                            : 'bg-beige text-ink-soft'
                        }`}
                      >
                        {ch.availability}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">{ch.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-sage-400/15 pt-4 text-xs">
            <span className="inline-flex items-center gap-1.5 text-ink-soft">
              <Clock className="h-3.5 w-3.5" />
              {contacts.filter((c) => c.notifySos).length} emergency recipients configured
            </span>
            <Link to="/emergency-history" className="font-bold text-teal-muted hover:underline">
              Full Queue Log →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
