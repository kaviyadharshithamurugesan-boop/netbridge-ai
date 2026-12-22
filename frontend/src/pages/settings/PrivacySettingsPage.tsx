import React, { useState } from 'react';
import { Lock, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { HonestyNotice, SectionHeader } from '../../components/ui/Primitives';

export const PrivacySettingsPage: React.FC = () => {
  const { privacy, updatePrivacy, resetAllData } = useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const toggles: Array<{ key: keyof typeof privacy; label: string; desc: string }> = [
    { key: 'locationSharingConsent', label: 'Location Sharing Consent', desc: 'Share approximate cell-tower area only with selected trusted contacts.' },
    { key: 'shareApproximateOnly', label: 'Approximate Grid Minimization', desc: 'Always round shared coordinates to ~1.1 km grid cells.' },
    { key: 'communityDataConsent', label: 'Community Network Mapping Consent', desc: 'Allow anonymous approximate measurements when you submit a report.' },
    { key: 'autoPreemptiveAlerts', label: 'Auto Pre-emptive Loss Alerts', desc: 'Send warnings automatically before entering predicted dead zones.' },
    { key: 'autoNetworkRestoredAlert', label: 'Auto Network Restored Alerts', desc: 'Notify contacts automatically once connectivity returns.' },
    { key: 'lowBatteryAlertEnabled', label: 'Low Battery Travel Alerts', desc: 'Warn when battery dips low in weak-signal zones.' },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Security &amp; Data Minimization"
        title="Privacy Settings"
        subtitle="Explicit permissions control every location share, community report and automatic alert."
      />
      <HonestyNotice title="Zero GPS Architecture:">
        NetBridge AI never requests GPS permission (`navigator.geolocation`) and never collects unnecessary personal data.
      </HonestyNotice>

      <div className="nb-card space-y-3 rounded-[28px] p-6">
        {toggles.map((tg) => {
          const val = Boolean(privacy[tg.key]);
          return (
            <label
              key={tg.key}
              className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-sage-400/15 bg-white/80 p-4"
            >
              <div>
                <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
                  <Lock className="h-3.5 w-3.5 text-teal-muted" /> {tg.label}
                </p>
                <p className="mt-0.5 text-xs text-ink-soft">{tg.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={val}
                onChange={(e) => updatePrivacy({ [tg.key]: e.target.checked })}
                className="h-5 w-5 accent-[#3E7B78]"
              />
            </label>
          );
        })}
      </div>

      <div className="rounded-[28px] border border-coral/35 bg-coral-soft/60 p-6">
        <h3 className="font-display text-lg font-bold text-coral-deep">Delete Local Account Data</h3>
        <p className="mt-1 text-xs text-ink-soft">
          Clears all locally stored contacts, saved routes, diary entries, postcards and settings from this browser.
        </p>
        {confirmDelete ? (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                resetAllData();
                setConfirmDelete(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-coral-deep px-4 py-2 text-xs font-bold text-white"
            >
              <Trash2 className="h-4 w-4" /> Confirm Delete &amp; Reset
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded-xl bg-white px-4 py-2 text-xs font-bold text-ink"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-coral/40 bg-white px-4 py-2 text-xs font-bold text-coral-deep"
          >
            <Trash2 className="h-4 w-4" /> Reset / Delete Local Data
          </button>
        )}
      </div>
    </div>
  );
};
