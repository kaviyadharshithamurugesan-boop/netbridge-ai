import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Bookmark,
  Camera,
  Globe,
  LayoutGrid,
  Map,
  MapPin,
  Search,
  ShieldAlert,
  Signal,
  SignalZero,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { NetBuddyCard } from '../components/NetBuddy';
import { SectionHeader } from '../components/ui/Primitives';

const MODULES = [
  { cat: 'Intelligence', to: '/network-intelligence', title: 'Network Intelligence', desc: 'AI forecasts, risk heatmaps & blackspot database.', icon: Sparkles },
  { cat: 'Intelligence', to: '/network-analytics', title: 'Network Analytics', desc: 'Interactive signal history, filters & risk charts.', icon: BarChart3 },
  { cat: 'Intelligence', to: '/coverage-explorer', title: 'Coverage Explorer', desc: 'Segmented route overlays & measured vs predicted tags.', icon: Map },
  { cat: 'Intelligence', to: '/operator-comparison', title: 'Operator Comparison', desc: 'Jio, Airtel, Vi & BSNL side-by-side comparison.', icon: Signal },
  { cat: 'Intelligence', to: '/dead-zones', title: 'Dead Zone Explorer', desc: 'Advance ~300 m warning & duration estimator.', icon: SignalZero },
  { cat: 'Intelligence', to: '/signal-recovery', title: 'Signal Recovery', desc: 'Predicted recovery points & restore alerts.', icon: TrendingUp },
  { cat: 'Intelligence', to: '/community-map', title: 'Community Network Map', desc: 'Crowd-sourced coverage reports with privacy consent.', icon: Globe },
  { cat: 'Intelligence', to: '/saved-routes', title: 'Saved Routes', desc: 'Compare previously travelled hill & highway corridors.', icon: Bookmark },
  { cat: 'Safety', to: '/emergency-sos', title: 'Emergency SOS', desc: 'Multi-channel fallback & local retry queue.', icon: ShieldAlert },
  { cat: 'Safety', to: '/emergency-history', title: 'Emergency History', desc: 'Alert delivery log, retries & honest status labels.', icon: Activity },
  { cat: 'Safety', to: '/live-location', title: 'Live Location Sharing', desc: 'GPS-free approximate cell sharing & privacy controls.', icon: MapPin },
  { cat: 'Safety', to: '/trusted-contacts', title: 'Trusted Contacts', desc: 'Priority order & automatic pre-emptive alert toggles.', icon: Users },
  { cat: 'Fun & Travel', to: '/journey-diary', title: 'My Journey Diary', desc: 'Log travel memories, mood & signal availability.', icon: BookOpen },
  { cat: 'Fun & Travel', to: '/journey-reports', title: 'Journey Reports', desc: 'Downloadable safety & network corridor summaries.', icon: BarChart3 },
  { cat: 'Fun & Travel', to: '/achievements', title: 'Achievements', desc: 'Unlock First Journey, Safe Traveller & Travel Master.', icon: Award },
  { cat: 'Fun & Travel', to: '/route-challenges', title: 'Route Challenges', desc: 'Gamified signal scouting along scenic hills.', icon: Trophy },
  { cat: 'Fun & Travel', to: '/digital-postcards', title: 'Digital Postcards', desc: 'Design & export illustrated travel postcards.', icon: LayoutGrid },
  { cat: 'Fun & Travel', to: '/travel-memories', title: 'Travel Photo Memories', desc: 'Save moments tagged with signal quality.', icon: Camera },
];

export const ExplorePage: React.FC = () => {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<'All' | 'Intelligence' | 'Safety' | 'Fun & Travel'>('All');

  const filtered = MODULES.filter((m) => {
    const matchCat = cat === 'All' || m.cat === cat;
    const matchQ =
      m.title.toLowerCase().includes(query.toLowerCase()) || m.desc.toLowerCase().includes(query.toLowerCase());
    return matchCat && matchQ;
  });

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Discover NetBridge AI"
        title="Explore Every Module"
        subtitle="Jump directly into any intelligence, safety, routing, community or travel companion experience."
      />
      <NetBuddyCard
        mood="map"
        size="md"
        message="Looking for dead-zone maps, operator charts or postcard studio? Pick any card below!"
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search features (e.g., SOS, BSNL, postcard, dead zone)..."
            className="w-full rounded-2xl border border-sage-400/25 bg-white/90 py-2.5 pl-10 pr-4 text-sm outline-none transition focus:border-teal-muted"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['All', 'Intelligence', 'Safety', 'Fun & Travel'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={`rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                cat === c
                  ? 'bg-teal-muted text-white shadow-sm'
                  : 'border border-sage-400/25 bg-white/80 text-ink-soft hover:bg-sage-50'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="nb-card nb-card-hover flex flex-col justify-between rounded-3xl p-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sage-100 text-teal-deep">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-beige px-2.5 py-0.5 text-[10px] font-bold text-ink-soft">
                    {item.cat}
                  </span>
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold text-ink">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-soft">{item.desc}</p>
              </div>
              <span className="mt-4 text-xs font-bold text-teal-muted">Open Module →</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
};
