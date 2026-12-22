import React, { useState } from 'react';
import { BookOpen, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { JourneyDiaryEntry } from '../../types';
import { NetBuddyCard } from '../../components/NetBuddy';
import { SectionHeader } from '../../components/ui/Primitives';

export const JourneyDiaryPage: React.FC = () => {
  const { diary, addDiaryEntry, activeRoute } = useApp();
  const [title, setTitle] = useState('');
  const [highlight, setHighlight] = useState('');
  const [mood, setMood] = useState<JourneyDiaryEntry['mood']>('Serene');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !highlight.trim()) return;
    addDiaryEntry({
      title: title.trim(),
      routeName: activeRoute.name,
      date: new Date().toISOString().slice(0, 10),
      distanceKm: activeRoute.distanceKm,
      durationMin: activeRoute.etaMinutes,
      availabilityPct: 84,
      deadZonesCrossed: activeRoute.deadZoneCount,
      mood,
      highlight: highlight.trim(),
      notes: 'Saved in your private local Journey Diary.',
    });
    setTitle('');
    setHighlight('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Travel Memories &amp; Highlights"
        title="My Journey Diary"
        subtitle="Record scenic stories, connectivity availability, and personal highlights along every route."
      />
      <NetBuddyCard mood="celebrate" size="sm" message="Every logged journey brings you closer to the Travel Master badge!" />

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {diary.map((entry) => (
            <div key={entry.id} className="nb-card rounded-3xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-sage-100 px-3 py-1 text-[10px] font-bold uppercase text-teal-deep">
                  <BookOpen className="h-3 w-3" /> {entry.mood}
                </span>
                <span className="text-xs text-ink-muted">{entry.date}</span>
              </div>
              <h3 className="mt-3 font-display text-xl font-bold text-ink">{entry.title}</h3>
              <p className="text-xs font-medium text-teal-muted">{entry.routeName}</p>
              <p className="mt-2 text-sm text-ink">{entry.highlight}</p>
              <p className="mt-1 text-xs text-ink-soft">{entry.notes}</p>
              <div className="mt-4 flex flex-wrap gap-3 border-t border-sage-400/15 pt-3 text-xs text-ink-soft">
                <span><strong>{entry.distanceKm}</strong> km</span>
                <span><strong>{entry.durationMin}</strong> min</span>
                <span><strong>{entry.availabilityPct}%</strong> signal avail.</span>
                <span><strong>{entry.deadZonesCrossed}</strong> dead zones crossed</span>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAdd} className="nb-card h-fit rounded-[28px] p-5 lg:col-span-4">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
            <Plus className="h-5 w-5 text-teal-muted" /> Add Diary Entry
          </h3>
          <div className="mt-4 space-y-3 text-xs">
            <div>
              <label className="font-bold text-ink-muted">Journey Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Rainy Descent from Attakatti"
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 outline-none focus:border-teal-muted"
              />
            </div>
            <div>
              <label className="font-bold text-ink-muted">Mood</label>
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value as JourneyDiaryEntry['mood'])}
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5"
              >
                <option>Serene</option>
                <option>Adventurous</option>
                <option>Cautious</option>
                <option>Triumphant</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-ink-muted">Highlight</label>
              <textarea
                rows={3}
                required
                value={highlight}
                onChange={(e) => setHighlight(e.target.value)}
                placeholder="Share a favorite view or safety moment..."
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white p-3 outline-none focus:border-teal-muted"
              />
            </div>
            <button type="submit" className="w-full rounded-xl bg-teal-muted py-2.5 font-bold text-white hover:bg-teal-deep">
              Save to Diary
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
