const path = require('node:path');

function loadNative() {
  const candidates = [
    path.join(__dirname, 'build', 'Release', 'libtiff_native.node'),
    path.join(__dirname, 'build', 'Release', 'tiff_native.node'),
  ];

  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch {}
  }

  throw new Error('Unable to load libtiff native addon from build/Release');
}

module.exports = loadNative();
