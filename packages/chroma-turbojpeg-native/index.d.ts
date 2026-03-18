export type TurboJpegEncodeArgs = {
  rgb8: Buffer;
  width: number;
  height: number;
  quality?: number;
};

export function encodeRgb8(args: TurboJpegEncodeArgs): Buffer;
