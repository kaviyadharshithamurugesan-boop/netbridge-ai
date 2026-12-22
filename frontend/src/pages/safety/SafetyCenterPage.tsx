import React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BatteryCharging,
  CheckCircle2,
  Clock,
  HeartPulse,
  MapPin,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Users,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { HonestyNotice, ReachabilityPill, SectionHeader, SourceTag } from '../../components/ui/Primitives';

export const SafetyCenterPage: React.FC = () => {
  const {
    profile,
    privacy,
    contacts,
    alerts,
    reachabilityStatus,
    locationEstimate,
    sim,
    updatePrivacy,
    sendCheckIn,
    startCheckInTimer,
    toggleOfflineMode,
  } = useApp();

  const pendingCount = alerts.filter((a) => a.status === 'Pending' || a.status === 'Failed').length;

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Highest Priority Module"
        title="Safety Center"
        subtitle="Proactive dead-zone protection, multi-channel SOS, check-in timers, and GPS-free status sharing."
      />

      {/* Top Emergency Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] border border-coral/40 bg-gradient-to-r from-coral-soft via-white to-[#FFF3EE] p-6 shadow-soft">
        <div className="max-w-xl">
          <div className="flex flex-wrap items-center gap-2">
            <ReachabilityPill status={reachabilityStatus} />
            <SourceTag label={pendingCount ? `${pendingCount} Queued Locally` : 'Queue Clear'} tone={pendingCount ? 'external' : 'measured'} />
          </div>
          <h2 className="mt-3 font-display text-2xl font-bold text-ink">
            Personal safety is always the highest priority
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            Last available cell area: <strong className="text-ink">{locationEstimate.label}</strong>. No GPS is used.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={sendCheckIn}
            className="inline-flex items-center gap-2 rounded-full border border-sage-400/35 bg-white px-4 py-3 text-xs font-bold text-ink shadow-sm transition hover:bg-sage-50"
          >
            <CheckCircle2 className="h-4 w-4 text-sage-600" />
            Send Safe Check-in
          </button>
          <Link
            to="/emergency-sos"
            className="sos-pulse inline-flex items-center gap-2 rounded-full bg-coral px-5 py-3 text-sm font-bold text-white shadow-sos transition hover:bg-coral-deep"
          >
            <ShieldAlert className="h-5 w-5" />
            Open Emergency SOS
          </Link>
        </div>
      </div>

      {/* 14 Smart Safety Features Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="nb-card rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <Timer className="h-5 w-5 text-teal-muted" />
            <span className="rounded-full bg-sage-100 px-2.5 py-0.5 text-[10px] font-bold text-sage-700">
              {sim.checkInMinutesLeft ? `${sim.checkInMinutesLeft} min left` : 'Paused'}
            </span>
          </div>
          <h3 className="mt-3 font-display text-lg font-semibold text-ink">Check-in Timer</h3>
          <p className="mt-1 text-xs text-ink-soft">Remind yourself to check in before entering weak mountain coverage.</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {[15, 30, 60].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => startCheckInTimer(m)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                  sim.checkInMinutesLeft === m ? 'bg-teal-muted text-white' : 'bg-sage-50 text-ink-soft'
                }`}
              >
                {m}m
              </button>
            ))}
            <button
              type="button"
              onClick={() => startCheckInTimer(null)}
              className="rounded-full bg-beige px-3 py-1 text-[11px] font-semibold text-ink-soft"
            >
              Off
            </button>
          </div>
        </div>

        <div className="nb-card rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <Radio className="h-5 w-5 text-teal-muted" />
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-ink-soft">
              <input
                type="checkbox"
                checked={privacy.autoPreemptiveAlerts}
                onChange={(e) => updatePrivacy({ autoPreemptiveAlerts: e.target.checked })}
                className="h-4 w-4 accent-[#3E7B78]"
              />
              Auto
            </label>
          </div>
          <h3 className="mt-3 font-display text-lg font-semibold text-ink">Pre-emptive Network Loss Alert</h3>
          <p className="mt-1 text-xs text-ink-soft">
            Warns {contacts.filter((c) => c.notifyPreemptive).length} trusted contacts automatically before predicted dead zones.
          </p>
          <Link to="/trusted-contacts" className="mt-3 inline-block text-xs font-bold text-teal-muted hover:underline">
            Configure Contacts →
          </Link>
        </div>

        <div className="nb-card rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <CheckCircle2 className="h-5 w-5 text-emerald-700" />
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-ink-soft">
              <input
                type="checkbox"
                checked={privacy.autoNetworkRestoredAlert}
                onChange={(e) => updatePrivacy({ autoNetworkRestoredAlert: e.target.checked })}
                className="h-4 w-4 accent-[#3E7B78]"
              />
              Auto
            </label>
          </div>
          <h3 className="mt-3 font-display text-lg font-semibold text-ink">Network Restored Alert</h3>
          <p className="mt-1 text-xs text-ink-soft">
            Sends a fresh approximate location when signal returns after a dead zone.
          </p>
          <Link to="/signal-recovery" className="mt-3 inline-block text-xs font-bold text-teal-muted hover:underline">
            Recovery Forecast →
          </Link>
        </div>

        <div className="nb-card rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <BatteryCharging className="h-5 w-5 text-amber-700" />
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
              {profile.batteryPct}% Battery
            </span>
          </div>
          <h3 className="mt-3 font-display text-lg font-semibold text-ink">Low Battery Travel Alert</h3>
          <p className="mt-1 text-xs text-ink-soft">
            Alerts you &amp; optionally contacts if battery dips below {privacy.lowBatteryThreshold}% in weak signal areas.
          </p>
          <input
            type="range"
            min={10}
            max={40}
            step={5}
            value={privacy.lowBatteryThreshold}
            onChange={(e) => updatePrivacy({ lowBatteryThreshold: Number(e.target.value) })}
            className="mt-3 w-full accent-[#3E7B78]"
          />
        </div>

        <div className="nb-card rounded-3xl p-5">
          <HeartPulse className="h-5 w-5 text-coral" />
          <h3 className="mt-3 font-display text-lg font-semibold text-ink">Emergency Information Card</h3>
          <div className="mt-2 space-y-1 text-xs text-ink-soft">
            <p><strong className="text-ink">Traveller:</strong> {profile.name}</p>
            <p><strong className="text-ink">Blood Group:</strong> {profile.bloodGroup}</p>
            <p><strong className="text-ink">Allergies:</strong> {profile.medicalAllergies}</p>
            <p><strong className="text-ink">Note:</strong> {profile.emergencyNote}</p>
          </div>
          <Link to="/account-settings" className="mt-3 inline-block text-xs font-bold text-teal-muted hover:underline">
            Edit Card →
          </Link>
        </div>

        <div className="nb-card rounded-3xl p-5">
          <WifiOff className="h-5 w-5 text-coral-deep" />
          <h3 className="mt-3 font-display text-lg font-semibold text-ink">Offline Blackout Test</h3>
          <p className="mt-1 text-xs text-ink-soft">
            Simulate complete signal loss to verify that SOS messages queue locally honestly without fake delivery.
          </p>
          <button
            type="button"
            onClick={toggleOfflineMode}
            className={`mt-3 w-full rounded-xl px-3 py-2 text-xs font-bold transition ${
              sim.isOfflineSimulated ? 'bg-sage-600 text-white' : 'bg-coral-soft text-coral-deep hover:bg-coral/20'
            }`}
          >
            {sim.isOfflineSimulated ? 'Exit Blackout Simulation' : 'Simulate Blackout Mode'}
          </button>
        </div>
      </div>

      {/* Quick Navigation Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { to: '/emergency-history', label: 'Emergency History & Queue', icon: Activity, sub: `${alerts.length} records` },
          { to: '/live-location', label: 'Live Location Sharing', icon: MapPin, sub: 'GPS-free approximate' },
          { to: '/trusted-contacts', label: 'Trusted Contact Priority', icon: Users, sub: `${contacts.length} configured` },
          { to: '/journey-reports', label: 'Safe Journey Summary', icon: ShieldCheck, sub: 'Exportable reports' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.to} to={item.to} className="nb-card nb-card-hover flex items-center gap-3 rounded-2xl p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sage-100 text-teal-deep">
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-ink">{item.label}</p>
                <p className="text-[11px] text-ink-muted">{item.sub}</p>
              </div>
            </Link>
          );
        })}
      </div>

      <HonestyNotice title="Smart Unreachable Status Scope:">
        NetBridge AI shares reachability states estimated from your app’s connectivity and route forecast. It does{' '}
        <em>not</em> claim to intercept ordinary failed carrier phone calls without telecom operator integration.
      </HonestyNotice>
    </div>
  );
};
