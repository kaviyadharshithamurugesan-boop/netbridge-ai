import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SectionHeader } from '../../components/ui/Primitives';

export const NotificationsPage: React.FC = () => {
  const { notifications, markNotificationRead, markAllNotificationsRead } = useApp();
  const [filter, setFilter] = useState<'all' | 'alert' | 'restored' | 'safety' | 'achievement'>('all');

  const items = notifications.filter((n) => filter === 'all' || n.category === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionHeader
          eyebrow="Alerts &amp; Updates"
          title="Notifications Center"
          subtitle="Pre-emptive warnings, signal restorations, battery tips and badge progress."
        />
        <button
          type="button"
          onClick={markAllNotificationsRead}
          className="inline-flex items-center gap-1.5 rounded-full border border-sage-400/25 bg-white px-4 py-2 text-xs font-bold text-teal-deep hover:bg-sage-50"
        >
          <CheckCheck className="h-4 w-4" /> Mark All Read
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['all', 'alert', 'restored', 'safety', 'achievement'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize ${
              filter === f ? 'bg-teal-muted text-white' : 'bg-white/85 text-ink-soft border border-sage-400/20'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {items.map((n) => (
          <div
            key={n.id}
            onClick={() => markNotificationRead(n.id)}
            className={`nb-card cursor-pointer rounded-3xl p-5 transition ${n.read ? 'opacity-80' : 'border-teal-muted/40'}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-2xl ${
                    n.severity === 'critical'
                      ? 'bg-coral-soft text-coral-deep'
                      : n.severity === 'warning'
                      ? 'bg-amber-100 text-amber-800'
                      : n.severity === 'success'
                      ? 'bg-sage-100 text-sage-700'
                      : 'bg-[#E2F0EF] text-teal-deep'
                  }`}
                >
                  <Bell className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-ink">{n.title}</h3>
                    {!n.read && <span className="h-2 w-2 rounded-full bg-coral" />}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-soft">{n.body}</p>
                  {n.link && (
                    <Link to={n.link} className="mt-2 inline-block text-xs font-bold text-teal-muted hover:underline">
                      Open Related Module →
                    </Link>
                  )}
                </div>
              </div>
              <span className="flex-shrink-0 text-[11px] text-ink-muted">{n.timestamp}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
