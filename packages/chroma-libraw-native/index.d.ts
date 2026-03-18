export type LibRawDecodeResult = {
  width: number;
  height: number;
  rgb16: Buffer;
  metadata: {
    make: string;
    model: string;
    iso_speed: number;
    shutter: number;
    aperture: number;
    cam_mul_r: number;
    cam_mul_g: number;
    cam_mul_b: number;
    cam_mul_g2: number;
    pre_mul_r: number;
    pre_mul_g: number;
    pre_mul_b: number;
    pre_mul_g2: number;
  };
};

export function decode(
  buffer: Buffer,
  options?: {
    output_color?: number;
    use_camera_wb?: boolean;
    no_auto_bright?: boolean;
  },
): LibRawDecodeResult;
