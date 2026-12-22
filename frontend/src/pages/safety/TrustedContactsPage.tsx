import React, { useState } from 'react';
import { BellRing, Plus, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { HonestyNotice, SectionHeader } from '../../components/ui/Primitives';

export const TrustedContactsPage: React.FC = () => {
  const { contacts, addContact, updateContact, removeContact, currentSegment, nextDeadZone } = useApp();
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('Family');
  const [phone, setPhone] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    addContact({
      name: name.trim(),
      relationship,
      phone: phone.trim(),
      priority: contacts.length + 1,
      notifyPreemptive: true,
      notifyRestored: true,
      notifySos: true,
      shareLiveLocation: true,
    });
    setName('');
    setPhone('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Pre-emptive Safety Circle"
        title="Trusted Contacts"
        subtitle="Add parents, family or friends. Configure automatic warnings before connectivity disappears."
      />

      {/* Live Preview of Pre-emptive Notification */}
      <div className="rounded-3xl border border-teal-muted/25 bg-[#EDF5F3] p-5">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-deep">
          <BellRing className="h-4 w-4" />
          Automatic Pre-emptive Message Preview
        </div>
        <p className="mt-2 rounded-2xl bg-white p-4 text-xs leading-relaxed text-ink shadow-sm">
          “Network Alert: The user is approaching an area with poor connectivity
          {nextDeadZone ? ` (${nextDeadZone.segment.name})` : ''}. Last reported location:{' '}
          <strong>{currentSegment.name} (Approx. Cell Area)</strong>. Network may be unavailable shortly. An update
          will be sent once signal returns.”
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          {contacts.map((c) => (
            <div key={c.id} className="nb-card rounded-3xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sage-100 font-display text-lg font-bold text-teal-deep">
                    {c.name.slice(0, 1)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-ink">{c.name}</p>
                      <span className="rounded-full bg-beige px-2 py-0.5 text-[10px] font-bold text-ink-soft">
                        Priority #{c.priority}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted">
                      {c.relationship} · {c.phone}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeContact(c.id)}
                  className="rounded-xl p-2 text-ink-muted transition hover:bg-coral-soft hover:text-coral-deep"
                  aria-label={`Remove ${c.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {[
                  { key: 'notifyPreemptive' as const, label: 'Pre-emptive Drop Alert' },
                  { key: 'notifyRestored' as const, label: 'Network Restored Alert' },
                  { key: 'notifySos' as const, label: 'Emergency SOS' },
                  { key: 'shareLiveLocation' as const, label: 'Live Approx. Area' },
                ].map((tg) => (
                  <button
                    key={tg.key}
                    type="button"
                    onClick={() => updateContact(c.id, { [tg.key]: !c[tg.key] })}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                      c[tg.key]
                        ? 'border-teal-muted/40 bg-sage-100 text-teal-deep'
                        : 'border-sage-400/20 bg-white text-ink-muted'
                    }`}
                  >
                    <ShieldCheck className="h-3 w-3" />
                    {tg.label}: {c[tg.key] ? 'ON' : 'OFF'}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Add Contact Form */}
        <form onSubmit={handleAdd} className="nb-card h-fit rounded-[28px] p-5 lg:col-span-4">
          <div className="flex items-center gap-2 font-display text-lg font-bold text-ink">
            <UserPlus className="h-5 w-5 text-teal-muted" /> Add Trusted Contact
          </div>
          <p className="mt-1 text-xs text-ink-soft">No limit on how many trusted contacts you can protect.</p>
          <div className="mt-4 space-y-3">
            <div>
              <label className="text-[11px] font-bold text-ink-muted">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Lakshmi Narayanan"
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none focus:border-teal-muted"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-ink-muted">Relationship</label>
              <select
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none focus:border-teal-muted"
              >
                <option>Mother</option>
                <option>Father</option>
                <option>Family</option>
                <option>Sibling</option>
                <option>Friend</option>
                <option>Travel Buddy</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold text-ink-muted">Phone Number (stored locally)</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none focus:border-teal-muted"
              />
            </div>
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-muted px-4 py-2.5 text-xs font-bold text-white transition hover:bg-teal-deep"
            >
              <Plus className="h-4 w-4" /> Save Trusted Contact
            </button>
          </div>
        </form>
      </div>

      <HonestyNotice>
        Contact entries persist locally in your browser storage. Actual SMS/push dispatch requires Firebase Cloud
        Messaging or the native Android SMS layer.
      </HonestyNotice>
    </div>
  );
};
