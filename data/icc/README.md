# ICC Profiles

## Included Profiles

This directory is for ICC color profiles used by the RIP engine and Chroma Studio. On a fresh clone, this directory is empty — you'll need to add your own profiles.

## Installing Vendor Profiles

Place `.icc` files in the appropriate subdirectory:

- `rgb/` — Working space profiles (e.g., AdobeRGB1998.icc, ProPhotoRGB.icc, sRGB.icc)
- `cmyk/` — CMYK output profiles (e.g., FOGRA, SWOP, JapanColor)
- `gray/` — Grayscale profiles
- `media/` — Printer/media-specific profiles (e.g., Epson, Canon, MOAB paper profiles)

### Where to download:

- **sRGB IEC61966-2.1:** Available from [color.org](https://www.color.org/profiles.xalter) (freely redistributable)
- **Adobe RGB (1998):** Search for "Adobe ICC profiles" on adobe.com/support
- **Epson printer profiles:** Included with Epson printer drivers
- **MOAB paper profiles:** Available from moabpaper.com
- **FOGRA/ECI profiles:** Available from eci.org

The RIP engine and Chroma Studio will gracefully fall back to sRGB if a requested profile is not found.
