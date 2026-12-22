import React, { useState } from 'react';
import { Camera, MapPin, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SectionHeader, SignalBadge } from '../../components/ui/Primitives';

export const TravelMemoriesPage: React.FC = () => {
  const { memories, addMemory, currentSegment } = useApp();
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    addMemory({
      title: title.trim(),
      location: currentSegment.name,
      date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      caption: caption.trim() || 'A serene checkpoint along our NetBridge journey.',
      palette: ['#DCECE0', '#7A9E7E', '#3E7B78'],
      signalTag: currentSegment.quality,
    });
    setTitle('');
    setCaption('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Scenic Gallery"
        title="Travel Photo Memories"
        subtitle="Save illustrated snapshots tagged with the approximate landmark & signal mood."
      />
      <form onSubmit={handleAdd} className="nb-card flex flex-wrap items-end gap-3 rounded-3xl p-4">
        <div className="min-w-[180px] flex-1">
          <label className="text-[10px] font-bold uppercase text-ink-muted">Memory Title</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Morning Clouds at Bend 12"
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2 text-xs outline-none"
          />
        </div>
        <div className="min-w-[220px] flex-[2]">
          <label className="text-[10px] font-bold uppercase text-ink-muted">Caption</label>
          <input
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="What made this spot memorable?"
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2 text-xs outline-none"
          />
        </div>
        <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl bg-teal-muted px-4 py-2.5 text-xs font-bold text-white">
          <Plus className="h-4 w-4" /> Save Memory
        </button>
      </form>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {memories.map((mem) => (
          <div key={mem.id} className="nb-card overflow-hidden rounded-3xl">
            <div
              className="relative h-44 w-full"
              style={{
                background: `linear-gradient(155deg, ${mem.palette[0]} 0%, ${mem.palette[1]} 60%, ${mem.palette[2]} 100%)`,
              }}
            >
              <svg viewBox="0 0 320 120" className="absolute bottom-0 w-full opacity-45">
                <path d="M0,120 L60,54 L130,90 L215,32 L320,86 L320,120 Z" fill="#FFFFFF" />
              </svg>
              <div className="absolute left-3 top-3 rounded-full bg-white/85 px-2.5 py-1 text-[10px] font-bold text-ink">
                <Camera className="mr-1 inline h-3 w-3" /> {mem.date}
              </div>
              <div className="absolute bottom-3 right-3">
                <SignalBadge quality={mem.signalTag} />
              </div>
            </div>
            <div className="p-5">
              <h3 className="font-display text-lg font-bold text-ink">{mem.title}</h3>
              <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-teal-muted">
                <MapPin className="h-3 w-3" /> {mem.location}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-ink-soft">{mem.caption}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
