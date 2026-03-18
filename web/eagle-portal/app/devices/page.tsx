'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type {
  EagleEfosPresetBundle,
  EagleEfosSite,
  EagleEfosSiteTopology,
} from '@arc/shared/lib/types';
import { StatusBadge, StatCard, Spinner } from '../../components/devices/shared';
import FleetTab from '../../components/devices/FleetTab';
import MediaTab from '../../components/devices/MediaTab';
import TransportTab from '../../components/devices/TransportTab';
import PresetsTab from '../../components/devices/PresetsTab';
import IccProfilesTab from '../../components/devices/IccProfilesTab';
import ColorPipelineTab from '../../components/devices/ColorPipelineTab';
import ColorQaTab from '../../components/devices/ColorQaTab';
import SetupWizardTab from '../../components/devices/SetupWizardTab';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Tab type ─────────────────────────────────────────────── */

type Tab = 'fleet' | 'media' | 'transport' | 'presets' | 'profiles' | 'color_pipeline' | 'color_qa' | 'wizard';

const TABS: { key: Tab; label: string }[] = [
  { key: 'fleet', label: 'Fleet & Queues' },
  { key: 'media', label: 'Media' },
  { key: 'transport', label: 'Transport' },
  { key: 'presets', label: 'Presets' },
  { key: 'profiles', label: 'ICC Profiles' },
  { key: 'color_pipeline', label: 'Color Pipeline' },
  { key: 'color_qa', label: 'Color QA' },
  { key: 'wizard', label: 'Setup Wizard' },
];

/* ── Page ─────────────────────────────────────────────────── */

export default function DevicesPage() {
  const { isLoading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>('fleet');

  // Core data
  const [sites, setSites] = useState<EagleEfosSite[]>([]);
  const [bundles, setBundles] = useState<EagleEfosPresetBundle[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [topology, setTopology] = useState<EagleEfosSiteTopology | null>(null);

  // Loading & error
  const [bootLoading, setBootLoading] = useState(true);
  const [topologyLoading, setTopologyLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Wizard completion counts (lazy-loaded)
  const [wizardCounts, setWizardCounts] = useState({
    transport: 0,
    iccProfiles: 0,
    channelSets: 0,
    calibrations: 0,
    policies: 0,
    cpcs: 0,
    qaRuns: 0,
  });

  /* ── Data loaders ───────────────────────────────────────── */

  const loadBootstrap = useCallback(async () => {
    setBootLoading(true);
    setError(null);
    try {
      const [siteRows, bundleRows] = await Promise.all([
        api.adminEagle.listSites('active'),
        api.adminEagle.listPresetBundles({}),
      ]);
      setSites(siteRows);
      setBundles(bundleRows);
      if (!selectedSiteId && siteRows.length > 0) {
        setSelectedSiteId(siteRows[0]!.site_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load device data');
    } finally {
      setBootLoading(false);
    }
  }, [selectedSiteId]);

  const loadTopology = useCallback(async (siteId: string) => {
    if (!siteId) { setTopology(null); return; }
    setTopologyLoading(true);
    try {
      const result = await api.adminEagle.getSiteTopology(siteId);
      setTopology(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load site topology');
      setTopology(null);
    } finally {
      setTopologyLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    loadBootstrap();
  }, [authLoading, loadBootstrap]);

  useEffect(() => {
    if (selectedSiteId) loadTopology(selectedSiteId);
  }, [selectedSiteId, loadTopology]);

  // Load wizard counts when wizard tab first activated
  useEffect(() => {
    if (activeTab !== 'wizard') return;
    (async () => {
      try {
        const [tp, icc, cs, cal, pol, cpc, qa] = await Promise.all([
          api.efosRip.listTransportProfiles(),
          api.efosRip.listIccProfiles(),
          api.efosRip.listChannelSets(),
          api.efosColor.listCalibrations(),
          api.efosColor.listColorPolicies(),
          api.efosColor.listCpcs(),
          api.efosColor.listQaRuns(),
        ]);
        setWizardCounts({
          transport: tp.profiles.length,
          iccProfiles: icc.profiles.length,
          channelSets: cs.channelsets.length,
          calibrations: cal.calibrations.length,
          policies: pol.policies.length,
          cpcs: cpc.cpcs.length,
          qaRuns: qa.qa_runs.length,
        });
      } catch { /* wizard counts are best-effort */ }
    })();
  }, [activeTab]);

  /* ── Derived stats ──────────────────────────────────────── */

  const printers = topology?.printers ?? [];
  const queues = topology?.dispatch_queues ?? [];
  const enabledPrinterCount = useMemo(() => printers.filter((p) => p.enabled).length, [printers]);
  const activeQueueCount = useMemo(() => queues.filter((q) => q.state === 'active').length, [queues]);
  const quarantinedCount = useMemo(() => queues.filter((q) => q.state === 'quarantined').length, [queues]);
  const activeBundles = useMemo(() => bundles.filter((b) => b.status === 'active'), [bundles]);

  const isLoading = bootLoading || topologyLoading;

  const handleError = useCallback((msg: string) => setError(msg), []);
  const handleRefreshBootstrap = useCallback(() => { loadBootstrap(); }, [loadBootstrap]);
  const handleRefreshTopology = useCallback(() => {
    if (selectedSiteId) loadTopology(selectedSiteId);
  }, [selectedSiteId, loadTopology]);

  return (
    <section className="space-y-[var(--arc-section-gap)]" aria-label="Device Management">
      {/* Header */}
      <header>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display tracking-tight">
          Device Management
        </h1>
        <p className="mt-1 text-sm text-arc-text-3">
          Manage printer fleet, media, transport profiles, color pipeline, and device onboarding
        </p>
      </header>

      {/* Stats cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard label="Sites" value={sites.length} />
        <StatCard label="Printers" value={enabledPrinterCount} total={printers.length} color="text-arc-info" />
        <StatCard label="Queues" value={activeQueueCount} total={queues.length} color="text-arc-success" />
        {quarantinedCount > 0 && (
          <StatCard label="Quarantined" value={quarantinedCount} color="text-arc-danger" />
        )}
        <StatCard label="Presets" value={activeBundles.length} total={bundles.length} color="text-arc-gold-1" />
      </div>

      {/* Error banner */}
      {error && (
        <div className="rounded-[var(--arc-radius-card)] border border-arc-danger/30 bg-arc-danger-dim px-4 py-3 text-sm text-arc-danger">
          {error}
          <button onClick={() => setError(null)} className="ml-3 text-xs underline hover:no-underline">dismiss</button>
        </div>
      )}

      {/* Site selector */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="site-select" className="text-xs uppercase tracking-wider text-arc-text-3 block mb-1.5">
            Active Site
          </label>
          <select
            id="site-select"
            value={selectedSiteId}
            onChange={(e) => setSelectedSiteId(e.target.value)}
            className="w-full md:w-[360px] bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1"
            disabled={bootLoading || sites.length === 0}
          >
            {sites.length === 0 && <option value="">No sites available</option>}
            {sites.map((site) => (
              <option key={site.site_id} value={site.site_id}>
                {site.site_name} ({site.site_id})
              </option>
            ))}
          </select>
        </div>
        {topology?.site && (
          <div className="flex gap-4 text-xs text-arc-text-3">
            <span>TZ: <span className="text-arc-text-2">{topology.site.timezone}</span></span>
            <span>Status: <StatusBadge status={topology.site.status} /></span>
          </div>
        )}
      </div>

      {/* Tab bar */}
      <div className="border-b border-arc-border-1">
        <nav className="flex gap-0 -mb-px overflow-x-auto" aria-label="Device sections">
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={[
                'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap',
                activeTab === key
                  ? 'border-arc-gold-1 text-arc-text-1'
                  : 'border-transparent text-arc-text-3 hover:text-arc-text-2 hover:border-arc-border-2',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      {/* Loading spinner */}
      {isLoading && <Spinner />}

      {/* Tab content */}
      {!isLoading && (
        <>
          {activeTab === 'fleet' && topology && (
            <FleetTab topology={topology} onTopologyChange={handleRefreshTopology} onError={handleError} />
          )}
          {activeTab === 'media' && (
            <MediaTab onError={handleError} />
          )}
          {activeTab === 'transport' && (
            <TransportTab onError={handleError} />
          )}
          {activeTab === 'presets' && (
            <PresetsTab bundles={bundles} onRefresh={handleRefreshBootstrap} onError={handleError} />
          )}
          {activeTab === 'profiles' && (
            <IccProfilesTab onError={handleError} />
          )}
          {activeTab === 'color_pipeline' && (
            <ColorPipelineTab onError={handleError} />
          )}
          {activeTab === 'color_qa' && (
            <ColorQaTab onError={handleError} />
          )}
          {activeTab === 'wizard' && (
            <SetupWizardTab
              sites={sites}
              topology={topology}
              bundles={bundles}
              transportCount={wizardCounts.transport}
              iccProfileCount={wizardCounts.iccProfiles}
              channelSetCount={wizardCounts.channelSets}
              calibrationCount={wizardCounts.calibrations}
              policyCount={wizardCounts.policies}
              cpcCount={wizardCounts.cpcs}
              qaRunCount={wizardCounts.qaRuns}
              onNavigate={setActiveTab}
            />
          )}
        </>
      )}
    </section>
  );
}
