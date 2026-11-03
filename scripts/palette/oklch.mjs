// Palette definition in OKLCH + conversion to sRGB hex + WCAG contrast.
// OKLCH: L = perceived lightness (0..1), C = chroma (colorfulness), h = hue angle.
// Equal L looks equally heavy, which is why category colors share one L and C.

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function oklchToLinear(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const [l, m, s] = [l_ ** 3, m_ ** 3, s_ ** 3];
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** OKLCH -> "#RRGGBB"; out-of-gamut colors lose chroma until they fit (hue and lightness kept). */
export function oklch(L, C, h) {
  let c = C;
  let rgb = oklchToLinear(L, c, h);
  while (rgb.some((v) => v < -1e-4 || v > 1 + 1e-4) && c > 0) {
    c -= 0.002;
    rgb = oklchToLinear(L, c, h);
  }
  const hex = rgb.map((v) => Math.round(Math.min(1, Math.max(0, fromLinear(v))) * 255).toString(16).padStart(2, '0'));
  return ('#' + hex.join('')).toUpperCase();
}

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio, 1..21 */
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

// ---------- definition ----------

/** Lightness ladder of the neutrals; the base only adds a faint hue (warm, cool, blue). */
const NEUTRAL = {
  dark: { bg: 0.165, surface: 0.205, surfaceAlt: 0.245, pressed: 0.285, border: 0.27, text: 0.955, muted: 0.72, faint: 0.56 },
  light: { bg: 0.975, surface: 1, surfaceAlt: 0.945, pressed: 0.915, border: 0.905, text: 0.21, muted: 0.5, faint: 0.66 },
};

/** accent: null = monochrome, the text color itself is the accent */
export const BASES = {
  ink: { hue: 75, chroma: 0.005, accent: null },
  indigo: { hue: 280, chroma: 0.012, accent: { h: 278, dark: [0.7, 0.14], light: [0.52, 0.18] } },
  slate: { hue: 245, chroma: 0.016, accent: { h: 238, dark: [0.72, 0.12], light: [0.54, 0.14] } },
};

/** [L, C, h] — money, states and weekend days in the list, shared by all bases (weekend: calm blue, never red or green) */
const SEMANTIC = {
  dark: { expense: [0.71, 0.16, 24], income: [0.76, 0.14, 155], warning: [0.81, 0.13, 78], danger: [0.66, 0.19, 25], weekend: [0.74, 0.1, 262] },
  light: { expense: [0.57, 0.19, 25], income: [0.55, 0.14, 152], warning: [0.55, 0.13, 70], danger: [0.53, 0.2, 25], weekend: [0.53, 0.13, 262] },
};

/** Hue per root category, picked by association (groceries green, transport blue...). null = neutral. */
export const CATEGORY_HUES = {
  food: 145, cafe: 55, housing: 225, subs: 275, household: 200, transport: 250, health: 180, things: 330, fun: 300, gifts: 345,
  // spare hues: only to pick for a section of one's own
  'spare.rose': 5, 'spare.coral': 30, 'spare.amber': 75, 'spare.olive': 95, 'spare.lime': 125,
  other: null,
  'income.salary': 155, 'income.scholarship': 85, 'income.family': 20, 'income.deposit': 230, 'income.other': null,
};
/** [L, C] of the category color (bars, charts) and of its tint (emoji tile background) */
const CATEGORY_LC = { dark: { color: [0.74, 0.11], tint: [0.29, 0.04] }, light: { color: [0.62, 0.12], tint: [0.945, 0.03] } };

export function buildBase(key, mode) {
  const base = BASES[key];
  const p = {};
  for (const [k, L] of Object.entries(NEUTRAL[mode])) {
    p[k] = oklch(L, k === 'surface' && mode === 'light' ? 0 : base.chroma, base.hue);
  }
  if (base.accent) {
    const [L, C] = base.accent[mode];
    p.accent = oklch(L, C, base.accent.h);
    // dark-theme accents are light colors: dark text on them reads far better than white
    p.onAccent = mode === 'dark' ? p.bg : '#FFFFFF';
  } else {
    p.accent = p.text;
    p.onAccent = p.bg;
  }
  for (const [k, [L, C, h]] of Object.entries(SEMANTIC[mode])) p[k] = oklch(L, C, h);
  return p;
}

export function buildCategories(mode) {
  const { color, tint } = CATEGORY_LC[mode];
  return Object.fromEntries(
    Object.entries(CATEGORY_HUES).map(([k, h]) => [
      k,
      { color: oklch(color[0], h == null ? 0 : color[1], h ?? 0), tint: oklch(tint[0], h == null ? 0 : tint[1], h ?? 0) },
    ]),
  );
}
