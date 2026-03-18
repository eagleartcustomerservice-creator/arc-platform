# Sublimation Fabric Phase 2 — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Populate the Fabric tab with three print modes (Cut Piece, Roll to Roll, AOP) for polyester substrates, including 10 garment templates with XS-3XL size charts, SVG silhouettes, and seamless pattern preview.

**Architecture:** Migration 403 adds garment template table + polyester material seed. Backend route extended with template endpoints. Frontend splits into shared sublimation control components + 3 sub-tab workflow panels. SVG garment silhouettes serve dual purpose as selector icons and AOP pattern overlays.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fastify, SQLite, Vitest

**Spec:** `docs/superpowers/specs/2026-03-14-sublimation-fabric-phase2-design.md`

---

## Chunk 1: Backend — Migration, Seeds, API

### Task 1: Migration 403 — garment templates table + polyester material

**Files:**
- Create: `db/migrations/403_efos_fabric_templates.sql`

- [ ] **Step 1: Create the migration**

Create `db/migrations/403_efos_fabric_templates.sql`:

```sql
-- ── Garment template table ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_garment_templates (
  template_id TEXT PRIMARY KEY,
  garment_type TEXT NOT NULL,
  garment_label TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('tops', 'bottoms', 'activewear', 'accessories')),
  panels_json TEXT NOT NULL,
  size_chart_json TEXT NOT NULL,
  material_id TEXT REFERENCES efos_sublimation_materials(material_id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deprecated')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_garment_templates_category ON efos_garment_templates(category);
CREATE INDEX idx_garment_templates_status ON efos_garment_templates(status);

-- ── Polyester fabric material ──────────────────────────────────────
INSERT OR IGNORE INTO efos_sublimation_materials (
  material_id, material_name, material_mode, transfer_paper, final_substrate,
  substrate_surface, dot_gain_factor, thermal_absorption, release_rate, status,
  created_at, updated_at
) VALUES (
  'mat-polyester-001', 'Polyester Fabric', 'transfer_print', 'TexPrintXP',
  '100% Polyester', 'fabric_polyester', 1.08, 'medium', 0.92, 'active',
  datetime('now'), datetime('now')
);

-- Polyester press profile
INSERT OR IGNORE INTO efos_sublimation_press_profiles (
  press_profile_id, material_id, press_temp_f, press_time_seconds, press_pressure,
  cooling_time_seconds, thermal_shift_r, thermal_shift_g, thermal_shift_b,
  gamma_correction, saturation_boost, thermal_profile_version, status,
  created_at, updated_at
) VALUES (
  'pp-polyester-001', 'mat-polyester-001', 400, 60, 'medium',
  90, 0.2, -0.05, 0.15,
  1.0, 0.0, 1, 'active',
  datetime('now'), datetime('now')
);

-- Polyester 6-channel ink density profile
INSERT OR IGNORE INTO efos_ink_density_profiles (
  ink_profile_id, material_id, cyan_limit, magenta_limit, yellow_limit, black_limit,
  light_cyan_limit, light_magenta_limit,
  total_ink_limit, shadow_threshold, shadow_compression,
  created_at, updated_at
) VALUES (
  'ink-polyester-001', 'mat-polyester-001', 0.90, 0.92, 0.88, 0.85,
  0.82, 0.84,
  3.10, 0.65, 0.80,
  datetime('now'), datetime('now')
);

-- ── 10 Garment template seeds ──────────────────────────────────────

-- T-Shirt
INSERT INTO efos_garment_templates (template_id, garment_type, garment_label, category, material_id, panels_json, size_chart_json) VALUES (
  'tmpl-tshirt', 't_shirt', 'T-Shirt', 'tops', 'mat-polyester-001',
  '[{"panel_id":"front","label":"Front Panel"},{"panel_id":"back","label":"Back Panel"},{"panel_id":"left_sleeve","label":"Left Sleeve"},{"panel_id":"right_sleeve","label":"Right Sleeve"}]',
  '{"XS":{"front":{"w":16,"h":25},"back":{"w":16,"h":25},"left_sleeve":{"w":7,"h":16},"right_sleeve":{"w":7,"h":16}},"S":{"front":{"w":17,"h":26},"back":{"w":17,"h":26},"left_sleeve":{"w":7.5,"h":17},"right_sleeve":{"w":7.5,"h":17}},"M":{"front":{"w":18,"h":28},"back":{"w":18,"h":28},"left_sleeve":{"w":8,"h":18},"right_sleeve":{"w":8,"h":18}},"L":{"front":{"w":20,"h":29},"back":{"w":20,"h":29},"left_sleeve":{"w":8.5,"h":19},"right_sleeve":{"w":8.5,"h":19}},"XL":{"front":{"w":22,"h":30},"back":{"w":22,"h":30},"left_sleeve":{"w":9,"h":20},"right_sleeve":{"w":9,"h":20}},"2XL":{"front":{"w":24,"h":31},"back":{"w":24,"h":31},"left_sleeve":{"w":9.5,"h":21},"right_sleeve":{"w":9.5,"h":21}},"3XL":{"front":{"w":26,"h":32},"back":{"w":26,"h":32},"left_sleeve":{"w":10,"h":22},"right_sleeve":{"w":10,"h":22}}}'
);

-- Long Sleeve Tee
INSERT INTO efos_garment_templates (template_id, garment_type, garment_label, category, material_id, panels_json, size_chart_json) VALUES (
  'tmpl-longsleeve', 'long_sleeve', 'Long Sleeve Tee', 'tops', 'mat-polyester-001',
  '[{"panel_id":"front","label":"Front Panel"},{"panel_id":"back","label":"Back Panel"},{"panel_id":"left_sleeve","label":"Left Sleeve"},{"panel_id":"right_sleeve","label":"Right Sleeve"}]',
  '{"XS":{"front":{"w":16,"h":25},"back":{"w":16,"h":25},"left_sleeve":{"w":7,"h":22},"right_sleeve":{"w":7,"h":22}},"S":{"front":{"w":17,"h":26},"back":{"w":17,"h":26},"left_sleeve":{"w":7.5,"h":23},"right_sleeve":{"w":7.5,"h":23}},"M":{"front":{"w":18,"h":28},"back":{"w":18,"h":28},"left_sleeve":{"w":8,"h":24},"right_sleeve":{"w":8,"h":24}},"L":{"front":{"w":20,"h":29},"back":{"w":20,"h":29},"left_sleeve":{"w":8.5,"h":25},"right_sleeve":{"w":8.5,"h":25}},"XL":{"front":{"w":22,"h":30},"back":{"w":22,"h":30},"left_sleeve":{"w":9,"h":26},"right_sleeve":{"w":9,"h":26}},"2XL":{"front":{"w":24,"h":31},"back":{"w":24,"h":31},"left_sleeve":{"w":9.5,"h":27},"right_sleeve":{"w":9.5,"h":27}},"3XL":{"front":{"w":26,"h":32},"back":{"w":26,"h":32},"left_sleeve":{"w":10,"h":28},"right_sleeve":{"w":10,"h":28}}}'
);

-- Hoodie
INSERT INTO efos_garment_templates (template_id, garment_type, garment_label, category, material_id, panels_json, size_chart_json) VALUES (
  'tmpl-hoodie', 'hoodie', 'Hoodie', 'tops', 'mat-polyester-001',
  '[{"panel_id":"front","label":"Front Panel"},{"panel_id":"back","label":"Back Panel"},{"panel_id":"hood","label":"Hood"},{"panel_id":"left_sleeve","label":"Left Sleeve"},{"panel_id":"right_sleeve","label":"Right Sleeve"},{"panel_id":"kangaroo_pocket","label":"Kangaroo Pocket"}]',
  '{"XS":{"front":{"w":17,"h":26},"back":{"w":17,"h":26},"hood":{"w":14,"h":14},"left_sleeve":{"w":8,"h":23},"right_sleeve":{"w":8,"h":23},"kangaroo_pocket":{"w":14,"h":8}},"S":{"front":{"w":18,"h":27},"back":{"w":18,"h":27},"hood":{"w":15,"h":15},"left_sleeve":{"w":8.5,"h":24},"right_sleeve":{"w":8.5,"h":24},"kangaroo_pocket":{"w":15,"h":8.5}},"M":{"front":{"w":20,"h":29},"back":{"w":20,"h":29},"hood":{"w":16,"h":16},"left_sleeve":{"w":9,"h":25},"right_sleeve":{"w":9,"h":25},"kangaroo_pocket":{"w":16,"h":9}},"L":{"front":{"w":22,"h":30},"back":{"w":22,"h":30},"hood":{"w":17,"h":17},"left_sleeve":{"w":9.5,"h":26},"right_sleeve":{"w":9.5,"h":26},"kangaroo_pocket":{"w":17,"h":9.5}},"XL":{"front":{"w":24,"h":31},"back":{"w":24,"h":31},"hood":{"w":18,"h":18},"left_sleeve":{"w":10,"h":27},"right_sleeve":{"w":10,"h":27},"kangaroo_pocket":{"w":18,"h":10}},"2XL":{"front":{"w":26,"h":32},"back":{"w":26,"h":32},"hood":{"w":19,"h":19},"left_sleeve":{"w":10.5,"h":28},"right_sleeve":{"w":10.5,"h":28},"kangaroo_pocket":{"w":19,"h":10.5}},"3XL":{"front":{"w":28,"h":33},"back":{"w":28,"h":33},"hood":{"w":20,"h":20},"left_sleeve":{"w":11,"h":29},"right_sleeve":{"w":11,"h":29},"kangaroo_pocket":{"w":20,"h":11}}}'
);

-- Tank Top
INSERT INTO efos_garment_templates (template_id, garment_type, garment_label, category, material_id, panels_json, size_chart_json) VALUES (
  'tmpl-tanktop', 'tank_top', 'Tank Top', 'tops', 'mat-polyester-001',
  '[{"panel_id":"front","label":"Front Panel"},{"panel_id":"back","label":"Back Panel"}]',
  '{"XS":{"front":{"w":15,"h":23},"back":{"w":15,"h":23}},"S":{"front":{"w":16,"h":24},"back":{"w":16,"h":24}},"M":{"front":{"w":17,"h":26},"back":{"w":17,"h":26}},"L":{"front":{"w":19,"h":27},"back":{"w":19,"h":27}},"XL":{"front":{"w":21,"h":28},"back":{"w":21,"h":28}},"2XL":{"front":{"w":23,"h":29},"back":{"w":23,"h":29}},"3XL":{"front":{"w":25,"h":30},"back":{"w":25,"h":30}}}'
);

-- Leggings
INSERT INTO efos_garment_templates (template_id, garment_type, garment_label, category, material_id, panels_json, size_chart_json) VALUES (
  'tmpl-leggings', 'leggings', 'Leggings', 'bottoms', 'mat-polyester-001',
  '[{"panel_id":"left_leg","label":"Left Leg"},{"panel_id":"right_leg","label":"Right Leg"},{"panel_id":"waistband","label":"Waistband"}]',
  '{"XS":{"left_leg":{"w":12,"h":36},"right_leg":{"w":12,"h":36},"waistband":{"w":24,"h":3}},"S":{"left_leg":{"w":13,"h":37},"right_leg":{"w":13,"h":37},"waistband":{"w":26,"h":3}},"M":{"left_leg":{"w":14,"h":38},"right_leg":{"w":14,"h":38},"waistband":{"w":28,"h":3.5}},"L":{"left_leg":{"w":15,"h":39},"right_leg":{"w":15,"h":39},"waistband":{"w":30,"h":3.5}},"XL":{"left_leg":{"w":16,"h":40},"right_leg":{"w":16,"h":40},"waistband":{"w":32,"h":4}},"2XL":{"left_leg":{"w":17,"h":41},"right_leg":{"w":17,"h":41},"waistband":{"w":34,"h":4}},"3XL":{"left_leg":{"w":18,"h":42},"right_leg":{"w":18,"h":42},"waistband":{"w":36,"h":4}}}'
);

-- Shorts
INSERT INTO efos_garment_templates (template_id, garment_type, garment_label, category, material_id, panels_json, size_chart_json) VALUES (
  'tmpl-shorts', 'shorts', 'Shorts', 'bottoms', 'mat-polyester-001',
  '[{"panel_id":"front_left","label":"Front Left"},{"panel_id":"front_right","label":"Front Right"},{"panel_id":"back_left","label":"Back Left"},{"panel_id":"back_right","label":"Back Right"}]',
  '{"XS":{"front_left":{"w":10,"h":16},"front_right":{"w":10,"h":16},"back_left":{"w":10,"h":17},"back_right":{"w":10,"h":17}},"S":{"front_left":{"w":11,"h":17},"front_right":{"w":11,"h":17},"back_left":{"w":11,"h":18},"back_right":{"w":11,"h":18}},"M":{"front_left":{"w":12,"h":18},"front_right":{"w":12,"h":18},"back_left":{"w":12,"h":19},"back_right":{"w":12,"h":19}},"L":{"front_left":{"w":13,"h":19},"front_right":{"w":13,"h":19},"back_left":{"w":13,"h":20},"back_right":{"w":13,"h":20}},"XL":{"front_left":{"w":14,"h":20},"front_right":{"w":14,"h":20},"back_left":{"w":14,"h":21},"back_right":{"w":14,"h":21}},"2XL":{"front_left":{"w":15,"h":21},"front_right":{"w":15,"h":21},"back_left":{"w":15,"h":22},"back_right":{"w":15,"h":22}},"3XL":{"front_left":{"w":16,"h":22},"front_right":{"w":16,"h":22},"back_left":{"w":16,"h":23},"back_right":{"w":16,"h":23}}}'
);

-- Joggers
INSERT INTO efos_garment_templates (template_id, garment_type, garment_label, category, material_id, panels_json, size_chart_json) VALUES (
  'tmpl-joggers', 'joggers', 'Joggers', 'bottoms', 'mat-polyester-001',
  '[{"panel_id":"left_leg","label":"Left Leg"},{"panel_id":"right_leg","label":"Right Leg"},{"panel_id":"waistband","label":"Waistband"},{"panel_id":"left_cuff","label":"Left Cuff"},{"panel_id":"right_cuff","label":"Right Cuff"}]',
  '{"XS":{"left_leg":{"w":13,"h":34},"right_leg":{"w":13,"h":34},"waistband":{"w":26,"h":3},"left_cuff":{"w":8,"h":3},"right_cuff":{"w":8,"h":3}},"S":{"left_leg":{"w":14,"h":35},"right_leg":{"w":14,"h":35},"waistband":{"w":28,"h":3},"left_cuff":{"w":8.5,"h":3},"right_cuff":{"w":8.5,"h":3}},"M":{"left_leg":{"w":15,"h":36},"right_leg":{"w":15,"h":36},"waistband":{"w":30,"h":3.5},"left_cuff":{"w":9,"h":3.5},"right_cuff":{"w":9,"h":3.5}},"L":{"left_leg":{"w":16,"h":37},"right_leg":{"w":16,"h":37},"waistband":{"w":32,"h":3.5},"left_cuff":{"w":9.5,"h":3.5},"right_cuff":{"w":9.5,"h":3.5}},"XL":{"left_leg":{"w":17,"h":38},"right_leg":{"w":17,"h":38},"waistband":{"w":34,"h":4},"left_cuff":{"w":10,"h":4},"right_cuff":{"w":10,"h":4}},"2XL":{"left_leg":{"w":18,"h":39},"right_leg":{"w":18,"h":39},"waistband":{"w":36,"h":4},"left_cuff":{"w":10.5,"h":4},"right_cuff":{"w":10.5,"h":4}},"3XL":{"left_leg":{"w":19,"h":40},"right_leg":{"w":19,"h":40},"waistband":{"w":38,"h":4},"left_cuff":{"w":11,"h":4},"right_cuff":{"w":11,"h":4}}}'
);

-- Sports Bra
INSERT INTO efos_garment_templates (template_id, garment_type, garment_label, category, material_id, panels_json, size_chart_json) VALUES (
  'tmpl-sportsbra', 'sports_bra', 'Sports Bra', 'activewear', 'mat-polyester-001',
  '[{"panel_id":"front","label":"Front Panel"},{"panel_id":"back","label":"Back Panel"},{"panel_id":"left_strap","label":"Left Strap"},{"panel_id":"right_strap","label":"Right Strap"}]',
  '{"XS":{"front":{"w":12,"h":10},"back":{"w":12,"h":10},"left_strap":{"w":2,"h":12},"right_strap":{"w":2,"h":12}},"S":{"front":{"w":13,"h":11},"back":{"w":13,"h":11},"left_strap":{"w":2.5,"h":13},"right_strap":{"w":2.5,"h":13}},"M":{"front":{"w":14,"h":12},"back":{"w":14,"h":12},"left_strap":{"w":2.5,"h":14},"right_strap":{"w":2.5,"h":14}},"L":{"front":{"w":15,"h":13},"back":{"w":15,"h":13},"left_strap":{"w":3,"h":15},"right_strap":{"w":3,"h":15}},"XL":{"front":{"w":16,"h":14},"back":{"w":16,"h":14},"left_strap":{"w":3,"h":16},"right_strap":{"w":3,"h":16}},"2XL":{"front":{"w":17,"h":15},"back":{"w":17,"h":15},"left_strap":{"w":3.5,"h":17},"right_strap":{"w":3.5,"h":17}},"3XL":{"front":{"w":18,"h":16},"back":{"w":18,"h":16},"left_strap":{"w":3.5,"h":18},"right_strap":{"w":3.5,"h":18}}}'
);

-- Socks
INSERT INTO efos_garment_templates (template_id, garment_type, garment_label, category, material_id, panels_json, size_chart_json) VALUES (
  'tmpl-socks', 'socks', 'Socks', 'accessories', 'mat-polyester-001',
  '[{"panel_id":"left_sock","label":"Left Sock"},{"panel_id":"right_sock","label":"Right Sock"}]',
  '{"XS":{"left_sock":{"w":4,"h":14},"right_sock":{"w":4,"h":14}},"S":{"left_sock":{"w":4.5,"h":15},"right_sock":{"w":4.5,"h":15}},"M":{"left_sock":{"w":5,"h":16},"right_sock":{"w":5,"h":16}},"L":{"left_sock":{"w":5.5,"h":17},"right_sock":{"w":5.5,"h":17}},"XL":{"left_sock":{"w":6,"h":18},"right_sock":{"w":6,"h":18}},"2XL":{"left_sock":{"w":6,"h":19},"right_sock":{"w":6,"h":19}},"3XL":{"left_sock":{"w":6.5,"h":20},"right_sock":{"w":6.5,"h":20}}}'
);

-- Tote Bag
INSERT INTO efos_garment_templates (template_id, garment_type, garment_label, category, material_id, panels_json, size_chart_json) VALUES (
  'tmpl-totebag', 'tote_bag', 'Tote Bag', 'accessories', 'mat-polyester-001',
  '[{"panel_id":"front","label":"Front Panel"},{"panel_id":"back","label":"Back Panel"},{"panel_id":"gusset","label":"Gusset"}]',
  '{"XS":{"front":{"w":12,"h":14},"back":{"w":12,"h":14},"gusset":{"w":4,"h":14}},"S":{"front":{"w":13,"h":15},"back":{"w":13,"h":15},"gusset":{"w":4,"h":15}},"M":{"front":{"w":14,"h":16},"back":{"w":14,"h":16},"gusset":{"w":5,"h":16}},"L":{"front":{"w":15,"h":17},"back":{"w":15,"h":17},"gusset":{"w":5,"h":17}},"XL":{"front":{"w":16,"h":18},"back":{"w":16,"h":18},"gusset":{"w":6,"h":18}},"2XL":{"front":{"w":17,"h":19},"back":{"w":17,"h":19},"gusset":{"w":6,"h":19}},"3XL":{"front":{"w":18,"h":20},"back":{"w":18,"h":20},"gusset":{"w":7,"h":20}}}'
);
```

- [ ] **Step 2: Commit**

```bash
git add db/migrations/403_efos_fabric_templates.sql
git commit -m "feat(efos): migration 403 — garment templates table + polyester material + 10 template seeds"
```

---

### Task 2: Add template API endpoints

**Files:**
- Modify: `src/routes/eagleSublimation.ts`
- Modify: `web/shared/lib/api-client.ts`

- [ ] **Step 1: Add template routes**

In `src/routes/eagleSublimation.ts`, add two new endpoints:

```typescript
  // GET /eagle/sublimation/templates
  fastify.get('/eagle/sublimation/templates', async (_request, reply) => {
    const rows = db.prepare(`
      SELECT template_id, garment_type, garment_label, category, panels_json, material_id, status
      FROM efos_garment_templates
      WHERE status = 'active'
      ORDER BY category, garment_label
    `).all();

    const templates = rows.map((r: any) => ({
      ...r,
      panels: JSON.parse(r.panels_json),
    }));

    return reply.send({ ok: true, templates });
  });

  // GET /eagle/sublimation/templates/:id
  fastify.get('/eagle/sublimation/templates/:id', async (request, reply) => {
    const { id } = request.params as any;
    const row: any = db.prepare(`
      SELECT * FROM efos_garment_templates WHERE template_id = ?
    `).get(id);

    if (!row) return reply.code(404).send({ ok: false, error: 'Template not found' });

    return reply.send({
      ok: true,
      template: {
        ...row,
        panels: JSON.parse(row.panels_json),
        size_chart: JSON.parse(row.size_chart_json),
      },
    });
  });
```

Also extend the `POST /eagle/sublimation/jobs` handler to accept fabric-specific fields. Add these columns to the INSERT if present in `body`:
- `print_mode` (cut_piece / roll_to_roll / aop)
- Store `garment_type`, `garment_size`, `repeat_type`, `tile_scale`, `total_length_yards` as JSON in a `fabric_config_json` column on `efos_sublimation_jobs`.

**Note:** If `efos_sublimation_jobs` doesn't have a `fabric_config_json` column, add it in the migration:
```sql
ALTER TABLE efos_sublimation_jobs ADD COLUMN fabric_config_json TEXT;
```
Add this line to the migration file (Task 1).

- [ ] **Step 2: Add to API client**

In `web/shared/lib/api-client.ts`, add to the `eagleSublimation` namespace:

```typescript
    listTemplates: async (): Promise<any> => {
      return request('/eagle/sublimation/templates', { unwrapData: false });
    },
    getTemplate: async (templateId: string): Promise<any> => {
      return request(`/eagle/sublimation/templates/${encodeURIComponent(templateId)}`, { unwrapData: false });
    },
```

- [ ] **Step 3: Commit**

```bash
git add src/routes/eagleSublimation.ts web/shared/lib/api-client.ts
git commit -m "feat(efos): template API endpoints + API client methods"
```

---

## Chunk 2: Shared Components

### Task 3: Extract InkDensityBars component

**Files:**
- Create: `web/eagle-portal/components/sublimation/InkDensityBars.tsx`

- [ ] **Step 1: Create the component**

Extract the ink density bar rendering from the sublimation submit page into a reusable component:

```typescript
'use client';

interface InkDensityBarsProps {
  inkDensity: {
    cyan_limit: number;
    magenta_limit: number;
    yellow_limit: number;
    black_limit: number;
    light_cyan_limit: number;
    light_magenta_limit: number;
    total_ink_limit: number;
    shadow_threshold: number;
    shadow_compression: number;
  } | null;
}

const CHANNELS = [
  { key: 'cyan_limit', label: 'C', color: '#06b6d4' },
  { key: 'magenta_limit', label: 'M', color: '#ec4899' },
  { key: 'yellow_limit', label: 'Y', color: '#eab308' },
  { key: 'black_limit', label: 'K', color: '#888888' },
  { key: 'light_cyan_limit', label: 'Lc', color: '#67e8f9' },
  { key: 'light_magenta_limit', label: 'Lm', color: '#f9a8d4' },
];

export function InkDensityBars({ inkDensity }: InkDensityBarsProps) {
  if (!inkDensity) return <div className="text-xs text-arc-text-3">No ink density profile</div>;

  return (
    <div>
      <div className="text-[10px] text-arc-text-3 mb-2">Ink Density Limits</div>
      <div className="space-y-1.5">
        {CHANNELS.map(({ key, label, color }) => {
          const value = (inkDensity as any)[key] ?? 0;
          const pct = Math.round(value * 100);
          return (
            <div key={key} className="flex items-center gap-2 text-[10px]">
              <span style={{ color }} className="w-5 font-mono font-semibold">{label}</span>
              <div className="flex-1 h-1.5 bg-arc-bg-3 rounded-full overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
              </div>
              <span className="text-arc-text-3 w-8 text-right font-mono">{pct}%</span>
            </div>
          );
        })}
      </div>
      <div className="text-[9px] text-arc-text-3 mt-2">
        Total ink: {Math.round(inkDensity.total_ink_limit * 100)}% · Shadow compression: {Math.round(inkDensity.shadow_compression * 100)}%
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/sublimation/InkDensityBars.tsx
git commit -m "feat(eagle): extract InkDensityBars shared component"
```

---

### Task 4: Extract PressProfileCard and SublimationControls

**Files:**
- Create: `web/eagle-portal/components/sublimation/PressProfileCard.tsx`
- Create: `web/eagle-portal/components/sublimation/SublimationControls.tsx`

- [ ] **Step 1: Create PressProfileCard**

```typescript
'use client';

interface PressProfileCardProps {
  pressProfile: {
    press_temp_f: number;
    press_time_seconds: number;
    press_pressure: string;
    cooling_time_seconds: number;
  } | null;
}

export function PressProfileCard({ pressProfile }: PressProfileCardProps) {
  if (!pressProfile) return <div className="text-xs text-arc-text-3">No press profile</div>;
  return (
    <div className="grid grid-cols-4 gap-2 text-center">
      <div>
        <div className="text-sm font-mono font-semibold text-arc-text-1">{pressProfile.press_temp_f}°F</div>
        <div className="text-[9px] text-arc-text-3">Temp</div>
      </div>
      <div>
        <div className="text-sm font-mono font-semibold text-arc-text-1">{pressProfile.press_time_seconds}s</div>
        <div className="text-[9px] text-arc-text-3">Dwell</div>
      </div>
      <div>
        <div className="text-sm font-mono font-semibold text-arc-text-1 capitalize">{pressProfile.press_pressure}</div>
        <div className="text-[9px] text-arc-text-3">Pressure</div>
      </div>
      <div>
        <div className="text-sm font-mono font-semibold text-arc-text-1">{pressProfile.cooling_time_seconds}s</div>
        <div className="text-[9px] text-arc-text-3">Cooling</div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create SublimationControls**

```typescript
'use client';

import { InkDensityBars } from './InkDensityBars';
import { PressProfileCard } from './PressProfileCard';

interface SublimationControlsProps {
  mirrorEnabled: boolean;
  onMirrorChange: (v: boolean) => void;
  pressProfile: any | null;
  inkDensity: any | null;
}

export function SublimationControls({ mirrorEnabled, onMirrorChange, pressProfile, inkDensity }: SublimationControlsProps) {
  return (
    <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5 space-y-4">
      <h3 className="text-sm font-semibold text-arc-text-1">Sublimation Controls</h3>

      {/* Mirror + STCC */}
      <div className="flex items-center gap-4 text-xs">
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={mirrorEnabled} onChange={(e) => onMirrorChange(e.target.checked)} className="accent-[#f77f00]" />
          <span className="text-arc-text-2">Mirror</span>
        </label>
        {pressProfile && (
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="text-emerald-400">STCC Active</span>
            <span className="text-arc-text-3 ml-1">
              ΔR{pressProfile.thermal_shift_r >= 0 ? '+' : ''}{pressProfile.thermal_shift_r}
              {' '}ΔG{pressProfile.thermal_shift_g >= 0 ? '+' : ''}{pressProfile.thermal_shift_g}
              {' '}ΔB{pressProfile.thermal_shift_b >= 0 ? '+' : ''}{pressProfile.thermal_shift_b}
            </span>
          </div>
        )}
      </div>

      {/* Ink density */}
      <InkDensityBars inkDensity={inkDensity} />

      {/* Press profile */}
      <div>
        <div className="text-[10px] text-arc-text-3 mb-2">Press Profile</div>
        <PressProfileCard pressProfile={pressProfile} />
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add web/eagle-portal/components/sublimation/PressProfileCard.tsx web/eagle-portal/components/sublimation/SublimationControls.tsx
git commit -m "feat(eagle): extract PressProfileCard and SublimationControls shared components"
```

---

### Task 5: Create GarmentSilhouettes SVGs

**Files:**
- Create: `web/eagle-portal/components/sublimation/GarmentSilhouettes.tsx`

- [ ] **Step 1: Create 10 SVG garment silhouettes**

Each is a simple wireframe outline — thin stroke, no fill, `currentColor` stroke for theme compatibility. Each component accepts `className` and `style` props for sizing.

The implementer should create clean, proportional SVG outlines for: T-Shirt, Long Sleeve Tee, Hoodie, Tank Top, Leggings, Shorts, Joggers, Sports Bra, Socks, Tote Bag.

Export a lookup function:
```typescript
export function getGarmentSilhouette(garmentType: string): React.FC<{ className?: string; style?: React.CSSProperties }> | null
```

And a constant:
```typescript
export const GARMENT_ICONS: Record<string, React.FC<{ className?: string; style?: React.CSSProperties }>>
```

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/sublimation/GarmentSilhouettes.tsx
git commit -m "feat(eagle): 10 SVG garment silhouettes for cut-piece and AOP"
```

---

## Chunk 3: Three Sub-Tab Workflow Panels

### Task 6: Create CutPiecePanel component

**Files:**
- Create: `web/eagle-portal/components/sublimation/CutPiecePanel.tsx`

- [ ] **Step 1: Create the component**

Props:
```typescript
interface CutPiecePanelProps {
  templates: any[];
  imageUrl: string | null;
  onConfigChange: (config: {
    garmentType: string;
    garmentSize: string;
    panels: Array<{ panelId: string; widthIn: number; heightIn: number }>;
    registrationMarks: boolean;
  }) => void;
}
```

The component renders:
1. Garment selector — cards grouped by category with SVG icons from `GarmentSilhouettes`
2. Size selector dropdown (XS-3XL + Custom)
3. Panel list showing each panel with dimensions (auto-populated from size chart)
4. Custom mode: editable width/height inputs per panel
5. Registration marks checkbox (default on)
6. Preview of the primary panel (front) with the uploaded image fitted

Fetch template detail via `api.eagleSublimation.getTemplate(templateId)` when a garment is selected to get the full size chart.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/sublimation/CutPiecePanel.tsx
git commit -m "feat(eagle): CutPiecePanel — garment selector, size chart, panel dimensions"
```

---

### Task 7: Create RollToRollPanel component

**Files:**
- Create: `web/eagle-portal/components/sublimation/RollToRollPanel.tsx`

- [ ] **Step 1: Create the component**

Props:
```typescript
interface RollToRollPanelProps {
  imageUrl: string | null;
  imageW: number;
  imageH: number;
  dpi: number;
  onConfigChange: (config: {
    tileWidthIn: number;
    tileHeightIn: number;
    repeatType: 'straight' | 'half_drop' | 'brick';
    totalLengthYards: number;
  }) => void;
}
```

The component renders:
1. Tile width/height inputs (default from image dimensions at selected DPI)
2. Repeat type radio buttons (Straight / Half-Drop / Brick) with small visual icons showing the pattern
3. Total length in yards input (decimal, 1-100)
4. 3×3 tile preview grid showing how the image repeats in the selected pattern:
   - Straight: all tiles aligned
   - Half-drop: each column offset 50% vertically
   - Brick: each row offset 50% horizontally
   - Uses CSS `background-image` with `background-repeat` and `background-position` for the tiling effect

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/sublimation/RollToRollPanel.tsx
git commit -m "feat(eagle): RollToRollPanel — repeat types, tile preview, yardage control"
```

---

### Task 8: Create AopPanel component

**Files:**
- Create: `web/eagle-portal/components/sublimation/AopPanel.tsx`

- [ ] **Step 1: Create the component**

Props:
```typescript
interface AopPanelProps {
  templates: any[];
  imageUrl: string | null;
  onConfigChange: (config: {
    repeatType: 'straight' | 'half_drop' | 'brick';
    tileScale: number;
    garmentType: string;
    garmentSize: string;
    panels: Array<{ panelId: string; widthIn: number; heightIn: number }>;
  }) => void;
}
```

The component renders:
1. Repeat type selector (same as roll-to-roll)
2. Garment selector (same cards as cut-piece, reuse from templates)
3. Size selector (XS-3XL + Custom)
4. Tile scale slider (0.5x to 3x, default 1x, step 0.1) — controls `background-size`
5. Garment overlay preview: SVG silhouette from `GarmentSilhouettes` used as a clip-path or mask, filled with the tiled pattern via CSS:
   ```css
   background-image: url(imageUrl);
   background-repeat: repeat;
   background-size: calc(tileScale * tileWidth);
   ```
   For half-drop/brick, use `background-position` offsets on alternating pseudo-elements.

The preview is the key feature — operator sees their seamless tile filling the garment shape.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/sublimation/AopPanel.tsx
git commit -m "feat(eagle): AopPanel — seamless tile on garment silhouette overlay"
```

---

### Task 9: Integrate Fabric tab into sublimation page

**Files:**
- Modify: `web/eagle-portal/app/sublimation/submit/page.tsx`

- [ ] **Step 1: Replace "Coming soon" Fabric tab with 3 sub-tabs**

Read the current sublimation submit page. Find the Fabric tab content (currently a "Coming soon" placeholder). Replace it with:

1. Import all new components: `CutPiecePanel`, `RollToRollPanel`, `AopPanel`, `SublimationControls`
2. Add state for fabric sub-tab: `const [fabricMode, setFabricMode] = useState<'cut_piece' | 'roll_to_roll' | 'aop'>('cut_piece');`
3. Add state for templates: fetch on mount via `api.eagleSublimation.listTemplates()`
4. Add state for fabric config (garment type, size, panels, repeat type, etc.)
5. Render three sub-tab buttons within the Fabric tab content
6. Render the active sub-tab panel
7. When fabric substrate is selected, use the polyester material's press profile + ink density (same as ChromaLux materials)
8. Update the submit handler to include fabric-specific payload fields

Also refactor: replace inline ink density bars and press profile rendering in the ChromaLux section with the new shared components (`SublimationControls`).

- [ ] **Step 2: Verify build**

```bash
cd web/eagle-portal && npx next build 2>&1 | tail -10
```

- [ ] **Step 3: Commit**

```bash
git add web/eagle-portal/app/sublimation/submit/page.tsx
git commit -m "feat(eagle): integrate Fabric tab with Cut Piece, Roll to Roll, and AOP sub-tabs"
```

---

### Task 10: Final verification

- [ ] **Step 1: Visual smoke test**

Open Eagle portal → Sublimation:
1. ChromaLux tab still works as before
2. Click Fabric tab — verify 3 sub-tabs appear (Cut Piece / Roll to Roll / AOP)
3. Cut Piece: select T-Shirt → verify 4 panels shown → select size M → verify dimensions auto-populate → try Custom
4. Roll to Roll: verify tile preview with straight/half-drop/brick repeat types → set yardage
5. AOP: select garment → verify pattern fills silhouette → adjust tile scale slider
6. Verify sublimation controls (mirror, STCC, ink density, press profile) update for polyester material
7. Submit a fabric job — verify success
