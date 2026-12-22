import React from 'react';
import { CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { ARCHITECTURE_MATRIX } from '../../data/mockData';
import { HonestyNotice, SectionHeader } from '../../components/ui/Primitives';

export const HelpSupportPage: React.FC = () => (
  <div className="space-y-6">
    <SectionHeader
      eyebrow="Transparency &amp; Documentation"
      title="Help, Support &amp; Architecture Matrix"
      subtitle="Clear distinction between fully implemented features, demo mode, external APIs, native Android layers and real datasets."
    />

    <HonestyNotice title="Safety Engineering Principles:">
      1) No GPS is used anywhere in the codebase. 2) Complete signal blackouts cannot be bypassed by cloud servers.
      3) SOS delivery statuses never fabricate confirmation receipts. 4) Synthetic ML data is explicitly labelled.
    </HonestyNotice>

    <div className="space-y-3">
      {ARCHITECTURE_MATRIX.map((row) => (
        <div key={row.module} className="nb-card flex flex-wrap items-start justify-between gap-3 rounded-3xl p-5">
          <div className="flex items-start gap-3">
            {row.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-emerald-700" />
            ) : row.tone === 'info' ? (
              <Info className="mt-0.5 h-5 w-5 flex-shrink-0 text-teal-muted" />
            ) : (
              <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-700" />
            )}
            <div>
              <h3 className="text-sm font-bold text-ink">{row.module}</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-soft">{row.detail}</p>
            </div>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-[10px] font-bold ${
              row.tone === 'success'
                ? 'bg-emerald-50 text-emerald-800'
                : row.tone === 'info'
                ? 'bg-[#E2F0EF] text-teal-deep'
                : 'bg-amber-50 text-amber-900'
            }`}
          >
            {row.status}
          </span>
        </div>
      ))}
    </div>

    <div className="nb-card rounded-[28px] p-6 text-xs leading-relaxed text-ink-soft">
      <h3 className="font-display text-lg font-bold text-ink">Packaging as a Native Android App</h3>
      <p className="mt-2">
        To connect real cellular tower readings (<code>TelephonyManager.getAllCellInfo</code>), automatic SMS
        fallback (<code>SmsManager</code>), and secondary SIM selection (<code>SubscriptionManager</code>), wrap
        the Vite production build (<code>frontend/dist</code>) in Capacitor or Android WebView and bind the native
        bridge to <code>window.NetBridgeAndroid</code> matching <code>src/services/nativeBridge.ts</code>.
      </p>
    </div>
  </div>
);
