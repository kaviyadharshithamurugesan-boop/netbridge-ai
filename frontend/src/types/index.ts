export type SignalQuality =
  | 'excellent'
  | 'high'
  | 'medium'
  | 'moderate' // legacy alias for medium
  | 'low'
  | 'weak' // legacy alias for low/very_weak
  | 'very_weak'
  | 'no_signal'
  | 'insufficient_data';
export type OperatorName = 'Jio' | 'Airtel' | 'Vi' | 'BSNL';
export type ReachabilityStatus =
  | 'Online and Reachable'
  | 'Network Becoming Weak'
  | 'Entering a Dead Zone'
  | 'Currently Unreachable'
  | 'Network Restored';

export type DeliveryStatus = 'Sending' | 'Sent' | 'Delivered' | 'Pending' | 'Failed';
export type CommChannel =
  | 'Mobile Internet'
  | 'Wi-Fi Internet'
  | 'SMS (Carrier / Android Layer)'
  | 'Secondary SIM (Android Layer)'
  | 'Wi-Fi Calling (Carrier)'
  | 'Local Offline Retry Queue';

export interface TrustedContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  priority: number;
  notifyPreemptive: boolean;
  notifyRestored: boolean;
  notifySos: boolean;
  shareLiveLocation: boolean;
  lastAck?: string;
}

export interface TechSignalSummary {
  quality: SignalQuality;
  dbm: number | null;
  sampleCount: number;
  lastMeasuredAt?: string | null;
}

export interface OperatorScoreDetail {
  quality: SignalQuality;
  dbm: number | null;
  tech: string;
  metricType?: string;
  measurementQuality?: 'high' | 'medium' | 'low' | 'invalid';
  measurementAgeLabel?: string;
  isOutdated?: boolean;
  sampleCount?: number;
  source?: string;
  confidence?: number;
  lastMeasuredAt?: string | null;
  byTech?: Record<string, TechSignalSummary>;
  modelEstimate?: {
    quality: SignalQuality;
    dbm: number | null;
    tech: string;
    deadZoneProbability?: number;
    source: string;
    isDemoModel: boolean;
  } | null;
}

export interface RouteSegment {
  id: string;
  name: string;
  startKm: number;
  endKm: number;
  quality: SignalQuality;
  tech: '5G' | '4G' | '3G' | '2G' | 'None' | 'Unknown';
  metricType?: string;
  measurementQuality?: 'high' | 'medium' | 'low' | 'invalid';
  measurementAgeLabel?: string;
  isOutdated?: boolean;
  signalDbm: number | null;
  confidence: number;
  sampleCount?: number;
  measuredOperators?: OperatorName[];
  source:
    | 'Measured (Demo)'
    | 'Predicted (AI Demo Model)'
    | 'Community Report (Demo)'
    | 'Predicted (Terrain + AI Demo Model)'
    | 'Verified Measured (Community)'
    | 'Sparse Measured (Community)'
    | 'Insufficient Data'
    | 'Tower + Terrain Estimate'
    | string;
  lat: number;
  lng: number;
  elevationM: number;
  operatorScores: Record<OperatorName, OperatorScoreDetail>;
  geometry?: [number, number][]; // Exact [lat, lng] road-network polyline slice for this segment
  note?: string;
}

export interface PlaceSuggestion {
  label: string;
  name: string;
  locality?: string;
  region?: string;
  country?: string;
  countryCode?: string;
  inIndia?: boolean;
  lat: number;
  lng: number;
}

export interface PlannedRoute {
  id: string;
  name: string;
  origin: string;
  destination: string;
  originCoords?: [number, number];
  destinationCoords?: [number, number];
  distanceKm: number;
  etaMinutes: number;
  riskScore: number; // 0-100 (higher = riskier)
  safetyScore: number; // 0-100 (higher = safer)
  deadZoneCount: number;
  recommendedOperator: OperatorName | 'Insufficient Data' | string;
  measuredSegmentCount?: number;
  insufficientSegmentCount?: number;
  outdatedSegmentCount?: number;
  hasInsufficientData?: boolean;
  hasOutdatedData?: boolean;
  thresholdPolicy?: string;
  isAlternative?: boolean;
  terrain: string;
  saved: boolean;
  lastTravelled?: string;
  routingProvider?: string;
  geometry?: [number, number][]; // Full [lat, lng] road-network polyline from routing API
  segments: RouteSegment[];
}

export interface EmergencyAlertRecord {
  id: string;
  idempotencyKey?: string;
  type: 'SOS' | 'Pre-emptive Alert' | 'Network Restored' | 'Check-in';
  timestamp: string;
  locationLabel: string;
  locationSource: string;
  accuracyMeters: number | null;
  lat?: number | null;
  lng?: number | null;
  mapsUrl?: string | null;
  userName?: string | null;
  journeyStatus?: string | null;
  networkStatus?: string | null;
  batteryPct?: number | null;
  auditLog?: Array<{ ts: string; event: string; status: string; note?: string; attempt?: number }>;
  status: DeliveryStatus;
  channel: CommChannel;
  recipients: string[];
  message: string;
  attempts: number;
  honestNote: string;
}

export interface AppNotification {
  id: string;
  category: 'alert' | 'restored' | 'safety' | 'battery' | 'achievement' | 'tip';
  title: string;
  body: string;
  timestamp: string;
  read: boolean;
  severity: 'info' | 'warning' | 'critical' | 'success';
  link?: string;
}

export interface JourneyDiaryEntry {
  id: string;
  title: string;
  routeName: string;
  date: string;
  distanceKm: number;
  durationMin: number;
  availabilityPct: number;
  deadZonesCrossed: number;
  mood: 'Serene' | 'Adventurous' | 'Cautious' | 'Triumphant';
  highlight: string;
  notes: string;
}

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  category: string;
  progress: number;
  target: number;
  unlocked: boolean;
  unlockedAt?: string;
  icon: 'compass' | 'shield' | 'route' | 'radio' | 'crown';
}

export interface CommunityReport {
  id: string;
  contributor: string;
  operator: OperatorName;
  tech: string;
  signalDbm: number | null;
  quality: SignalQuality;
  throughputMbps: number | null;
  latencyMs: number | null;
  packetLossPct: number | null;
  areaLabel: string;
  timestamp: string;
  dataQuality: 'Verified Field (Demo)' | 'Community Submitted' | 'User Self-Report' | 'Low Confidence';
  approxLat: number;
  approxLng: number;
}

export interface TravelMemory {
  id: string;
  title: string;
  location: string;
  date: string;
  caption: string;
  palette: [string, string, string];
  signalTag: SignalQuality;
  imageUrl?: string;
}

export interface PostcardData {
  id: string;
  title: string;
  route: string;
  message: string;
  stamp: string;
  theme: 'forest' | 'mist' | 'meadow' | 'sunset';
  distanceKm: number;
  safetyScore: number;
}

export interface ThemeSettings {
  palette: 'cream' | 'mist' | 'meadow' | 'sand';
  reducedMotion: boolean;
  showNetBuddy: boolean;
  showAnimatedWorld: boolean;
  showDemoBanner: boolean;
}

export interface PrivacySettings {
  locationSharingConsent: boolean;
  communityDataConsent: boolean;
  autoPreemptiveAlerts: boolean;
  autoNetworkRestoredAlert: boolean;
  lowBatteryAlertEnabled: boolean;
  lowBatteryThreshold: number;
  shareApproximateOnly: boolean;
}

export interface UserProfile {
  name: string;
  email: string;
  homeBase: string;
  preferredOperator: OperatorName;
  secondaryOperator: OperatorName;
  bloodGroup: string;
  emergencyNote: string;
  medicalAllergies: string;
  batteryPct: number;
}

export interface SimulationState {
  routeId: string;
  segmentIndex: number; // 0 .. segments.length - 1
  progressPct: number; // 0 .. 100 along current route
  isOfflineSimulated: boolean;
  isSosActive: boolean;
  warned300m: boolean;
  checkInMinutesLeft: number | null;
  lastUpdatedIso: string;
}

export type NetBuddyMood =
  | 'idle'
  | 'walking'
  | 'greeting'
  | 'map'
  | 'warning'
  | 'celebrate'
  | 'tip'
  | 'emergency';
