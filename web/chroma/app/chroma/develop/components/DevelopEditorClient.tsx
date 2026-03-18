'use client';

import { useEffect, useMemo, useState } from 'react';
import { WBPanel } from './WBPanel';

type AsShotWb = { mR: number; mG: number; mB: number };

type RawAssetResponse = {
  id: string;
  filename: string;
  metadata?: { as_shot_wb?: AsShotWb | null } | null;
};

type RecipeListItem = {
  id: string;
  status: 'draft' | 'locked' | 'archived';
  recipe_sha256: string;
  recipe?: Record<string, any> | null;
};

const DEFAULT_ACTIONS = ['SaveDraft', 'RenderPreview', 'RenderProof', 'LockRecipe'] as const;

function defaultRecipe(rawAssetId: string): Record<string, any> {
  return {
    recipe_version: 'chroma.edit_recipe.v1',
    raw_asset_id: rawAssetId,
    source_profile: { mode: 'embedded', embedded_profile_sha256: null },
    working_space: 'adobe_rgb_1998',
    ops: {
      wb: { mode: 'as_shot', temp_k: null, tint: null, multipliers: null },
      tone: {
        exposure_ev: 0,
        contrast: 0,
        highlights: 0,
        shadows: 0,
        whites: 0,
        blacks: 0,
        curve: { mode: 'linear', points: null },
      },
      transform: { rotate_deg: 0, flip_x: false, flip_y: false, crop: { mode: 'none', rect_norm: null } },
      detail: { sharpen: { amount: 40, radius: 1.0 }, denoise: { luma: 0, chroma: 0 } },
    },
    output: { render_intent: 'relative_colorimetric', bit_depth: 16, format: 'jpeg_preview', embed_profile: true },
  };
}

function cloneRecipe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Request failed (${res.status}): ${text}`);
  }
  return (await res.json()) as T;
}

type Props = {
  rawAssetId: string;
};

export function DevelopEditorClient({ rawAssetId }: Props) {
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000').replace(/\/+$/, ''),
    [],
  );
  const orgId = useMemo(() => process.env.NEXT_PUBLIC_CHROMA_DEV_ORG_ID || 'org_chroma_test', []);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rawAsset, setRawAsset] = useState<RawAssetResponse | null>(null);
  const [recipeId, setRecipeId] = useState<string | null>(null);
  const [recipeStatus, setRecipeStatus] = useState<'draft' | 'locked' | 'archived'>('draft');
  const [recipeSha, setRecipeSha] = useState<string | null>(null);
  const [recipe, setRecipe] = useState<Record<string, any>>(defaultRecipe(rawAssetId));

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const raw = await fetchJson<RawAssetResponse>(
          `${apiBase}/v1/chroma/raw-assets/${encodeURIComponent(rawAssetId)}?org_id=${encodeURIComponent(orgId)}`,
          { signal: controller.signal, cache: 'no-store' },
        );
        setRawAsset(raw);

        const recipes = await fetchJson<RecipeListItem[]>(
          `${apiBase}/v1/chroma/edit-recipes?org_id=${encodeURIComponent(orgId)}&raw_asset_id=${encodeURIComponent(rawAssetId)}&include_recipe=true`,
          { signal: controller.signal, cache: 'no-store' },
        );

        const selected = recipes.find((r) => r.status === 'draft') ?? recipes[0] ?? null;
        setRecipeId(selected?.id ?? null);
        setRecipeStatus(selected?.status ?? 'draft');
        setRecipeSha(selected?.recipe_sha256 ?? null);

        const baseRecipe = selected?.recipe && typeof selected.recipe === 'object'
          ? cloneRecipe(selected.recipe)
          : defaultRecipe(rawAssetId);

        // Default to as-shot mode only when metadata exists; otherwise temp/tint.
        const hasAsShot = !!raw.metadata?.as_shot_wb;
        const next = cloneRecipe(baseRecipe);
        next.ops = next.ops ?? {};
        next.ops.wb = next.ops.wb ?? {};
        if (!next.ops.wb.mode) {
          next.ops.wb.mode = hasAsShot ? 'as_shot' : 'temp_tint';
        }
        if (!hasAsShot && next.ops.wb.mode === 'as_shot') {
          next.ops.wb.mode = 'temp_tint';
        }

        setRecipe(next);
      } catch (e: unknown) {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [apiBase, orgId, rawAssetId]);

  async function saveDraft() {
    if (recipeStatus !== 'draft' && recipeId) return;

    setSaving(true);
    setSaveError(null);
    try {
      let effectiveRecipeId = recipeId;
      if (!effectiveRecipeId) {
        const created = await fetchJson<{ id: string; status: 'draft'; recipe_sha256: string }>(
          `${apiBase}/v1/chroma/edit-recipes`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ org_id: orgId, raw_asset_id: rawAssetId }),
          },
        );
        effectiveRecipeId = created.id;
        setRecipeId(created.id);
        setRecipeStatus(created.status);
        setRecipeSha(created.recipe_sha256);
      }

      const payloadRecipe = cloneRecipe(recipe);
      payloadRecipe.raw_asset_id = rawAssetId;

      const updated = await fetchJson<{ id: string; status: 'draft'; recipe_sha256: string }>(
        `${apiBase}/v1/chroma/edit-recipes/${encodeURIComponent(effectiveRecipeId)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ org_id: orgId, recipe: payloadRecipe }),
        },
      );
      setRecipeId(updated.id);
      setRecipeStatus(updated.status);
      setRecipeSha(updated.recipe_sha256);
    } catch (e: unknown) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const statusBadgeClass =
    recipeStatus === 'locked'
      ? 'bg-amber-500/15 text-amber-300'
      : recipeStatus === 'archived'
        ? 'bg-rose-500/15 text-rose-300'
        : 'bg-emerald-500/15 text-emerald-300';

  return (
    <section className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-4 rounded-[var(--arc-radius-card)] border border-white/10 bg-white/[0.02] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-arc-text-3">Chroma Develop</p>
            <h1 className="text-xl font-semibold text-arc-text-1">{rawAsset?.filename ?? rawAssetId}</h1>
            <p className="text-xs text-arc-text-3">Recipe hash: {recipeSha ?? 'pending'}</p>
          </div>

          <div className="flex items-center gap-2">
            <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${statusBadgeClass}`}>{recipeStatus}</span>
            <button
              type="button"
              onClick={saveDraft}
              disabled={saving || recipeStatus !== 'draft'}
              className="rounded-md border border-white/20 px-3 py-1.5 text-xs font-medium text-arc-text-1 transition enabled:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'SaveDraft'}
            </button>
            {DEFAULT_ACTIONS.filter((a) => a !== 'SaveDraft').map((action) => (
              <button
                key={action}
                type="button"
                className="rounded-md border border-white/20 px-3 py-1.5 text-xs font-medium text-arc-text-1/70"
                disabled
              >
                {action}
              </button>
            ))}
          </div>
        </div>
      </header>

      {loading ? (
        <div className="rounded-[var(--arc-radius-card)] border border-white/10 bg-white/[0.02] p-4 text-sm text-arc-text-2">
          Loading develop state…
        </div>
      ) : error ? (
        <div className="rounded-[var(--arc-radius-card)] border border-rose-400/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          {error}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)_360px]">
          <aside className="rounded-[var(--arc-radius-card)] border border-white/10 bg-white/[0.02]">
            <div className="border-b border-white/10 px-4 py-3 text-xs uppercase tracking-[0.14em] text-arc-text-3">Asset</div>
            <div className="p-3 text-sm text-arc-text-2">
              <p className="font-medium text-arc-text-1">{rawAsset?.filename ?? rawAssetId}</p>
              <p className="mt-1 font-mono text-xs text-arc-text-3">{rawAssetId}</p>
            </div>
          </aside>

          <main className="rounded-[var(--arc-radius-card)] border border-white/10 bg-gradient-to-b from-white/[0.04] to-black/10 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-arc-text-1">PreviewCanvas</h2>
              <button className="rounded-md border border-white/20 px-3 py-1.5 text-xs text-arc-text-2" disabled>
                BeforeAfterToggle
              </button>
            </div>
            <div className="flex h-[420px] items-center justify-center rounded-md border border-white/10 bg-black/30 text-sm text-arc-text-3">
              Preview render area
            </div>
          </main>

          <aside className="space-y-3">
            <WBPanel rawMetadata={rawAsset?.metadata ?? null} recipe={recipe} onChangeRecipe={setRecipe} />
            <Panel title="TonePanel">Exposure / highlights / shadows controls remain scaffolded in MVP.</Panel>
            <Panel title="CropPanel">Crop + rotate/flip remain scaffolded in MVP.</Panel>
            <Panel title="OutputPanel">Working/output profile controls remain scaffolded in MVP.</Panel>
            {saveError ? <Panel title="SaveError">{saveError}</Panel> : null}
          </aside>
        </div>
      )}
    </section>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[var(--arc-radius-card)] border border-white/10 bg-white/[0.02] p-3">
      <div className="mb-2 text-xs uppercase tracking-[0.14em] text-arc-text-3">{title}</div>
      <div className="text-sm text-arc-text-2">{children}</div>
    </div>
  );
}
