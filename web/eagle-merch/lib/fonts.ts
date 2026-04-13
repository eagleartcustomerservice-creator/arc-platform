export interface DesignFont {
  family: string;
  displayName: string;
  weights: number[];
  category: 'sans-serif' | 'serif' | 'display' | 'handwriting' | 'monospace';
}

export const DESIGN_FONTS: DesignFont[] = [
  { family: 'Inter',            displayName: 'Inter',            weights: [400, 700], category: 'sans-serif'  },
  { family: 'Roboto',           displayName: 'Roboto',           weights: [400, 700], category: 'sans-serif'  },
  { family: 'Montserrat',       displayName: 'Montserrat',       weights: [400, 700], category: 'sans-serif'  },
  { family: 'Oswald',           displayName: 'Oswald',           weights: [400, 700], category: 'sans-serif'  },
  { family: 'Raleway',          displayName: 'Raleway',          weights: [400, 700], category: 'sans-serif'  },
  { family: 'Bebas Neue',       displayName: 'Bebas Neue',       weights: [400],      category: 'display'     },
  { family: 'Anton',            displayName: 'Anton',            weights: [400],      category: 'display'     },
  { family: 'Playfair Display', displayName: 'Playfair Display', weights: [400, 700], category: 'serif'       },
  { family: 'Lora',             displayName: 'Lora',             weights: [400, 700], category: 'serif'       },
  { family: 'Merriweather',     displayName: 'Merriweather',     weights: [400, 700], category: 'serif'       },
  { family: 'Pacifico',         displayName: 'Pacifico',         weights: [400],      category: 'handwriting' },
  { family: 'Dancing Script',   displayName: 'Dancing Script',   weights: [400, 700], category: 'handwriting' },
  { family: 'Lobster',          displayName: 'Lobster',          weights: [400],      category: 'handwriting' },
  { family: 'Permanent Marker', displayName: 'Permanent Marker', weights: [400],      category: 'handwriting' },
  { family: 'Source Code Pro',  displayName: 'Source Code Pro',  weights: [400, 700], category: 'monospace'   },
];

export const FONT_FAMILIES: string[] = DESIGN_FONTS.map((f) => f.family);

export interface ColorSwatch {
  name: string;
  hex: string;
}

export const COLOR_SWATCHES: ColorSwatch[] = [
  { name: 'Black',  hex: '#000000' },
  { name: 'White',  hex: '#FFFFFF' },
  { name: 'Red',    hex: '#EF4444' },
  { name: 'Blue',   hex: '#3B82F6' },
  { name: 'Green',  hex: '#22C55E' },
  { name: 'Orange', hex: '#F97316' },
  { name: 'Gold',   hex: '#EAB308' },
  { name: 'Navy',   hex: '#1E3A5F' },
  { name: 'Maroon', hex: '#7F1D1D' },
  { name: 'Gray',   hex: '#6B7280' },
];

/**
 * Google Fonts API URL that loads all DESIGN_FONTS at weights 400 and 700
 * (only the weights each font actually supports).
 */
export const GOOGLE_FONTS_URL: string = (() => {
  const families = DESIGN_FONTS.map((f) => {
    const weights = f.weights.join(';');
    const encoded = f.family.replace(/ /g, '+');
    return `family=${encoded}:wght@${weights}`;
  }).join('&');
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
})();
