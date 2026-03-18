-- 6-channel ink density for Epson sublimation printers (CMYK + Light Cyan + Light Magenta)
ALTER TABLE efos_ink_density_profiles ADD COLUMN light_cyan_limit REAL NOT NULL DEFAULT 0.85;
ALTER TABLE efos_ink_density_profiles ADD COLUMN light_magenta_limit REAL NOT NULL DEFAULT 0.86;

-- Update existing ChromaLux profiles with tuned Lc/Lm values
UPDATE efos_ink_density_profiles SET light_cyan_limit = 0.85, light_magenta_limit = 0.86
WHERE material_id IN (SELECT material_id FROM efos_sublimation_materials WHERE material_name LIKE 'ChromaLux%');
