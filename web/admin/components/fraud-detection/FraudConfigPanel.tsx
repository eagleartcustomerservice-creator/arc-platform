'use client';

import { useEffect, useMemo, useState } from 'react';
import { request } from '../../lib/api-client';

type ConfigType = 'threshold' | 'api_key' | 'model_version' | 'feature_flag';

interface FraudConfigRow {
  config_key: string;
  config_value: string;
  config_type: ConfigType;
  description: string | null;
  updated_at: string;
  updated_by_person_id: string | null;
}

interface FraudConfigPanelProps {
  refreshKey?: number;
  onMutation?: () => void;
}

function sectionTitle(configType: ConfigType): string {
  if (configType === 'threshold') return 'Thresholds';
  if (configType === 'feature_flag') return 'Feature Flags';
  if (configType === 'model_version') return 'Model Versions';
  return 'Secrets';
}

function toOutgoingValue(row: FraudConfigRow, value: string): { value: unknown; error?: string } {
  if (row.config_type === 'threshold') {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return { value, error: 'Threshold must be numeric' };
    }
    return { value: numeric };
  }

  if (row.config_type === 'feature_flag') {
    if (value !== 'true' && value !== 'false') {
      return { value, error: 'Feature flag must be true or false' };
    }
    return { value: value === 'true' };
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { value, error: 'Value cannot be empty' };
  }

  return { value: trimmed };
}

export function FraudConfigPanel({ refreshKey = 0, onMutation }: FraudConfigPanelProps) {
  const [rows, setRows] = useState<FraudConfigRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const groups: Record<ConfigType, FraudConfigRow[]> = {
      threshold: [],
      feature_flag: [],
      model_version: [],
      api_key: [],
    };

    for (const row of rows) {
      groups[row.config_type].push(row);
    }

    return groups;
  }, [rows]);

  async function fetchConfig() {
    setLoading(true);

    try {
      const response = await request<{ ok: boolean; data: { config: FraudConfigRow[] } }>('/ops/fraud-detection/config');
      if (response.ok) {
        const nextRows = response.data.config || [];
        setRows(nextRows);
        setDrafts(
          nextRows.reduce<Record<string, string>>((acc, row) => {
            acc[row.config_key] = row.config_value;
            return acc;
          }, {}),
        );
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load configuration');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchConfig();
  }, [refreshKey]);

  async function saveRow(row: FraudConfigRow) {
    const nextValue = drafts[row.config_key] ?? row.config_value;
    const outgoing = toOutgoingValue(row, nextValue);
    if (outgoing.error) {
      setError(`${row.config_key}: ${outgoing.error}`);
      setMessage(null);
      return;
    }

    setSavingKey(row.config_key);
    setError(null);
    setMessage(null);

    try {
      const response = await request<{ ok: boolean; data: { config_key: string; value: string } }>(
        `/ops/fraud-detection/config/${encodeURIComponent(row.config_key)}`,
        {
          method: 'PUT',
          body: { value: outgoing.value },
        },
      );

      if (response.ok) {
        const persistedValue = response.data.value;

        setRows((current) =>
          current.map((existing) =>
            existing.config_key === row.config_key
              ? {
                  ...existing,
                  config_value: persistedValue,
                  updated_at: new Date().toISOString(),
                }
              : existing,
          ),
        );
        setDrafts((current) => ({ ...current, [row.config_key]: persistedValue }));
        setMessage(`Updated ${row.config_key}`);
        onMutation?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to update ${row.config_key}`);
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Detection Config</h2>
          <p className="text-sm text-arc-text-2 mt-1">Live configuration for thresholds, feature gates, and model metadata.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            void fetchConfig();
          }}
          className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-3 py-2 text-sm font-semibold text-arc-text-1"
        >
          Refresh
        </button>
      </div>

      <div className="p-6 space-y-4">
        {error && (
          <div className="rounded-[var(--arc-radius-button)] border border-arc-danger bg-arc-danger-dim p-3 text-sm text-arc-danger">
            {error}
          </div>
        )}
        {message && (
          <div className="rounded-[var(--arc-radius-button)] border border-arc-success bg-arc-success-dim p-3 text-sm text-arc-success">
            {message}
          </div>
        )}

        {loading ? (
          <div className="text-sm text-arc-text-3">Loading configuration...</div>
        ) : rows.length === 0 ? (
          <div className="text-sm text-arc-text-3">No config rows found.</div>
        ) : (
          <div className="space-y-6">
            {(Object.keys(grouped) as ConfigType[]).map((type) => {
              const sectionRows = grouped[type];
              if (sectionRows.length === 0) return null;

              return (
                <section key={type} className="space-y-3">
                  <h3 className="text-sm font-semibold text-arc-text-1 uppercase tracking-wide">{sectionTitle(type)}</h3>
                  <div className="space-y-3">
                    {sectionRows.map((row) => {
                      const draft = drafts[row.config_key] ?? row.config_value;
                      const changed = draft !== row.config_value;

                      return (
                        <div
                          key={row.config_key}
                          className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-4 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div>
                              <div className="text-sm font-semibold text-arc-text-1 font-mono">{row.config_key}</div>
                              <div className="text-xs text-arc-text-3">{row.description || 'No description'}</div>
                            </div>
                            <div className="text-xs text-arc-text-3 text-right">
                              <div>{new Date(row.updated_at).toLocaleString()}</div>
                              <div>{row.updated_by_person_id || 'system'}</div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2 items-center">
                            {row.config_type === 'feature_flag' ? (
                              <select
                                value={draft}
                                onChange={(event) => {
                                  setDrafts((current) => ({ ...current, [row.config_key]: event.target.value }));
                                }}
                                className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-sm text-arc-text-1"
                              >
                                <option value="true">true</option>
                                <option value="false">false</option>
                              </select>
                            ) : (
                              <input
                                value={draft}
                                onChange={(event) => {
                                  setDrafts((current) => ({ ...current, [row.config_key]: event.target.value }));
                                }}
                                className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-sm text-arc-text-1 font-mono"
                              />
                            )}
                            <button
                              type="button"
                              disabled={!changed || savingKey !== null}
                              onClick={() => {
                                void saveRow(row);
                              }}
                              className="rounded-[var(--arc-radius-button)] bg-arc-info px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
                            >
                              {savingKey === row.config_key ? 'Saving...' : 'Save'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
