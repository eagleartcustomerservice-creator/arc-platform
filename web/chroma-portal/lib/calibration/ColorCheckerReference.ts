/** X-Rite ColorChecker Classic 24-patch reference Lab D50 values */

export interface ColorPatch {
  name: string;
  row: number;
  col: number;
  lab: { l: number; a: number; b: number };
}

/** Official ColorChecker Classic 24-patch Lab D50 reference values (2014 edition) */
export const COLORCHECKER_CLASSIC_24: ColorPatch[] = [
  // Row 1
  { name: 'Dark Skin', row: 0, col: 0, lab: { l: 37.99, a: 13.56, b: 14.06 } },
  { name: 'Light Skin', row: 0, col: 1, lab: { l: 65.71, a: 18.13, b: 17.81 } },
  { name: 'Blue Sky', row: 0, col: 2, lab: { l: 49.93, a: -4.88, b: -21.93 } },
  { name: 'Foliage', row: 0, col: 3, lab: { l: 43.14, a: -13.10, b: 21.91 } },
  { name: 'Blue Flower', row: 0, col: 4, lab: { l: 55.11, a: 8.84, b: -25.40 } },
  { name: 'Bluish Green', row: 0, col: 5, lab: { l: 70.72, a: -33.40, b: -0.20 } },
  // Row 2
  { name: 'Orange', row: 1, col: 0, lab: { l: 62.66, a: 36.07, b: 57.10 } },
  { name: 'Purplish Blue', row: 1, col: 1, lab: { l: 40.02, a: 10.41, b: -45.96 } },
  { name: 'Moderate Red', row: 1, col: 2, lab: { l: 51.12, a: 48.24, b: 16.25 } },
  { name: 'Purple', row: 1, col: 3, lab: { l: 30.33, a: 22.98, b: -21.59 } },
  { name: 'Yellow Green', row: 1, col: 4, lab: { l: 72.53, a: -23.71, b: 57.26 } },
  { name: 'Orange Yellow', row: 1, col: 5, lab: { l: 71.94, a: 19.36, b: 67.86 } },
  // Row 3
  { name: 'Blue', row: 2, col: 0, lab: { l: 28.78, a: 14.18, b: -50.30 } },
  { name: 'Green', row: 2, col: 1, lab: { l: 55.26, a: -38.34, b: 31.37 } },
  { name: 'Red', row: 2, col: 2, lab: { l: 42.10, a: 53.38, b: 28.19 } },
  { name: 'Yellow', row: 2, col: 3, lab: { l: 81.73, a: 4.04, b: 79.82 } },
  { name: 'Magenta', row: 2, col: 4, lab: { l: 51.94, a: 49.99, b: -14.57 } },
  { name: 'Cyan', row: 2, col: 5, lab: { l: 51.04, a: -28.63, b: -28.64 } },
  // Row 4 (grayscale)
  { name: 'White', row: 3, col: 0, lab: { l: 96.54, a: -0.43, b: 1.19 } },
  { name: 'Neutral 8', row: 3, col: 1, lab: { l: 81.26, a: -0.64, b: -0.34 } },
  { name: 'Neutral 6.5', row: 3, col: 2, lab: { l: 66.77, a: -0.73, b: -0.50 } },
  { name: 'Neutral 5', row: 3, col: 3, lab: { l: 50.87, a: -0.15, b: -0.27 } },
  { name: 'Neutral 3.5', row: 3, col: 4, lab: { l: 35.66, a: -0.42, b: -1.23 } },
  { name: 'Black', row: 3, col: 5, lab: { l: 20.46, a: -0.08, b: -0.97 } },
];
