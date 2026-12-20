/**
 * A look (design system spec 1, Variations): a brand, a typeface, corner radius, density and surfaces, and nothing else.
 * It becomes a stylesheet of token values only, for light and dark mode, made ahead of the page and checked as it is
 * made; and a logo, an SVG checked before it is kept. Pure functions, with no browser or Node API, so the gateway and
 * the form's live preview make the same stylesheet.
 */
import { brandTokens, checkBrandColor, normalHex, refusalOf } from './palette';

export const TYPEFACES = ['inter', 'redHat'] as const;
export const CORNER_RADII = ['sharp', 'patternfly', 'round'] as const;
export const DENSITIES = ['compact', 'default', 'roomy'] as const;
export const SURFACES_CHOICES = ['translucent', 'solid'] as const;

export interface Look {
  productName: string;
  /** The logo, as the SVG's text; without one the masthead shows the product name. */
  logo?: string;
  /** A copy of the logo for dark mode, checked as the logo is; without one the logo shows in both modes. */
  darkLogo?: string;
  brandColor: string;
  typeface: (typeof TYPEFACES)[number];
  cornerRadius: (typeof CORNER_RADII)[number];
  density: (typeof DENSITIES)[number];
  surfaces: (typeof SURFACES_CHOICES)[number];
}

/** Where the stylesheet applies: the page's root once it is shown in a look, and the same in dark mode, which comes after. */
export const LOOK_SELECTOR = 'html:root[data-look]';
export const LOOK_DARK_SELECTOR = 'html.pf-v6-theme-dark[data-look]';

/** Each typeface through PatternFly's two font-family tokens; code keeps Red Hat Mono. Both are bundled with the app. */
const TYPEFACE_TOKENS: Record<Look['typeface'], { body: string; heading: string }> = {
  inter: { body: '"Inter", Helvetica, Arial, sans-serif', heading: '"Inter", Helvetica, Arial, sans-serif' },
  redHat: { body: 'var(--pf-t--global--font--family--100)', heading: 'var(--pf-t--global--font--family--200)' },
};

/** PatternFly's corner radii, in px, that a look scales: tiny, small, medium and large. Sharp (0) and pill (999px) stay. */
const RADII: [token: string, px: number][] = [
  ['--pf-t--global--border--radius--100', 4],
  ['--pf-t--global--border--radius--200', 6],
  ['--pf-t--global--border--radius--300', 16],
  ['--pf-t--global--border--radius--400', 24],
];
const RADIUS_SCALE: Record<Look['cornerRadius'], number> = { sharp: 0.5, patternfly: 1, round: 1.5 };

/** The room inside containers (design system spec 4.5), as a share of PatternFly's padding. */
const PADDING_SCALE: Record<Look['density'], number> = { compact: 1, default: 1.1, roomy: 1.25 };

/** How opaque the surfaces are: the translucent glass, or solid, the same surfaces with the same edges and shadows. */
const GLASS_OPACITY: Record<Look['surfaces'], string> = { translucent: '72%', solid: '100%' };

/** What a look may set: these properties and nothing else, each with the form its value must take. */
const ALLOWED: [name: RegExp, value: RegExp][] = [
  [/^--pf-t--(global--(dark--)?(color--brand(--subtle)?|text--color--link|focus-ring--color)|chart--color--green)--\d{3}$/, /^#[0-9a-f]{6}$/],
  [/^--pf-t--global--font--family--(body|heading)$/, /^("Inter", Helvetica, Arial, sans-serif|var\(--pf-t--global--font--family--[12]00\))$/],
  [/^--pf-t--global--border--radius--[1-4]00$/, /^\d+(\.\d+)?px$/],
  [/^--app-padding--scale$/, /^\d(\.\d+)?$/],
  [/^--app-glass--opacity$/, /^\d{1,3}%$/],
];

/** The problems with a look's values, before any stylesheet is made: none when it may be kept. */
export function lookProblems(look: Partial<Look>): string[] {
  const problems: string[] = [];
  if (!look.productName?.trim()) problems.push('Product name is required');
  else if (look.productName.trim().length > 60) problems.push('Product name is at most 60 characters');
  const color = look.brandColor ? normalHex(look.brandColor) : undefined;
  if (!look.brandColor) problems.push('Brand color is required');
  else if (!color) problems.push(`Brand color must be a hex color, such as #0F766E: ${look.brandColor} is not one`);
  else {
    const check = checkBrandColor(color);
    if (check.failures.length) problems.push(`Brand color: ${refusalOf(check)}`);
  }
  if (!TYPEFACES.includes(look.typeface as Look['typeface'])) problems.push('Typeface is not one of the choices');
  if (!CORNER_RADII.includes(look.cornerRadius as Look['cornerRadius'])) problems.push('Corner radius is not one of the choices');
  if (!DENSITIES.includes(look.density as Look['density'])) problems.push('Density is not one of the choices');
  if (!SURFACES_CHOICES.includes(look.surfaces as Look['surfaces'])) problems.push('Surfaces is not one of the choices');
  if (look.logo !== undefined) problems.push(...logoProblems(look.logo));
  if (look.darkLogo !== undefined) problems.push(...logoProblems(look.darkLogo).map((p) => p.replace(/^Logo/, 'Dark logo')));
  return problems;
}

/** A stylesheet's declarations, in order, for light (with the palette's own dark tokens) and for dark mode. */
export function lookDeclarations(look: Look): { light: [string, string][]; dark: [string, string][] } {
  const tokens = brandTokens(look.brandColor);
  const light: [string, string][] = tokens.filter((t) => t.mode !== 'dark').map((t) => [t.name, t.value]);
  const dark: [string, string][] = tokens.filter((t) => t.mode === 'dark').map((t) => [t.name, t.value]);
  const type = TYPEFACE_TOKENS[look.typeface];
  light.push(['--pf-t--global--font--family--body', type.body], ['--pf-t--global--font--family--heading', type.heading]);
  for (const [token, px] of RADII) light.push([token, `${Math.round(px * RADIUS_SCALE[look.cornerRadius] * 10) / 10}px`]);
  light.push(['--app-padding--scale', String(PADDING_SCALE[look.density])], ['--app-glass--opacity', GLASS_OPACITY[look.surfaces]]);
  return { light, dark };
}

/** Whether a declaration is one a look may make: a token it sets, with a value of the form that token takes. */
export function allowedDeclaration(name: string, value: string): boolean {
  return ALLOWED.some(([n, v]) => n.test(name) && v.test(value));
}

/**
 * The look's stylesheet: token values only, light and dark, refused if the look has problems, and checked as it is made,
 * every declaration one a look may make.
 */
export function stylesheetOf(look: Look): string {
  const problems = lookProblems(look);
  if (problems.length) throw new LookError(problems);
  const { light, dark } = lookDeclarations({ ...look, brandColor: normalHex(look.brandColor)! });
  for (const [name, value] of [...light, ...dark]) if (!allowedDeclaration(name, value)) throw new LookError([`A look cannot set ${name}: ${value}`]);
  const block = (selector: string, declarations: [string, string][]) => `${selector} {\n${declarations.map(([n, v]) => `  ${n}: ${v};`).join('\n')}\n}\n`;
  return `/* ${look.productName.replace(/\*\//g, '')}'s look: token values only (design system spec 1, Variations). */\n${block(LOOK_SELECTOR, light)}${block(LOOK_DARK_SELECTOR, dark)}`;
}

export class LookError extends Error {
  constructor(readonly reasons: string[]) {
    super(reasons.join('; '));
  }
}

/** A logo's largest size. */
export const LOGO_BYTES = 100_000;

/**
 * The problems with a logo: it must be an SVG of at most 100 KB that holds nothing that runs or reaches outside it, no
 * script, event handler, foreign object, entity declaration, or reference other than to its own parts. Refused, not
 * cleaned: the person sees what it holds and brings one without it.
 */
export function logoProblems(svg: string): string[] {
  const problems: string[] = [];
  const bytes = new TextEncoder().encode(svg).length;
  if (bytes > LOGO_BYTES) problems.push(`Logo is ${Math.ceil(bytes / 1000)} KB: a logo is at most 100 KB`);
  const body = svg.replace(/^\uFEFF/, '').trim();
  const withoutProlog = body.replace(/^<\?xml[^>]*\?>\s*/i, '').replace(/^(<!--[\s\S]*?-->\s*)+/, '');
  if (!/^<svg[\s>]/i.test(withoutProlog) || !/<\/svg>$/i.test(body)) {
    problems.push('Logo must be an SVG');
    return problems;
  }
  const holds: [RegExp, string][] = [
    [/<!DOCTYPE|<!ENTITY/i, 'an entity declaration'],
    [/<script[\s>/]/i, 'a script'],
    [/<foreignObject[\s>/]/i, 'a foreign object'],
    [/\son[a-z]+\s*=/i, 'an event handler'],
    [/javascript:/i, 'a script address'],
    [/@import/i, 'a style import'],
    [/(?:\s|^)(?:xlink:)?href\s*=\s*["'](?!#)/i, 'a reference outside itself'],
    [/url\(\s*["']?(?!#)/i, 'a reference outside itself'],
    [/<(?:iframe|embed|object|audio|video)[\s>/]/i, 'embedded content'],
  ];
  for (const [pattern, what] of holds) {
    if (pattern.test(withoutProlog) && !problems.some((p) => p.endsWith(`holds ${what}`))) problems.push(`Logo holds ${what}`);
  }
  return problems.map((p) => (p.startsWith('Logo holds') ? `${p}: bring one without it` : p));
}
