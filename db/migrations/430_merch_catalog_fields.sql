-- Migration 430: Merch Catalog Display Fields + Price Seeds
-- Adds display_price_cents, customer_description, and display_image_url to
-- efos_garment_templates, then seeds prices and descriptions for all existing templates.

ALTER TABLE efos_garment_templates ADD COLUMN display_price_cents INTEGER DEFAULT 1299;
ALTER TABLE efos_garment_templates ADD COLUMN customer_description TEXT;
ALTER TABLE efos_garment_templates ADD COLUMN display_image_url TEXT;

-- ── Garment prices by garment_type ────────────────────────────────────────────

UPDATE efos_garment_templates SET
  display_price_cents = 2499,
  customer_description = 'Full all-over sublimation print on 100% polyester. Vivid colors that last wash after wash.'
WHERE garment_type = 't_shirt';

UPDATE efos_garment_templates SET
  display_price_cents = 2799,
  customer_description = 'Long sleeve all-over sublimation print on 100% polyester. Great for layering or year-round wear.'
WHERE garment_type = 'long_sleeve';

UPDATE efos_garment_templates SET
  display_price_cents = 3999,
  customer_description = 'Pullover hoodie with all-over sublimation including hood and kangaroo pocket. Cozy meets custom.'
WHERE garment_type = 'hoodie';

UPDATE efos_garment_templates SET
  display_price_cents = 1999,
  customer_description = 'Athletic tank top with full-body sublimation print. Lightweight and breathable polyester.'
WHERE garment_type = 'tank_top';

UPDATE efos_garment_templates SET
  display_price_cents = 2999,
  customer_description = 'Full-length leggings with all-over sublimation. High waistband, compression fit polyester.'
WHERE garment_type = 'leggings';

UPDATE efos_garment_templates SET
  display_price_cents = 2499,
  customer_description = 'Athletic shorts with all-over sublimation print. Lightweight 100% polyester performance fabric.'
WHERE garment_type = 'shorts';

UPDATE efos_garment_templates SET
  display_price_cents = 2999,
  customer_description = 'Athletic joggers with all-over sublimation, ribbed cuffs, and elastic waistband. All polyester.'
WHERE garment_type = 'joggers';

UPDATE efos_garment_templates SET
  display_price_cents = 2499,
  customer_description = 'Sports bra with all-over sublimation, moisture-wicking polyester, and racerback styling.'
WHERE garment_type = 'sports_bra';

UPDATE efos_garment_templates SET
  display_price_cents = 1499,
  customer_description = 'Crew socks with full sublimation print on 100% polyester. Fun, colorful, and custom.'
WHERE garment_type = 'socks';

UPDATE efos_garment_templates SET
  display_price_cents = 1999,
  customer_description = 'Tote bag with all-over sublimation on both front and back panels. Durable polyester fabric.'
WHERE garment_type = 'tote_bag';

-- ── Novelty prices by template_id ─────────────────────────────────────────────

-- Drinkware
UPDATE efos_garment_templates SET
  display_price_cents = 1299,
  customer_description = 'Classic 11oz ceramic coffee mug with full-wrap sublimation print. Dishwasher safe.'
WHERE template_id = 'tmpl-mug-11oz';

UPDATE efos_garment_templates SET
  display_price_cents = 1499,
  customer_description = 'Oversized 15oz ceramic coffee mug with full-wrap sublimation print. Dishwasher safe.'
WHERE template_id = 'tmpl-mug-15oz';

UPDATE efos_garment_templates SET
  display_price_cents = 2499,
  customer_description = '20oz skinny tumbler with full-wrap sublimation on coated stainless steel. Fits most cup holders.'
WHERE template_id = 'tmpl-tumbler-20oz';

UPDATE efos_garment_templates SET
  display_price_cents = 2999,
  customer_description = '30oz tumbler with full-wrap sublimation on coated stainless steel. Double-wall insulated.'
WHERE template_id = 'tmpl-tumbler-30oz';

UPDATE efos_garment_templates SET
  display_price_cents = 1299,
  customer_description = '12oz kids cup with full-wrap sublimation on polymer-coated substrate. BPA-free friendly.'
WHERE template_id = 'tmpl-kids-cup';

UPDATE efos_garment_templates SET
  display_price_cents = 1499,
  customer_description = '16oz pint glass with full-wrap sublimation on coated polymer substrate. Perfect for parties.'
WHERE template_id = 'tmpl-pint-glass';

UPDATE efos_garment_templates SET
  display_price_cents = 2499,
  customer_description = 'Wine tumbler with full-wrap sublimation on coated stainless steel. Stemless, insulated design.'
WHERE template_id = 'tmpl-wine-tumbler';

UPDATE efos_garment_templates SET
  display_price_cents = 2999,
  customer_description = 'Water bottle with full-wrap sublimation on coated stainless steel. Double-wall insulated, leak-proof lid.'
WHERE template_id = 'tmpl-water-bottle';

-- Home & Décor
UPDATE efos_garment_templates SET
  display_price_cents = 1299,
  customer_description = 'Custom mouse pad with edge-to-edge sublimation print on soft polyester surface. Non-slip rubber base.'
WHERE template_id = 'tmpl-mouse-pad';

UPDATE efos_garment_templates SET
  display_price_cents = 999,
  customer_description = 'Round hardboard coaster with full-face sublimation. Scratch-resistant, cork-backed, set of 1.'
WHERE template_id = 'tmpl-coaster-round';

UPDATE efos_garment_templates SET
  display_price_cents = 999,
  customer_description = 'Square hardboard coaster with full-face sublimation. Scratch-resistant, cork-backed, set of 1.'
WHERE template_id = 'tmpl-coaster-square';

UPDATE efos_garment_templates SET
  display_price_cents = 799,
  customer_description = '4-inch ceramic tile with full-face sublimation print. Smooth glaze finish, wall or countertop display.'
WHERE template_id = 'tmpl-tile-4';

UPDATE efos_garment_templates SET
  display_price_cents = 1099,
  customer_description = '6-inch ceramic tile with full-face sublimation print. Smooth glaze finish, wall or countertop display.'
WHERE template_id = 'tmpl-tile-6';

UPDATE efos_garment_templates SET
  display_price_cents = 1299,
  customer_description = 'Round ceramic ornament with full-face sublimation print. Includes ribbon hanger. Great for gifts.'
WHERE template_id = 'tmpl-ornament';

UPDATE efos_garment_templates SET
  display_price_cents = 2499,
  customer_description = '252-piece jigsaw puzzle with full-face sublimation on hardboard. Finished size 14"x20".'
WHERE template_id = 'tmpl-puzzle-252';

-- Accessories
UPDATE efos_garment_templates SET
  display_price_cents = 1499,
  customer_description = 'Custom phone case with full-face sublimation on polymer substrate. Slim, lightweight protection.'
WHERE template_id = 'tmpl-phone-case';

UPDATE efos_garment_templates SET
  display_price_cents = 799,
  customer_description = 'Round keychain with full-face sublimation on polymer substrate. Metal split ring included.'
WHERE template_id = 'tmpl-keychain';

UPDATE efos_garment_templates SET
  display_price_cents = 1299,
  customer_description = 'Custom license plate with full-face sublimation on hardboard. Standard US size 6"x12".'
WHERE template_id = 'tmpl-license-plate';

UPDATE efos_garment_templates SET
  display_price_cents = 2499,
  customer_description = '16"x16" pillow cover with all-over sublimation on polyester. Insert not included. Zipper closure.'
WHERE template_id = 'tmpl-pillow-16';

UPDATE efos_garment_templates SET
  display_price_cents = 1999,
  customer_description = 'Garden flag with full-face sublimation on polyester. Size 12"x18". Stakes not included.'
WHERE template_id = 'tmpl-garden-flag';
