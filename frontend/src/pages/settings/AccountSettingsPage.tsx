import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Save } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { OperatorName, UserProfile } from '../../types';
import { SectionHeader } from '../../components/ui/Primitives';

export const AccountSettingsPage: React.FC = () => {
  const { profile, updateProfile } = useApp();
  const [form, setForm] = useState<UserProfile>(profile);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!isDirty) {
      setForm(profile);
    }
  }, [profile, isDirty]);

  const setField = <K extends keyof UserProfile>(key: K, value: UserProfile[K]) => {
    setIsDirty(true);
    setStatus(null);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    const result = await updateProfile(form);
    setSaving(false);
    if (result.ok) {
      setIsDirty(false);
      setStatus({ kind: 'success', message: 'Saved to database!' });
    } else {
      setStatus({
        kind: 'error',
        message: `Could not save to database: ${result.error || 'Unknown error'}`,
      });
    }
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
            value={form.name}
            onChange={(e) => setField('name', e.target.value)}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-ink-muted">Email</label>
          <input
            value={form.email}
            onChange={(e) => setField('email', e.target.value)}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-ink-muted">Home Base</label>
          <input
            value={form.homeBase}
            onChange={(e) => setField('homeBase', e.target.value)}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-ink-muted">Blood Group (Emergency Card)</label>
          <input
            value={form.bloodGroup}
            onChange={(e) => setField('bloodGroup', e.target.value)}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-ink-muted">Primary Operator SIM</label>
          <select
            value={form.preferredOperator}
            onChange={(e) => setField('preferredOperator', e.target.value as OperatorName)}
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
            value={form.secondaryOperator}
            onChange={(e) => setField('secondaryOperator', e.target.value as OperatorName)}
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
            value={form.medicalAllergies}
            onChange={(e) => setField('medicalAllergies', e.target.value)}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none"
          />
        </div>
        <div className="md:col-span-2">
          <label className="text-[11px] font-bold text-ink-muted">Emergency Responder Note</label>
          <textarea
            rows={2}
            value={form.emergencyNote}
            onChange={(e) => setField('emergencyNote', e.target.value)}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white p-3 text-xs outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-muted px-5 py-2.5 text-xs font-bold text-white disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
          {status?.kind === 'success' && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> {status.message}
            </span>
          )}
          {status?.kind === 'error' && (
            <span role="alert" className="inline-flex items-center gap-1 text-xs font-bold text-coral-deep">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {status.message}
            </span>
          )}
        </div>
      </form>
    </div>
  );
};
