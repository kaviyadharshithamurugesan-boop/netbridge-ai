import React, { useEffect, useState } from 'react';
import { Award, Download, Globe, Loader2, Plus, ShieldCheck, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { api, CsvImportResult, MeasurementSummary } from '../../services/api';
import { OperatorName, SignalQuality } from '../../types';
import { RouteCoverageMap } from '../../components/RouteCoverageMap';
import { HonestyNotice, SectionHeader, SignalBadge } from '../../components/ui/Primitives';

export const CommunityMapPage: React.FC = () => {
  const {
    communityReports,
    activeRoute,
    privacy,
    updatePrivacy,
    addCommunityReport,
    currentSegment,
  } = useApp();

  const [operator, setOperator] = useState<OperatorName>('Airtel');
  const [tech, setTech] = useState('4G');
  const [quality, setQuality] = useState<SignalQuality>('moderate');
  const [areaLabel, setAreaLabel] = useState(currentSegment.name);
  const [signalDbm, setSignalDbm] = useState(-92);
  const [notice, setNotice] = useState<string | null>(null);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvResult, setCsvResult] = useState<CsvImportResult | null>(null);
  const [dbSummary, setDbSummary] = useState<MeasurementSummary | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getMeasurementsSummary()
      .then((res) => {
        if (active) setDbSummary(res);
      })
      .catch(() => {
        // Ignore when offline or unauthenticated
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) {
      setCsvError('Please choose a .csv file first.');
      return;
    }
    if (csvFile.size > 2 * 1024 * 1024) {
      setCsvError('CSV file exceeds the 2 MB upload limit.');
      return;
    }
    setCsvImporting(true);
    setCsvError(null);
    setCsvResult(null);
    try {
      const text = await csvFile.text();
      const res = await api.importDriveTestCsv(text);
      setCsvResult(res);
      setCsvFile(null);
      api.getMeasurementsSummary().then(setDbSummary).catch(() => {});
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : 'Failed to import CSV file.';
      const jsonStart = raw.indexOf('{');
      if (jsonStart >= 0) {
        try {
          const parsed = JSON.parse(raw.slice(jsonStart)) as { detail?: string };
          if (parsed.detail) {
            setCsvError(parsed.detail);
            return;
          }
        } catch {
          // fall through
        }
      }
      setCsvError(raw);
    } finally {
      setCsvImporting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!privacy.communityDataConsent) {
      setNotice('Please enable Community Data Consent first to protect your privacy.');
      return;
    }
    addCommunityReport({
      contributor: 'You (Explorer)',
      operator,
      tech,
      signalDbm: quality === 'no_signal' ? null : signalDbm,
      quality,
      // Do NOT fabricate throughput, latency, or packet loss in browser web forms
      throughputMbps: null,
      latencyMs: null,
      packetLossPct: null,
      areaLabel: areaLabel.trim() || currentSegment.name,
      dataQuality: 'User Self-Report',
      approxLat: Number(currentSegment.lat.toFixed(2)),
      approxLng: Number(currentSegment.lng.toFixed(2)),
    });
    setNotice('Self-report submitted using rounded approximate cell area (~1.1 km grid). Unmeasured speed/latency metrics are left empty.');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Crowd-Sourced Network Mapping"
        title="Community Network Map"
        subtitle="Consent-first community signal reports that sharpen coverage predictions for fellow travellers."
      />

      <div className="nb-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex items-center gap-2.5 text-xs">
          <ShieldCheck className="h-5 w-5 text-teal-muted" />
          <div>
            <p className="font-bold text-ink">Explicit User Consent Required</p>
            <p className="text-ink-soft">No personal identity or precise GPS coordinates are collected.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => updatePrivacy({ communityDataConsent: !privacy.communityDataConsent })}
          className={`rounded-full px-4 py-2 text-xs font-bold ${
            privacy.communityDataConsent ? 'bg-teal-muted text-white' : 'bg-beige text-ink-soft'
          }`}
        >
          {privacy.communityDataConsent ? 'Consent Enabled' : 'Enable Consent'}
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="nb-card rounded-[28px] p-4">
            <RouteCoverageMap route={activeRoute} height="290px" />
          </div>

          <div className="space-y-2.5">
            {communityReports.map((r) => (
              <div key={r.id} className="nb-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink">{r.areaLabel}</span>
                    <span className="rounded-full bg-beige px-2 py-0.5 text-[10px] font-semibold text-ink-soft">
                      {r.dataQuality}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-soft">
                    {r.contributor} · {r.operator} {r.tech} · {r.signalDbm != null ? `${r.signalDbm} dBm` : 'No reading'} ·{' '}
                    {r.timestamp}
                  </p>
                  <p className="text-[10px] text-ink-muted">
                    Throughput: {r.throughputMbps ?? '—'} Mbps · Latency: {r.latencyMs ?? '—'} ms · Loss:{' '}
                    {r.packetLossPct ?? '—'}%
                  </p>
                </div>
                <SignalBadge quality={r.quality} />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <form onSubmit={handleSubmit} className="nb-card rounded-[28px] p-5">
            <div className="flex items-center gap-2 font-display text-lg font-bold text-ink">
              <Plus className="h-5 w-5 text-teal-muted" /> Contribute Measurement
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-bold text-ink-muted">Approximate Area / Landmark</label>
                <input
                  value={areaLabel}
                  onChange={(e) => setAreaLabel(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 outline-none focus:border-teal-muted"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-ink-muted">Operator</label>
                  <select
                    value={operator}
                    onChange={(e) => setOperator(e.target.value as OperatorName)}
                    className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5"
                  >
                    <option>Airtel</option>
                    <option>Jio</option>
                    <option>BSNL</option>
                    <option>Vi</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-ink-muted">Tech</label>
                  <select
                    value={tech}
                    onChange={(e) => setTech(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5"
                  >
                    <option>5G</option>
                    <option>4G</option>
                    <option>3G</option>
                    <option>2G</option>
                    <option>None</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold text-ink-muted">Signal Quality</label>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as SignalQuality)}
                  className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5"
                >
                  <option value="excellent">Excellent</option>
                  <option value="moderate">Moderate</option>
                  <option value="weak">Weak</option>
                  <option value="no_signal">No Signal</option>
                </select>
              </div>
              {quality !== 'no_signal' && (
                <div>
                  <label className="font-bold text-ink-muted">Approx. Signal (dBm): {signalDbm}</label>
                  <input
                    type="range"
                    min={-120}
                    max={-60}
                    value={signalDbm}
                    onChange={(e) => setSignalDbm(Number(e.target.value))}
                    className="w-full accent-[#3E7B78]"
                  />
                </div>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-teal-muted py-2.5 font-bold text-white transition hover:bg-teal-deep"
              >
                Submit Privacy-Safe Report
              </button>
              {notice && <p className="text-[11px] font-semibold text-teal-deep">{notice}</p>}
            </div>
          </form>

          <form onSubmit={handleCsvImport} className="nb-card rounded-[28px] p-5">
            <div className="flex items-center gap-2 font-display text-lg font-bold text-ink">
              <Upload className="h-5 w-5 text-teal-muted" /> CSV Drive-Test Importer
            </div>
            <p className="mt-1 text-[11px] text-ink-soft">
              Upload real Android signal logs (max 2 MB, 5,000 rows). Auto-detects <strong>Standard NetBridge</strong>,{' '}
              <strong>NetMonster</strong> (comma or semicolon), and <strong>Network Cell Info Lite</strong> exports.
            </p>
            <p className="mt-2 rounded-xl bg-sage-50 px-2.5 py-1.5 font-mono text-[10px] text-ink-soft">
              operator,technology,timestamp,latitude,longitude,signal_dbm
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <a
                href={api.getCsvTemplateUrl()}
                download="netbridge-drive-test-template.csv"
                className="inline-flex items-center gap-1 rounded-full border border-sage-400/30 bg-white px-2.5 py-1 text-[10px] font-semibold text-teal-deep transition hover:bg-sage-50"
              >
                <Download className="h-3 w-3" />
                Template CSV
              </a>
              <a
                href={api.getSyntheticSampleCsvUrl()}
                download="netbridge-TEST-SYNTHETIC-sample.csv"
                className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                <Download className="h-3 w-3" />
                Sample CSV (TEST / SYNTHETIC)
              </a>
            </div>
            {dbSummary && (
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-medium">
                <span className="text-teal-deep">
                  Verified real rows in DB: <strong>{dbSummary.realCount ?? dbSummary.totalCount}</strong>
                </span>
                {(dbSummary.syntheticCount ?? 0) > 0 && (
                  <span className="text-amber-800">
                    Isolated TEST/SYNTHETIC rows: <strong>{dbSummary.syntheticCount}</strong> (excluded from Measured)
                  </span>
                )}
              </div>
            )}
            <div className="mt-3 space-y-2.5 text-xs">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  setCsvFile(e.target.files?.[0] || null);
                  setCsvError(null);
                }}
                className="w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2 text-[11px] text-ink-soft file:mr-2.5 file:rounded-lg file:border-0 file:bg-sage-100 file:px-2.5 file:py-1 file:text-[11px] file:font-bold file:text-teal-deep"
              />
              <button
                type="submit"
                disabled={csvImporting || !csvFile}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-muted py-2.5 font-bold text-white transition hover:bg-teal-deep disabled:opacity-60"
              >
                {csvImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {csvImporting ? 'Validating & Importing…' : 'Import CSV'}
              </button>
              {csvError && <p className="text-[11px] font-semibold text-coral-deep">{csvError}</p>}
              {csvResult && (
                <div className="space-y-2 rounded-xl border border-sage-300/60 bg-sage-50/90 p-3 text-[11px]">
                  {csvResult.detectedFormat && (
                    <p className="text-[10px] font-semibold text-ink-soft">
                      Detected format:{' '}
                      <span className="text-teal-deep">{csvResult.detectedFormat.replace(/_/g, ' ')}</span>
                      {csvResult.detectedDelimiter ? ` (delimiter: "${csvResult.detectedDelimiter}")` : ''}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-x-3 gap-y-1 font-semibold text-ink">
                    <span className="text-teal-deep">
                      Real imported: {csvResult.realCount ?? csvResult.importedCount}
                    </span>
                    {(csvResult.syntheticCount ?? 0) > 0 && (
                      <span className="text-amber-800">
                        TEST/SYNTHETIC (isolated): {csvResult.syntheticCount}
                      </span>
                    )}
                    <span>Duplicates skipped: {csvResult.duplicateCount}</span>
                    <span className={csvResult.rejectedCount > 0 ? 'text-coral-deep' : ''}>
                      Rejected: {csvResult.rejectedCount}
                    </span>
                  </div>
                  {(csvResult.syntheticCount ?? 0) > 0 && (
                    <p className="text-[10px] text-amber-900">
                      Sample TEST/SYNTHETIC rows are stored separately (`is_demo=true`) and are NEVER used as real
                      Measured signal data.
                    </p>
                  )}
                  <p className="text-[10px] text-ink-soft">
                    Operators:{' '}
                    {Object.entries(csvResult.operatorsSummary)
                      .map(([op, count]) => `${op}: ${count}`)
                      .join(' · ')}
                  </p>
                  {csvResult.rejectedRows.length > 0 && (
                    <div className="max-h-28 space-y-1 overflow-y-auto rounded-lg border border-coral/25 bg-white p-2 text-[10px] text-coral-deep">
                      {csvResult.rejectedRows.map((rr) => (
                        <p key={`${rr.row}-${rr.reason}`}>
                          <strong>Row #{rr.row}:</strong> {rr.reason}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </form>

          <div className="nb-card rounded-[28px] p-5">
            <div className="flex items-center gap-2 font-display text-base font-bold text-ink">
              <Award className="h-5 w-5 text-amber-600" /> Top Contributors (Demo)
            </div>
            <div className="mt-3 space-y-2 text-xs">
              {[
                { name: 'Priya N.', count: 42 },
                { name: 'Surya K.', count: 31 },
                { name: 'Ananya M.', count: 27 },
              ].map((c, idx) => (
                <div key={c.name} className="flex items-center justify-between rounded-xl bg-sage-50 px-3 py-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-ink">
                    <Globe className="h-3.5 w-3.5 text-teal-muted" /> #{idx + 1} {c.name}
                  </span>
                  <span className="text-ink-muted">{c.count} reports</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <HonestyNotice>
        Coordinates are rounded to 2 decimal places (~1.1 km grid) before storage for privacy minimization.
      </HonestyNotice>
    </div>
  );
};
