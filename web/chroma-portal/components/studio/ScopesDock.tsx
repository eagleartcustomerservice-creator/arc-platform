'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '@arc/shared/lib/api-client';
import type { CmsSession } from '@arc/shared/lib/types';
import { Histogram } from './Histogram';
import { WaveformMonitor, type WaveformMode } from './WaveformMonitor';
import { VectorscopeMonitor, type ScopeZoom } from './VectorscopeMonitor';
import { PixelInspectorPanel } from './PixelInspectorPanel';
import { HistogramComputer, type HistogramData } from '../../lib/webgl/HistogramComputer';
import { computeWaveform, computeRgbParade, type WaveformData, type RgbParadeData } from '../../lib/webgl/WaveformComputer';
import { computeVectorscope, type VectorscopeData, type ScopeMode } from '../../lib/webgl/VectorscopeComputer';
import type { PixelInspector } from '../../lib/color/PixelInspector';
import {
  saveUiState,
  loadUiState,
  type ScopeTab,
} from '../../lib/persistence/studioSessionStorage';
import { buildSnapshot, autoCaptureScopesSnapshot, type SoftProofSnapshot, type GamutWarningSnapshot } from '../../lib/scopesSnapshot';

export type { ScopeTab };

interface ScopesDockProps {
  analysisPixels: Uint8Array | null;
  analysisWidth: number;
  analysisHeight: number;
  pixelInspector: PixelInspector;
  softProofEnabled: boolean;
  onHistogramUpdate?: (data: HistogramData | null) => void;
  sessionId: string;
  /** CMS session — provides input_object_key, quarantine state */
  session: CmsSession | null;
  /** Soft proof config for snapshot metadata */
  softProofConfig?: SoftProofSnapshot;
  /** Gamut warning config for snapshot metadata */
  gamutWarningConfig?: GamutWarningSnapshot;
}

const TABS: { id: ScopeTab; label: string }[] = [
  { id: 'histogram', label: 'Histogram' },
  { id: 'waveform', label: 'Waveform' },
  { id: 'vectorscope', label: 'Vectorscope' },
  { id: 'inspector', label: 'Inspector' },
];

/**
 * Tabbed scopes dock — wraps histogram, waveform, vectorscope, and pixel inspector.
 *
 * Computation gating:
 * - Histogram is ALWAYS computed (CurvesPanel depends on it via onHistogramUpdate)
 * - Waveform + parade only when waveform tab is active
 * - Vectorscope only when vectorscope tab is active
 * - Inspector uses engine.samplePixelAt(), not analysisPixels
 */
export function ScopesDock({
  analysisPixels,
  analysisWidth,
  analysisHeight,
  pixelInspector,
  softProofEnabled,
  onHistogramUpdate,
  sessionId,
  session,
  softProofConfig,
  gamutWarningConfig,
}: ScopesDockProps) {
  // Load persisted state
  const [activeTab, setActiveTab] = useState<ScopeTab>(() => {
    const saved = loadUiState(sessionId);
    return saved?.activeScope ?? 'histogram';
  });
  const [waveformMode, setWaveformMode] = useState<WaveformMode>(() => {
    const saved = loadUiState(sessionId);
    return saved?.waveformMode ?? 'luma';
  });
  const [scopeZoom, setScopeZoom] = useState<ScopeZoom>(() => {
    const saved = loadUiState(sessionId);
    return saved?.scopeZoom ?? 1;
  });
  const [scopeMode, setScopeMode] = useState<ScopeMode>(() => {
    const saved = loadUiState(sessionId);
    return saved?.scopeMode ?? 'ycbcr709';
  });

  // Scope data
  const [histogramData, setHistogramData] = useState<HistogramData | null>(null);
  const [waveformData, setWaveformData] = useState<WaveformData | null>(null);
  const [paradeData, setParadeData] = useState<RgbParadeData | null>(null);
  const [vectorscopeData, setVectorscopeData] = useState<VectorscopeData | null>(null);

  // Evidence capture state
  const [captureFlash, setCaptureFlash] = useState(false);
  const [captureStatus, setCaptureStatus] = useState<string | null>(null);

  // Refs for stable access in computation
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const scopeZoomRef = useRef(scopeZoom);
  scopeZoomRef.current = scopeZoom;
  const scopeModeRef = useRef(scopeMode);
  scopeModeRef.current = scopeMode;

  // Persist scope prefs (debounced)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const existing = loadUiState(sessionId);
      if (existing) {
        saveUiState(sessionId, {
          ...existing,
          activeScope: activeTab,
          waveformMode,
          scopeZoom,
          scopeMode,
        });
      }
    }, 300);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [activeTab, waveformMode, scopeZoom, scopeMode, sessionId]);

  // Compute scopes when analysisPixels changes
  useEffect(() => {
    if (!analysisPixels) return;

    // ALWAYS compute histogram (CurvesPanel needs it)
    const hist = HistogramComputer.compute(analysisPixels, analysisWidth, analysisHeight);
    setHistogramData(hist);
    onHistogramUpdate?.(hist);

    // Conditional: waveform + parade
    if (activeTabRef.current === 'waveform') {
      setWaveformData(computeWaveform(analysisPixels, analysisWidth, analysisHeight));
      setParadeData(computeRgbParade(analysisPixels, analysisWidth, analysisHeight));
    }

    // Conditional: vectorscope
    if (activeTabRef.current === 'vectorscope') {
      setVectorscopeData(computeVectorscope(analysisPixels, 256, scopeZoomRef.current, scopeModeRef.current));
    }
  }, [analysisPixels, analysisWidth, analysisHeight, onHistogramUpdate]);

  // Recompute active scope when tab switches
  const handleTabChange = useCallback((tab: ScopeTab) => {
    setActiveTab(tab);

    if (!analysisPixels) return;

    if (tab === 'waveform') {
      setWaveformData(computeWaveform(analysisPixels, analysisWidth, analysisHeight));
      setParadeData(computeRgbParade(analysisPixels, analysisWidth, analysisHeight));
    } else if (tab === 'vectorscope') {
      setVectorscopeData(computeVectorscope(analysisPixels, 256, scopeZoomRef.current, scopeModeRef.current));
    }
  }, [analysisPixels, analysisWidth, analysisHeight]);

  // Recompute vectorscope on zoom/mode change
  useEffect(() => {
    if (activeTab !== 'vectorscope' || !analysisPixels) return;
    setVectorscopeData(computeVectorscope(analysisPixels, 256, scopeZoom, scopeMode));
  }, [scopeZoom, scopeMode, activeTab, analysisPixels]);

  // Evidence capture — full snapshot with attestation
  const handleCapture = useCallback(async () => {
    if (!analysisPixels) return;

    const snapshot = buildSnapshot({
      pixels: analysisPixels,
      width: analysisWidth,
      height: analysisHeight,
      sessionId,
      inputObjectKey: session?.input_object_key ?? null,
      softproof: softProofConfig ?? { enabled: softProofEnabled, profile_ref: null },
      gamutWarning: gamutWarningConfig ?? { enabled: false, mode: null, threshold: null, opacity: null },
      scopesPrefs: {
        active_tab: activeTab,
        vectorscope: { mode: scopeMode, zoom: scopeZoom },
        waveform: { mode: waveformMode },
      },
      histogramData,
      vectorscopeData,
      pinnedSamples: pixelInspector.getPinnedSamples(),
    });

    // Determine subject: attach to quarantine incident if quarantined, else session
    const isQuarantined = session?.quarantine_status === 'quarantined';
    const incidentId = isQuarantined ? session.quarantine_incident_id : null;

    try {
      const evidence = await api.cms.createEvidence({
        kind: 'cms_scopes_snapshot',
        subject_type: incidentId ? 'incident' : 'cms_session',
        subject_id: incidentId ?? sessionId,
        evidence_json: snapshot,
        attest: true,
      });

      // If quarantined, also attach evidence to the incident for governance trail
      if (incidentId && evidence.evidence_id) {
        try {
          await api.cms.attachEvidence(evidence.evidence_id, {
            link_type: 'incident',
            link_id: incidentId,
          });
        } catch {
          // Attach failure is non-critical — evidence is already stored
        }
      }

      setCaptureFlash(true);
      setCaptureStatus(
        incidentId
          ? `Attached to incident ${incidentId.slice(0, 8)}...`
          : 'Snapshot captured',
      );
      setTimeout(() => {
        setCaptureFlash(false);
        setCaptureStatus(null);
      }, 2500);
    } catch {
      setCaptureStatus('Capture failed');
      setTimeout(() => setCaptureStatus(null), 2000);
    }
  }, [
    analysisPixels, analysisWidth, analysisHeight, sessionId, session,
    softProofEnabled, softProofConfig, gamutWarningConfig,
    activeTab, scopeMode, scopeZoom, waveformMode,
    histogramData, vectorscopeData, pixelInspector,
  ]);

  // Auto-capture on quarantine transition
  const prevQuarantineRef = useRef<string | null>(null);
  const autoCaptureLockRef = useRef(false);

  useEffect(() => {
    const currentStatus = session?.quarantine_status ?? null;
    const prevStatus = prevQuarantineRef.current;
    prevQuarantineRef.current = currentStatus;

    // Only trigger on transition TO quarantined (not on initial mount with quarantined)
    if (
      prevStatus !== null &&
      prevStatus !== 'quarantined' &&
      currentStatus === 'quarantined' &&
      session?.quarantine_incident_id &&
      !autoCaptureLockRef.current
    ) {
      autoCaptureLockRef.current = true;

      autoCaptureScopesSnapshot({
        pixels: analysisPixels,
        width: analysisWidth,
        height: analysisHeight,
        sessionId,
        incidentId: session.quarantine_incident_id,
        inputObjectKey: session.input_object_key ?? null,
        softproof: softProofConfig ?? { enabled: softProofEnabled, profile_ref: null },
        gamutWarning: gamutWarningConfig ?? { enabled: false, mode: null, threshold: null, opacity: null },
        scopesPrefs: {
          active_tab: activeTab,
          vectorscope: { mode: scopeMode, zoom: scopeZoom },
          waveform: { mode: waveformMode },
        },
        pinnedSamples: pixelInspector.getPinnedSamples(),
      }).then((evidenceId) => {
        if (evidenceId) {
          setCaptureFlash(true);
          setCaptureStatus('Auto-captured for incident');
          setTimeout(() => {
            setCaptureFlash(false);
            setCaptureStatus(null);
          }, 3000);
        }
      }).finally(() => {
        autoCaptureLockRef.current = false;
      });
    }
  }, [
    session?.quarantine_status, session?.quarantine_incident_id,
    session?.input_object_key, analysisPixels, analysisWidth, analysisHeight,
    sessionId, softProofEnabled, softProofConfig, gamutWarningConfig,
    activeTab, scopeMode, scopeZoom, waveformMode, pixelInspector,
  ]);

  return (
    <div className="border-t border-arc-border-1">
      {/* Tab bar */}
      <div className="flex items-center border-b border-arc-border-1 px-1">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleTabChange(tab.id)}
            className={`px-2 py-1.5 text-[10px] font-medium transition-colors ${
              activeTab === tab.id
                ? 'text-arc-text-1 border-b-2 border-arc-gold-1'
                : 'text-arc-text-3 hover:text-arc-text-2'
            }`}
          >
            {tab.label}
          </button>
        ))}

        {/* Evidence capture button */}
        <div className="ml-auto flex items-center gap-1">
          {captureStatus && (
            <span className={`text-[9px] ${captureFlash ? 'text-green-400' : 'text-orange-400'}`}>
              {captureStatus}
            </span>
          )}
          <button
            type="button"
            onClick={handleCapture}
            disabled={!analysisPixels}
            className={`px-1.5 py-1 text-[10px] transition-colors ${
              captureFlash
                ? 'text-green-400'
                : analysisPixels
                  ? 'text-arc-text-3 hover:text-arc-text-1'
                  : 'text-arc-text-3 opacity-40 cursor-not-allowed'
            }`}
            title="Capture attested scope snapshot"
          >
            {captureFlash ? '\u2713' : '\uD83D\uDCF7'}
          </button>
        </div>
      </div>

      {/* Active scope panel */}
      {activeTab === 'histogram' && <Histogram data={histogramData} />}

      {activeTab === 'waveform' && (
        <WaveformMonitor
          waveform={waveformData}
          parade={paradeData}
          mode={waveformMode}
          onModeChange={setWaveformMode}
        />
      )}

      {activeTab === 'vectorscope' && (
        <VectorscopeMonitor
          data={vectorscopeData}
          zoom={scopeZoom}
          onZoomChange={setScopeZoom}
          mode={scopeMode}
          onModeChange={setScopeMode}
        />
      )}

      {activeTab === 'inspector' && (
        <PixelInspectorPanel
          inspector={pixelInspector}
          softProofEnabled={softProofEnabled}
        />
      )}
    </div>
  );
}
