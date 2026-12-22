import React, { useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { OperatorName } from '../../types';
import { SectionHeader } from '../../components/ui/Primitives';

export const AccountSettingsPage: React.FC = () => {
  const { profile, updateProfile } = useApp();
  const [savedToast, setSavedToast] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2000);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Identity &amp; Emergency Info"
        title="Account Settings"
        subtitle="Update your traveller details, dual-SIM operator setup and Emergency Information Card."
      />

      <form onSubmit={handleSave} className="nb-card grid gap-4 rounded-[28px] p-6 md:grid-cols-2">
        <div>
          <label className="text-[11px] font-bold text-ink-muted">Display Name</label>
          <input
            value={profile.name}
            onChange={(e) => updateProfile({ name: e.target.value })}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-ink-muted">Email</label>
          <input
            value={profile.email}
            onChange={(e) => updateProfile({ email: e.target.value })}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-ink-muted">Home Base</label>
          <input
            value={profile.homeBase}
            onChange={(e) => updateProfile({ homeBase: e.target.value })}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-ink-muted">Blood Group (Emergency Card)</label>
          <input
            value={profile.bloodGroup}
            onChange={(e) => updateProfile({ bloodGroup: e.target.value })}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-ink-muted">Primary Operator SIM</label>
          <select
            value={profile.preferredOperator}
            onChange={(e) => updateProfile({ preferredOperator: e.target.value as OperatorName })}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs"
          >
            <option>Airtel</option>
            <option>Jio</option>
            <option>BSNL</option>
            <option>Vi</option>
          </select>
        </div>
        <div>
          <label className="text-[11px] font-bold text-ink-muted">Fallback Operator SIM</label>
          <select
            value={profile.secondaryOperator}
            onChange={(e) => updateProfile({ secondaryOperator: e.target.value as OperatorName })}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs"
          >
            <option>BSNL</option>
            <option>Airtel</option>
            <option>Jio</option>
            <option>Vi</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="text-[11px] font-bold text-ink-muted">Medical Allergies</label>
          <input
            value={profile.medicalAllergies}
            onChange={(e) => updateProfile({ medicalAllergies: e.target.value })}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none"
          />
        </div>
        <div className="md:col-span-2">
          <label className="text-[11px] font-bold text-ink-muted">Emergency Responder Note</label>
          <textarea
            rows={2}
            value={profile.emergencyNote}
            onChange={(e) => updateProfile({ emergencyNote: e.target.value })}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white p-3 text-xs outline-none"
          />
        </div>
        <div className="flex items-center gap-3 md:col-span-2">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-muted px-5 py-2.5 text-xs font-bold text-white"
          >
            <Save className="h-4 w-4" /> Save Changes
          </button>
          {savedToast && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> Saved locally!
            </span>
          )}
        </div>
      </form>
    </div>
  );
};
