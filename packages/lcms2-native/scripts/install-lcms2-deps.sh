#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# install-lcms2-deps.sh
#
# Install lcms2 development headers + library on the current platform.
# Run this once before `npm run build` in packages/lcms2-native/.
#
# Usage:
#   bash packages/lcms2-native/scripts/install-lcms2-deps.sh
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

PLATFORM="$(uname -s)"

case "$PLATFORM" in
  Darwin)
    echo "[efos/lcms2-native] macOS detected — installing via Homebrew..."
    if ! command -v brew &>/dev/null; then
      echo "ERROR: Homebrew not found. Install it first: https://brew.sh"
      exit 1
    fi
    brew install little-cms2
    echo "[efos/lcms2-native] lcms2 installed via Homebrew."
    echo "[efos/lcms2-native] Headers:   $(brew --prefix)/include/lcms2.h"
    echo "[efos/lcms2-native] Library:   $(brew --prefix)/lib/liblcms2.dylib"
    ;;

  Linux)
    echo "[efos/lcms2-native] Linux detected — installing via apt-get..."
    if command -v apt-get &>/dev/null; then
      sudo apt-get update -qq
      sudo apt-get install -y liblcms2-dev pkg-config
    elif command -v yum &>/dev/null; then
      sudo yum install -y lcms2-devel pkgconfig
    elif command -v dnf &>/dev/null; then
      sudo dnf install -y lcms2-devel pkgconfig
    elif command -v apk &>/dev/null; then
      apk add --no-cache lcms2-dev pkgconf
    else
      echo "ERROR: Unknown Linux package manager. Install liblcms2-dev manually."
      exit 1
    fi
    echo "[efos/lcms2-native] lcms2 installed."
    pkg-config --modversion lcms2 && echo "[efos/lcms2-native] Version: $(pkg-config --modversion lcms2)"
    ;;

  MINGW*|CYGWIN*|MSYS*)
    echo "[efos/lcms2-native] Windows detected — install lcms2 via vcpkg:"
    echo "  vcpkg install lcms2:x64-windows-static"
    echo "Then copy headers to deps/lcms2/include/ and lib to deps/lcms2/lib/"
    exit 1
    ;;

  *)
    echo "ERROR: Unsupported platform: $PLATFORM"
    exit 1
    ;;
esac
