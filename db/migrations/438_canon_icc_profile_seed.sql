-- =============================================================================
-- 438 — Canon imagePROGRAF PRO ICC Profile Seed
--
-- Seeds 92 pre-approved ICC profiles for Canon PRO-2600/4600/6600 printers.
-- Vendors: Canson (51 profiles), Hahnemuehle (38), Canon generic (1), Dinax (2)
-- All profiles are pre-approved for aqueous production use.
--
-- Profile binaries stored in var/efos/icc/ (content-addressed by SHA-256).
-- This migration registers metadata; binaries must be present on disk.
-- =============================================================================
-- Canon imagePROGRAF PRO ICC Profile Seed — 92 profiles
-- Vendors: Canson (51), Hahnemuehle (38), Canon (1), Dinax (2)
-- Printers: PRO-2600, PRO-4600, PRO-6600
-- All profiles pre-approved for aqueous production use.

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_0268ff080649315e',
  'HFA_Canon-PRO2600_MK_DaguerreCanvas',
  '0268ff080649315e8f1045b64b862dc55c7fef7d5b3289044083753f50286f7a',
  '0268ff080649315e8f1045b64b862dc55c7fef7d5b3289044083753f50286f7a.icc',
  3000588,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_032cd80623f7a2fa',
  'cifa_iPfpro2600_somerset_velvet_white_255',
  '032cd80623f7a2fa4bfed141bdccd492b80649a0eaf5ed3eb7a84bfd8925d57f',
  '032cd80623f7a2fa4bfed141bdccd492b80649a0eaf5ed3eb7a84bfd8925d57f.icc',
  1037920,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_09d9a3cd383dc82f',
  'cifa_iPfpro2600_edition310',
  '09d9a3cd383dc82f507930d44db3eb5c70ba2377d57dce1c4e1fd0f1c989a838',
  '09d9a3cd383dc82f507930d44db3eb5c70ba2377d57dce1c4e1fd0f1c989a838.icc',
  3115032,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_0b3dba665a42a72d',
  'cifa_iPfpro6600_somerset_satin_white_330',
  '0b3dba665a42a72dfec5e18bb8f86690e5d9dc5bafc8ae53f561b29b279b4268',
  '0b3dba665a42a72dfec5e18bb8f86690e5d9dc5bafc8ae53f561b29b279b4268.icc',
  3114260,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_12fc158c14daf94d',
  'cifa_iPfpro2600_ragphoto210',
  '12fc158c14daf94dbb6cf70324e981114a37d1386d6329efc53e77097480001e',
  '12fc158c14daf94dbb6cf70324e981114a37d1386d6329efc53e77097480001e.icc',
  3116084,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_15162ff312c637a2',
  'cifa_iPfpro2600_somerset_velvet_white_330',
  '15162ff312c637a2058c2937dd3b07e59021db94b253914b58712c2d174c3ec7',
  '15162ff312c637a2058c2937dd3b07e59021db94b253914b58712c2d174c3ec7.icc',
  1037824,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_173d623fb97a04e3',
  'HFA_Canon-PRO2600_MK_PhotoRagUltraSmooth',
  '173d623fb97a04e3a1268d4381316e38392113d646fd5b6c2028d51d870f8964',
  '173d623fb97a04e3a1268d4381316e38392113d646fd5b6c2028d51d870f8964.icc',
  3000572,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_19fcc28e0ee5d939',
  'cifa_iPfpro2600_archesaquarelle_310',
  '19fcc28e0ee5d9396a0818a0ee301d4bc05733835011b11378328e8f48dde067',
  '19fcc28e0ee5d9396a0818a0ee301d4bc05733835011b11378328e8f48dde067.icc',
  3115676,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_1f85c1d0840bae59',
  'cifa_iPfpro6600_archesbfk_PW310',
  '1f85c1d0840bae59257a52f11789c51678785f5807de0e2749f53ab5fae03b3c',
  '1f85c1d0840bae59257a52f11789c51678785f5807de0e2749f53ab5fae03b3c.icc',
  3115604,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_23f8e7469de3e187',
  'HFA_Canon-PRO2600_MK_Agave',
  '23f8e7469de3e187618897af3122fdfe250df21d6c7d5d7290b792cc375ce0e5',
  '23f8e7469de3e187618897af3122fdfe250df21d6c7d5d7290b792cc375ce0e5.icc',
  3000656,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_26b947debbffe17e',
  'cifa_iPfpro6600_prestige2_340',
  '26b947debbffe17e5f76ae6b77325073c68f70e91cff45f4d833206e2d2535e8',
  '26b947debbffe17e5f76ae6b77325073c68f70e91cff45f4d833206e2d2535e8.icc',
  3104152,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_2eb488e5a8b77b9e',
  'cifa_iPfpro6600_barytamatt_310',
  '2eb488e5a8b77b9e7069de30e3f66d0b0b44b4d28374e29a1d99b6af6fbc551c',
  '2eb488e5a8b77b9e7069de30e3f66d0b0b44b4d28374e29a1d99b6af6fbc551c.icc',
  3117052,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_336042fc891c5102',
  'HFA_Canon-PRO2600_MK_RicePaper',
  '336042fc891c510253c39c0ebe8c1a1515254dc0e134e461782506fdbc3e7872',
  '336042fc891c510253c39c0ebe8c1a1515254dc0e134e461782506fdbc3e7872.icc',
  3000864,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_3367cee329917b64',
  'CN_IJPrinter_Profile2015',
  '3367cee329917b648b50678332f3cc2a798b1e7e3bf8df76ccd4fc7785c41355',
  '3367cee329917b648b50678332f3cc2a798b1e7e3bf8df76ccd4fc7785c41355.icc',
  17536,
  'output',
  'RGB',
  'XYZ',
  '2.0.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_340a37c6b8f7f50f',
  'HFA_Canon-PRO2600_MK_PhotoRagMattBaryta',
  '340a37c6b8f7f50fc75a8c8b9ec4c0f85fa1904aa6a978d0d97ab58c7f74cd82',
  '340a37c6b8f7f50fc75a8c8b9ec4c0f85fa1904aa6a978d0d97ab58c7f74cd82.icc',
  3001360,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_3659d93cdeae6567',
  'HFA_Canon-PRO2600_MK_Torchon',
  '3659d93cdeae65672b2a3885d5efcef92fe5d5b3350d63ac0845f8d079bfee1a',
  '3659d93cdeae65672b2a3885d5efcef92fe5d5b3350d63ac0845f8d079bfee1a.icc',
  3000556,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_3825e97bf976b79c',
  'cifa_iPfpro4600_somerset_satin_white_225',
  '3825e97bf976b79cf522b66d1252dd354fcbd580a67660c30a847487a00f83c8',
  '3825e97bf976b79cf522b66d1252dd354fcbd580a67660c30a847487a00f83c8.icc',
  3114260,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_3bcaf29bd0303cb5',
  'cifa_iPfpro6600_archesbfk_310',
  '3bcaf29bd0303cb5e2605f5dcd3c763a1e0491073dfa6e72dca9eb070dfb1704',
  '3bcaf29bd0303cb5e2605f5dcd3c763a1e0491073dfa6e72dca9eb070dfb1704.icc',
  3113604,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_3fe120d9375b8478',
  'cifa_iPfpro4600_edition310',
  '3fe120d9375b8478381348cfb1c479a66664271ae40611ba2f0749f5c233d34e',
  '3fe120d9375b8478381348cfb1c479a66664271ae40611ba2f0749f5c233d34e.icc',
  3115032,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_47b04a929780af15',
  'HFA_Canon-PRO2600_MK_CanvasArtist',
  '47b04a929780af15daf587e5263d9af6d261f7f51bf4aecb81e20e3cf959248a',
  '47b04a929780af15daf587e5263d9af6d261f7f51bf4aecb81e20e3cf959248a.icc',
  3000104,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_4e0c4fa1eb5e79f0',
  'cifa_iPfpro2600_archesbfk_310',
  '4e0c4fa1eb5e79f0b9efc361b2b496ddb7ae9530205e381951df2db693fa890b',
  '4e0c4fa1eb5e79f0b9efc361b2b496ddb7ae9530205e381951df2db693fa890b.icc',
  3113672,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_50bdc84090f8ef33',
  'cifa_iPfpro6600_somerset_velvet_white_330',
  '50bdc84090f8ef33e4bc1c4cc2612b86ec628b82e5e344139069cc19731b8cb8',
  '50bdc84090f8ef33e4bc1c4cc2612b86ec628b82e5e344139069cc19731b8cb8.icc',
  1037824,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_5382c351ff640f00',
  'cifa_iPfpro2600_barytamatt_310',
  '5382c351ff640f003a2b6a68a607243ea6ae28a12d6a6d7a07cac0e835668d82',
  '5382c351ff640f003a2b6a68a607243ea6ae28a12d6a6d7a07cac0e835668d82.icc',
  3117120,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_54d2fa697aa20fa1',
  'HFA_Canon-PRO2600_MK_ArtCanvasSmooth',
  '54d2fa697aa20fa124607458c3afdb8829f97f76bf3aae56324b61c9a0fe3d67',
  '54d2fa697aa20fa124607458c3afdb8829f97f76bf3aae56324b61c9a0fe3d67.icc',
  3000640,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_5c6d2295180a8c1c',
  'cifa_iPfpro4600_platine310',
  '5c6d2295180a8c1c81abb64e250ba361e7f1af3f0b91b7a4a2a6d4a507ec8b7d',
  '5c6d2295180a8c1c81abb64e250ba361e7f1af3f0b91b7a4a2a6d4a507ec8b7d.icc',
  3106284,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_5fde30b803c2aeb5',
  'cifa_iPfpro4600_somerset_watercolour_white_240',
  '5fde30b803c2aeb5bfafeeeea5d9dd1050ca8c71675193d82a9e20aaaf3f402a',
  '5fde30b803c2aeb5bfafeeeea5d9dd1050ca8c71675193d82a9e20aaaf3f402a.icc',
  3113544,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_67b682a35a0f0f12',
  'HFAPhoto_Canon-PRO2600_PK_PhotoSilkBarytaX',
  '67b682a35a0f0f12c5bccd2a6e1822c8adae32ef149e260aaa3f67edf1604929',
  '67b682a35a0f0f12c5bccd2a6e1822c8adae32ef149e260aaa3f67edf1604929.icc',
  2999440,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_6889b365acf14f4f',
  'cifa_iPfpro4600_somerset_velvet_white_225',
  '6889b365acf14f4f1ac12bd4b36d98a35820be0cd83653de0b206c4329414df0',
  '6889b365acf14f4f1ac12bd4b36d98a35820be0cd83653de0b206c4329414df0.icc',
  1037824,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_68f0023134ea6a7e',
  'HFA_Canon-PRO2600_PK_PhotoRagBaryta',
  '68f0023134ea6a7e6bf4ed99b1921a94e168c32bf82cf26c843b65a71f1fa6d7',
  '68f0023134ea6a7e6bf4ed99b1921a94e168c32bf82cf26c843b65a71f1fa6d7.icc',
  2439068,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_6dc68139b0ff10a4',
  'cifa_iPfpro6600_ragphoto310',
  '6dc68139b0ff10a42d48df10b885d754171c821cce6735a08d2e9857e8e935b5',
  '6dc68139b0ff10a42d48df10b885d754171c821cce6735a08d2e9857e8e935b5.icc',
  3116088,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_716a4ca30e30cabf',
  'cifa_iPfpro4600_archesaquarelle_310',
  '716a4ca30e30cabf856b2d49e212d8b465db27f59577e5ebed20781b752826a9',
  '716a4ca30e30cabf856b2d49e212d8b465db27f59577e5ebed20781b752826a9.icc',
  3115676,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_72e5724ac1116c08',
  'HFA_Canon-PRO2600_MK_CezanneCanvas',
  '72e5724ac1116c083a1507d2a2ede6b67c9e3fbb6a82efb89928566cf735dd7e',
  '72e5724ac1116c083a1507d2a2ede6b67c9e3fbb6a82efb89928566cf735dd7e.icc',
  3000444,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_733298f8e3a6e6c6',
  'HFA_Canon-PRO2600_MK_PhotoRagSatin',
  '733298f8e3a6e6c69ed0607b61f4cbcc27a94d90c39ac42ef0f2f85bd91a9227',
  '733298f8e3a6e6c69ed0607b61f4cbcc27a94d90c39ac42ef0f2f85bd91a9227.icc',
  3002304,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_743c783d1a20cc83',
  'cifa_iPfpro4600_archesbfk_310',
  '743c783d1a20cc831fcbac0e6c1d74935ace6810f9d595767b6f42fadb2c2ef6',
  '743c783d1a20cc831fcbac0e6c1d74935ace6810f9d595767b6f42fadb2c2ef6.icc',
  3113604,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_75d14a5938c94cc0',
  'cifa_iPfpro2600_somerset_watercolour_white_240',
  '75d14a5938c94cc034faccbb4655325342efbba0c86e989f66d0b82641af9426',
  '75d14a5938c94cc034faccbb4655325342efbba0c86e989f66d0b82641af9426.icc',
  3113644,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_7790de8b58e485d1',
  'cifa_iPfpro4600_somerset_satin_white_330',
  '7790de8b58e485d1643e7fd57eebd2f4dd71bbe134efc4ddb237354dc78d5d04',
  '7790de8b58e485d1643e7fd57eebd2f4dd71bbe134efc4ddb237354dc78d5d04.icc',
  3114260,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_786bf1a1a2dafc73',
  'HFA_Canon-PRO2600_MK_Bamboo',
  '786bf1a1a2dafc7358e3a2240947fe3943a8c78a324f947224a4fa8b43dadf9f',
  '786bf1a1a2dafc7358e3a2240947fe3943a8c78a324f947224a4fa8b43dadf9f.icc',
  3000768,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_7d78458688c1c234',
  'HFA_Canon-PRO2600_MK_Hemp',
  '7d78458688c1c2341107ce5830e243f316ca163f53d0792a607eada3bd60c6fc',
  '7d78458688c1c2341107ce5830e243f316ca163f53d0792a607eada3bd60c6fc.icc',
  3001404,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_7ddd82fddb31f223',
  'dinax_canon_pro_6600_baryta_HFA_Hemp_Gloss_baryta',
  '7ddd82fddb31f223706df3d0c638e2a9044de17d80ac1fb91b8b2a07c16a56fa',
  '7ddd82fddb31f223706df3d0c638e2a9044de17d80ac1fb91b8b2a07c16a56fa.icc',
  1596512,
  'output',
  'RGB',
  'Lab',
  '4.2.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_7f9f5b1270f8d15a',
  'cifa_iPfpro2600_ragphoto310',
  '7f9f5b1270f8d15aa9515aa8750a60b83ce864f088b7870191c7ace1e8e76c7a',
  '7f9f5b1270f8d15aa9515aa8750a60b83ce864f088b7870191c7ace1e8e76c7a.icc',
  3116088,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_80cff685479a705f',
  'HFA_Canon-PRO2600_MK_WilliamTurner',
  '80cff685479a705f24ca94c93c63220aaf6c29639ac628fba833970fbb4f2bb9',
  '80cff685479a705f24ca94c93c63220aaf6c29639ac628fba833970fbb4f2bb9.icc',
  3000724,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_813f1dce4eccaebb',
  'cifa_iPfpro4600_somerset_velvet_white_255',
  '813f1dce4eccaebbe022d506dc3e79cdd5be57bdd857c8aef527e3064d1baf2a',
  '813f1dce4eccaebbe022d506dc3e79cdd5be57bdd857c8aef527e3064d1baf2a.icc',
  1037828,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_89788be93fa2c07f',
  'cifa_iPfpro4600_barytamatt_310',
  '89788be93fa2c07fa0ff72b5e37e9d556dc350480539d9afe0b80f1c1d1f9029',
  '89788be93fa2c07fa0ff72b5e37e9d556dc350480539d9afe0b80f1c1d1f9029.icc',
  3117052,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_8d5c40d3ad68395c',
  'HFA_Canon-PRO2600_MK_PhotoRagBrightWhite',
  '8d5c40d3ad68395cf850d8314b9f552ff456b5571cb4d086e1d57e599db548b5',
  '8d5c40d3ad68395cf850d8314b9f552ff456b5571cb4d086e1d57e599db548b5.icc',
  3001104,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_8d977f095fed67ea',
  'HFA_Canon-PRO2600_MK_AlbrechtDuerer',
  '8d977f095fed67ea7984859f4b65d08f3f0ab8bf7f446e64650deee514db1f10',
  '8d977f095fed67ea7984859f4b65d08f3f0ab8bf7f446e64650deee514db1f10.icc',
  3000868,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_91271b504c1565f3',
  'HFA_Canon-PRO2600_PK_FineArtPearl',
  '91271b504c1565f38465838aaaf3dd7a4ee438211f2d85d4f92d3c0f9e71b098',
  '91271b504c1565f38465838aaaf3dd7a4ee438211f2d85d4f92d3c0f9e71b098.icc',
  2999456,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_92f34b1826d9c3a0',
  'cifa_iPfpro6600_ragphoto210',
  '92f34b1826d9c3a0cfbf2ee8f3237157a450e0c49e05970025e36080dce61067',
  '92f34b1826d9c3a0cfbf2ee8f3237157a450e0c49e05970025e36080dce61067.icc',
  3116084,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_97fdb1525add948a',
  'cifa_iPfpro6600_somerset_velvet_white_225',
  '97fdb1525add948ac028a9cc833d666ca9ea19122d0a8356567fa2807e54841a',
  '97fdb1525add948ac028a9cc833d666ca9ea19122d0a8356567fa2807e54841a.icc',
  1037824,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_9a0254fd003f093f',
  'cifa_iPfpro2600_platine310',
  '9a0254fd003f093f31c93b6b30bf4810bb261d06cf62d217bd4bd8ec13e4c26e',
  '9a0254fd003f093f31c93b6b30bf4810bb261d06cf62d217bd4bd8ec13e4c26e.icc',
  3106284,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_9e2dba55865173eb',
  'cifa_iPfpro6600_platine310',
  '9e2dba55865173ebdcb79f2e7cbb3fc74a6303ae9419b6b5e826dc738cf79b5e',
  '9e2dba55865173ebdcb79f2e7cbb3fc74a6303ae9419b6b5e826dc738cf79b5e.icc',
  3106284,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_a10bfd2d59b389d5',
  'HFAMetallic_Canon-PRO2600_PK_CanvasMetallic',
  'a10bfd2d59b389d5a10209339258d4545a5376ac59ec93f1d5435f7042a700be',
  'a10bfd2d59b389d5a10209339258d4545a5376ac59ec93f1d5435f7042a700be.icc',
  3000640,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_a3a66db6b0fcbc7e',
  'cifa_iPfpro4600_ragphoto310',
  'a3a66db6b0fcbc7e4c492ecc762683485d30ae7ffd2690bc21a1117968e804f5',
  'a3a66db6b0fcbc7e4c492ecc762683485d30ae7ffd2690bc21a1117968e804f5.icc',
  3116088,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_a843b85aeadda756',
  'HFA_Canon-PRO2600_MK_PhotoRag',
  'a843b85aeadda7563165623cda2980a756b5a20b53f226d60ebc9ba59ff10e47',
  'a843b85aeadda7563165623cda2980a756b5a20b53f226d60ebc9ba59ff10e47.icc',
  3000596,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_aa8b0ca5883905b6',
  'cifa_iPfpro4600_somerset_velvet_white_330',
  'aa8b0ca5883905b65d4e505086998103a2bbaab2ed75e481ee27649b69d95b27',
  'aa8b0ca5883905b65d4e505086998103a2bbaab2ed75e481ee27649b69d95b27.icc',
  1037824,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_aadf32d6f639edea',
  'cifa_iPfpro2600_archesbfk_PW310',
  'aadf32d6f639edea396ce1e85a90d1cec74da9863959123df8eda01ffca72dac',
  'aadf32d6f639edea396ce1e85a90d1cec74da9863959123df8eda01ffca72dac.icc',
  3115676,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_b0528386ec5e03ba',
  'cifa_iPfpro6600_somerset_velvet_white_255',
  'b0528386ec5e03ba5ba15493794bbb7d18ff841072c83a158e2b8e9fa3f024bc',
  'b0528386ec5e03ba5ba15493794bbb7d18ff841072c83a158e2b8e9fa3f024bc.icc',
  1037828,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_b0f34f3cae2186e4',
  'HFAPhoto_Canon-PRO2600_MK_MattFibreDuo',
  'b0f34f3cae2186e4f698c04db9cfc227346d92a054e9e32bc5e96d3de993034f',
  'b0f34f3cae2186e4f698c04db9cfc227346d92a054e9e32bc5e96d3de993034f.icc',
  3000464,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_b25a2548012b045f',
  'HFA_Canon-PRO2600_MK_PRBookandAlbum',
  'b25a2548012b045f125350bf878411cd2fa9fe381fb3253720d493c51d0bb0ca',
  'b25a2548012b045f125350bf878411cd2fa9fe381fb3253720d493c51d0bb0ca.icc',
  3000964,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_b7c01825ef9588e9',
  'cifa_iPfpro6600_baryta2_310',
  'b7c01825ef9588e951d3ffdde17de7c470f7770a46f02069cd19539ace93ae71',
  'b7c01825ef9588e951d3ffdde17de7c470f7770a46f02069cd19539ace93ae71.icc',
  3107852,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_bc92966773ba3a05',
  'cifa_iPfpro6600_arches88_310',
  'bc92966773ba3a050d83654bb45ece6bf4207a50f09774f2c11b122460b892ae',
  'bc92966773ba3a050d83654bb45ece6bf4207a50f09774f2c11b122460b892ae.icc',
  3114512,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_bdd56d3edcd9e59e',
  'cifa_iPfpro6600_archesaquarelle_310',
  'bdd56d3edcd9e59ea7cb4cac66ea3750b0b6fcd5c93e1b62f87ab1a9cb94f6f8',
  'bdd56d3edcd9e59ea7cb4cac66ea3750b0b6fcd5c93e1b62f87ab1a9cb94f6f8.icc',
  3115676,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_be2ba6ad5e06d2f8',
  'HFA_Canon-PRO2600_PK_PhotoRagMetallic',
  'be2ba6ad5e06d2f82b3becb9b3b397b31d20a262c1bc0b3e731eaf2df4bdf7f2',
  'be2ba6ad5e06d2f82b3becb9b3b397b31d20a262c1bc0b3e731eaf2df4bdf7f2.icc',
  2439072,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_beeb2dccf7b438ec',
  'HFA_Canon-PRO2600_PK_BarytaFB',
  'beeb2dccf7b438ecaa086509ff4e6661a2fbd6e3e8ca808e5b29c6ca37619eb3',
  'beeb2dccf7b438ecaa086509ff4e6661a2fbd6e3e8ca808e5b29c6ca37619eb3.icc',
  2997228,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_c0ef466e41f107ca',
  'HFA_Canon-PRO2600_MK_SugarCane',
  'c0ef466e41f107ca794c32f5c3606e7f6833348423662c5072dc9add7694a0bc',
  'c0ef466e41f107ca794c32f5c3606e7f6833348423662c5072dc9add7694a0bc.icc',
  2999632,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_c8148dc8f079f669',
  'HFA_Canon-PRO2600_MK_GermanEtching',
  'c8148dc8f079f669feba6fe975b56faa28cfebf5f781ddc25a74b16442a3afb1',
  'c8148dc8f079f669feba6fe975b56faa28cfebf5f781ddc25a74b16442a3afb1.icc',
  3000376,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_c85bdba851cfe690',
  'HFA_Canon-PRO2600_PK_FineArtBarytaSatin',
  'c85bdba851cfe690234e4b35f0c7324a221fe4eddd5f57dfcf86f5141d621c0f',
  'c85bdba851cfe690234e4b35f0c7324a221fe4eddd5f57dfcf86f5141d621c0f.icc',
  2999108,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_c963ffe4bd5e8b0b',
  'cifa_iPfpro6600_somerset_watercolour_white_240',
  'c963ffe4bd5e8b0b2069ab734268c54acadee3f6612bc35ac0f088ba1b7bff22',
  'c963ffe4bd5e8b0b2069ab734268c54acadee3f6612bc35ac0f088ba1b7bff22.icc',
  3113544,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_cb890ee0f0b88018',
  'HFAPhoto_Canon-PRO2600_PK_SustainablePhotoSatin',
  'cb890ee0f0b880186fdb5d4fcc78e9995bf908ea7e091191bd19cb7c54e7cf95',
  'cb890ee0f0b880186fdb5d4fcc78e9995bf908ea7e091191bd19cb7c54e7cf95.icc',
  2995440,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_d0464d70571bcf12',
  'HFAPhoto_Canon-PRO2600_MK_MattFibre',
  'd0464d70571bcf1281002373fa7100b2afd75372088ca61052d4ded58f311a14',
  'd0464d70571bcf1281002373fa7100b2afd75372088ca61052d4ded58f311a14.icc',
  3000536,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_d075260153f118e6',
  'cifa_iPfpro4600_prestige2_340',
  'd075260153f118e699f97f166bb14102d615e45b344ddd856884937f93eff740',
  'd075260153f118e699f97f166bb14102d615e45b344ddd856884937f93eff740.icc',
  3104152,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_d0e4683bfc4fad4b',
  'HFAPhoto_Canon-PRO2600_PK_PhotoGlossy',
  'd0e4683bfc4fad4b9c6dd9ce8a880a7c479e9677fc99053607c753f9a991ed77',
  'd0e4683bfc4fad4b9c6dd9ce8a880a7c479e9677fc99053607c753f9a991ed77.icc',
  2997884,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_d222115e9c3e7773',
  'cifa_iPfpro2600_baryta2_310',
  'd222115e9c3e7773f8ccd1b76cd7ecfcc119b0a145e711a12eab0af82b19dd9a',
  'd222115e9c3e7773f8ccd1b76cd7ecfcc119b0a145e711a12eab0af82b19dd9a.icc',
  3107852,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_d48b9b0d8fc30c9b',
  'HFA_Canon-PRO2600_PK_FineArtBaryta',
  'd48b9b0d8fc30c9b44a6f149a3d839fd2c60c45e8c2923cdf555d461d967f230',
  'd48b9b0d8fc30c9b44a6f149a3d839fd2c60c45e8c2923cdf555d461d967f230.icc',
  2997476,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_d97f1d3f2cd4ba75',
  'HFAPhoto_Canon-PRO2600_PK_PhotoPearl',
  'd97f1d3f2cd4ba75e9d0f17e18f7eea595a9f9a189e6c8af06b9574e62469293',
  'd97f1d3f2cd4ba75e9d0f17e18f7eea595a9f9a189e6c8af06b9574e62469293.icc',
  2999416,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_dc82aaf20c86f532',
  'cifa_iPfpro2600_arches88_310',
  'dc82aaf20c86f5321d8d7b1b6f8fbdc507b1844a0a7adfd7f197f686e7faccab',
  'dc82aaf20c86f5321d8d7b1b6f8fbdc507b1844a0a7adfd7f197f686e7faccab.icc',
  3114512,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_dce13eabe92a71f7',
  'HFAPhoto_Canon-PRO2600_MK_PhotoCanvas320',
  'dce13eabe92a71f7904b99da00494ff42d92fa8dd512f61899a755f11f0c3587',
  'dce13eabe92a71f7904b99da00494ff42d92fa8dd512f61899a755f11f0c3587.icc',
  3000932,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_e5a063f8b548db31',
  'HFA_Canon-PRO2600_PK_PhotoRagPearl',
  'e5a063f8b548db31a82419a3bc66c4fcbacc0fc68c54810cc5a641c2210e9da5',
  'e5a063f8b548db31a82419a3bc66c4fcbacc0fc68c54810cc5a641c2210e9da5.icc',
  2999136,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_e6d381864891d60b',
  'cifa_iPfpro2600_prestige2_340',
  'e6d381864891d60bed7fc425bf2371d95811d739a59ccb0903a6a1c24120581d',
  'e6d381864891d60bed7fc425bf2371d95811d739a59ccb0903a6a1c24120581d.icc',
  3104220,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_e742a273d74d9e49',
  'HFA_Canon-PRO2600_PK_GoyaCanvas',
  'e742a273d74d9e492ada8bd3e7370773ed4d5374a9de5f2c834f12b6eff7e016',
  'e742a273d74d9e492ada8bd3e7370773ed4d5374a9de5f2c834f12b6eff7e016.icc',
  2999260,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_e81176bd02bf148d',
  'HFA_Canon-PRO2600_MK_MuseumEtching',
  'e81176bd02bf148d2215a7aa5653730859de4a53af8a8e20e1c5f91a12876565',
  'e81176bd02bf148d2215a7aa5653730859de4a53af8a8e20e1c5f91a12876565.icc',
  3000408,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'matte_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_e85079e9c96106c5',
  'cifa_iPfpro2600_somerset_velvet_white_225',
  'e85079e9c96106c5450ce4a6e40b983c69c16b307ca2ee0e3f464f6c3bbf8d98',
  'e85079e9c96106c5450ce4a6e40b983c69c16b307ca2ee0e3f464f6c3bbf8d98.icc',
  1037824,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_e967ecdf4dca5741',
  'cifa_iPfpro4600_baryta2_310',
  'e967ecdf4dca57413080aec467dad9f2f657f1a06f60e972965f5165e0713ba3',
  'e967ecdf4dca57413080aec467dad9f2f657f1a06f60e972965f5165e0713ba3.icc',
  3107852,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_ea22017151e6e999',
  'cifa_iPfpro4600_archesbfk_PW310',
  'ea22017151e6e999aef6b346d954169f46da43e8547d99ce70fe38dac62736ef',
  'ea22017151e6e999aef6b346d954169f46da43e8547d99ce70fe38dac62736ef.icc',
  3115604,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_eb7830f7b889f03e',
  'HFA_Canon-PRO2600_PK_BambooGlossBaryta',
  'eb7830f7b889f03ec5575a864ecf44523c5ecb7444a27ee9d4d51a0467a07a71',
  'eb7830f7b889f03ec5575a864ecf44523c5ecb7444a27ee9d4d51a0467a07a71.icc',
  2438708,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_efd651458c99983d',
  'cifa_iPfpro4600_arches88_310',
  'efd651458c99983df515bdbb051b819bd583dc6e0741e082ba21d5f87baa2598',
  'efd651458c99983df515bdbb051b819bd583dc6e0741e082ba21d5f87baa2598.icc',
  3114512,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_f1475552f8292485',
  'cifa_iPfpro2600_somerset_satin_white_330',
  'f1475552f82924850c0097d556d59840bc775d53014d7d14daaa714ca4d6ec64',
  'f1475552f82924850c0097d556d59840bc775d53014d7d14daaa714ca4d6ec64.icc',
  3114260,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_f31a8fd82d10f32f',
  'cifa_iPfpro6600_somerset_satin_white_225',
  'f31a8fd82d10f32f59e66afb7a41d97909dace58e00c1d1e25bc4cca716eaaed',
  'f31a8fd82d10f32f59e66afb7a41d97909dace58e00c1d1e25bc4cca716eaaed.icc',
  3114260,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_f6a14abf850458d9',
  'dinax_canon_pro_6600_baryta_HFA_Photo_Gloss_baryta_x',
  'f6a14abf850458d9ad0182ab29c961bd6b83fc856445f220227032ee6c607c34',
  'f6a14abf850458d9ad0182ab29c961bd6b83fc856445f220227032ee6c607c34.icc',
  1596516,
  'output',
  'RGB',
  'Lab',
  '4.2.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_fb2d19bf30bbc768',
  'cifa_iPfpro4600_ragphoto210',
  'fb2d19bf30bbc7684cf61b915ee5d077532f387a4ffc650b26e322eb61b4c332',
  'fb2d19bf30bbc7684cf61b915ee5d077532f387a4ffc650b26e322eb61b4c332.icc',
  3116084,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_fd5d370ce49a0cdd',
  'cifa_iPfpro6600_edition310',
  'fd5d370ce49a0cdd0f23bf4916c77d50fcffdb466b9b400e1cff5201bf89d6fe',
  'fd5d370ce49a0cdd0f23bf4916c77d50fcffdb466b9b400e1cff5201bf89d6fe.icc',
  3115032,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_fe6b0469a82c7ace',
  'HFAPhoto_Canon-PRO2600_PK_PhotoLuster',
  'fe6b0469a82c7ace9a24caa02e9d72d72c57a4936147f14a4a377e975624264f',
  'fe6b0469a82c7ace9a24caa02e9d72d72c57a4936147f14a4a377e975624264f.icc',
  2998580,
  'output',
  'RGB',
  'Lab',
  '4.3.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  'photo_black',
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

INSERT OR IGNORE INTO efos_icc_profiles (
  profile_id, name, sha256, file_path, file_size_bytes,
  profile_class, color_space, pcs, icc_version,
  role, printer_family, ink_set, mode_key,
  source_kind, approval_status, approved_by, approved_at,
  created_at, updated_at
) VALUES (
  'icc_canon_ffecb878836d27ad',
  'cifa_iPfpro2600_somerset_satin_white_225',
  'ffecb878836d27ad982cd5446b534930e22e748d056a861b304a0c0648aaf2d2',
  'ffecb878836d27ad982cd5446b534930e22e748d056a861b304a0c0648aaf2d2.icc',
  3114260,
  'output',
  'RGB',
  'Lab',
  '2.1.0',
  'device',
  'canon_prograf_pro',
  'lucia_pro_ii',
  NULL,
  'vendor',
  'approved',
  'system_seed',
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
);
