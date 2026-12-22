import React, { useState } from 'react';
import { Copy, Plus, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PostcardData } from '../../types';
import { NetBuddyAvatar } from '../../components/NetBuddy';
import { SectionHeader } from '../../components/ui/Primitives';

const THEME_BG: Record<PostcardData['theme'], string> = {
  forest: 'from-[#E4F1E6] via-[#F7F3E6] to-[#CBE0CE]',
  mist: 'from-[#E2F0EF] via-[#F4F8F7] to-[#C6DDDA]',
  meadow: 'from-[#ECF4E2] via-[#FAF7EC] to-[#D2E3C3]',
  sunset: 'from-[#F9ECE3] via-[#FAF5E9] to-[#ECD3C2]',
};

export const DigitalPostcardsPage: React.FC = () => {
  const { postcards, addPostcard, activeRoute } = useApp();
  const [title, setTitle] = useState('Safe Travels from the Hills!');
  const [message, setMessage] = useState('Crossed misty curves with NetBuddy watching every signal bend.');
  const [theme, setTheme] = useState<PostcardData['theme']>('forest');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    addPostcard({
      title,
      route: activeRoute.name,
      message,
      stamp: `NETBRIDGE · ${activeRoute.distanceKm} KM`,
      theme,
      distanceKm: activeRoute.distanceKm,
      safetyScore: activeRoute.safetyScore,
    });
  };

  const handleCopy = (pc: PostcardData) => {
    navigator.clipboard?.writeText(`${pc.title}\n${pc.route} — ${pc.message}\n(Safety Score ${pc.safetyScore}/100 · NetBridge AI)`);
    setCopiedId(pc.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Shareable Keepsakes"
        title="Digital Travel Postcards"
        subtitle="Create illustrated travel postcards celebrating safe journeys with NetBuddy."
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <form onSubmit={handleCreate} className="nb-card h-fit rounded-[28px] p-5 lg:col-span-5">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
            <Sparkles className="h-5 w-5 text-teal-muted" /> Design a Postcard
          </h3>
          <div className="mt-4 space-y-3 text-xs">
            <div>
              <label className="font-bold text-ink-muted">Headline</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 outline-none focus:border-teal-muted"
              />
            </div>
            <div>
              <label className="font-bold text-ink-muted">Message</label>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white p-3 outline-none focus:border-teal-muted"
              />
            </div>
            <div>
              <label className="font-bold text-ink-muted">Scenic Theme</label>
              <div className="mt-1.5 flex gap-2">
                {(['forest', 'mist', 'meadow', 'sunset'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTheme(t)}
                    className={`rounded-full px-3 py-1.5 capitalize ${
                      theme === t ? 'bg-teal-muted font-bold text-white' : 'bg-sage-50 text-ink-soft'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <button type="submit" className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-muted py-2.5 font-bold text-white">
              <Plus className="h-4 w-4" /> Save Postcard
            </button>
          </div>
        </form>

        <div className="grid gap-4 md:grid-cols-2 lg:col-span-7">
          {postcards.map((pc) => (
            <div
              key={pc.id}
              className={`flex flex-col justify-between rounded-[28px] border border-sage-400/25 bg-gradient-to-br p-6 shadow-soft ${THEME_BG[pc.theme]}`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="rounded-full border border-teal-muted/30 bg-white/80 px-2.5 py-1 text-[9px] font-bold tracking-widest text-teal-deep">
                  {pc.stamp}
                </span>
                <NetBuddyAvatar mood="celebrate" size="sm" />
              </div>
              <div className="my-4">
                <h4 className="font-display text-2xl font-bold text-ink">{pc.title}</h4>
                <p className="mt-1 text-xs font-semibold text-teal-muted">{pc.route}</p>
                <p className="mt-2 text-xs leading-relaxed text-ink-soft">{pc.message}</p>
              </div>
              <div className="flex items-center justify-between border-t border-sage-400/20 pt-3 text-[11px]">
                <span className="font-semibold text-ink-soft">
                  {pc.distanceKm} km · Safety {pc.safetyScore}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(pc)}
                  className="inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1 font-bold text-teal-deep hover:bg-white"
                >
                  <Copy className="h-3 w-3" /> {copiedId === pc.id ? 'Copied!' : 'Copy Share Text'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
