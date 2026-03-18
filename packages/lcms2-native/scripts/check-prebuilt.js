/**
 * check-prebuilt.js
 *
 * Checks whether a prebuilt binary exists for the current platform/arch.
 * Called by the `install` script in package.json so that production installs
 * skip the node-gyp compile step if a prebuild is available.
 *
 * Exit 0 → prebuilt found, skip compilation
 * Exit 1 → no prebuilt, fall through to node-gyp rebuild
 */

'use strict';

const path = require('path');
const os   = require('os');
const fs   = require('fs');

const platform = os.platform();
const arch     = os.arch();
const prebuild = path.join(__dirname, '..', 'prebuilds', `${platform}-${arch}`, 'lcms2_native.node');

if (fs.existsSync(prebuild)) {
  console.log(`[efos/lcms2-native] Using prebuilt binary: ${prebuild}`);
  process.exit(0);
} else {
  // Signal to npm: fall through to the `|| node-gyp rebuild` part of install script
  process.exit(1);
}
