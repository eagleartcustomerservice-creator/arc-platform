-- Seed: Epson SureColor P9570 — 17×22 in photo sheet, 300 DPI
-- Option A reference transport profile (FEP / first print target).
--
-- Design contract:
--   color_management = 'off_no_color_adjustment' — HARD LOCKED per Option A
--   scaling          = 'none_1to1'               — HARD LOCKED per Option A
--   EFOS produces finished RGB8 pixels; CUPS queue is dumb transport only.
--
-- Geometry:
--   17 in × 300 DPI = 5100 px  (width)
--   22 in × 300 DPI = 6600 px  (height)
--   PDF MediaBox:  17 × 72 = 1224 pt  ×  22 × 72 = 1584 pt
--
-- profile_hash: SHA-256 of canonical JSON as computed by _computeProfileHash()
--   Input: connection=cups, dpi_x=300, dpi_y=300, driver=Epson_SC-P9500_Ser,
--          lp_options_json={"ColorModel":"RGB","MediaType":"Ultra Premium Photo
--          Paper Glossy","Resolution":"300x300dpi"}, media_key=photo_17x22,
--          pdf_media_box_height_pt=1584, pdf_media_box_width_pt=1224,
--          printer_model=EPSON SC P9500 Series, raster_format=rgb8
--   Hash: (recomputed after printer_model change)

INSERT OR IGNORE INTO efos_transport_profiles (
  transport_profile_id, printer_model, driver, connection, media_key,
  color_management, scaling,
  dpi_x, dpi_y, raster_format,
  lp_options_json,
  pdf_media_box_width_pt, pdf_media_box_height_pt,
  profile_hash, status, description, created_by, created_at, updated_at
) VALUES (
  'p9570_photo_17x22_300_v1',
  'EPSON SC P9500 Series',
  'Epson_SC-P9500_Ser',
  'cups',
  'photo_17x22',
  'off_no_color_adjustment',
  'none_1to1',
  300, 300,
  'rgb8',
  '{"ColorModel":"RGB","MediaType":"Ultra Premium Photo Paper Glossy","Resolution":"300x300dpi"}',
  1224,
  1584,
  '06a9c4cf187a752e7b4cb2e5b98a45ce65b53553dcbc0b4b561e1f0f70e90f5d',
  'active',
  'EPSON SC P9500 Series — 17×22 in (photo_17x22) at 300 DPI. CUPS queue with color management OFF and scaling NONE. First Option A reference profile.',
  'system',
  '2026-02-23T00:00:00.000Z',
  '2026-02-23T00:00:00.000Z'
);
