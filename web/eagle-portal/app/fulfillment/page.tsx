'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import type {
  EagleEfosExceptionRequest,
  EagleEfosJobPackageSummary,
  EagleEfosQcRecord,
} from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const STATUS_STYLE: Record<string, string> = {
  SEALED: 'bg-arc-bg-3 text-arc-text-2',
  VALIDATED: 'bg-arc-info-dim text-arc-info',
  DISPATCHED: 'bg-arc-gold-dim text-arc-gold-1',
  PRINTING: 'bg-arc-warning-dim text-arc-warning',
  QC: 'bg-arc-warning-dim text-arc-warning',
  CLOSED: 'bg-arc-success-dim text-arc-success',
  FAILED: 'bg-arc-danger-dim text-arc-danger',
  CANCELED: 'bg-arc-danger-dim text-arc-danger',
};

const TABS = ['All', 'Production', 'QC Gate', 'Ready to Ship', 'Closed', 'Exceptions'] as const;

function pkgKey(jobId: string, jobVersion: number): string {
  return `${jobId}::${jobVersion}`;
}

function formatStatus(status: string): string {
  return status.toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());
}

type FulfillmentRow = {
  pkg: EagleEfosJobPackageSummary;
  latestQc: EagleEfosQcRecord | null;
  pendingExceptionCount: number;
};

export default function FulfillmentPage() {
  const [packages, setPackages] = useState<EagleEfosJobPackageSummary[]>([]);
  const [qcRecords, setQcRecords] = useState<EagleEfosQcRecord[]>([]);
  const [exceptions, setExceptions] = useState<EagleEfosExceptionRequest[]>([]);
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]>('All');
  const [isLoading, setIsLoading] = useState(true);
  const [closingKey, setClosingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [packageRes, qcRes, exceptionRes] = await Promise.all([
        api.adminEagle.listJobPackages({ limit: 500 }),
        api.adminEagle.listQcRecords({ limit: 500 }),
        api.adminEagle.listExceptionRequests({ limit: 500 }),
      ]);
      setPackages(Array.isArray(packageRes.job_packages) ? packageRes.job_packages : []);
      setQcRecords(Array.isArray(qcRes.records) ? qcRes.records : []);
      setExceptions(Array.isArray(exceptionRes.exceptions) ? exceptionRes.exceptions : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load fulfillment data');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const latestQcByPackage = useMemo(() => {
    const map = new Map<string, EagleEfosQcRecord>();
    const sorted = [...qcRecords].sort(
      (left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime(),
    );
    for (const row of sorted) {
      const key = pkgKey(row.job_id, row.job_version);
      if (!map.has(key)) {
        map.set(key, row);
      }
    }
    return map;
  }, [qcRecords]);

  const pendingExceptionsByPackage = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of exceptions) {
      if (row.status !== 'pending') continue;
      const key = pkgKey(row.job_id, row.job_version);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [exceptions]);

  const rows = useMemo<FulfillmentRow[]>(() => {
    return packages.map((pkg) => {
      const key = pkgKey(pkg.job_id, pkg.job_version);
      return {
        pkg,
        latestQc: latestQcByPackage.get(key) ?? null,
        pendingExceptionCount: pendingExceptionsByPackage.get(key) ?? 0,
      };
    });
  }, [packages, latestQcByPackage, pendingExceptionsByPackage]);

  const productionRows = useMemo(
    () => rows.filter((row) => ['SEALED', 'VALIDATED', 'DISPATCHED', 'PRINTING'].includes(row.pkg.status)),
    [rows],
  );
  const qcRows = useMemo(
    () => rows.filter((row) => row.pkg.status === 'QC'),
    [rows],
  );
  const readyToShipRows = useMemo(
    () => rows.filter((row) => row.pkg.status === 'QC' && row.latestQc?.qc_result === 'PASS'),
    [rows],
  );
  const closedRows = useMemo(
    () => rows.filter((row) => row.pkg.status === 'CLOSED'),
    [rows],
  );
  const exceptionRows = useMemo(
    () => rows.filter((row) =>
      row.pendingExceptionCount > 0
      || row.pkg.status === 'FAILED'
      || row.pkg.status === 'CANCELED'
      || (row.pkg.status === 'QC' && row.latestQc?.qc_result === 'FAIL'),
    ),
    [rows],
  );

  const filteredRows = useMemo(() => {
    if (activeTab === 'Production') return productionRows;
    if (activeTab === 'QC Gate') return qcRows;
    if (activeTab === 'Ready to Ship') return readyToShipRows;
    if (activeTab === 'Closed') return closedRows;
    if (activeTab === 'Exceptions') return exceptionRows;
    return rows;
  }, [activeTab, rows, productionRows, qcRows, readyToShipRows, closedRows, exceptionRows]);

  async function handleCloseout(row: FulfillmentRow) {
    const key = pkgKey(row.pkg.job_id, row.pkg.job_version);
    setClosingKey(key);
    setError(null);
    setNotice(null);
    try {
      const tracking = `AUTO-${row.pkg.job_id.slice(-6)}-${Date.now().toString().slice(-4)}`;
      const result = await api.adminEagle.shipCloseout({
        job_id: row.pkg.job_id,
        job_version: row.pkg.job_version,
        tracking_number: tracking,
        carrier: 'manual',
        service_level: 'ground',
      });
      const warnings = result.ship_closeout.warnings.length > 0
        ? ` Warnings: ${result.ship_closeout.warnings.join('; ')}`
        : '';
      setNotice(`Closed ${row.pkg.job_id} v${row.pkg.job_version} with tracking ${tracking}.${warnings}`);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close shipment');
    } finally {
      setClosingKey(null);
    }
  }

  return (
    <section className="space-y-[var(--arc-section-gap)]" aria-label="Fulfillment & Shipping">
      <header>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display tracking-tight">Fulfillment &amp; Shipping</h1>
        <p className="mt-1 text-sm text-arc-text-3">
          EFOS production pipeline — from sealed jobs through QC to closeout
        </p>
      </header>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 text-center">
          <p className="text-2xl font-display font-bold tabular-nums text-arc-info">{productionRows.length}</p>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mt-1">Production</p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 text-center">
          <p className="text-2xl font-display font-bold tabular-nums text-arc-warning">{qcRows.length}</p>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mt-1">QC Gate</p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 text-center">
          <p className="text-2xl font-display font-bold tabular-nums text-arc-gold-1">{readyToShipRows.length}</p>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mt-1">Ready to Ship</p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 text-center">
          <p className="text-2xl font-display font-bold tabular-nums text-arc-success">{closedRows.length}</p>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mt-1">Closed</p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 text-center">
          <p className="text-2xl font-display font-bold tabular-nums text-arc-danger">{exceptionRows.length}</p>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mt-1">Exceptions</p>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto pb-1">
        {TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-xs font-medium rounded-[var(--arc-radius-pill)] transition-all whitespace-nowrap ${
              activeTab === tab
                ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                : 'text-arc-text-2 hover:bg-arc-bg-3 border border-transparent'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-[var(--arc-radius-card)] border border-arc-danger/30 bg-arc-danger-dim px-4 py-3 text-sm text-arc-danger">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[var(--arc-radius-card)] border border-arc-success/30 bg-arc-success-dim px-4 py-3 text-sm text-arc-success">
          {notice}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center h-64" role="status">
          <div className="w-8 h-8 rounded-full border-2 border-arc-border-2 border-t-arc-gold-1 animate-spin" />
        </div>
      ) : (
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 shadow-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className="border-b border-arc-border-1">
                  {['Job', 'Site/Lane', 'Status', 'Printer', 'Media', 'Latest QC', 'Exceptions', 'Updated', 'Action'].map((heading, index) => (
                    <th
                      key={heading}
                      className={`px-[var(--arc-card-padding)] py-3 text-[11px] font-semibold uppercase tracking-widest text-arc-text-3 ${
                        index === 8 ? 'text-right' : 'text-left'
                      }`}
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-[var(--arc-card-padding)] py-16 text-center text-sm text-arc-text-3">
                      No jobs in {activeTab.toLowerCase()}.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, index) => {
                    const key = pkgKey(row.pkg.job_id, row.pkg.job_version);
                    const isReadyToShip = row.pkg.status === 'QC' && row.latestQc?.qc_result === 'PASS';
                    return (
                      <tr key={key} className={`border-b border-arc-border-1/40 last:border-b-0 ${index % 2 === 1 ? 'bg-arc-bg-1/30' : ''}`}>
                        <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-1">
                          <Link
                            href={`/job?id=${encodeURIComponent(row.pkg.job_id)}&v=${row.pkg.job_version}`}
                            className="hover:text-arc-gold-1 transition-colors"
                          >
                            {row.pkg.job_id} v{row.pkg.job_version}
                          </Link>
                        </td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-2">
                          {row.pkg.site_id} / {row.pkg.lane}
                        </td>
                        <td className="px-[var(--arc-card-padding)] py-3">
                          <span className={`inline-flex px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] text-xs font-medium ${STATUS_STYLE[row.pkg.status] ?? 'bg-arc-bg-3 text-arc-text-2'}`}>
                            {formatStatus(row.pkg.status)}
                          </span>
                        </td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-2">
                          {row.pkg.target_printer_id ?? '—'}
                        </td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-2">
                          {row.pkg.media_sku}
                        </td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-2">
                          {row.latestQc ? row.latestQc.qc_result : '—'}
                        </td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-2">
                          {row.pendingExceptionCount}
                        </td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-xs text-arc-text-3">
                          {new Date(row.pkg.updated_at).toLocaleString()}
                        </td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-right">
                          {isReadyToShip ? (
                            <button
                              onClick={() => handleCloseout(row)}
                              disabled={closingKey === key}
                              className="px-3 py-1 text-xs font-medium rounded-[var(--arc-radius-button)] text-arc-gold-1 hover:text-arc-gold-2 transition-colors disabled:opacity-40"
                            >
                              {closingKey === key ? 'Closing...' : 'Closeout'}
                            </button>
                          ) : (
                            <span className="text-xs text-arc-text-3">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
