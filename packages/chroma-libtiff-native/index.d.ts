export type LibtiffWriteArgs = {
  rgb16: Buffer;
  width: number;
  height: number;
  iccBytes?: Buffer;
  dpi?: number;
};

export function writeTiff16(args: LibtiffWriteArgs): Buffer;
