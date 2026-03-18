export type ChromaRenderKind = 'preview' | 'proof' | 'master_tiff';
export type ChromaOutputFormat = 'jpeg' | 'tiff';

export type AsShotWbMultipliers = {
  mR: number;
  mG: number;
  mB: number;
};

export type RawDecodeMetadata = {
  as_shot_wb?: AsShotWbMultipliers;
  [key: string]: unknown;
};

export type RawLinear16Image = {
  width: number;
  height: number;
  channels: 3 | 4;
  pixels: Uint16Array;
  metadata?: RawDecodeMetadata;
};

export type Working16Image = {
  width: number;
  height: number;
  channels: 3 | 4;
  pixels: Uint16Array;
};

export type OutputImage = {
  width: number;
  height: number;
  channels: 3 | 4;
  pixels: Uint16Array;
  outputIccProfile?: Buffer;
};
