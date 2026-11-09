// Generates every app icon and splash image from the logo glyph below.
// Usage: npm run icons   (rerun after changing the glyph or colors)
//
// The glyph: a receipt with a torn (zigzag) bottom edge, a QR finder pattern in the corner
// and printed lines. Holes are real (mask), so it works on any background and as a monochrome icon.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { Resvg } from '@resvg/resvg-js';

const root = path.resolve(import.meta.dirname, '..');

// glyph space: 64 × 84
const GLYPH_W = 64;
const GLYPH_H = 84;
const RECEIPT =
  'M6 0 H58 Q64 0 64 6 V76 L56 84 L48 76 L40 84 L32 76 L24 84 L16 76 L8 84 L0 76 V6 Q0 0 6 0 Z';
const MASK = `
  <path d="${RECEIPT}" fill="#fff"/>
  <rect x="8" y="10" width="24" height="24" rx="4" fill="#000"/>
  <rect x="12" y="14" width="16" height="16" rx="2" fill="#fff"/>
  <rect x="16" y="18" width="8" height="8" rx="1" fill="#000"/>
  <rect x="38" y="13" width="18" height="5" rx="2.5" fill="#000"/>
  <rect x="38" y="25" width="12" height="5" rx="2.5" fill="#000"/>
  <rect x="8" y="44" width="48" height="5" rx="2.5" fill="#000"/>
  <rect x="8" y="56" width="34" height="5" rx="2.5" fill="#000"/>`;

// palette «Чернила» (see src/lib/palette.generated.ts)
const INK = '#100E0C';
const PAPER = '#F2F0EC';
const PAPER_LIGHT = '#F9F6F3';
const INK_TEXT = '#1A1816';
// the expense red of the light palette: QRych Dev on iPhone, where the inverted icon was too easy to mistake
const RED = '#D03739';

/** SVG of a square canvas with an optional background and the glyph centered at the given height. */
function svg({ size = 1024, bg, fg, glyph }) {
  const scale = glyph / GLYPH_H;
  const x = (size - GLYPH_W * scale) / 2;
  const y = (size - glyph) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  ${bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : ''}
  <g transform="translate(${x} ${y}) scale(${scale})">
    <mask id="holes" maskUnits="userSpaceOnUse" x="0" y="0" width="${GLYPH_W}" height="${GLYPH_H}">${MASK}</mask>
    <rect width="${GLYPH_W}" height="${GLYPH_H}" fill="${fg}" mask="url(#holes)"/>
  </g>
</svg>`;
}

function write(file, opts) {
  const out = path.join(root, file);
  mkdirSync(path.dirname(out), { recursive: true });
  const png = new Resvg(svg(opts), { fitTo: { mode: 'original' } }).render().asPng();
  writeFileSync(out, png);
  console.log(file);
}

// Adaptive icons: the launcher masks a 1024 canvas to a shape; keep the glyph in the inner safe zone.
const SAFE = 500;

// QRych: light receipt on ink
write('assets/icon.png', { bg: INK, fg: PAPER, glyph: 600 });
write('assets/android-icon-foreground.png', { fg: PAPER, glyph: SAFE });
write('assets/android-icon-background.png', { bg: INK, fg: INK, glyph: 1 });
write('assets/android-icon-monochrome.png', { fg: '#FFFFFF', glyph: SAFE });
write('assets/favicon.png', { size: 48, bg: INK, fg: PAPER, glyph: 30 });

// splash: the glyph alone; the plugin paints the background per theme
write('assets/splash-icon.png', { fg: INK_TEXT, glyph: 900 });
write('assets/splash-icon-dark.png', { fg: PAPER, glyph: 900 });

// QRych Dev: inverted (ink receipt on paper), so the two apps never get mixed up
write('assets/dev/icon.png', { bg: PAPER_LIGHT, fg: INK_TEXT, glyph: 600 });
write('assets/dev/android-icon-foreground.png', { fg: INK_TEXT, glyph: SAFE });
write('assets/dev/android-icon-background.png', { bg: PAPER_LIGHT, fg: PAPER_LIGHT, glyph: 1 });
write('assets/dev/icon-ios.png', { bg: RED, fg: PAPER, glyph: 600 });

// the logo itself, for README and anything else
writeFileSync(path.join(root, 'assets/brand/logo.svg'), svg({ size: 140, bg: INK, fg: PAPER, glyph: 84 }));
console.log('assets/brand/logo.svg');
