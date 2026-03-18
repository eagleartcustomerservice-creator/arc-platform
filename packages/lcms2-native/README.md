# @efos/lcms2-native

Native Node binding for LCMS2 via N-API (node-addon-api + CMake).

## Build
- Install LCMS2 dev package:
  - macOS: `brew install lcms2`
  - Ubuntu: `sudo apt-get install liblcms2-dev`
  - Windows: vcpkg `lcms2` or your preferred toolchain

Then:
- `npm install`
- `npm run build`

## Test
- `npm test`

## Exports
- createTransform / freeTransform
- convertStripRGBF32ToPlanesF32
- createBuiltinProfileBytes (sRGB, LabD50, Gray22)
