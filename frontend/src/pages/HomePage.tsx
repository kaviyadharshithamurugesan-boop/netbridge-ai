import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  BatteryCharging,
  Bell,
  BookOpen,
  Bookmark,
  CheckCircle2,
  Clock,
  Compass,
  Lightbulb,
  MapPin,
  Navigation,
  Radio,
  Route,
  ShieldAlert,
  ShieldCheck,
  Signal,
  SignalZero,
  Sparkles,
  TrendingUp,
  Users,
  Wifi,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import {
  DAILY_TRAVEL_FACTS,
  OPERATOR_STATS,
  PERSONALIZED_TRAVEL_TIPS,
  SIGNAL_HISTORY_SERIES,
  SIGNAL_META,
  WEEKLY_EXPLORER_DATA,
} from '../data/mockData';
import { AnimatedWorld } from '../components/AnimatedWorld';
import { NetBuddyCard } from '../components/NetBuddy';
import { RouteCoverageMap } from '../components/RouteCoverageMap';
import {
  CardExploreLink,
  HonestyNotice,
  ReachabilityPill,
  SectionHeader,
  SignalBadge,
  SignalBars,
  SourceTag,
} from '../components/ui/Primitives';

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] } },
};

export const HomePage: React.FC = () => {
  const {
    profile,
    activeRoute,
    currentSegment,
    nextDeadZone,
    nextRecovery,
    reachabilityStatus,
    locationEstimate,
    buddyMood,
    buddyMessage,
    contacts,
    notifications,
    diary,
    routes,
    achievements,
    sim,
    privacy,
    theme,
    setSimSegment,
    confirmManualCheckpoint,
    sendCheckIn,
  } = useApp();

  const effectiveQuality = sim.isOfflineSimulated ? 'no_signal' : currentSegment.quality;
  const moodInfo = SIGNAL_META[effectiveQuality];
  const dailyFact = DAILY_TRAVEL_FACTS[new Date().getDate() % DAILY_TRAVEL_FACTS.length];
  const latestJourney = diary[0];
  const savedRoutes = routes.filter((r) => r.saved);
  const unlockedBadges = achievements.filter((a) => a.unlocked).length;

  const techBreakdown = useMemo(
    () => [
      { tech: '5G', share: 24 },
      { tech: '4G', share: 48 },
      { tech: '3G', share: 12 },
      { tech: '2G', share: 7 },
      { tech: 'None', share: 9 },
    ],
    [],
  );

  const reveal = theme.reducedMotion
    ? {}
    : { initial: 'hidden', whileInView: 'visible', viewport: { once: true, amount: 0.15 }, variants: fadeUp };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="space-y-10 pb-8">
      {/* 1. Personalized Welcome + 2. Animated Travel Environment Hero */}
      <section className="relative overflow-hidden rounded-[32px] border border-sage-400/25 shadow-soft">
        <div className="relative">
          <AnimatedWorld variant="hero" />
          <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-r from-cream/92 via-cream/65 to-transparent p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <SourceTag label="GPS-Free Cell Architecture" tone="gpsfree" />
              <SourceTag label="AI Demo Model" tone="predicted" />
              <ReachabilityPill status={reachabilityStatus} />
            </div>

            <div className="max-w-xl">
              <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-ink sm:text-4xl">
                {greeting}, {profile.name}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft sm:text-base">
                Travelling along <strong className="text-ink">{activeRoute.name}</strong>. NetBridge AI watches
                upcoming dead zones and keeps your trusted circle informed before signal drops.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <Link
                  to="/route-planner"
                  className="inline-flex items-center gap-2 rounded-full bg-teal-muted px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-teal-deep"
                >
                  <Route className="h-4 w-4" />
                  Plan Smart Route
                </Link>
                <button
                  type="button"
                  onClick={sendCheckIn}
                  className="inline-flex items-center gap-2 rounded-full border border-sage-400/35 bg-white/90 px-4 py-2.5 text-xs font-bold text-ink transition hover:bg-sage-50"
                >
                  <CheckCircle2 className="h-4 w-4 text-sage-600" />
                  Quick Check-in
                </button>
                <Link
                  to="/emergency-sos"
                  className="inline-flex items-center gap-2 rounded-full bg-coral px-4 py-2.5 text-xs font-bold text-white shadow-sos transition hover:bg-coral-deep"
                >
                  <ShieldAlert className="h-4 w-4" />
                  Emergency SOS
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. NetBuddy Companion + 4. Personal Safety Overview */}
      <motion.section {...reveal} className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {theme.showNetBuddy ? (
            <div className="flex h-full flex-col justify-between gap-3">
              <NetBuddyCard mood={buddyMood} size="lg" message={buddyMessage} className="h-full" />
            </div>
          ) : (
            <div className="nb-card flex h-full items-center justify-between rounded-3xl p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-teal-muted">Companion Hidden</p>
                <p className="mt-1 text-sm text-ink-soft">Re-enable NetBuddy anytime in Theme &amp; Motion settings.</p>
              </div>
              <Link to="/theme-settings" className="text-xs font-bold text-teal-muted hover:underline">
                Settings
              </Link>
            </div>
          )}
        </div>

        {/* 14. Journey Safety Score + 4. Personal Safety Overview */}
        <div className="nb-card nb-card-hover flex flex-col justify-between rounded-3xl p-5 lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-teal-muted">
                Personal Safety Overview
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-ink">
                {activeRoute.safetyScore}
                <span className="text-sm font-medium text-ink-muted"> / 100 Safety Score</span>
              </h2>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-100 text-teal-deep">
              <ShieldCheck className="h-6 w-6" />
            </div>
          </div>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-sage-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sage-400 to-teal-muted transition-all"
              style={{ width: `${activeRoute.safetyScore}%` }}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
            <span>{contacts.filter((c) => c.notifyPreemptive).length} contacts armed</span>
            <span>Check-in timer: {sim.checkInMinutesLeft ? `${sim.checkInMinutesLeft} min` : 'Off'}</span>
            <CardExploreLink to="/safety" label="Safety Center" />
          </div>
        </div>
      </motion.section>

      {/* 10. Upcoming Network Loss Warning Banner (Advance ~300m Warning) */}
      {(nextDeadZone || effectiveQuality === 'no_signal') && (
        <motion.section {...reveal}>
          <div
            className={`flex flex-wrap items-center justify-between gap-4 rounded-3xl border p-5 shadow-soft ${
              effectiveQuality === 'no_signal'
                ? 'border-coral/50 bg-coral-soft'
                : 'border-amber-300/80 bg-[#FFF7E6]'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl ${
                  effectiveQuality === 'no_signal' ? 'bg-coral text-white' : 'bg-amber-200 text-amber-900'
                }`}
              >
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-coral-deep">
                    {effectiveQuality === 'no_signal' ? 'Currently Inside Dead Zone' : 'Advance Dead-Zone Warning'}
                  </span>
                  <SourceTag
                    label={effectiveQuality === 'no_signal' ? 'Offline Queue Active' : 'AI Demo Forecast'}
                    tone={effectiveQuality === 'no_signal' ? 'external' : 'predicted'}
                  />
                </div>
                <p className="mt-1 font-display text-lg font-semibold text-ink">
                  {effectiveQuality === 'no_signal'
                    ? `No mobile signal detected near ${currentSegment.name}. Alerts queue locally until connectivity returns.`
                    : `Warning! Network may become unavailable in approximately ${
                        nextDeadZone?.distanceKm && nextDeadZone.distanceKm <= 7 ? '300 metres (demo warning)' : nextDeadZone?.distanceLabel
                      } ahead (${nextDeadZone?.segment.name}).`}
                </p>
                <p className="mt-1 text-xs text-ink-soft">
                  Cell-based positioning is approximate — confirm landmarks manually when approaching mountain bends.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/dead-zones"
                className="rounded-full bg-white px-4 py-2 text-xs font-bold text-ink shadow-sm transition hover:bg-sage-50"
              >
                Inspect Dead Zone
              </Link>
              <Link
                to="/trusted-contacts"
                className="rounded-full bg-coral px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-coral-deep"
              >
                Contact Settings
              </Link>
            </div>
          </div>
        </motion.section>
      )}

      {/* 5–12. Live Telemetry Bento Grid */}
      <motion.section {...reveal}>
        <SectionHeader
          eyebrow="Live Network Snapshot"
          title="Current Signal &amp; Route Forecast"
          subtitle="Clearly separated measured demo data vs AI-predicted estimates — zero GPS tracking."
          actionTo="/network-intelligence"
          actionLabel="Explore Intelligence"
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* 5. Current Network Status */}
          <div className="nb-card nb-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-muted">Network Status</span>
              <Wifi className="h-4 w-4 text-teal-muted" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-ink">{moodInfo.moodLabel}</p>
            <div className="mt-2">
              <SignalBadge quality={effectiveQuality} />
            </div>
            <CardExploreLink to="/coverage-explorer" label="Explore Coverage" />
          </div>

          {/* 6. Current Location (GPS-Free!) */}
          <div className="nb-card nb-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-muted">Approx. Location</span>
              <MapPin className="h-4 w-4 text-teal-muted" />
            </div>
            <p className="mt-2 line-clamp-1 font-display text-lg font-bold text-ink">{currentSegment.name}</p>
            <p className="mt-1 text-[11px] text-ink-soft">
              {locationEstimate.accuracyMeters
                ? `±${locationEstimate.accuracyMeters} m · Cell Estimate`
                : 'User-confirmed landmark'}
            </p>
            <div className="mt-2 flex items-center justify-between">
              <button
                type="button"
                onClick={confirmManualCheckpoint}
                className="text-[11px] font-bold text-teal-muted hover:underline"
              >
                Confirm here
              </button>
              <Link to="/live-location" className="text-[11px] font-bold text-ink-soft hover:text-teal-deep">
                Details →
              </Link>
            </div>
          </div>

          {/* 7. Operator & 8. Signal Strength & 9. Technology */}
          <div className="nb-card nb-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-muted">Operator &amp; Tech</span>
              <SignalBars quality={effectiveQuality} size="md" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-ink">{profile.preferredOperator}</span>
              <span className="rounded-md bg-sage-100 px-2 py-0.5 text-xs font-bold text-teal-deep">
                {sim.isOfflineSimulated ? 'None' : currentSegment.tech}
              </span>
            </div>
            <p className="mt-1 text-xs tabular-nums text-ink-soft">
              Signal:{' '}
              <strong className="text-ink">
                {sim.isOfflineSimulated || currentSegment.signalDbm == null ? '—' : `${currentSegment.signalDbm} dBm`}
              </strong>{' '}
              · {currentSegment.source}
            </p>
            <CardExploreLink to="/operator-comparison" label="Compare Operators" />
          </div>

          {/* 11. Distance to Next Dead Zone & 12. Expected Signal Recovery */}
          <div className="nb-card nb-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-muted">
                {effectiveQuality === 'no_signal' ? 'Expected Recovery' : 'Next Dead Zone'}
              </span>
              {effectiveQuality === 'no_signal' ? (
                <TrendingUp className="h-4 w-4 text-emerald-700" />
              ) : (
                <SignalZero className="h-4 w-4 text-coral" />
              )}
            </div>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums text-ink">
              {effectiveQuality === 'no_signal'
                ? nextRecovery
                  ? `~${nextRecovery.distanceKm} km`
                  : 'Valparai Town'
                : nextDeadZone
                ? nextDeadZone.distanceLabel
                : 'None Ahead'}
            </p>
            <p className="mt-1 truncate text-xs text-ink-soft">
              {effectiveQuality === 'no_signal'
                ? nextRecovery
                  ? `Near ${nextRecovery.segment.name}`
                  : 'Approaching strong coverage'
                : nextDeadZone
                ? nextDeadZone.segment.name
                : 'Strong coverage to destination'}
            </p>
            <CardExploreLink
              to={effectiveQuality === 'no_signal' ? '/signal-recovery' : '/dead-zones'}
              label={effectiveQuality === 'no_signal' ? 'Recovery Forecast' : 'Dead Zone Map'}
            />
          </div>
        </div>
      </motion.section>

      {/* 13. Interactive Route Coverage Preview */}
      <motion.section {...reveal} className="nb-card rounded-[28px] p-5 sm:p-6">
        <SectionHeader
          eyebrow="Route Coverage Preview"
          title={activeRoute.name}
          subtitle={`${activeRoute.distanceKm} km · ${activeRoute.etaMinutes} min · ${activeRoute.deadZoneCount} predicted dead zones · Recommended: ${activeRoute.recommendedOperator}`}
          actionTo="/route-planner"
          actionLabel="Open Route Planner"
        />
        <RouteCoverageMap
          route={activeRoute}
          activeSegmentIndex={sim.segmentIndex}
          selectedOperator={profile.preferredOperator}
          height="320px"
          onSelectSegment={(idx) => setSimSegment(idx)}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          {activeRoute.segments.map((seg, idx) => (
            <button
              key={seg.id}
              type="button"
              onClick={() => setSimSegment(idx)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                idx === sim.segmentIndex
                  ? 'border-teal-muted bg-teal-muted text-white shadow-sm'
                  : 'border-sage-400/25 bg-white/80 text-ink-soft hover:bg-sage-50'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: idx === sim.segmentIndex ? '#FFFFFF' : SIGNAL_META[seg.quality].color }}
              />
              {seg.name}
            </button>
          ))}
        </div>
      </motion.section>

      {/* 15, 16, 17. Safety Trio: Trusted Contacts, Emergency SOS Shortcut, Live Location Sharing */}
      <motion.section {...reveal}>
        <SectionHeader
          eyebrow="Safety &amp; Communication"
          title="Always Keep Your Circle Informed"
          subtitle="Pre-emptive alerts, honest delivery tracking, and GPS-free sharing controls."
          actionTo="/safety"
          actionLabel="Open Safety Center"
        />
        <div className="grid gap-4 md:grid-cols-3">
          {/* 15. Trusted Contacts Status */}
          <div className="nb-card nb-card-hover flex flex-col justify-between rounded-3xl p-5">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sage-100 text-teal-deep">
                  <Users className="h-5 w-5" />
                </div>
                <SourceTag label={`${contacts.length} Contacts`} tone="measured" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-ink">Trusted Contacts Status</h3>
              <p className="mt-1 text-xs text-ink-soft">
                {privacy.autoPreemptiveAlerts
                  ? 'Automatic pre-emptive warnings are enabled before dead zones.'
                  : 'Automatic warnings are paused. Turn on in Privacy Settings.'}
              </p>
              <div className="mt-3 flex -space-x-2">
                {contacts.slice(0, 4).map((c) => (
                  <div
                    key={c.id}
                    title={c.name}
                    className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-sage-200 text-xs font-bold text-ink"
                  >
                    {c.name.slice(0, 1)}
                  </div>
                ))}
              </div>
            </div>
            <CardExploreLink to="/trusted-contacts" label="Manage Contacts" />
          </div>

          {/* 16. Emergency SOS Shortcut */}
          <div className="flex flex-col justify-between rounded-3xl border border-coral/40 bg-gradient-to-br from-coral-soft via-white to-[#FFF4EF] p-5 shadow-soft transition hover:-translate-y-1">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-coral text-white shadow-sm">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <span className="rounded-full bg-coral/15 px-2.5 py-1 text-[10px] font-bold uppercase text-coral-deep">
                  Top Priority
                </span>
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-ink">Emergency SOS Fallback</h3>
              <p className="mt-1 text-xs text-ink-soft">
                Multi-channel queue: Mobile Internet → Wi-Fi → SMS (Android) → Secondary SIM → Offline Retry Queue.
              </p>
            </div>
            <Link
              to="/emergency-sos"
              className="mt-4 inline-flex items-center justify-center gap-2 rounded-2xl bg-coral px-4 py-2.5 text-xs font-bold text-white shadow-sos transition hover:bg-coral-deep"
            >
              <ShieldAlert className="h-4 w-4" />
              Open Emergency SOS
            </Link>
          </div>

          {/* 17. Live Location Sharing Status */}
          <div className="nb-card nb-card-hover flex flex-col justify-between rounded-3xl p-5">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E2F0EF] text-teal-deep">
                  <Navigation className="h-5 w-5" />
                </div>
                <SourceTag
                  label={privacy.locationSharingConsent ? 'Sharing ON' : 'Paused'}
                  tone={privacy.locationSharingConsent ? 'measured' : 'demo'}
                />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-ink">Location &amp; Status Sharing</h3>
              <p className="mt-1 text-xs text-ink-soft">
                Sharing approximate cell area &amp; reachability with{' '}
                {contacts.filter((c) => c.shareLiveLocation).length} selected contacts. Updated right now.
              </p>
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-sage-50 px-3 py-2 text-[11px] text-ink-soft">
                <BatteryCharging className="h-4 w-4 text-sage-600" />
                <span>Battery {profile.batteryPct}% · Low-battery alert at {privacy.lowBatteryThreshold}%</span>
              </div>
            </div>
            <CardExploreLink to="/live-location" label="Control Sharing" />
          </div>
        </div>
      </motion.section>

      {/* 20. Network Intelligence Summary + Interactive Signal Chart */}
      <motion.section {...reveal} className="grid gap-4 lg:grid-cols-12">
        <div className="nb-card rounded-[28px] p-5 sm:p-6 lg:col-span-8">
          <SectionHeader
            eyebrow="Network Intelligence Summary"
            title="Route Signal Profile (dBm)"
            subtitle="Comparing Airtel, Jio, BSNL and Vi along Coimbatore → Valparai demo corridor."
            actionTo="/network-analytics"
            actionLabel="Full Analytics"
          />
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={SIGNAL_HISTORY_SERIES} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
                <defs>
                  <linearGradient id="gAirtel" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3E7B78" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#3E7B78" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="gBSNL" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#B88948" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#B88948" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5B6E65' }} axisLine={false} tickLine={false} />
                <YAxis domain={[-130, -65]} tick={{ fontSize: 11, fill: '#5B6E65' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 14,
                    border: '1px solid rgba(71,104,76,0.18)',
                    background: 'rgba(255,255,255,0.96)',
                    fontSize: 12,
                  }}
                />
                <Area type="monotone" dataKey="Airtel" stroke="#3E7B78" strokeWidth={2.4} fill="url(#gAirtel)" />
                <Area type="monotone" dataKey="Jio" stroke="#5D8463" strokeWidth={2} fill="none" strokeDasharray="4 4" />
                <Area type="monotone" dataKey="BSNL" stroke="#B88948" strokeWidth={2} fill="url(#gBSNL)" />
                <Area type="monotone" dataKey="Vi" stroke="#C77A66" strokeWidth={1.6} fill="none" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-ink-soft">
            {OPERATOR_STATS.map((op) => (
              <span key={op.operator} className="inline-flex items-center gap-1.5 font-medium">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: op.color }} />
                {op.operator}: {op.availabilityPct}% avail.
              </span>
            ))}
          </div>
        </div>

        {/* Technology Mix Mini Chart */}
        <div className="nb-card flex flex-col justify-between rounded-[28px] p-5 sm:p-6 lg:col-span-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-teal-muted">Technology Detection</p>
            <h3 className="mt-1 font-display text-xl font-semibold text-ink">2G / 3G / 4G / 5G Mix</h3>
            <p className="mt-1 text-xs text-ink-soft">Predicted corridor distribution (AI Demo Model).</p>
            <div className="mt-4 h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={techBreakdown} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                  <XAxis dataKey="tech" tick={{ fontSize: 11, fill: '#5B6E65' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#5B6E65' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="share" fill="#5D8463" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <CardExploreLink to="/operator-comparison" label="Deep Operator Comparison" />
        </div>
      </motion.section>

      {/* 18. Recent Network Alerts + 19. Recent Journey */}
      <motion.section {...reveal} className="grid gap-4 lg:grid-cols-2">
        <div className="nb-card rounded-[28px] p-5 sm:p-6">
          <SectionHeader
            eyebrow="Alerts Feed"
            title="Recent Network Alerts"
            actionTo="/notifications"
            actionLabel="All Alerts"
          />
          <div className="space-y-3">
            {notifications.slice(0, 4).map((n) => (
              <Link
                key={n.id}
                to={n.link || '/notifications'}
                className="flex items-start gap-3 rounded-2xl border border-sage-400/15 bg-white/75 p-3.5 transition hover:border-teal-muted/40 hover:bg-sage-50/70"
              >
                <div
                  className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl ${
                    n.severity === 'critical'
                      ? 'bg-coral-soft text-coral-deep'
                      : n.severity === 'warning'
                      ? 'bg-amber-100 text-amber-800'
                      : n.severity === 'success'
                      ? 'bg-sage-100 text-sage-700'
                      : 'bg-[#E6F1F0] text-teal-deep'
                  }`}
                >
                  <Bell className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-bold text-ink">{n.title}</p>
                    <span className="flex-shrink-0 text-[10px] text-ink-muted">{n.timestamp}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-soft">{n.body}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* 19. Recent Journey */}
        <div className="nb-card flex flex-col justify-between rounded-[28px] p-5 sm:p-6">
          <div>
            <SectionHeader
              eyebrow="Journey Diary"
              title="Most Recent Journey"
              actionTo="/journey-diary"
              actionLabel="Open Diary"
            />
            {latestJourney && (
              <div className="rounded-2xl border border-sage-400/20 bg-gradient-to-br from-sage-50 to-cream p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-teal-deep">
                    {latestJourney.mood}
                  </span>
                  <span className="text-[11px] text-ink-muted">{latestJourney.date}</span>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-ink">{latestJourney.title}</h3>
                <p className="mt-1 text-xs font-medium text-teal-muted">{latestJourney.routeName}</p>
                <p className="mt-2.5 text-xs leading-relaxed text-ink-soft">{latestJourney.highlight}</p>
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-sage-400/15 pt-3 text-center">
                  <div>
                    <p className="text-sm font-bold tabular-nums text-ink">{latestJourney.distanceKm} km</p>
                    <p className="text-[10px] text-ink-muted">Distance</p>
                  </div>
                  <div>
                    <p className="text-sm font-bold tabular-nums text-ink">{latestJourney.availabilityPct}%</p>
                    <p className="text-[10px] text-ink-muted">Signal Avail.</p>
                  </div>
                  <div>
                    <p className="text-sm font-bold tabular-nums text-ink">{latestJourney.deadZonesCrossed}</p>
                    <p className="text-[10px] text-ink-muted">Dead Zones</p>
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="mt-4 flex items-center justify-between">
            <Link to="/journey-reports" className="text-xs font-bold text-teal-muted hover:underline">
              View Journey Report →
            </Link>
            <Link to="/digital-postcards" className="text-xs font-bold text-sage-600 hover:underline">
              Create Postcard →
            </Link>
          </div>
        </div>
      </motion.section>

      {/* 21. Travel Statistics + 26. Weekly Explorer Summary */}
      <motion.section {...reveal} className="nb-card rounded-[28px] p-5 sm:p-6">
        <SectionHeader
          eyebrow="Travel &amp; Explorer Metrics"
          title="Weekly Explorer Summary"
          subtitle="Your cumulative distance, network availability and safety performance."
          actionTo="/travel-stats"
          actionLabel="All Statistics"
        />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="grid grid-cols-2 gap-3 lg:col-span-5">
            {[
              { label: 'Total Distance', value: '384 km', icon: Compass },
              { label: 'Completed Journeys', value: '12', icon: CheckCircle2 },
              { label: 'Avg. Signal Avail.', value: '86%', icon: Signal },
              { label: 'Dead Zones Mapped', value: '9', icon: Radio },
            ].map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.label} className="rounded-2xl border border-sage-400/15 bg-sage-50/70 p-4">
                  <Icon className="h-4 w-4 text-teal-muted" />
                  <p className="mt-2 font-display text-2xl font-bold tabular-nums text-ink">{s.value}</p>
                  <p className="text-[11px] font-medium text-ink-soft">{s.label}</p>
                </div>
              );
            })}
          </div>
          <div className="h-48 lg:col-span-7">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={WEEKLY_EXPLORER_DATA} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#5B6E65' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#5B6E65' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="km" name="Distance (km)" fill="#7A9E7E" radius={[8, 8, 0, 0]} />
                <Bar dataKey="availability" name="Signal %" fill="#3E7B78" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </motion.section>

      {/* 22. Daily Travel Fact + 23. Personalized Travel Tips Carousel */}
      <motion.section {...reveal} className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-[28px] border border-sage-300/50 bg-gradient-to-br from-[#EAF4EC] via-cream to-[#F6EEDF] p-6 shadow-soft lg:col-span-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-teal-deep">
              <Sparkles className="h-3 w-3" />
              Daily Travel Fact
            </div>
            <p className="mt-4 font-display text-lg font-medium leading-relaxed text-ink">“{dailyFact}”</p>
          </div>
          <CardExploreLink to="/explore" label="Discover More" />
        </div>

        <div className="nb-card rounded-[28px] p-5 sm:p-6 lg:col-span-8">
          <SectionHeader
            eyebrow="Smart Guidance"
            title="Personalized Travel Tips"
            actionTo="/help-support"
            actionLabel="All Tips"
          />
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-2">
            {PERSONALIZED_TRAVEL_TIPS.map((tip) => (
              <div
                key={tip.title}
                className="min-w-[230px] flex-1 rounded-2xl border border-sage-400/20 bg-white/85 p-4"
              >
                <div className="flex items-center justify-between">
                  <Lightbulb className="h-4 w-4 text-amber-600" />
                  <span className="rounded-full bg-sage-100 px-2 py-0.5 text-[10px] font-semibold text-sage-700">
                    {tip.tag}
                  </span>
                </div>
                <h4 className="mt-3 text-sm font-bold text-ink">{tip.title}</h4>
                <p className="mt-1 text-xs leading-relaxed text-ink-soft">{tip.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </motion.section>

      {/* 24. Saved Routes Carousel */}
      <motion.section {...reveal}>
        <SectionHeader
          eyebrow="Quick Launch"
          title="Saved Routes"
          subtitle="Frequently travelled corridors with cached coverage snapshots."
          actionTo="/saved-routes"
          actionLabel="Manage Saved"
        />
        <div className="no-scrollbar flex gap-4 overflow-x-auto pb-2">
          {savedRoutes.map((rt) => (
            <div
              key={rt.id}
              className="nb-card nb-card-hover flex min-w-[290px] max-w-[340px] flex-col justify-between rounded-3xl p-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-muted">
                    <Bookmark className="h-3.5 w-3.5 fill-current" />
                    {rt.lastTravelled || 'Saved'}
                  </span>
                  <span className="rounded-full bg-sage-100 px-2.5 py-0.5 text-[10px] font-bold text-sage-700">
                    Safety {rt.safetyScore}
                  </span>
                </div>
                <h3 className="mt-3 font-display text-lg font-semibold text-ink">{rt.name}</h3>
                <p className="mt-1 text-xs text-ink-soft">{rt.terrain}</p>
                <div className="mt-3 flex items-center gap-3 text-xs text-ink-soft">
                  <span className="inline-flex items-center gap-1">
                    <Navigation className="h-3.5 w-3.5" /> {rt.distanceKm} km
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> {rt.etaMinutes} min
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <SignalZero className="h-3.5 w-3.5 text-coral" /> {rt.deadZoneCount} DZ
                  </span>
                </div>
              </div>
              <Link
                to="/route-planner"
                className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-teal-muted hover:text-teal-deep"
              >
                Open Coverage Report <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      </motion.section>

      {/* 25. Achievement Progress */}
      <motion.section {...reveal} className="nb-card rounded-[28px] p-5 sm:p-6">
        <SectionHeader
          eyebrow="Fun &amp; Milestones"
          title="Achievement Progress"
          subtitle={`${unlockedBadges} of ${achievements.length} badges unlocked — keep exploring safely with NetBuddy!`}
          actionTo="/achievements"
          actionLabel="View All Badges"
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {achievements.map((b) => {
            const pct = Math.min(100, Math.round((b.progress / b.target) * 100));
            return (
              <Link
                key={b.id}
                to="/achievements"
                className={`rounded-2xl border p-4 transition hover:-translate-y-0.5 ${
                  b.unlocked
                    ? 'border-sage-300 bg-gradient-to-br from-sage-100/90 to-white'
                    : 'border-sage-400/15 bg-white/75'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Award className={`h-5 w-5 ${b.unlocked ? 'text-teal-deep' : 'text-ink-muted'}`} />
                  <span className="text-[10px] font-bold text-ink-muted">{pct}%</span>
                </div>
                <p className="mt-2.5 text-xs font-bold text-ink">{b.title}</p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-sage-100">
                  <div
                    className={`h-full rounded-full ${b.unlocked ? 'bg-teal-muted' : 'bg-sage-400'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[10px] text-ink-muted">
                  {b.progress} / {b.target}
                </p>
              </Link>
            );
          })}
        </div>
      </motion.section>

      {/* More Discoverable Modules Footer Cards */}
      <motion.section {...reveal} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { to: '/community-map', title: 'Community Map', desc: 'Consented crowd-sourced reports & blackspots.', icon: Radio },
          { to: '/digital-postcards', title: 'Digital Postcards', desc: 'Create shareable journey cards.', icon: BookOpen },
          { to: '/route-challenges', title: 'Explorer Challenges', desc: 'Earn XP mapping hill bends.', icon: Activity },
          { to: '/help-support', title: 'System Honesty', desc: 'Demo vs Live vs Android matrix.', icon: ShieldCheck },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="nb-card nb-card-hover flex items-start gap-3 rounded-2xl p-4"
            >
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-sage-100 text-teal-deep">
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-ink">{item.title}</p>
                <p className="mt-0.5 text-[11px] text-ink-soft">{item.desc}</p>
              </div>
            </Link>
          );
        })}
      </motion.section>

      <HonestyNotice title="Transparent Prototype Note:">
        NetBridge AI intentionally avoids GPS tracking and never fabricates live telecom measurements or fake SOS
        delivery confirmations. Predicted coverage uses our clearly labelled Python AI demo model (`backend/ml/pipeline.py`).
      </HonestyNotice>
    </div>
  );
};
