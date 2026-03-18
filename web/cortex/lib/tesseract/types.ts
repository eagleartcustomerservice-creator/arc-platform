export type Vec4 = [number, number, number, number];

export interface RotationAngles {
  xw: number;
  yz: number;
  xz: number;
  yw: number;
}

export interface ProjectedVertex {
  x: number;
  y: number;
  depth: number;
  index: number;
}

export interface SubsystemDef {
  index: number;
  name: string;
  slug: string;
}

export interface PulseCommand {
  fromVertex: number;
  toVertex: number;
  color: [number, number, number];
  speed: number;
}

export interface AmbientParticle {
  edgeIdx: number;
  t: number;
  speed: number;
  opacity: number;
}

export interface BurstParticle {
  path: number[];
  pathIdx: number;
  t: number;
  speed: number;
  color: [number, number, number];
  trail: { x: number; y: number; a: number }[];
}

export interface SubsystemActivity {
  vertexIndex: number;
  intensity: number;
}

export const SUBSYSTEMS: SubsystemDef[] = [
  { index: 0,  name: 'Memory',        slug: 'memory' },
  { index: 1,  name: 'Goals',         slug: 'goals' },
  { index: 2,  name: 'Agents',        slug: 'agents' },
  { index: 3,  name: 'Tasks',         slug: 'tasks' },
  { index: 4,  name: 'Knowledge',     slug: 'knowledge' },
  { index: 5,  name: 'Strategy',      slug: 'strategy' },
  { index: 6,  name: 'Learning',      slug: 'learning' },
  { index: 7,  name: 'Intent',        slug: 'intent' },
  { index: 8,  name: 'Orchestration', slug: 'orchestration' },
  { index: 9,  name: 'World Model',   slug: 'world-model' },
  { index: 10, name: 'Planning',      slug: 'planning' },
  { index: 11, name: 'Governance',    slug: 'governance' },
  { index: 12, name: 'Audit',         slug: 'audit' },
  { index: 13, name: 'Simulation',    slug: 'simulation' },
  { index: 14, name: 'Tools',         slug: 'tools' },
  { index: 15, name: 'Runtime',       slug: 'runtime' },
];

/* ── Breathing ─────────────────────────────────────────── */

export interface BreathingState {
  breathScale: number;
  glowPhase: number;
  colorTemp: number;
}

export interface BreathingHandle {
  tick(dt: number): void;
  state: BreathingState;
}

/* ── Thought Stream ────────────────────────────────────── */

export interface ThoughtFragment {
  id: string;
  text: string;
  type: 'task' | 'goal' | 'agent' | 'entity' | 'event' | 'learning';
  status?: string;
  entityId?: string;
  subsystem?: string;
  timestamp: number;
  priority: number;
}

export interface ThoughtPoolHandle {
  getFragment(): ThoughtFragment | null;
  ratio: number;
  taskCount: number;
  getActiveThoughts(): ThoughtFragment[];
}

export interface StreakChar {
  ch: string;
  y: number;
  age: number;
  isThought: boolean;
}

export interface RainColumn {
  y: number;
  z: number;
  isThought?: boolean;
  fragment?: ThoughtFragment;
  chars?: string[];
  charIndex?: number;
  frozen?: boolean;
  streak: StreakChar[];
  streakLen: number;
}

/* ── Particle Groups ───────────────────────────────────── */

/** Maps each of the 16 subsystem vertex indices to one of 4 groups */
export const SUBSYSTEM_GROUP: number[] = [
  0, // 0  Memory       → Cognitive
  2, // 1  Goals        → Strategic
  1, // 2  Agents       → Execution
  1, // 3  Tasks        → Execution
  0, // 4  Knowledge    → Cognitive
  2, // 5  Strategy     → Strategic
  0, // 6  Learning     → Cognitive
  2, // 7  Intent       → Strategic
  1, // 8  Orchestration→ Execution
  0, // 9  World Model  → Cognitive
  2, // 10 Planning     → Strategic
  3, // 11 Governance   → Governance
  3, // 12 Audit        → Governance
  3, // 13 Simulation   → Governance
  3, // 14 Tools        → Governance
  1, // 15 Runtime      → Execution
];

/** Soft pastel colors per group: Cognitive, Execution, Strategic, Governance */
export const GROUP_COLORS: [number, number, number][] = [
  [147, 197, 253], // Cognitive  — light blue
  [253, 186, 116], // Execution  — peach
  [110, 231, 183], // Strategic  — mint
  [196, 181, 253], // Governance — lavender
];

/* ── Dodecahedron Brain ────────────────────────────────── */

export type Vec3 = [number, number, number];

export interface RotationAngles3D {
  x: number;
  y: number;
  z: number;
}

export interface SubsystemNeuron {
  index: number;
  name: string;
  slug: string;
  angle: number;
  radius: number;
}
