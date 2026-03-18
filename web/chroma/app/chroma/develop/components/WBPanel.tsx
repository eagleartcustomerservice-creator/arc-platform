'use client';

type AsShotWb = {
  mR: number;
  mG: number;
  mB: number;
};

type WbMode = 'as_shot' | 'temp_tint' | 'multipliers';

type WBPanelProps = {
  rawMetadata: { as_shot_wb?: AsShotWb | null } | null;
  recipe: Record<string, any>;
  onChangeRecipe: (next: Record<string, any>) => void;
};

function cloneRecipe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function ensureWb(recipe: Record<string, any>): Record<string, any> {
  recipe.ops = recipe.ops ?? {};
  recipe.ops.wb = recipe.ops.wb ?? {};
  return recipe.ops.wb;
}

export function WBPanel({ rawMetadata, recipe, onChangeRecipe }: WBPanelProps) {
  const asShot = rawMetadata?.as_shot_wb ?? null;
  const hasAsShot = !!asShot;
  const currentMode = (recipe?.ops?.wb?.mode as WbMode | undefined) ?? (hasAsShot ? 'as_shot' : 'temp_tint');

  function setMode(nextMode: WbMode) {
    const next = cloneRecipe(recipe);
    const wb = ensureWb(next);
    wb.mode = nextMode;

    if (nextMode === 'temp_tint') {
      wb.temp_k = Number.isFinite(wb.temp_k) ? wb.temp_k : 5500;
      wb.tint = Number.isFinite(wb.tint) ? wb.tint : 0;
      wb.multipliers = null;
    } else if (nextMode === 'multipliers') {
      wb.multipliers = Array.isArray(wb.multipliers) ? wb.multipliers : [1.0, 1.0, 1.0];
      wb.temp_k = null;
      wb.tint = null;
    } else {
      wb.temp_k = null;
      wb.tint = null;
      wb.multipliers = null;
    }

    onChangeRecipe(next);
  }

  function setTempK(v: number) {
    const next = cloneRecipe(recipe);
    const wb = ensureWb(next);
    wb.mode = 'temp_tint';
    wb.temp_k = Number.isFinite(v) ? v : 5500;
    wb.multipliers = null;
    onChangeRecipe(next);
  }

  function setTint(v: number) {
    const next = cloneRecipe(recipe);
    const wb = ensureWb(next);
    wb.mode = 'temp_tint';
    wb.tint = Number.isFinite(v) ? v : 0;
    wb.multipliers = null;
    onChangeRecipe(next);
  }

  function setMultiplier(index: number, v: number) {
    const next = cloneRecipe(recipe);
    const wb = ensureWb(next);
    wb.mode = 'multipliers';
    const values = Array.isArray(wb.multipliers) ? [...wb.multipliers] : [1, 1, 1];
    values[index] = Number.isFinite(v) ? v : 1;
    wb.multipliers = values;
    wb.temp_k = null;
    wb.tint = null;
    onChangeRecipe(next);
  }

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-white/10 bg-white/[0.02] p-3">
      <div className="mb-2 text-xs uppercase tracking-[0.14em] text-arc-text-3">WBPanel</div>

      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode('as_shot')}
          disabled={!hasAsShot}
          className={`rounded-md border px-2.5 py-1 text-xs ${
            currentMode === 'as_shot' ? 'border-[#00b4d8] text-[#00b4d8]' : 'border-white/20 text-arc-text-2'
          } ${!hasAsShot ? 'cursor-not-allowed opacity-40' : 'hover:bg-white/10'}`}
        >
          As Shot
        </button>
        <button
          type="button"
          onClick={() => setMode('temp_tint')}
          className={`rounded-md border px-2.5 py-1 text-xs ${
            currentMode === 'temp_tint' ? 'border-[#00b4d8] text-[#00b4d8]' : 'border-white/20 text-arc-text-2'
          } hover:bg-white/10`}
        >
          Temp/Tint
        </button>
        <button
          type="button"
          onClick={() => setMode('multipliers')}
          className={`rounded-md border px-2.5 py-1 text-xs ${
            currentMode === 'multipliers' ? 'border-[#00b4d8] text-[#00b4d8]' : 'border-white/20 text-arc-text-2'
          } hover:bg-white/10`}
        >
          Multipliers
        </button>
      </div>

      {currentMode === 'as_shot' && (
        <p className="text-xs font-mono text-arc-text-2">
          {asShot
            ? `as_shot_wb: R ${asShot.mR.toFixed(3)} / G ${asShot.mG.toFixed(3)} / B ${asShot.mB.toFixed(3)}`
            : 'No as-shot WB metadata available for this RAW.'}
        </p>
      )}

      {currentMode === 'temp_tint' && (
        <div className="space-y-2">
          <label className="text-xs text-arc-text-3">Temp (K)</label>
          <input
            type="number"
            className="w-full rounded-md border border-white/15 bg-black/20 p-2 font-mono text-xs text-arc-text-1"
            value={recipe?.ops?.wb?.temp_k ?? 5500}
            onChange={(e) => setTempK(Number(e.target.value))}
          />
          <label className="text-xs text-arc-text-3">Tint</label>
          <input
            type="number"
            className="w-full rounded-md border border-white/15 bg-black/20 p-2 font-mono text-xs text-arc-text-1"
            value={recipe?.ops?.wb?.tint ?? 0}
            onChange={(e) => setTint(Number(e.target.value))}
          />
        </div>
      )}

      {currentMode === 'multipliers' && (
        <div className="grid grid-cols-3 gap-2">
          {(['R', 'G', 'B'] as const).map((channel, index) => (
            <div key={channel}>
              <label className="text-xs text-arc-text-3">{channel}</label>
              <input
                type="number"
                step="0.001"
                className="w-full rounded-md border border-white/15 bg-black/20 p-2 font-mono text-xs text-arc-text-1"
                value={recipe?.ops?.wb?.multipliers?.[index] ?? 1.0}
                onChange={(e) => setMultiplier(index, Number(e.target.value))}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
