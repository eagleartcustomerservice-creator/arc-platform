-- Migration 434: Merch Design Templates table + 25 seeds
-- Phase 5 — Merch Design Templates

CREATE TABLE IF NOT EXISTS merch_design_templates (
  template_id        TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  category           TEXT NOT NULL CHECK (category IN ('layout', 'themed')),
  subcategory        TEXT,
  description        TEXT,
  thumbnail_data_url TEXT,
  design_json        TEXT NOT NULL,
  product_types      TEXT NOT NULL DEFAULT 'all',
  sort_order         INTEGER NOT NULL DEFAULT 0,
  status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft', 'archived')),
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ── Layout Templates (sort_order 1–8) ────────────────────────────────────────

INSERT INTO merch_design_templates (template_id, name, category, subcategory, description, thumbnail_data_url, design_json, product_types, sort_order, status) VALUES
(
  'tmpl-layout-centered-logo',
  'Centered Logo',
  'layout',
  'logo',
  'Image placeholder centered with brand text below — great for logo-only merchandise.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"image","left":200,"top":100,"width":200,"height":200,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Your Logo Here","layerId":"img-center","layerName":"Logo Placeholder"}},{"type":"i-text","left":150,"top":320,"width":300,"height":60,"scaleX":1,"scaleY":1,"text":"YOUR BRAND","fontSize":48,"fontFamily":"Montserrat","fill":"#ffffff","textAlign":"center","fontWeight":"bold"}]}',
  'all',
  1,
  'active'
),
(
  'tmpl-layout-full-bleed',
  'Full Bleed Photo',
  'layout',
  'photo',
  'Single large photo placeholder spanning the full print area — ideal for bold photography.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"image","left":0,"top":0,"width":500,"height":700,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Your Photo Here","layerId":"img-full","layerName":"Full Bleed Photo"}}]}',
  'all',
  2,
  'active'
),
(
  'tmpl-layout-header-image',
  'Text Header + Image',
  'layout',
  'text-photo',
  'Large display text at top with a photo placeholder below — perfect for headline-first designs.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":50,"top":40,"width":400,"height":80,"scaleX":1,"scaleY":1,"text":"YOUR TEXT HERE","fontSize":56,"fontFamily":"Bebas Neue","fill":"#111111","textAlign":"center","fontWeight":"normal"},{"type":"image","left":75,"top":140,"width":350,"height":420,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Your Image Here","layerId":"img-header","layerName":"Header Image"}}]}',
  'all',
  3,
  'active'
),
(
  'tmpl-layout-split-lr',
  'Split Left/Right',
  'layout',
  'split',
  'Photo on the left half, text block on the right — clean editorial layout.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"image","left":0,"top":0,"width":250,"height":500,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Your Photo Here","layerId":"img-left","layerName":"Left Photo"}},{"type":"i-text","left":270,"top":180,"width":210,"height":140,"scaleX":1,"scaleY":1,"text":"YOUR MESSAGE","fontSize":36,"fontFamily":"Montserrat","fill":"#222222","textAlign":"left","fontWeight":"600"}]}',
  'all',
  4,
  'active'
),
(
  'tmpl-layout-circle-frame',
  'Circle Frame',
  'layout',
  'frame',
  'Centered square placeholder that will render as a circle mask — classic portrait style.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"image","left":150,"top":100,"width":200,"height":200,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Your Photo Here","layerId":"img-circle","layerName":"Circle Frame Photo","clipShape":"circle"}}]}',
  'all',
  5,
  'active'
),
(
  'tmpl-layout-bottom-banner',
  'Bottom Banner',
  'layout',
  'banner',
  'Full photo with a colored banner strip at the bottom containing white label text.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"image","left":0,"top":0,"width":500,"height":700,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Your Photo Here","layerId":"img-bg","layerName":"Background Photo"}},{"type":"rect","left":0,"top":600,"width":500,"height":100,"scaleX":1,"scaleY":1,"fill":"#1a1a2e","opacity":0.9},{"type":"i-text","left":50,"top":628,"width":400,"height":44,"scaleX":1,"scaleY":1,"text":"YOUR LABEL TEXT","fontSize":32,"fontFamily":"Montserrat","fill":"#ffffff","textAlign":"center","fontWeight":"bold"}]}',
  'all',
  6,
  'active'
),
(
  'tmpl-layout-diagonal',
  'Diagonal Split',
  'layout',
  'diagonal',
  'Photo background with a diagonal text overlay — dynamic and energetic.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"image","left":0,"top":0,"width":500,"height":700,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Your Photo Here","layerId":"img-diag","layerName":"Background Photo"}},{"type":"i-text","left":60,"top":280,"width":380,"height":80,"scaleX":1,"scaleY":1,"text":"YOUR TEXT","fontSize":64,"fontFamily":"Bebas Neue","fill":"#ffffff","textAlign":"center","fontWeight":"normal","angle":-10}]}',
  'all',
  7,
  'active'
),
(
  'tmpl-layout-grid-4',
  'Photo Grid 2×2',
  'layout',
  'grid',
  'Four equal photo placeholders in a 2×2 grid — great for collage designs.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"image","left":10,"top":10,"width":230,"height":230,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Photo 1","layerId":"img-grid-1","layerName":"Grid Photo 1"}},{"type":"image","left":260,"top":10,"width":230,"height":230,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Photo 2","layerId":"img-grid-2","layerName":"Grid Photo 2"}},{"type":"image","left":10,"top":260,"width":230,"height":230,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Photo 3","layerId":"img-grid-3","layerName":"Grid Photo 3"}},{"type":"image","left":260,"top":260,"width":230,"height":230,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Photo 4","layerId":"img-grid-4","layerName":"Grid Photo 4"}}]}',
  'all',
  8,
  'active'
);

-- ── Themed Templates (sort_order 9–25) ───────────────────────────────────────

INSERT INTO merch_design_templates (template_id, name, category, subcategory, description, thumbnail_data_url, design_json, product_types, sort_order, status) VALUES
(
  'tmpl-theme-birthday',
  'Birthday Celebration',
  'themed',
  'celebration',
  'Festive birthday template with colorful text and a photo placeholder.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":50,"top":60,"width":400,"height":80,"scaleX":1,"scaleY":1,"text":"HAPPY BIRTHDAY","fontSize":52,"fontFamily":"Pacifico","fill":"#ff4081","textAlign":"center","fontWeight":"normal"},{"type":"image","left":125,"top":160,"width":250,"height":280,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Birthday Photo","layerId":"img-bday","layerName":"Birthday Photo"}},{"type":"i-text","left":100,"top":460,"width":300,"height":50,"scaleX":1,"scaleY":1,"text":"Make a wish!","fontSize":28,"fontFamily":"Pacifico","fill":"#ff9800","textAlign":"center","fontWeight":"normal"}]}',
  'all',
  9,
  'active'
),
(
  'tmpl-theme-reunion',
  'Family Reunion',
  'themed',
  'family',
  'Clean family reunion template with year and group photo space.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":50,"top":50,"width":400,"height":70,"scaleX":1,"scaleY":1,"text":"FAMILY REUNION 2026","fontSize":40,"fontFamily":"Inter","fill":"#1a237e","textAlign":"center","fontWeight":"bold"},{"type":"image","left":100,"top":140,"width":300,"height":300,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Family Photo","layerId":"img-reunion","layerName":"Family Photo"}},{"type":"i-text","left":80,"top":460,"width":340,"height":50,"scaleX":1,"scaleY":1,"text":"Together We Are Stronger","fontSize":26,"fontFamily":"Inter","fill":"#3949ab","textAlign":"center","fontWeight":"normal","fontStyle":"italic"}]}',
  'all',
  10,
  'active'
),
(
  'tmpl-theme-company',
  'Corporate Brand',
  'themed',
  'corporate',
  'Professional corporate layout with logo placeholder and tagline.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"image","left":175,"top":80,"width":150,"height":150,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Company Logo","layerId":"img-corp","layerName":"Company Logo"}},{"type":"i-text","left":50,"top":250,"width":400,"height":60,"scaleX":1,"scaleY":1,"text":"COMPANY NAME","fontSize":44,"fontFamily":"Montserrat","fill":"#212121","textAlign":"center","fontWeight":"bold"},{"type":"i-text","left":100,"top":330,"width":300,"height":40,"scaleX":1,"scaleY":1,"text":"Your Tagline Here","fontSize":22,"fontFamily":"Montserrat","fill":"#616161","textAlign":"center","fontWeight":"300"}]}',
  'all',
  11,
  'active'
),
(
  'tmpl-theme-sports',
  'Sports Jersey',
  'themed',
  'sports',
  'Bold jersey-style template with large number and team name.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":100,"top":40,"width":300,"height":60,"scaleX":1,"scaleY":1,"text":"TEAM NAME","fontSize":42,"fontFamily":"Bebas Neue","fill":"#ffffff","textAlign":"center","fontWeight":"normal"},{"type":"i-text","left":75,"top":120,"width":350,"height":200,"scaleX":1,"scaleY":1,"text":"00","fontSize":180,"fontFamily":"Bebas Neue","fill":"#ffffff","textAlign":"center","fontWeight":"normal"},{"type":"i-text","left":100,"top":340,"width":300,"height":50,"scaleX":1,"scaleY":1,"text":"PLAYER NAME","fontSize":36,"fontFamily":"Bebas Neue","fill":"#ffd600","textAlign":"center","fontWeight":"normal"}]}',
  'all',
  12,
  'active'
),
(
  'tmpl-theme-wedding',
  'Wedding Elegance',
  'themed',
  'wedding',
  'Elegant wedding template with calligraphic title and photo.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":50,"top":50,"width":400,"height":70,"scaleX":1,"scaleY":1,"text":"Mr & Mrs","fontSize":52,"fontFamily":"Playfair Display","fill":"#4a148c","textAlign":"center","fontWeight":"normal","fontStyle":"italic"},{"type":"image","left":125,"top":140,"width":250,"height":300,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Wedding Photo","layerId":"img-wedding","layerName":"Wedding Photo"}},{"type":"i-text","left":80,"top":460,"width":340,"height":40,"scaleX":1,"scaleY":1,"text":"June 14, 2026","fontSize":24,"fontFamily":"Playfair Display","fill":"#6a1b9a","textAlign":"center","fontWeight":"normal","fontStyle":"italic"}]}',
  'all',
  13,
  'active'
),
(
  'tmpl-theme-pet',
  'Best Friend',
  'themed',
  'pet',
  'Fun pet template with photo placeholder and playful typography.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":50,"top":40,"width":400,"height":70,"scaleX":1,"scaleY":1,"text":"BEST FRIEND","fontSize":50,"fontFamily":"Lobster","fill":"#e64a19","textAlign":"center","fontWeight":"normal"},{"type":"image","left":100,"top":120,"width":300,"height":320,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Pet Photo","layerId":"img-pet","layerName":"Pet Photo"}},{"type":"i-text","left":80,"top":460,"width":340,"height":45,"scaleX":1,"scaleY":1,"text":"Fur Ever Loved","fontSize":30,"fontFamily":"Lobster","fill":"#bf360c","textAlign":"center","fontWeight":"normal"}]}',
  'all',
  14,
  'active'
),
(
  'tmpl-theme-memorial',
  'In Loving Memory',
  'themed',
  'memorial',
  'Respectful memorial template with dignified typography and portrait placeholder.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":80,"top":40,"width":340,"height":55,"scaleX":1,"scaleY":1,"text":"In Loving Memory","fontSize":38,"fontFamily":"Lora","fill":"#37474f","textAlign":"center","fontWeight":"normal","fontStyle":"italic"},{"type":"image","left":150,"top":110,"width":200,"height":240,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Portrait Photo","layerId":"img-memorial","layerName":"Memorial Portrait"}},{"type":"i-text","left":80,"top":370,"width":340,"height":50,"scaleX":1,"scaleY":1,"text":"Name Here","fontSize":32,"fontFamily":"Lora","fill":"#546e7a","textAlign":"center","fontWeight":"bold"},{"type":"i-text","left":80,"top":430,"width":340,"height":40,"scaleX":1,"scaleY":1,"text":"1940 – 2025","fontSize":24,"fontFamily":"Lora","fill":"#78909c","textAlign":"center","fontWeight":"normal"}]}',
  'all',
  15,
  'active'
),
(
  'tmpl-theme-graduation',
  'Graduation',
  'themed',
  'graduation',
  'Bold graduation template for class apparel and gifts.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":50,"top":50,"width":400,"height":80,"scaleX":1,"scaleY":1,"text":"CLASS OF 2026","fontSize":54,"fontFamily":"Anton","fill":"#1a237e","textAlign":"center","fontWeight":"normal"},{"type":"image","left":150,"top":150,"width":200,"height":220,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Graduate Photo","layerId":"img-grad","layerName":"Graduate Photo"}},{"type":"i-text","left":80,"top":390,"width":340,"height":50,"scaleX":1,"scaleY":1,"text":"Graduate Name","fontSize":34,"fontFamily":"Anton","fill":"#283593","textAlign":"center","fontWeight":"normal"}]}',
  'all',
  16,
  'active'
),
(
  'tmpl-theme-baby',
  'Welcome Baby',
  'themed',
  'baby',
  'Soft pastel baby announcement template with gentle script font.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":50,"top":50,"width":400,"height":70,"scaleX":1,"scaleY":1,"text":"WELCOME BABY","fontSize":46,"fontFamily":"Dancing Script","fill":"#f8bbd0","textAlign":"center","fontWeight":"bold"},{"type":"image","left":150,"top":140,"width":200,"height":220,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Baby Photo","layerId":"img-baby","layerName":"Baby Photo"}},{"type":"i-text","left":80,"top":380,"width":340,"height":50,"scaleX":1,"scaleY":1,"text":"Baby Name","fontSize":36,"fontFamily":"Dancing Script","fill":"#f48fb1","textAlign":"center","fontWeight":"normal"},{"type":"i-text","left":100,"top":440,"width":300,"height":40,"scaleX":1,"scaleY":1,"text":"Born: Month DD, 2026","fontSize":22,"fontFamily":"Dancing Script","fill":"#fce4ec","textAlign":"center","fontWeight":"normal"}]}',
  'all',
  17,
  'active'
),
(
  'tmpl-theme-holiday',
  'Merry Christmas',
  'themed',
  'holiday',
  'Festive holiday template with handwritten style and seasonal cheer.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":50,"top":50,"width":400,"height":80,"scaleX":1,"scaleY":1,"text":"MERRY CHRISTMAS","fontSize":44,"fontFamily":"Permanent Marker","fill":"#c62828","textAlign":"center","fontWeight":"normal"},{"type":"image","left":125,"top":150,"width":250,"height":280,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Holiday Photo","layerId":"img-holiday","layerName":"Holiday Photo"}},{"type":"i-text","left":80,"top":450,"width":340,"height":50,"scaleX":1,"scaleY":1,"text":"From Our Family to Yours","fontSize":26,"fontFamily":"Permanent Marker","fill":"#2e7d32","textAlign":"center","fontWeight":"normal"}]}',
  'all',
  18,
  'active'
),
(
  'tmpl-theme-patriotic',
  'Patriotic USA',
  'themed',
  'patriotic',
  'Bold red, white, and blue patriotic template.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":50,"top":60,"width":400,"height":120,"scaleX":1,"scaleY":1,"text":"USA","fontSize":120,"fontFamily":"Oswald","fill":"#b71c1c","textAlign":"center","fontWeight":"bold"},{"type":"i-text","left":80,"top":200,"width":340,"height":55,"scaleX":1,"scaleY":1,"text":"PROUD TO BE AMERICAN","fontSize":30,"fontFamily":"Oswald","fill":"#0d47a1","textAlign":"center","fontWeight":"bold"},{"type":"image","left":150,"top":270,"width":200,"height":200,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Your Photo Here","layerId":"img-patriotic","layerName":"Patriotic Photo"}}]}',
  'all',
  19,
  'active'
),
(
  'tmpl-theme-music',
  'Band / Music',
  'themed',
  'music',
  'Dark band-style template with bold display type.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":30,"top":60,"width":440,"height":90,"scaleX":1,"scaleY":1,"text":"BAND NAME","fontSize":72,"fontFamily":"Bebas Neue","fill":"#ffffff","textAlign":"center","fontWeight":"normal"},{"type":"image","left":100,"top":170,"width":300,"height":300,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Band Photo / Artwork","layerId":"img-music","layerName":"Band Photo"}},{"type":"i-text","left":80,"top":490,"width":340,"height":50,"scaleX":1,"scaleY":1,"text":"WORLD TOUR 2026","fontSize":32,"fontFamily":"Bebas Neue","fill":"#bdbdbd","textAlign":"center","fontWeight":"normal"}]}',
  'all',
  20,
  'active'
),
(
  'tmpl-theme-motivational',
  'Motivational Quote',
  'themed',
  'motivational',
  'Large inspirational quote with small attribution line.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":50,"top":120,"width":400,"height":200,"scaleX":1,"scaleY":1,"text":"The only way to do great work is to love what you do.","fontSize":38,"fontFamily":"Raleway","fill":"#212121","textAlign":"center","fontWeight":"300","fontStyle":"italic"},{"type":"i-text","left":150,"top":340,"width":200,"height":40,"scaleX":1,"scaleY":1,"text":"— Steve Jobs","fontSize":22,"fontFamily":"Raleway","fill":"#757575","textAlign":"right","fontWeight":"normal"}]}',
  'all',
  21,
  'active'
),
(
  'tmpl-theme-vintage',
  'Vintage Retro',
  'themed',
  'vintage',
  'Warm-toned retro template with serif typography.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"i-text","left":80,"top":40,"width":340,"height":60,"scaleX":1,"scaleY":1,"text":"EST. 1985","fontSize":36,"fontFamily":"Playfair Display","fill":"#795548","textAlign":"center","fontWeight":"bold"},{"type":"image","left":125,"top":120,"width":250,"height":280,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Vintage Photo","layerId":"img-vintage","layerName":"Vintage Photo"}},{"type":"i-text","left":60,"top":420,"width":380,"height":55,"scaleX":1,"scaleY":1,"text":"ORIGINAL SINCE DAY ONE","fontSize":32,"fontFamily":"Playfair Display","fill":"#a1887f","textAlign":"center","fontWeight":"bold"}]}',
  'all',
  22,
  'active'
),
(
  'tmpl-theme-nature',
  'Nature Minimal',
  'themed',
  'nature',
  'Full bleed nature photo with a clean minimal text overlay.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"image","left":0,"top":0,"width":500,"height":700,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Nature Photo","layerId":"img-nature","layerName":"Nature Photo"}},{"type":"i-text","left":50,"top":580,"width":400,"height":55,"scaleX":1,"scaleY":1,"text":"Into the Wild","fontSize":38,"fontFamily":"Inter","fill":"#ffffff","textAlign":"center","fontWeight":"300","fontStyle":"italic"}]}',
  'all',
  23,
  'active'
),
(
  'tmpl-theme-abstract',
  'Abstract Geometric',
  'themed',
  'abstract',
  'Bold geometric shapes with layered text for a modern abstract look.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"rect","left":0,"top":0,"width":500,"height":700,"scaleX":1,"scaleY":1,"fill":"#1a1a2e"},{"type":"rect","left":300,"top":0,"width":200,"height":350,"scaleX":1,"scaleY":1,"fill":"#e94560","opacity":0.8},{"type":"rect","left":0,"top":350,"width":250,"height":350,"scaleX":1,"scaleY":1,"fill":"#0f3460","opacity":0.9},{"type":"i-text","left":40,"top":140,"width":360,"height":90,"scaleX":1,"scaleY":1,"text":"BOLD\nDESIGN","fontSize":60,"fontFamily":"Montserrat","fill":"#ffffff","textAlign":"left","fontWeight":"900"},{"type":"i-text","left":40,"top":260,"width":300,"height":40,"scaleX":1,"scaleY":1,"text":"YOUR TAGLINE HERE","fontSize":22,"fontFamily":"Montserrat","fill":"#e0e0e0","textAlign":"left","fontWeight":"300"}]}',
  'all',
  24,
  'active'
),
(
  'tmpl-theme-minimal',
  'Clean Minimal',
  'themed',
  'minimal',
  'Clean white-space design with thin accent lines and light typography.',
  NULL,
  '{"version":"5.3.0","objects":[{"type":"rect","left":50,"top":80,"width":400,"height":2,"scaleX":1,"scaleY":1,"fill":"#bdbdbd"},{"type":"i-text","left":50,"top":110,"width":400,"height":60,"scaleX":1,"scaleY":1,"text":"YOUR NAME","fontSize":42,"fontFamily":"Inter","fill":"#212121","textAlign":"center","fontWeight":"300"},{"type":"i-text","left":80,"top":185,"width":340,"height":36,"scaleX":1,"scaleY":1,"text":"A SIMPLE STATEMENT","fontSize":20,"fontFamily":"Inter","fill":"#9e9e9e","textAlign":"center","fontWeight":"300","charSpacing":200},{"type":"rect","left":50,"top":238,"width":400,"height":2,"scaleX":1,"scaleY":1,"fill":"#bdbdbd"},{"type":"image","left":150,"top":270,"width":200,"height":220,"scaleX":1,"scaleY":1,"src":"","data":{"placeholder":true,"label":"Your Image Here","layerId":"img-minimal","layerName":"Minimal Image"}}]}',
  'all',
  25,
  'active'
);
