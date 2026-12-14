/**
 * Product identity shown in the chrome. The name is configuration, not code
 * (design system spec, section 4.1).
 */

/** An image file in public/brand, with an optional variant for dark mode (design system spec 4.1, Brand logo). */
export interface BrandImage {
  light: string;
  dark?: string;
  /** The logo link's accessible name, beginning with the words the logo shows. Without it, the link is named for the product. */
  name?: string;
}

export const product = {
  name: 'LS&H Ecosystem',
  homeHref: '#/',
  /**
   * The masthead's logo: the parent brand's own approved SVG in public/brand, Medidata's wordmark. The platform never redraws, retypes or recolors it; the dark file is the same paths reversed to white.
   * Until the file is there, or if it cannot be loaded, the masthead shows the name as text. Without a dark file the light one
   * shows in both modes. The link is named for the brand, then the product, so it begins with the word the logo shows.
   */
  logo: { light: 'brand/medidata-logo.svg', dark: 'brand/medidata-logo-dark.svg', name: 'Medidata LS&H Ecosystem' } satisfies BrandImage,
} as const;
