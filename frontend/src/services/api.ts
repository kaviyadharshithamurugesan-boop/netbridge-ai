/**
 * NetBridge AI — Frontend API Client.
 *
 * Connects the existing React application to the FastAPI + SQLite/PostgreSQL
 * backend via Vite's `/api` proxy (no database credentials in frontend code).
 * Gracefully handles offline/unreachable backend states without crashing the UI.
 */

import {
  AchievementBadge,
  AppNotification,
  CommChannel,
  CommunityReport,
  EmergencyAlertRecord,
  JourneyDiaryEntry,
  PlaceSuggestion,
  PlannedRoute,
  PostcardData,
  PrivacySettings,
  ThemeSettings,
  TravelMemory,
  TrustedContact,
  UserProfile,
} from '../types';

import { supabase } from '../lib/supabase';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';
const TOKEN_KEY = 'netbridge_auth_token';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function resolveBearerToken(): Promise<string | null> {
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) return data.session.access_token;
    } catch {
      // fall through
    }
  }
  return getAuthToken();
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await resolveBearerToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return (await res.json()) as T;
}

export interface BootstrapPayload {
  userId: string;
  isDemoAccount: boolean;
  databaseType: string;
  gpsUsed: boolean;
  profile: UserProfile;
  privacy: PrivacySettings;
  theme: ThemeSettings;
  contacts: TrustedContact[];
  routes: PlannedRoute[];
  diary: JourneyDiaryEntry[];
  alerts: EmergencyAlertRecord[];
  notifications: AppNotification[];
  achievements: AchievementBadge[];
  memories: TravelMemory[];
  postcards: PostcardData[];
  communityReports: CommunityReport[];
}

export interface CsvImportRejectedRow {
  row: number;
  reason: string;
}

export interface CsvImportResult {
  batchId: string;
  detectedFormat?: string;
  detectedDelimiter?: string;
  columnMapping?: Record<string, string>;
  totalRows: number;
  importedCount: number;
  realCount?: number;
  syntheticCount?: number;
  duplicateCount: number;
  rejectedCount: number;
  rejectedRows: CsvImportRejectedRow[];
  operatorsSummary: Record<string, number>;
  techSummary: Record<string, number>;
  sourceType: string;
  isDemo: boolean;
}

export interface MeasurementSummary {
  totalCount: number;
  realCount?: number;
  syntheticCount?: number;
  operatorsSummary: Record<string, number>;
  techSummary: Record<string, number>;
  oldestMeasuredAt: string | null;
  newestMeasuredAt: string | null;
  sourceType: string;
  isDemo: boolean;
}

export interface ModelMetricsResponse {
  dataset?: string;
  model_name?: string;
  samples_train?: number;
  samples_test?: number;
  precision?: number;
  recall?: number;
  f1_score?: number;
  accuracy?: number;
  mae_dbm?: number;
  rmse_dbm?: number;
}

export const api = {
  health: () => request<{ status: string; database_type: string; database_connected: boolean }>('/health'),
  bootstrap: () => request<BootstrapPayload>('/bootstrap'),

  // Auth
  login: (email: string, password: string) =>
    request<{ user_id: string; access_token: string; display_name: string; email: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (display_name: string, email: string, password: string, preferred_operator = 'Airtel') =>
    request<{ user_id: string; access_token: string; display_name: string; email: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ display_name, email, password, preferred_operator }),
    }),

  // Profile, Privacy & Theme
  updateProfile: (patch: Partial<UserProfile>) =>
    request<UserProfile>('/profile', { method: 'PUT', body: JSON.stringify(patch) }),
  updatePrivacy: (patch: Partial<PrivacySettings>) =>
    request<PrivacySettings>('/privacy', { method: 'PUT', body: JSON.stringify(patch) }),
  updateTheme: (patch: Partial<ThemeSettings>) =>
    request<ThemeSettings>('/theme', { method: 'PUT', body: JSON.stringify(patch) }),

  // Trusted Contacts
  createContact: (contact: Omit<TrustedContact, 'id'>) =>
    request<TrustedContact>('/contacts', { method: 'POST', body: JSON.stringify(contact) }),
  updateContact: (id: string, patch: Partial<TrustedContact>) =>
    request<TrustedContact>(`/contacts/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  deleteContact: (id: string) => request<{ deleted: boolean }>(`/contacts/${id}`, { method: 'DELETE' }),

  // Road-Network Routing (OpenRouteService via FastAPI backend — strictly GPS-free)
  autocompletePlaces: (q: string, limit = 6) =>
    request<{ query: string; results: PlaceSuggestion[]; gps_used: boolean }>(
      `/routing/autocomplete?q=${encodeURIComponent(q)}&limit=${limit}`,
    ),
  reverseGeocode: (lat: number, lng: number) =>
    request<{ lat: number; lng: number; label: string; gps_used: boolean }>(
      `/routing/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
    ),
  planRoute: (
    origin: string,
    destination: string,
    opts?: {
      originCoords?: [number, number];
      destinationCoords?: [number, number];
      originLabel?: string;
      destinationLabel?: string;
    },
  ) =>
    request<PlannedRoute>('/routing/plan', {
      method: 'POST',
      body: JSON.stringify({
        origin,
        destination,
        originCoords: opts?.originCoords,
        destinationCoords: opts?.destinationCoords,
        originLabel: opts?.originLabel,
        destinationLabel: opts?.destinationLabel,
      }),
    }),

  // Saved Routes
  createRoute: (route: PlannedRoute) =>
    request<PlannedRoute>('/routes', { method: 'POST', body: JSON.stringify(route) }),
  updateRoute: (id: string, patch: { saved?: boolean; name?: string; lastTravelled?: string }) =>
    request<PlannedRoute>(`/routes/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  deleteRoute: (id: string) => request<{ deleted: boolean }>(`/routes/${id}`, { method: 'DELETE' }),

  // Journey History & Check-ins
  createJourney: (entry: Omit<JourneyDiaryEntry, 'id'>) =>
    request<JourneyDiaryEntry>('/journeys', { method: 'POST', body: JSON.stringify(entry) }),
  deleteJourney: (id: string) => request<{ deleted: boolean }>(`/journeys/${id}`, { method: 'DELETE' }),
  createCheckin: (payload: {
    locationLabel: string;
    locationSource: string;
    note: string;
    timerMinutes: number | null;
    hasConnectivity: boolean;
    recipients: string[];
  }) => request('/checkins', { method: 'POST', body: JSON.stringify(payload) }),

  // Emergency SOS Alerts & Retry Queue
  createEmergencyAlert: (payload: {
    idempotency_key?: string;
    event_type: string;
    channel: CommChannel;
    location_label: string;
    location_source: string;
    accuracy_meters: number | null;
    lat?: number | null;
    lng?: number | null;
    journey_status?: string;
    network_status?: string;
    battery_pct?: number | null;
    message: string;
    recipients: string[];
    has_connectivity: boolean;
  }) => request<EmergencyAlertRecord>('/emergency/alerts', { method: 'POST', body: JSON.stringify(payload) }),
  retryEmergencyAlert: (id: string) =>
    request<EmergencyAlertRecord>(`/emergency/alerts/${id}/retry`, { method: 'POST' }),
  retryPendingAlerts: () => request<{ retried: number }>('/emergency/alerts/retry', { method: 'POST' }),
  resolveSosAlert: (id: string) =>
    request<EmergencyAlertRecord>(`/emergency/alerts/${id}/resolve`, { method: 'PUT' }),

  // Notifications
  createNotification: (payload: {
    category: string;
    title: string;
    body: string;
    severity: string;
    link?: string;
  }) => request<AppNotification>('/notifications', { method: 'POST', body: JSON.stringify(payload) }),
  markNotificationRead: (id: string) =>
    request<AppNotification>(`/notifications/${id}/read`, { method: 'PUT' }),
  markAllNotificationsRead: () => request<{ ok: boolean }>('/notifications/read-all', { method: 'PUT' }),

  // Achievements, Memories & Postcards
  updateAchievement: (id: string, patch: { progress?: number; unlocked?: boolean; unlockedAt?: string }) =>
    request<AchievementBadge>(`/achievements/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  createMemory: (mem: Omit<TravelMemory, 'id'>) =>
    request<TravelMemory>('/memories', { method: 'POST', body: JSON.stringify(mem) }),
  createPostcard: (card: Omit<PostcardData, 'id'>) =>
    request<PostcardData>('/postcards', { method: 'POST', body: JSON.stringify(card) }),

  // Drive-Test CSV Importer & Native Android Telemetry
  importDriveTestCsv: (csvText: string) =>
    request<CsvImportResult>('/measurements/import-csv', {
      method: 'POST',
      body: JSON.stringify({ csvText }),
    }),
  submitNativeTelemetry: (payload: {
    user_consented: boolean;
    location_consented: boolean;
    samples: Record<string, unknown>[];
  }) =>
    request<{
      batchId: string;
      importedCount: number;
      duplicateCount: number;
      rejectedCount: number;
      sourceType: string;
      isDemo: boolean;
    }>('/measurements/native-telemetry', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getModelMetrics: () => request<ModelMetricsResponse>('/model/metrics'),
  getMeasurementsSummary: () => request<MeasurementSummary>('/measurements/summary'),
  getCsvTemplateUrl: () => `${API_BASE}/measurements/template.csv`,
  getSyntheticSampleCsvUrl: () => `${API_BASE}/measurements/sample-synthetic.csv`,

  // Community Network Reports
  createCommunityReport: (report: Omit<CommunityReport, 'id' | 'timestamp'> & { user_consented: boolean }) =>
    request<CommunityReport>('/community/reports', {
      method: 'POST',
      body: JSON.stringify({
        contributor_alias: report.contributor,
        operator: report.operator,
        technology: report.tech,
        signal_dbm: report.signalDbm,
        quality: report.quality,
        throughput_mbps: report.throughputMbps,
        latency_ms: report.latencyMs,
        packet_loss_pct: report.packetLossPct,
        area_label: report.areaLabel,
        approx_lat: report.approxLat,
        approx_lng: report.approxLng,
        data_quality: report.dataQuality,
        user_consented: report.user_consented,
      }),
    }),
};
