/**
 * A brand's palette from one color (design system spec 1, Variations): the chosen color is the light mode's default,
 * brand step 200, and every other step keeps its hue and moves in OKLCH lightness, so the steps look evenly spaced
 * whatever the hue. Each step sits at a fixed lightness, or, for the darker light-mode steps, a fixed distance below the
 * default, and takes a fixed share of the color's chroma, reduced further only as far as it must to stay displayable.
 * The steps were fixed once by fitting the Tapestry and Medidata ramps chosen by eye; both brands are now derived here.
 *
 * Every pair the spec names under Contrast is checked against WCAG AA, and a color any pair fails is refused with the
 * nearest color of the same hue, in lightness, that passes them all. Pure functions, with no browser or Node API, so the
 * gateway checks and the form's live preview derive the same values.
 */

export interface Oklch {
  /** Perceptual lightness, 0 to 1. */
  l: number;
  /** Chroma, from 0 for a gray. */
  c: number;
  /** Hue in degrees. */
  h: number;
}

type Rgb = [number, number, number];

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** A hex color as #rrggbb, lower case, or undefined if it is not one: #rgb and #rrggbb, with or without the #. */
export function normalHex(value: string): string | undefined {
  const m = HEX.exec(value.trim());
  if (!m) return undefined;
  const digits = m[1].length === 3 ? [...m[1]].map((d) => d + d).join('') : m[1];
  return `#${digits.toLowerCase()}`;
}

function rgbOf(hex: string): Rgb {
  const h = normalHex(hex);
  if (!h) throw new Error(`Not a hex color: ${hex}`);
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** The color in OKLCH (Björn Ottosson's OKLab, in polar form). */
export function oklchOf(hex: string): Oklch {
  const [r, g, b] = rgbOf(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}

function linearOf({ l: L, c, h }: Oklch): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const displayable = (rgb: Rgb) => rgb.every((v) => v >= -1e-7 && v <= 1 + 1e-7);

/** The color with its chroma reduced only as far as it must be to be displayable in sRGB, its lightness and hue kept. */
export function inGamut(color: Oklch): Oklch {
  const l = Math.min(1, Math.max(0, color.l));
  if (displayable(linearOf({ ...color, l }))) return { ...color, l };
  let lo = 0;
  let hi = color.c;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (displayable(linearOf({ l, c: mid, h: color.h }))) lo = mid;
    else hi = mid;
  }
  return { l, c: lo, h: color.h };
}

/** The color as #rrggbb, brought into gamut first. */
export function hexOf(color: Oklch): string {
  const rgb = linearOf(inGamut(color));
  return `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, fromLinear(v))) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = rgbOf(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio between two colors, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => p - q);
  return (y + 0.05) / (x + 0.05);
}

/**
 * The palette's steps: where each sits in lightness and how much of the color's chroma it takes. `below` is a distance
 * under the default's lightness; `at` is a fixed lightness. Fitted to the Tapestry and Medidata ramps chosen by eye.
 */
export const STEPS = {
  /** Light mode. */
  step100: { at: 0.626, chroma: 0.97 },
  step300: { below: 0.06, chroma: 0.9 },
  step400: { below: 0.124, chroma: 0.78 },
  step500: { below: 0.194, chroma: 0.66 },
  subtle100: { at: 0.95, chroma: 0.23 },
  subtle200: { at: 0.888, chroma: 0.49 },
  /** Dark mode: its default, step 100, and lighter steps; its subtle tints are dark. */
  dark100: { at: 0.76, chroma: 1.09 },
  dark200: { at: 0.83, chroma: 0.81 },
  dark300: { at: 0.902, chroma: 0.5 },
  darkSubtle100: { at: 0.292, chroma: 0.54 },
  darkSubtle200: { at: 0.366, chroma: 0.7 },
} as const satisfies Record<string, { at: number; chroma: number } | { below: number; chroma: number }>;

export type Step = keyof typeof STEPS;

/** Every step of the palette from the one color, which is the light default as given. */
export type Palette = Record<Step | 'default', string>;

export function paletteOf(color: string): Palette {
  const base = normalHex(color);
  if (!base) throw new Error(`Not a hex color: ${color}`);
  const { l, c, h } = oklchOf(base);
  const steps = Object.entries(STEPS).map(([step, s]) => [step, hexOf({ l: 'at' in s ? s.at : l - s.below, c: c * s.chroma, h })]);
  return { default: base, ...Object.fromEntries(steps) } as Palette;
}

/** A palette token's value, in the shape the catalog holds a brand's tokens (packs/patternfly/catalog/tokens.json). */
export interface BrandToken {
  name: string;
  value: string;
  mode?: 'light' | 'dark';
}

const g = '--pf-t--global';
const chart = '--pf-t--chart--color--green';

/** Which step each of PatternFly's brand tokens takes (design system spec 1, Brand color), in the catalog's order. */
const TOKEN_STEPS: [name: string, step: keyof Palette, mode?: 'light' | 'dark'][] = [
  [`${g}--color--brand--100`, 'step100'],
  [`${g}--color--brand--200`, 'default'],
  [`${g}--color--brand--300`, 'step300'],
  [`${g}--color--brand--400`, 'step400'],
  [`${g}--color--brand--500`, 'step500'],
  [`${g}--color--brand--subtle--100`, 'subtle100'],
  [`${g}--color--brand--subtle--200`, 'subtle200'],
  [`${g}--color--brand--subtle--300`, 'step100'],
  [`${g}--color--brand--subtle--400`, 'default'],
  [`${g}--text--color--link--100`, 'default'],
  [`${g}--text--color--link--200`, 'step300'],
  [`${g}--text--color--link--250`, 'step400'],
  [`${g}--focus-ring--color--100`, 'default'],
  [`${g}--focus-ring--color--200`, 'step300'],
  [`${g}--dark--color--brand--100`, 'dark100'],
  [`${g}--dark--color--brand--200`, 'dark200'],
  [`${g}--dark--color--brand--300`, 'dark300'],
  [`${g}--dark--color--brand--subtle--100`, 'darkSubtle100'],
  [`${g}--dark--color--brand--subtle--200`, 'darkSubtle200'],
  [`${g}--dark--color--brand--subtle--300`, 'dark100'],
  [`${g}--dark--text--color--link--100`, 'dark200'],
  [`${g}--dark--text--color--link--200`, 'dark300'],
  [`${g}--dark--focus-ring--color--100`, 'dark100'],
  // Charts that run a ramp: lightest first in light mode, darkest first against the dark surface.
  [`${chart}--100`, 'dark200', 'light'],
  [`${chart}--200`, 'dark100', 'light'],
  [`${chart}--300`, 'step100', 'light'],
  [`${chart}--400`, 'default', 'light'],
  [`${chart}--500`, 'step400', 'light'],
  [`${chart}--100`, 'default', 'dark'],
  [`${chart}--200`, 'step100', 'dark'],
  [`${chart}--300`, 'dark100', 'dark'],
  [`${chart}--400`, 'dark200', 'dark'],
  [`${chart}--500`, 'dark300', 'dark'],
];

/** The brand's palette tokens, as the catalog holds them. */
export function brandTokens(color: string): BrandToken[] {
  const palette = paletteOf(color);
  return TOKEN_STEPS.map(([name, step, mode]) => ({ name, value: palette[step], ...(mode ? { mode } : {}) }));
}

/** PatternFly's surfaces and texts the brand's colors meet, in each mode (PatternFly 6, its gray palette). */
export const SURFACES = {
  white: '#ffffff',
  /** The light secondary background, gray 10: the chrome, the darker of the light surfaces. */
  secondary: '#f2f2f2',
  /** The dark mode's darkest surface, gray 95. */
  darkest: '#151515',
  /** The dark mode's primary background, gray 80: cards, the lightest of the dark surfaces. */
  darkCard: '#292929',
  /** The dark text PatternFly puts on brand fills in dark mode, gray 90. */
  darkText: '#1f1f1f',
} as const;

export interface ContrastPair {
  /** Which mode the pair is seen in. */
  mode: 'light' | 'dark';
  /** The pair as the person reads it, such as "The default against white". */
  pair: string;
  ratio: number;
  /** The ratio WCAG AA needs: 4.5 for text and the focus ring's job, 3 for an icon. */
  needs: number;
}

/** Every pair the spec names under Contrast, for the palette from this color. */
export function contrastPairs(color: string): ContrastPair[] {
  const p = paletteOf(color);
  const pair = (mode: 'light' | 'dark', name: string, a: string, b: string, needs: number): ContrastPair => ({ mode, pair: name, ratio: contrast(a, b), needs });
  return [
    pair('light', 'The color against white', p.default, SURFACES.white, 4.5),
    pair('light', 'The color against the secondary background', p.default, SURFACES.secondary, 4.5),
    pair('light', 'White text on the color', SURFACES.white, p.default, 4.5),
    pair('light', 'A link on hover against the secondary background', p.step300, SURFACES.secondary, 4.5),
    pair('light', 'The brand icon against the secondary background', p.default, SURFACES.secondary, 3),
    pair('dark', "Dark mode's color against the darkest surface", p.dark100, SURFACES.darkest, 4.5),
    pair('dark', "Dark text on dark mode's color", SURFACES.darkText, p.dark100, 4.5),
    pair('dark', 'A link in dark mode against a card', p.dark200, SURFACES.darkCard, 4.5),
    pair('dark', 'A link on hover in dark mode against a card', p.dark300, SURFACES.darkCard, 4.5),
    pair('dark', 'The brand icon in dark mode against a card', p.dark200, SURFACES.darkCard, 3),
  ];
}

export interface ColorCheck {
  color: string;
  /** The pairs it fails, each with its ratio; none when the color passes. */
  failures: ContrastPair[];
  /** When it fails: the color of the same hue nearest to it in lightness that passes every pair. */
  nearest?: string;
}

const passes = (color: string) => contrastPairs(color).every((p) => p.ratio >= p.needs);

/**
 * Checks a brand color against every pair, and where it fails offers the nearest that passes: the same hue and chroma,
 * as near in lightness as can be, searched outward from the color's own lightness in steps of a thousandth.
 */
export function checkBrandColor(value: string): ColorCheck {
  const color = normalHex(value);
  if (!color) throw new Error(`Not a hex color: ${value}`);
  const failures = contrastPairs(color).filter((p) => p.ratio < p.needs);
  if (!failures.length) return { color, failures };
  const { l, c, h } = oklchOf(color);
  for (let d = 0.001; d <= 1; d += 0.001) {
    for (const candidateL of [l - d, l + d]) {
      if (candidateL <= 0 || candidateL >= 1) continue;
      const candidate = hexOf({ l: candidateL, c, h });
      if (candidate !== color && passes(candidate)) return { color, failures, nearest: candidate };
    }
  }
  return { color, failures };
}

/**
 * The refusal's words for a failing color: each pair it fails with its ratio and what it needs, then the nearest that
 * passes. A color that fails only light mode's pairs is too light, since those pairs set how light the default may be.
 */
export function refusalOf(check: ColorCheck): string {
  const pairs = check.failures.map((f) => `${f.pair[0].toLowerCase()}${f.pair.slice(1)} is ${f.ratio.toFixed(2)}:1, under ${f.needs}:1`).join('; ');
  const tooLight = check.failures.every((f) => f.mode === 'light');
  const nearest = check.nearest ? ` ${check.nearest.toUpperCase()} is the nearest that passes.` : '';
  return `${check.color.toUpperCase()} ${tooLight ? 'is too light' : 'does not hold WCAG AA'}: ${pairs}.${nearest}`;
}
