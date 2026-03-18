export type CmsRenderJob =
  | { kind: 'preview'; render_id: string; size: 1024 | 2048 }
  | { kind: 'master'; render_id: string; export_spec: unknown }
  | { kind: 'proof'; render_id: string; recipe_id: string };

export interface CmsQueue {
  enqueue(job: CmsRenderJob): Promise<void>;
}
