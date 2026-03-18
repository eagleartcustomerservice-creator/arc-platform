# CMS Runtime Contract

Runtime abstraction for deterministic mastering execution.

Reference interface (v1):

```ts
interface CmsPipeline {
  decode(input: { object_key: string; mime: string }): Promise<WorkingImage>;
  colorTransform(img: WorkingImage, policy: ColorPipelineConfig): Promise<WorkingImage>;
  applyOps(img: WorkingImage, graph: EditGraph): Promise<WorkingImage>;
  encodePreview(img: WorkingImage, size: number): AsyncIterable<Uint8Array>;
  encodeMasterTiff16(img: WorkingImage, exportSpec: ExportSpec): AsyncIterable<Uint8Array>;
}
```

v1 starts with TIFF decode/encode support and expands to RAW codecs behind the same interface.
