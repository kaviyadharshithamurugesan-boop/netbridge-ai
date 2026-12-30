import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  INITIAL_ACHIEVEMENTS,
  INITIAL_ALERTS,
  INITIAL_COMMUNITY_REPORTS,
  INITIAL_CONTACTS,
  INITIAL_DIARY,
  INITIAL_MEMORIES,
  INITIAL_NOTIFICATIONS,
  INITIAL_POSTCARDS,
  INITIAL_ROUTES,
} from '../data/mockData';
import { useAuth } from './AuthContext';
import { api } from '../services/api';
import { buildCellLocationEstimate, ApproxLocationEstimate } from '../services/nativeBridge';
import {
  buildMapsUrl,
  loadSosQueue,
  makeIdempotencyKey,
  QueuedSosPayload,
  readBatteryPctIfSupported,
  requestSosGpsFix,
  saveSosQueue,
} from '../utils/sosHelper';
import {
  AchievementBadge,
  AppNotification,
  CommChannel,
  CommunityReport,
  EmergencyAlertRecord,
  JourneyDiaryEntry,
  NetBuddyMood,
  PlannedRoute,
  PostcardData,
  PrivacySettings,
  ReachabilityStatus,
  RouteSegment,
  SimulationState,
  ThemeSettings,
  TravelMemory,
  TrustedContact,
  UserProfile,
} from '../types';

const LEGACY_STORAGE_KEY = 'netbridge_ai_state_v1';
const getStorageKey = (userId: string) => `netbridge_ai_state_v2_${userId}`;
const DEMO_EMAIL = 'kaviya.explorer@netbridge.demo';

interface PersistedSlice {
  routes: PlannedRoute[];
  contacts: TrustedContact[];
  alerts: EmergencyAlertRecord[];
  notifications: AppNotification[];
  diary: JourneyDiaryEntry[];
  achievements: AchievementBadge[];
  communityReports: CommunityReport[];
  memories: TravelMemory[];
  postcards: PostcardData[];
  theme: ThemeSettings;
  privacy: PrivacySettings;
  profile: UserProfile;
  sim: SimulationState;
}

const DEFAULT_STATE: PersistedSlice = {
  routes: INITIAL_ROUTES,
  contacts: INITIAL_CONTACTS,
  alerts: INITIAL_ALERTS,
  notifications: INITIAL_NOTIFICATIONS,
  diary: INITIAL_DIARY,
  achievements: INITIAL_ACHIEVEMENTS,
  communityReports: INITIAL_COMMUNITY_REPORTS,
  memories: INITIAL_MEMORIES,
  postcards: INITIAL_POSTCARDS,
  theme: {
    palette: 'cream',
    reducedMotion: false,
    showNetBuddy: true,
    showAnimatedWorld: true,
    showDemoBanner: true,
  },
  privacy: {
    locationSharingConsent: true,
    communityDataConsent: false,
    autoPreemptiveAlerts: true,
    autoNetworkRestoredAlert: true,
    lowBatteryAlertEnabled: true,
    lowBatteryThreshold: 25,
    shareApproximateOnly: true,
  },
  profile: {
    name: 'Explorer',
    email: '',
    homeBase: '',
    preferredOperator: 'Airtel',
    secondaryOperator: 'BSNL',
    bloodGroup: '',
    emergencyNote: '',
    medicalAllergies: '',
    batteryPct: 78,
  },
  sim: {
    routeId: 'rt-valparai',
    segmentIndex: 1, // Start at Aliyar Checkpost Approach — great narrative for upcoming dead zone!
    progressPct: 36,
    isOfflineSimulated: false,
    isSosActive: false,
    warned300m: true,
    checkInMinutesLeft: 24,
    lastUpdatedIso: new Date().toISOString(),
  },
};

function buildAuthProfile(authUser: {
  email?: string;
  user_metadata?: Record<string, unknown>;
}): UserProfile {
  const rawEmail = (authUser.email || '').trim();
  const metaName =
    typeof authUser.user_metadata?.display_name === 'string'
      ? authUser.user_metadata.display_name.trim()
      : typeof authUser.user_metadata?.full_name === 'string'
        ? authUser.user_metadata.full_name.trim()
        : '';
  const fallbackName = rawEmail
    ? rawEmail
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
    : 'Explorer';
  return {
    ...DEFAULT_STATE.profile,
    name: metaName || fallbackName,
    email: rawEmail,
  };
}

function loadStateForUser(userId: string, fallbackProfile: UserProfile): PersistedSlice {
  const base: PersistedSlice = { ...DEFAULT_STATE, profile: fallbackProfile };
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<PersistedSlice>;
    const cachedProfile: Partial<UserProfile> = parsed.profile || {};
    const safeCachedEmail =
      cachedProfile.email &&
      (cachedProfile.email.toLowerCase() !== DEMO_EMAIL || fallbackProfile.email.toLowerCase() === DEMO_EMAIL)
        ? cachedProfile.email
        : fallbackProfile.email;
    const safeCachedName =
      cachedProfile.name && cachedProfile.name.trim()
        ? cachedProfile.name
        : fallbackProfile.name;
    return {
      ...base,
      ...parsed,
      theme: { ...DEFAULT_STATE.theme, ...(parsed.theme || {}) },
      privacy: { ...DEFAULT_STATE.privacy, ...(parsed.privacy || {}) },
      profile: {
        ...fallbackProfile,
        ...cachedProfile,
        name: safeCachedName,
        email: safeCachedEmail,
      },
      sim: { ...DEFAULT_STATE.sim, ...(parsed.sim || {}) },
    };
  } catch {
    return base;
  }
}

interface AppContextValue extends PersistedSlice {
  activeRoute: PlannedRoute;
  currentSegment: RouteSegment;
  nextDeadZone: { segment: RouteSegment; distanceKm: number; distanceLabel: string } | null;
  nextRecovery: { segment: RouteSegment; distanceKm: number } | null;
  reachabilityStatus: ReachabilityStatus;
  locationEstimate: ApproxLocationEstimate;
  buddyMood: NetBuddyMood;
  buddyMessage: string;
  unreadCount: number;
  unlockedToast: AchievementBadge | null;
  dismissToast: () => void;
  dbConnected: boolean;
  dbSyncError: string | null;
  dismissDbSyncError: () => void;

  // Actions
  setSimSegment: (index: number) => void;
  setActiveRouteId: (routeId: string) => void;
  toggleOfflineMode: () => void;
  triggerSos: (note?: string, preferredChannel?: CommChannel) => Promise<EmergencyAlertRecord>;
  resolveSos: () => void;
  retryPendingAlerts: () => Promise<number>;
  retrySingleAlert: (id: string) => Promise<void>;
  confirmManualCheckpoint: () => void;
  sendCheckIn: () => void;
  startCheckInTimer: (minutes: number | null) => void;

  addContact: (contact: Omit<TrustedContact, 'id'>) => void;
  updateContact: (id: string, patch: Partial<TrustedContact>) => void;
  removeContact: (id: string) => void;

  toggleSaveRoute: (id: string) => void;
  addRoute: (route: PlannedRoute) => void;

  addDiaryEntry: (entry: Omit<JourneyDiaryEntry, 'id'>) => void;
  addCommunityReport: (report: Omit<CommunityReport, 'id' | 'timestamp'>) => void;
  addMemory: (mem: Omit<TravelMemory, 'id'>) => void;
  addPostcard: (card: Omit<PostcardData, 'id'>) => void;

  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  updateTheme: (patch: Partial<ThemeSettings>) => void;
  updatePrivacy: (patch: Partial<PrivacySettings>) => void;
  updateProfile: (patch: Partial<UserProfile>) => Promise<{ ok: boolean; error?: string }>;
  resetAllData: () => void;
  setBuddyOverride: (mood: NetBuddyMood | null, message?: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user: authUser, session: authSession } = useAuth();
  const [state, setState] = useState<PersistedSlice>(DEFAULT_STATE);
  const [hydratedForUserId, setHydratedForUserId] = useState<string | null>(null);
  const [unlockedToast, setUnlockedToast] = useState<AchievementBadge | null>(null);
  const [buddyOverride, setBuddyOverrideState] = useState<{ mood: NetBuddyMood; message?: string } | null>(null);
  const [manualCheckpointAt, setManualCheckpointAt] = useState<string | null>(null);
  const [dbConnected, setDbConnected] = useState(false);
  const [dbSyncError, setDbSyncError] = useState<string | null>(null);

  // Hydrate ONLY when authenticated via Supabase Auth (automatic demo login REMOVED).
  // Isolates localStorage by authenticated user ID so accounts can never leak into each other.
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }

    if (!authUser || !authSession?.access_token) {
      setHydratedForUserId(null);
      setDbConnected(false);
      setDbSyncError(null);
      setState(DEFAULT_STATE);
      return;
    }

    const authProfile = buildAuthProfile(authUser);
    setState(loadStateForUser(authUser.id, authProfile));
    setHydratedForUserId(authUser.id);

    let cancelled = false;
    api
      .bootstrap()
      .then((data) => {
        if (cancelled) return;
        setDbConnected(true);
        setDbSyncError(null);
        setState((prev) => ({
          ...prev,
          profile: data.profile
            ? {
                ...authProfile,
                ...data.profile,
                name: data.profile.name?.trim() || authProfile.name,
                email: data.profile.email?.trim() || authProfile.email,
              }
            : authProfile,
          privacy: data.privacy || prev.privacy,
          theme: data.theme || prev.theme,
          contacts: data.contacts,
          routes: data.routes.length ? data.routes : DEFAULT_STATE.routes,
          diary: data.diary,
          alerts: data.alerts,
          notifications: data.notifications,
          achievements: data.achievements.length ? data.achievements : prev.achievements,
          memories: data.memories,
          postcards: data.postcards,
          communityReports: data.communityReports,
          sim: {
            ...prev.sim,
            routeId: data.routes.some((r) => r.id === prev.sim.routeId)
              ? prev.sim.routeId
              : data.routes[0]?.id || DEFAULT_STATE.routes[0].id,
          },
        }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setDbConnected(false);
        setDbSyncError(
          `Database sync unavailable (${err instanceof Error ? err.message : 'backend unreachable'}). Showing your Supabase account locally until the backend responds.`,
        );
      });
    return () => {
      cancelled = true;
    };
  }, [authUser?.id, authSession?.access_token]);

  const syncWrite = (promise: Promise<unknown>, label: string) => {
    promise
      .then(() => {
        setDbConnected(true);
        setDbSyncError(null);
      })
      .catch((err: unknown) => {
        setDbSyncError(`Could not sync ${label} to database: ${err instanceof Error ? err.message : 'offline'}`);
      });
  };

  useEffect(() => {
    if (!authUser?.id || hydratedForUserId !== authUser.id) return;
    try {
      localStorage.setItem(getStorageKey(authUser.id), JSON.stringify(state));
    } catch {
      // Storage quota full — ignore gracefully
    }
  }, [state, authUser?.id, hydratedForUserId]);

  useEffect(() => {
    document.documentElement.dataset.theme = state.theme.palette;
    document.body.classList.toggle('reduce-motion', state.theme.reducedMotion);
  }, [state.theme.palette, state.theme.reducedMotion]);

  const activeRoute = useMemo(
    () => state.routes.find((r) => r.id === state.sim.routeId) || state.routes[0],
    [state.routes, state.sim.routeId],
  );

  const safeIndex = Math.min(state.sim.segmentIndex, activeRoute.segments.length - 1);
  const currentSegment = activeRoute.segments[safeIndex];

  const effectiveQuality = state.sim.isOfflineSimulated ? 'no_signal' : currentSegment.quality;

  const nextDeadZone = useMemo(() => {
    for (let i = safeIndex + 1; i < activeRoute.segments.length; i++) {
      if (activeRoute.segments[i].quality === 'no_signal') {
        const dist = Math.max(0.3, Number((activeRoute.segments[i].startKm - currentSegment.startKm).toFixed(1)));
        const approxMeters = i === safeIndex + 1 && dist <= 1 ? 300 : Math.round(dist * 1000);
        return {
          segment: activeRoute.segments[i],
          distanceKm: dist,
          distanceLabel: approxMeters <= 950 ? `~${approxMeters} m` : `~${dist.toFixed(1)} km`,
        };
      }
    }
    return null;
  }, [activeRoute, safeIndex, currentSegment.startKm]);

  const nextRecovery = useMemo(() => {
    if (effectiveQuality !== 'no_signal' && effectiveQuality !== 'weak' && effectiveQuality !== 'very_weak' && effectiveQuality !== 'low') return null;
    for (let i = safeIndex + 1; i < activeRoute.segments.length; i++) {
      if (
        activeRoute.segments[i].quality === 'medium' ||
        activeRoute.segments[i].quality === 'moderate' ||
        activeRoute.segments[i].quality === 'high' ||
        activeRoute.segments[i].quality === 'excellent'
      ) {
        return {
          segment: activeRoute.segments[i],
          distanceKm: Math.max(0.8, Number((activeRoute.segments[i].startKm - currentSegment.startKm).toFixed(1))),
        };
      }
    }
    return null;
  }, [activeRoute, safeIndex, effectiveQuality, currentSegment.startKm]);

  const reachabilityStatus: ReachabilityStatus = useMemo(() => {
    if (state.sim.isOfflineSimulated || effectiveQuality === 'no_signal') return 'Currently Unreachable';
    if (currentSegment.note?.toLowerCase().includes('recovers') && safeIndex > 0) return 'Network Restored';
    if (nextDeadZone && nextDeadZone.distanceKm <= 10) return 'Entering a Dead Zone';
    if (effectiveQuality === 'weak' || effectiveQuality === 'very_weak' || effectiveQuality === 'low') return 'Network Becoming Weak';
    return 'Online and Reachable';
  }, [state.sim.isOfflineSimulated, effectiveQuality, currentSegment.note, safeIndex, nextDeadZone]);

  const locationEstimate = useMemo(
    () =>
      buildCellLocationEstimate(
        currentSegment.name,
        currentSegment.lat,
        currentSegment.lng,
        state.sim.isOfflineSimulated || effectiveQuality === 'no_signal',
        Boolean(manualCheckpointAt),
      ),
    [currentSegment, state.sim.isOfflineSimulated, effectiveQuality, manualCheckpointAt],
  );

  const computedBuddy = useMemo<{ mood: NetBuddyMood; message: string }>(() => {
    if (state.sim.isSosActive) {
      return {
        mood: 'emergency',
        message: 'Emergency mode active. Stay calm — NetBridge AI is managing your alert queue.',
      };
    }
    if (reachabilityStatus === 'Currently Unreachable') {
      return {
        mood: 'warning',
        message: 'Offline zone! Any alerts are stored safely in your local queue until connectivity returns.',
      };
    }
    if (reachabilityStatus === 'Entering a Dead Zone') {
      return {
        mood: 'warning',
        message: 'Network may become weak ahead! Your trusted contacts can be notified before the dip.',
      };
    }
    if (reachabilityStatus === 'Network Restored') {
      return {
        mood: 'celebrate',
        message: 'Connectivity restored! Updated cell location is ready for your contacts.',
      };
    }
    if (safeIndex === activeRoute.segments.length - 1) {
      return {
        mood: 'celebrate',
        message: 'Great! You completed your journey safely.',
      };
    }
    if (effectiveQuality === 'insufficient_data') {
      return {
        mood: 'greeting',
        message: `Ready for a safe journey, ${state.profile.name}? No verified signal readings yet for this road section.`,
      };
    }
    return {
      mood: 'greeting',
      message: `Ready for a safe journey, ${state.profile.name}? Signal status looks ${effectiveQuality.replace(/_/g, ' ')} right now.`,
    };
  }, [state.sim.isSosActive, reachabilityStatus, safeIndex, activeRoute.segments.length, state.profile.name, effectiveQuality]);

  const buddyMood = buddyOverride?.mood || computedBuddy.mood;
  const buddyMessage = buddyOverride?.message || computedBuddy.message;

  const unreadCount = useMemo(() => state.notifications.filter((n) => !n.read).length, [state.notifications]);

  const pushNotification = (
    draft: Omit<AppNotification, 'id' | 'timestamp' | 'read'>,
    prev: PersistedSlice,
  ): AppNotification[] => [
    {
      ...draft,
      id: `nt-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      timestamp: 'Just now',
      read: false,
    },
    ...prev.notifications,
  ];

  const unlockBadgeIfReady = (achievements: AchievementBadge[], id: string, increment: number) => {
    let newlyUnlocked: AchievementBadge | null = null;
    const next = achievements.map((b) => {
      if (b.id !== id) return b;
      const newProg = Math.min(b.target, b.progress + increment);
      if (!b.unlocked && newProg >= b.target) {
        newlyUnlocked = { ...b, progress: newProg, unlocked: true, unlockedAt: 'Just now' };
        return newlyUnlocked;
      }
      return { ...b, progress: newProg };
    });
    if (newlyUnlocked) {
      setUnlockedToast(newlyUnlocked);
    }
    return next;
  };

  const setSimSegment = (index: number) => {
    setManualCheckpointAt(null);
    setState((prev) => {
      const route = prev.routes.find((r) => r.id === prev.sim.routeId) || prev.routes[0];
      const clamped = Math.max(0, Math.min(index, route.segments.length - 1));
      const oldSeg = route.segments[Math.min(prev.sim.segmentIndex, route.segments.length - 1)];
      const newSeg = route.segments[clamped];
      const progressPct = Math.round(((clamped + 0.5) / route.segments.length) * 100);

      let nextAlerts = prev.alerts;
      let nextNotifs = prev.notifications;
      let offline = prev.sim.isOfflineSimulated;

      // Entering dead zone: auto pre-emptive alert if enabled
      if (newSeg.quality === 'no_signal' && oldSeg.quality !== 'no_signal' && prev.privacy.autoPreemptiveAlerts) {
        const recipients = prev.contacts.filter((c) => c.notifyPreemptive).map((c) => c.name);
        if (recipients.length) {
          nextAlerts = [
            {
              id: `al-${Date.now()}`,
              type: 'Pre-emptive Alert',
              timestamp: 'Just now',
              locationLabel: `Last known near ${oldSeg.name}`,
              locationSource: 'Cell-Tower Estimate (Demo)',
              accuracyMeters: 420,
              status: 'Sent',
              channel: 'Mobile Internet',
              recipients,
              message: `Network Alert: Entering predicted dead zone (${newSeg.name}). Last reported area: ${oldSeg.name}.`,
              attempts: 1,
              honestNote: 'Demo simulation: dispatched before simulated signal dropped.',
            },
            ...nextAlerts,
          ];
          nextNotifs = pushNotification(
            {
              category: 'alert',
              title: 'Pre-emptive Alert Dispatched (Demo)',
              body: `${recipients.length} trusted contacts warned before ${newSeg.name} dead zone.`,
              severity: 'warning',
              link: '/emergency-history',
            },
            prev,
          );
        }
        offline = true;
      }

      // Leaving dead zone: auto network restored notification!
      if ((oldSeg.quality === 'no_signal' || prev.sim.isOfflineSimulated) && newSeg.quality !== 'no_signal') {
        offline = false;
        if (prev.privacy.autoNetworkRestoredAlert) {
          const recipients = prev.contacts.filter((c) => c.notifyRestored).map((c) => c.name);
          nextAlerts = [
            {
              id: `al-${Date.now() + 1}`,
              type: 'Network Restored',
              timestamp: 'Just now',
              locationLabel: `${newSeg.name} (Cell Area)`,
              locationSource: 'Network-Based Estimate (Demo)',
              accuracyMeters: 310,
              status: 'Sent',
              channel: 'Mobile Internet',
              recipients,
              message: `Network Restored! Now reachable near ${newSeg.name} (${newSeg.tech}, ${newSeg.signalDbm} dBm).`,
              attempts: 1,
              honestNote: 'Updated location sent after exiting dead zone — never reuses stale label as live.',
            },
            ...nextAlerts,
          ];
          nextNotifs = pushNotification(
            {
              category: 'restored',
              title: 'Connectivity Restored!',
              body: `Signal returned at ${newSeg.name}. ${recipients.length} contacts notified with new location.`,
              severity: 'success',
              link: '/signal-recovery',
            },
            prev,
          );
        }
      }

      return {
        ...prev,
        alerts: nextAlerts,
        notifications: nextNotifs,
        sim: {
          ...prev.sim,
          segmentIndex: clamped,
          progressPct,
          isOfflineSimulated: offline,
          lastUpdatedIso: new Date().toISOString(),
        },
      };
    });
  };

  const setActiveRouteId = (routeId: string) => {
    setManualCheckpointAt(null);
    setState((prev) => ({
      ...prev,
      sim: {
        ...prev.sim,
        routeId,
        segmentIndex: 0,
        progressPct: 12,
        isOfflineSimulated: false,
        lastUpdatedIso: new Date().toISOString(),
      },
    }));
  };

  const toggleOfflineMode = () => {
    setState((prev) => {
      const nextOffline = !prev.sim.isOfflineSimulated;
      return {
        ...prev,
        sim: {
          ...prev.sim,
          isOfflineSimulated: nextOffline,
          lastUpdatedIso: new Date().toISOString(),
        },
        notifications: pushNotification(
          {
            category: nextOffline ? 'alert' : 'restored',
            title: nextOffline ? 'Offline Blackout Simulated' : 'Connectivity Restored (Simulated)',
            body: nextOffline
              ? 'No network path available. Any SOS alerts will queue locally and retry when signal returns.'
              : 'Network path restored. Visit Emergency History to retry pending queued alerts.',
            severity: nextOffline ? 'warning' : 'success',
            link: '/emergency-sos',
          },
          prev,
        ),
      };
    });
  };

  const triggerSos = async (note?: string, preferredChannel?: CommChannel): Promise<EmergencyAlertRecord> => {
    const browserOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
    const isOffline = !browserOnline || state.sim.isOfflineSimulated || currentSegment.quality === 'no_signal';
    const recipients = state.contacts.filter((c) => c.notifySos).map((c) => `${c.name} (${c.relationship})`);
    const channel: CommChannel = isOffline
      ? 'Local Offline Retry Queue'
      : preferredChannel || 'Mobile Internet';
    const idempotencyKey = makeIdempotencyKey();
    const localId = idempotencyKey;

    // Gather REAL optional telemetry without fabricating values
    const [gpsFix, batteryPct] = await Promise.all([
      requestSosGpsFix(4500),
      readBatteryPctIfSupported(),
    ]);
    const validLat = gpsFix ? gpsFix.lat : null;
    const validLng = gpsFix ? gpsFix.lng : null;
    const mapsUrl = buildMapsUrl(validLat, validLng);
    const locLabel = gpsFix
      ? `Live GPS (${gpsFix.lat.toFixed(5)}, ${gpsFix.lng.toFixed(5)})`
      : locationEstimate.label;
    const locSource = gpsFix ? 'browser_gps_live' : locationEstimate.source;
    const accMeters = gpsFix ? gpsFix.accuracyMeters : locationEstimate.accuracyMeters;
    const netStatus = isOffline ? 'Offline / No Internet' : `Online (${navigator.onLine ? 'Browser Connected' : 'Unknown'})`;
    const jStatus = `On route: ${activeRoute.name} (${currentSegment.name})`;

    const requiresNative = channel.includes('Android Layer') || channel.includes('Wi-Fi Calling');
    const initialStatus = isOffline || requiresNative ? 'Pending' : 'Sending';

    const localRecord: EmergencyAlertRecord = {
      id: localId,
      idempotencyKey,
      type: 'SOS',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' IST',
      locationLabel: locLabel,
      locationSource: locSource,
      accuracyMeters: accMeters,
      lat: validLat,
      lng: validLng,
      mapsUrl,
      userName: state.profile.name,
      journeyStatus: jStatus,
      networkStatus: netStatus,
      batteryPct,
      status: initialStatus,
      channel,
      recipients,
      message:
        note?.trim() ||
        `EMERGENCY SOS from ${state.profile.name}. Location: ${locLabel}.${mapsUrl ? ` Map: ${mapsUrl}` : ''} Network: ${netStatus}. Battery: ${batteryPct != null ? `${batteryPct}%` : 'Unavailable'}.`,
      attempts: 1,
      honestNote: isOffline
        ? 'Offline — saved securely in local retry queue. Will retry automatically when internet returns. Web app cannot send SMS.'
        : requiresNative
          ? 'SMS / Secondary SIM delivery is NOT supported from the web app — requires native Android integration.'
          : 'Sending to backend — awaiting confirmation before marking Sent...',
    };

    setState((prev) => ({
      ...prev,
      alerts: [localRecord, ...prev.alerts],
      sim: { ...prev.sim, isSosActive: true, lastUpdatedIso: new Date().toISOString() },
    }));

    const queuedPayload: QueuedSosPayload = {
      localId,
      idempotency_key: idempotencyKey,
      event_type: 'SOS',
      channel,
      location_label: locLabel,
      location_source: locSource,
      accuracy_meters: accMeters,
      lat: validLat,
      lng: validLng,
      journey_status: jStatus,
      network_status: netStatus,
      battery_pct: batteryPct,
      message: localRecord.message,
      recipients,
      has_connectivity: !isOffline,
      createdAtIso: new Date().toISOString(),
    };

    // Never call backend if definitely offline — persist locally for automatic retry
    if (isOffline) {
      if (authUser?.id) {
        saveSosQueue(authUser.id, [queuedPayload, ...loadSosQueue(authUser.id).filter((q) => q.idempotency_key !== idempotencyKey)]);
      }
      setState((prev) => ({
        ...prev,
        notifications: pushNotification(
          {
            category: 'safety',
            title: 'SOS Queued Locally (Offline)',
            body: localRecord.honestNote,
            severity: 'critical',
            link: '/emergency-history',
          },
          prev,
        ),
      }));
      return localRecord;
    }

    // Attempt real backend dispatch — ONLY mark Sent upon HTTP 2xx backend confirmation!
    try {
      const serverRec = await api.createEmergencyAlert({
        idempotency_key: idempotencyKey,
        event_type: 'SOS',
        channel,
        location_label: locLabel,
        location_source: locSource,
        accuracy_meters: accMeters,
        lat: validLat,
        lng: validLng,
        journey_status: jStatus,
        network_status: netStatus,
        battery_pct: batteryPct,
        message: localRecord.message,
        recipients: [],
        has_connectivity: !isOffline,
      });
      setDbConnected(true);
      setDbSyncError(null);
      setState((prev) => ({
        ...prev,
        alerts: prev.alerts.map((a) => (a.id === localId ? serverRec : a)),
        notifications: pushNotification(
          {
            category: 'safety',
            title: serverRec.status === 'Sent' ? 'SOS Confirmed by Backend' : 'SOS Queued on Backend',
            body: serverRec.honestNote,
            severity: 'critical',
            link: '/emergency-history',
          },
          prev,
        ),
      }));
      return serverRec;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Server unreachable';
      const failedRecord: EmergencyAlertRecord = {
        ...localRecord,
        status: 'Failed',
        honestNote: `Backend did not confirm SOS (${errMsg}). Saved securely in offline queue — retry safely when connected.`,
      };
      if (authUser?.id) {
        saveSosQueue(authUser.id, [
          { ...queuedPayload, has_connectivity: true },
          ...loadSosQueue(authUser.id).filter((q) => q.idempotency_key !== idempotencyKey),
        ]);
      }
      setDbSyncError(`SOS send failed: ${errMsg}. Queued locally for retry.`);
      setState((prev) => ({
        ...prev,
        alerts: prev.alerts.map((a) => (a.id === localId ? failedRecord : a)),
        notifications: pushNotification(
          {
            category: 'safety',
            title: 'SOS Delivery Failed — Queued for Retry',
            body: failedRecord.honestNote,
            severity: 'critical',
            link: '/emergency-history',
          },
          prev,
        ),
      }));
      return failedRecord;
    }
  };

  const resolveSos = () => {
    const activeSos = state.alerts.find((a) => a.type === 'SOS');
    if (activeSos && !activeSos.id.startsWith('sos-')) {
      syncWrite(api.resolveSosAlert(activeSos.id), 'SOS resolution');
    } else if (activeSos) {
      syncWrite(api.resolveSosAlert(activeSos.id), 'SOS resolution');
    }
    setState((prev) => ({
      ...prev,
      sim: { ...prev.sim, isSosActive: false, lastUpdatedIso: new Date().toISOString() },
    }));
  };

  const flushLocalSosQueue = async (): Promise<number> => {
    if (!authUser?.id || (typeof navigator !== 'undefined' && !navigator.onLine) || state.sim.isOfflineSimulated) {
      return 0;
    }
    const queue = loadSosQueue(authUser.id);
    if (queue.length === 0) return 0;
    const remaining: QueuedSosPayload[] = [];
    let flushed = 0;
    for (const item of queue) {
      try {
        const serverRec = await api.createEmergencyAlert({
          idempotency_key: item.idempotency_key,
          event_type: item.event_type,
          channel: 'Mobile Internet',
          location_label: item.location_label,
          location_source: item.location_source,
          accuracy_meters: item.accuracy_meters,
          lat: item.lat,
          lng: item.lng,
          journey_status: item.journey_status,
          network_status: 'Online (Auto-retried)',
          battery_pct: item.battery_pct,
          message: item.message,
          recipients: [],
          has_connectivity: true,
        });
        flushed += 1;
        setState((prev) => ({
          ...prev,
          alerts: prev.alerts.map((a) =>
            a.idempotencyKey === item.idempotency_key || a.id === item.localId ? serverRec : a,
          ),
        }));
      } catch {
        remaining.push(item);
      }
    }
    saveSosQueue(authUser.id, remaining);
    return flushed;
  };

  const retrySingleAlert = async (id: string): Promise<void> => {
    const target = state.alerts.find((a) => a.id === id);
    if (!target) return;
    setState((prev) => ({
      ...prev,
      alerts: prev.alerts.map((a) => (a.id === id ? { ...a, status: 'Sending' } : a)),
    }));
    // Check if this alert lives in the local unsent queue first
    if (authUser?.id && target.idempotencyKey) {
      const queue = loadSosQueue(authUser.id);
      const queued = queue.find((q) => q.idempotency_key === target.idempotencyKey);
      if (queued) {
        try {
          const serverRec = await api.createEmergencyAlert({
            idempotency_key: queued.idempotency_key,
            event_type: queued.event_type,
            channel: 'Mobile Internet',
            location_label: queued.location_label,
            location_source: queued.location_source,
            accuracy_meters: queued.accuracy_meters,
            lat: queued.lat,
            lng: queued.lng,
            journey_status: queued.journey_status,
            network_status: 'Online (Manual Retry)',
            battery_pct: queued.battery_pct,
            message: queued.message,
            recipients: [],
            has_connectivity: true,
          });
          saveSosQueue(authUser.id, queue.filter((q) => q.idempotency_key !== queued.idempotency_key));
          setState((prev) => ({
            ...prev,
            alerts: prev.alerts.map((a) => (a.id === id ? serverRec : a)),
          }));
          return;
        } catch (err: unknown) {
          setState((prev) => ({
            ...prev,
            alerts: prev.alerts.map((a) =>
              a.id === id
                ? {
                    ...a,
                    status: 'Failed',
                    attempts: a.attempts + 1,
                    honestNote: `Retry failed (${err instanceof Error ? err.message : 'offline'}). Kept in queue.`,
                  }
                : a,
            ),
          }));
          return;
        }
      }
    }

    try {
      const updated = await api.retryEmergencyAlert(id);
      setState((prev) => ({
        ...prev,
        alerts: prev.alerts.map((a) => (a.id === id ? updated : a)),
      }));
    } catch (err: unknown) {
      setState((prev) => ({
        ...prev,
        alerts: prev.alerts.map((a) =>
          a.id === id
            ? {
                ...a,
                status: 'Failed',
                attempts: a.attempts + 1,
                honestNote: `Retry failed (${err instanceof Error ? err.message : 'server error'}).`,
              }
            : a,
        ),
      }));
    }
  };

  const retryPendingAlerts = async (): Promise<number> => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || state.sim.isOfflineSimulated || currentSegment.quality === 'no_signal') {
      return 0;
    }
    const localCount = await flushLocalSosQueue();
    let serverCount = 0;
    try {
      const res = await api.retryPendingAlerts();
      serverCount = res.retried || 0;
      const fresh = await api.bootstrap();
      setState((prev) => ({ ...prev, alerts: fresh.alerts }));
    } catch {
      // Keep failed/pending statuses truthful
    }
    return localCount + serverCount;
  };

  // Automatically flush queued offline SOS alerts when browser internet returns
  useEffect(() => {
    const onOnline = () => {
      void flushLocalSosQueue();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [authUser?.id, state.sim.isOfflineSimulated]); // eslint-disable-line react-hooks/exhaustive-deps

  const confirmManualCheckpoint = () => {
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setManualCheckpointAt(nowLabel);
    setState((prev) => ({
      ...prev,
      notifications: pushNotification(
        {
          category: 'safety',
          title: 'Checkpoint Confirmed (GPS-Free)',
          body: `Confirmed presence near ${currentSegment.name} at ${nowLabel}.`,
          severity: 'success',
          link: '/live-location',
        },
        prev,
      ),
    }));
  };

  const sendCheckIn = () => {
    const recipients = state.contacts.filter((c) => c.priority <= 2).map((c) => c.name);
    const isOffline = state.sim.isOfflineSimulated || currentSegment.quality === 'no_signal';
    const record: EmergencyAlertRecord = {
      id: `chk-${Date.now()}`,
      type: 'Check-in',
      timestamp: 'Just now',
      locationLabel: locationEstimate.label,
      locationSource: locationEstimate.source.replace(/_/g, ' '),
      accuracyMeters: locationEstimate.accuracyMeters,
      status: isOffline ? 'Pending' : 'Sent',
      channel: isOffline ? 'Local Offline Retry Queue' : 'Mobile Internet',
      recipients,
      message: `Safe check-in from ${currentSegment.name}. Everything is okay.`,
      attempts: 1,
      honestNote: isOffline
        ? 'Queued locally until signal returns.'
        : 'Demo check-in logged. Real notification requires FCM/SMS integration.',
    };
    setState((prev) => ({
      ...prev,
      alerts: [record, ...prev.alerts],
      sim: { ...prev.sim, checkInMinutesLeft: 30 },
    }));
    syncWrite(
      api.createCheckin({
        locationLabel: record.locationLabel,
        locationSource: record.locationSource,
        note: record.message,
        timerMinutes: 30,
        hasConnectivity: !isOffline,
        recipients,
      }),
      'check-in',
    );
    syncWrite(
      api.createEmergencyAlert({
        event_type: 'Check-in',
        channel: record.channel,
        location_label: record.locationLabel,
        location_source: record.locationSource,
        accuracy_meters: record.accuracyMeters,
        message: record.message,
        recipients,
        has_connectivity: !isOffline,
      }),
      'check-in log',
    );
  };

  const startCheckInTimer = (minutes: number | null) => {
    setState((prev) => ({ ...prev, sim: { ...prev.sim, checkInMinutesLeft: minutes } }));
  };

  const addContact = (contact: Omit<TrustedContact, 'id'>) => {
    const tempId = `ct-${Date.now()}`;
    setState((prev) => ({
      ...prev,
      contacts: [...prev.contacts, { ...contact, id: tempId }],
    }));
    api
      .createContact(contact)
      .then((saved) => {
        setDbConnected(true);
        setState((prev) => ({
          ...prev,
          contacts: prev.contacts.map((c) => (c.id === tempId ? saved : c)),
        }));
      })
      .catch((err: unknown) => {
        setDbSyncError(`Could not save contact: ${err instanceof Error ? err.message : 'offline'}`);
      });
  };

  const updateContact = (id: string, patch: Partial<TrustedContact>) => {
    setState((prev) => ({
      ...prev,
      contacts: prev.contacts.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
    syncWrite(api.updateContact(id, patch), 'contact update');
  };

  const removeContact = (id: string) => {
    setState((prev) => ({ ...prev, contacts: prev.contacts.filter((c) => c.id !== id) }));
    syncWrite(api.deleteContact(id), 'contact deletion');
  };

  const toggleSaveRoute = (id: string) => {
    const existing = state.routes.find((r) => r.id === id);
    const nextSaved = existing ? !existing.saved : true;
    setState((prev) => ({
      ...prev,
      routes: prev.routes.map((r) => (r.id === id ? { ...r, saved: nextSaved } : r)),
    }));
    syncWrite(api.updateRoute(id, { saved: nextSaved }), 'route bookmark');
  };

  const addRoute = (route: PlannedRoute) => {
    setState((prev) => ({
      ...prev,
      routes: [route, ...prev.routes],
      achievements: unlockBadgeIfReady(prev.achievements, 'bd-3', 1),
    }));
    syncWrite(api.createRoute(route), 'new route');
  };

  const addDiaryEntry = (entry: Omit<JourneyDiaryEntry, 'id'>) => {
    const tempId = `jr-${Date.now()}`;
    setState((prev) => ({
      ...prev,
      diary: [{ ...entry, id: tempId }, ...prev.diary],
      achievements: unlockBadgeIfReady(prev.achievements, 'bd-5', Math.round(entry.distanceKm)),
    }));
    api
      .createJourney(entry)
      .then((saved) => {
        setDbConnected(true);
        setState((prev) => ({
          ...prev,
          diary: prev.diary.map((j) => (j.id === tempId ? saved : j)),
        }));
      })
      .catch((err: unknown) => {
        setDbSyncError(`Could not save journey: ${err instanceof Error ? err.message : 'offline'}`);
      });
  };

  const addCommunityReport = (report: Omit<CommunityReport, 'id' | 'timestamp'>) => {
    const tempId = `cm-${Date.now()}`;
    setState((prev) => ({
      ...prev,
      communityReports: [
        { ...report, id: tempId, timestamp: 'Just now' },
        ...prev.communityReports,
      ],
      achievements: unlockBadgeIfReady(prev.achievements, 'bd-4', 1),
      notifications: pushNotification(
        {
          category: 'achievement',
          title: 'Community Report Added',
          body: `Thank you! Approximate ${report.operator} report shared for ${report.areaLabel}.`,
          severity: 'success',
          link: '/community-map',
        },
        prev,
      ),
    }));
    api
      .createCommunityReport({ ...report, user_consented: state.privacy.communityDataConsent })
      .then((saved) => {
        setDbConnected(true);
        setState((prev) => ({
          ...prev,
          communityReports: prev.communityReports.map((r) => (r.id === tempId ? saved : r)),
        }));
      })
      .catch((err: unknown) => {
        setDbSyncError(`Could not save community report: ${err instanceof Error ? err.message : 'offline'}`);
      });
  };

  const addMemory = (mem: Omit<TravelMemory, 'id'>) => {
    const tempId = `mem-${Date.now()}`;
    setState((prev) => ({ ...prev, memories: [{ ...mem, id: tempId }, ...prev.memories] }));
    api
      .createMemory(mem)
      .then((saved) => {
        setDbConnected(true);
        setState((prev) => ({
          ...prev,
          memories: prev.memories.map((m) => (m.id === tempId ? saved : m)),
        }));
      })
      .catch(() => {});
  };

  const addPostcard = (card: Omit<PostcardData, 'id'>) => {
    const tempId = `pc-${Date.now()}`;
    setState((prev) => ({ ...prev, postcards: [{ ...card, id: tempId }, ...prev.postcards] }));
    api
      .createPostcard(card)
      .then((saved) => {
        setDbConnected(true);
        setState((prev) => ({
          ...prev,
          postcards: prev.postcards.map((p) => (p.id === tempId ? saved : p)),
        }));
      })
      .catch(() => {});
  };

  const markNotificationRead = (id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
    syncWrite(api.markNotificationRead(id), 'notification read');
  };

  const markAllNotificationsRead = () => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
    syncWrite(api.markAllNotificationsRead(), 'mark all read');
  };

  const updateTheme = (patch: Partial<ThemeSettings>) => {
    setState((prev) => ({ ...prev, theme: { ...prev.theme, ...patch } }));
    syncWrite(api.updateTheme(patch), 'theme settings');
  };

  const updatePrivacy = (patch: Partial<PrivacySettings>) => {
    setState((prev) => ({ ...prev, privacy: { ...prev.privacy, ...patch } }));
    syncWrite(api.updatePrivacy(patch), 'privacy settings');
  };

  const updateProfile = async (patch: Partial<UserProfile>): Promise<{ ok: boolean; error?: string }> => {
    setState((prev) => ({ ...prev, profile: { ...prev.profile, ...patch } }));
    try {
      const saved = await api.updateProfile(patch);
      setDbConnected(true);
      setDbSyncError(null);
      setState((prev) => ({ ...prev, profile: { ...prev.profile, ...saved } }));
      return { ok: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Database unreachable';
      setDbConnected(false);
      setDbSyncError(`Could not save profile to database: ${msg}`);
      return { ok: false, error: msg };
    }
  };

  const resetAllData = () => {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      if (authUser?.id) {
        localStorage.removeItem(getStorageKey(authUser.id));
      }
    } catch {
      // ignore storage errors
    }
    setState(authUser ? { ...DEFAULT_STATE, profile: buildAuthProfile(authUser) } : DEFAULT_STATE);
  };

  const setBuddyOverride = (mood: NetBuddyMood | null, message?: string) => {
    if (!mood) setBuddyOverrideState(null);
    else setBuddyOverrideState({ mood, message });
  };

  return (
    <AppContext.Provider
      value={{
        ...state,
        activeRoute,
        currentSegment,
        nextDeadZone,
        nextRecovery,
        reachabilityStatus,
        locationEstimate,
        buddyMood,
        buddyMessage,
        unreadCount,
        unlockedToast,
        dismissToast: () => setUnlockedToast(null),
        dbConnected,
        dbSyncError,
        dismissDbSyncError: () => setDbSyncError(null),
        setSimSegment,
        setActiveRouteId,
        toggleOfflineMode,
        triggerSos,
        resolveSos,
        retryPendingAlerts,
        retrySingleAlert,
        confirmManualCheckpoint,
        sendCheckIn,
        startCheckInTimer,
        addContact,
        updateContact,
        removeContact,
        toggleSaveRoute,
        addRoute,
        addDiaryEntry,
        addCommunityReport,
        addMemory,
        addPostcard,
        markNotificationRead,
        markAllNotificationsRead,
        updateTheme,
        updatePrivacy,
        updateProfile,
        resetAllData,
        setBuddyOverride,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
