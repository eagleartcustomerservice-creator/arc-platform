const path = require('node:path');

function loadNative() {
  const candidates = [
    path.join(__dirname, 'build', 'Release', 'turbojpeg_native.node'),
  ];

  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch {}
  }

  throw new Error('Unable to load TurboJPEG native addon from build/Release');
}

module.exports = loadNative();
