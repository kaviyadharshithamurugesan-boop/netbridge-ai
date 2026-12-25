import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bookmark,
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileBarChart2,
  Globe,
  HelpCircle,
  Home,
  LayoutGrid,
  Lock,
  Map,
  MapPin,
  Menu,
  Palette,
  Radio,
  Route,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Signal,
  SignalZero,
  Sparkles,
  TrendingUp,
  Trophy,
  User,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AnimatedWorld } from './AnimatedWorld';
import { NetBuddyAvatar } from './NetBuddy';
import { ReachabilityPill } from './ui/Primitives';

const MAIN_NAV = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/explore', label: 'Explore', icon: Compass },
  { to: '/route-planner', label: 'Route Planner', icon: Route },
  { to: '/safety', label: 'Safety', icon: ShieldCheck },
  { to: '/profile', label: 'Profile', icon: User },
];

const DRAWER_GROUPS = [
  {
    title: 'Core Navigation',
    links: [
      { to: '/', label: 'Home Dashboard', icon: Home },
      { to: '/explore', label: 'Explore Hub', icon: Compass },
      { to: '/route-planner', label: 'Smart Route Planner', icon: Route },
      { to: '/safety', label: 'Safety Center', icon: ShieldCheck },
      { to: '/profile', label: 'Profile', icon: User },
    ],
  },
  {
    title: 'AI Network Intelligence',
    links: [
      { to: '/network-intelligence', label: 'Network Intelligence', icon: Sparkles },
      { to: '/network-analytics', label: 'Network Analytics', icon: BarChart3 },
      { to: '/coverage-explorer', label: 'Coverage Explorer', icon: Map },
      { to: '/operator-comparison', label: 'Operator Comparison', icon: Signal },
      { to: '/dead-zones', label: 'Dead Zone Explorer', icon: SignalZero },
      { to: '/signal-recovery', label: 'Signal Recovery', icon: TrendingUp },
      { to: '/community-map', label: 'Community Network Map', icon: Globe },
      { to: '/saved-routes', label: 'Saved Routes', icon: Bookmark },
    ],
  },
  {
    title: 'Safety & Communication',
    links: [
      { to: '/emergency-sos', label: 'Emergency SOS', icon: ShieldAlert },
      { to: '/emergency-history', label: 'Emergency History & Queue', icon: Activity },
      { to: '/live-location', label: 'Live Location Sharing', icon: MapPin },
      { to: '/trusted-contacts', label: 'Trusted Contacts', icon: Users },
      { to: '/notifications', label: 'Notifications Center', icon: Bell },
    ],
  },
  {
    title: 'Travel Companion & Fun',
    links: [
      { to: '/journey-diary', label: 'My Journey Diary', icon: BookOpen },
      { to: '/journey-reports', label: 'Journey Reports', icon: FileBarChart2 },
      { to: '/travel-stats', label: 'Travel Statistics', icon: BarChart3 },
      { to: '/achievements', label: 'Achievements', icon: Award },
      { to: '/route-challenges', label: 'Route Challenges', icon: Trophy },
      { to: '/digital-postcards', label: 'Digital Postcards', icon: LayoutGrid },
      { to: '/travel-memories', label: 'Travel Photo Memories', icon: Camera },
    ],
  },
  {
    title: 'Preferences & Support',
    links: [
      { to: '/privacy-settings', label: 'Privacy Settings', icon: Lock },
      { to: '/theme-settings', label: 'Theme & Motion', icon: Palette },
      { to: '/account-settings', label: 'Account Settings', icon: Settings },
      { to: '/help-support', label: 'Help & Architecture Guide', icon: HelpCircle },
    ],
  },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [simBarOpen, setSimBarOpen] = useState(false);
  const {
    activeRoute,
    currentSegment,
    sim,
    setSimSegment,
    toggleOfflineMode,
    reachabilityStatus,
    unreadCount,
    theme,
    unlockedToast,
    dismissToast,
    dbSyncError,
    dismissDbSyncError,
  } = useApp();

  const isSosPage = location.pathname === '/emergency-sos';

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      {/* Continuous animated travel scenery behind entire app */}
      <AnimatedWorld variant="global" />

      {/* Serious Emergency Banner when SOS is active */}
      {sim.isSosActive && (
        <div className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 bg-coral-deep px-4 py-2.5 text-xs font-semibold text-white shadow-md">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 sos-pulse" />
            <span>EMERGENCY SOS MODE ACTIVE — Monitoring multi-channel delivery &amp; retry queue.</span>
          </div>
          <Link to="/emergency-sos" className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-coral-deep">
            Open SOS Console
          </Link>
        </div>
      )}

      {/* Subtle Honest Demo Mode Strip */}
      {theme.showDemoBanner && !sim.isSosActive && (
        <div className="border-b border-sage-400/15 bg-white/70 px-4 py-1.5 text-center text-[11px] font-medium text-ink-soft backdrop-blur-md">
          <span className="font-semibold text-teal-deep">NetBridge AI · GPS-Free Demo Mode:</span> Predictions &amp; cell locations use clearly labelled demo data. Native SMS/SIM APIs require Android packaging.{' '}
          <Link to="/help-support" className="underline decoration-teal-muted/50 underline-offset-2 hover:text-teal-deep">
            View implementation matrix
          </Link>
        </div>
      )}

      {/* Database Sync Error Banner (shown only when backend sync fails) */}
      {dbSyncError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-coral/30 bg-coral-soft px-4 py-2 text-[11px] font-medium text-coral-deep"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
            <span>{dbSyncError}</span>
          </div>
          <button
            type="button"
            onClick={dismissDbSyncError}
            className="rounded-full p-1 text-coral-deep transition hover:bg-coral/15"
            aria-label="Dismiss database sync warning"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Floating Glass Header */}
      <header className="sticky top-0 z-40 border-b border-sage-400/15 bg-cream/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-sage-400/25 bg-white/90 text-ink transition hover:border-teal-muted hover:bg-sage-50"
              aria-label="Open full navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-muted to-sage-500 text-white shadow-sm">
                <Radio className="h-5 w-5" />
              </div>
              <div className="leading-tight">
                <span className="font-display text-lg font-bold tracking-tight text-ink">NetBridge</span>
                <span className="ml-1 rounded-md bg-sage-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-deep">
                  AI
                </span>
                <p className="hidden text-[10px] font-medium text-ink-muted sm:block">
                  Network Intelligence &amp; Safety
                </p>
              </div>
            </Link>
          </div>

          {/* Desktop primary navigation */}
          <nav className="hidden items-center gap-1 rounded-full border border-sage-400/20 bg-white/80 p-1 shadow-sm lg:flex">
            {MAIN_NAV.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-teal-muted text-white shadow-sm'
                      : 'text-ink-soft hover:bg-sage-50 hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Header Actions */}
          <div className="flex items-center gap-2">
            <div className="hidden xl:block">
              <ReachabilityPill status={reachabilityStatus} />
            </div>
            <Link
              to="/notifications"
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-sage-400/25 bg-white/90 text-ink transition hover:border-teal-muted hover:bg-sage-50"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-coral px-1 text-[10px] font-bold text-white shadow-sm">
                  {unreadCount}
                </span>
              )}
            </Link>
            <Link
              to="/emergency-sos"
              className="sos-pulse inline-flex items-center gap-1.5 rounded-full bg-coral px-3.5 py-2 text-xs font-bold text-white shadow-sos transition hover:bg-coral-deep"
            >
              <ShieldAlert className="h-4 w-4" />
              <span className="hidden sm:inline">SOS</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className={`mx-auto max-w-7xl px-4 pb-32 pt-6 sm:px-6 lg:pb-24 ${isSosPage ? 'relative z-10' : ''}`}>
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={theme.reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={theme.reducedMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Interactive Route Simulator Pill (Floating, collapsible) */}
      <div className="fixed bottom-20 right-4 z-30 lg:bottom-5">
        {simBarOpen ? (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="w-[310px] rounded-3xl border border-sage-400/30 bg-white/95 p-4 shadow-float backdrop-blur-xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-teal-muted">
                Journey Simulator (Demo)
              </span>
              <button
                type="button"
                onClick={() => setSimBarOpen(false)}
                className="rounded-full p-1 text-ink-muted hover:bg-sage-50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-xs font-semibold text-ink">{currentSegment.name}</p>
            <p className="text-[11px] text-ink-muted">
              Stop {sim.segmentIndex + 1} of {activeRoute.segments.length} · {currentSegment.startKm} km
            </p>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                disabled={sim.segmentIndex <= 0}
                onClick={() => setSimSegment(sim.segmentIndex - 1)}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-sage-400/25 bg-sage-50 px-2.5 py-2 text-xs font-semibold text-ink disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={sim.segmentIndex >= activeRoute.segments.length - 1}
                onClick={() => setSimSegment(sim.segmentIndex + 1)}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-teal-muted px-2.5 py-2 text-xs font-semibold text-white disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={toggleOfflineMode}
              className={`mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                sim.isOfflineSimulated
                  ? 'bg-coral text-white'
                  : 'border border-coral/35 bg-coral-soft text-coral-deep hover:bg-coral/15'
              }`}
            >
              <WifiOff className="h-3.5 w-3.5" />
              {sim.isOfflineSimulated ? 'Restore Signal (Demo)' : 'Simulate Complete Blackout'}
            </button>
          </motion.div>
        ) : (
          <button
            type="button"
            onClick={() => setSimBarOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-sage-400/30 bg-white/95 px-3.5 py-2 text-xs font-semibold text-teal-deep shadow-float backdrop-blur-md transition hover:scale-105"
          >
            <Compass className="h-4 w-4 text-teal-muted" />
            <span>Step Journey</span>
            <span className="rounded-full bg-sage-100 px-2 py-0.5 text-[10px] font-bold">
              {sim.segmentIndex + 1}/{activeRoute.segments.length}
            </span>
          </button>
        )}
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-40 border-t border-sage-400/20 bg-white/92 px-2 pb-2 pt-1.5 backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-md items-center justify-around">
          {MAIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-0.5 rounded-2xl px-3 py-1.5 text-[10px] font-semibold transition ${
                  active ? 'bg-sage-100 text-teal-deep' : 'text-ink-muted'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Slide-out Full Menu Drawer (All 28 pages) */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 z-50 bg-ink/25 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className="fixed inset-y-0 left-0 z-50 flex w-[310px] max-w-[86vw] flex-col bg-cream shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-sage-400/20 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <NetBuddyAvatar mood="greeting" size="sm" />
                  <div>
                    <p className="font-display text-lg font-bold text-ink">NetBridge AI</p>
                    <p className="text-[11px] text-ink-muted">All Modules &amp; Pages</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-full p-2 text-ink-soft hover:bg-sage-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-4">
                {DRAWER_GROUPS.map((group) => (
                  <div key={group.title} className="mb-5">
                    <p className="mb-2 px-2 text-[10px] font-bold uppercase tracking-[0.14em] text-teal-muted">
                      {group.title}
                    </p>
                    <div className="space-y-0.5">
                      {group.links.map((lk) => {
                        const Icon = lk.icon;
                        const active = location.pathname === lk.to;
                        return (
                          <Link
                            key={lk.to}
                            to={lk.to}
                            onClick={() => setDrawerOpen(false)}
                            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                              active
                                ? 'bg-teal-muted text-white shadow-sm'
                                : 'text-ink-soft hover:bg-sage-100/80 hover:text-ink'
                            }`}
                          >
                            <Icon className="h-4 w-4 flex-shrink-0" />
                            <span>{lk.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Animated Achievement Unlock Toast */}
      <AnimatePresence>
        {unlockedToast && (
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed left-1/2 top-20 z-50 flex w-[92vw] max-w-md -translate-x-1/2 items-center gap-4 rounded-3xl border border-sage-300 bg-white p-4 shadow-float"
          >
            <NetBuddyAvatar mood="celebrate" size="sm" />
            <div className="flex-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-teal-muted">Achievement Unlocked!</p>
              <p className="font-display text-base font-bold text-ink">{unlockedToast.title}</p>
              <p className="text-xs text-ink-soft">{unlockedToast.description}</p>
            </div>
            <button
              type="button"
              onClick={dismissToast}
              className="rounded-full p-1.5 text-ink-muted hover:bg-sage-50"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
