/**
 * Product identity shown in the chrome: the brand the page's world is shown in (design system spec 1, Brands). The
 * names and files are configuration, not code; which brand applies is the world's (platform spec 3.1, Namespace).
 */

/** An image file in public/brand, with an optional variant for dark mode (design system spec 4.1, Brand logo). */
export interface BrandImage {
  light: string;
  dark?: string;
  /** The logo link's accessible name, beginning with the words the logo shows. Without it, the link is named for the product. */
  name?: string;
  /** Its height as a share of the masthead's logo height, where the brand sets it smaller: 0.8 is 20% smaller. */
  scale?: number;
}

export interface Brand {
  /** The key a world names it by, the same as its palette's in the catalog and its data-brand in brand.css. */
  key: string;
  /** The product name: the masthead's text where there is no logo, the sign-in page's title and the chat's name. */
  name: string;
  /**
   * The masthead's logo. Until the file is there, or if it cannot be loaded, the masthead shows the name as text. Without
   * a dark file the light one shows in both modes.
   */
  logo?: BrandImage;
}

/** The platform's own brand, for a world that names none, or one not held here. */
export const PLATFORM_BRAND = 'tapestry';

export const brands: Record<string, Brand> = {
  /**
   * Tapestry's wordmark: "Tapestry" drawn from Inter SemiBold's outlines, set tight and spaced by eye, by
   * scripts/tapestry-wordmark.py; the dark file is the same outlines in white. It sits at 80% of the logo height.
   */
  tapestry: {
    key: 'tapestry',
    name: 'Tapestry',
    logo: { light: 'brand/tapestry-wordmark.svg', dark: 'brand/tapestry-wordmark-dark.svg', name: 'Tapestry', scale: 0.8 },
  },
  /**
   * Medidata's own approved SVG, its wordmark. The platform never redraws, retypes or recolors it; the dark file is the
   * same paths reversed to white. The link is named for the brand, then the product, so it begins with the word the logo shows.
   */
  medidata: {
    key: 'medidata',
    name: 'LS&H Ecosystem',
    logo: { light: 'brand/medidata-logo.svg', dark: 'brand/medidata-logo-dark.svg', name: 'Medidata LS&H Ecosystem' },
  },
};

/** The brand in force: the platform's own until the page's world is read. */
export const product: { name: string; homeHref: string; logo?: BrandImage; brand: string } = {
  name: brands[PLATFORM_BRAND].name,
  homeHref: '#/',
  logo: brands[PLATFORM_BRAND].logo,
  brand: PLATFORM_BRAND,
};

/**
 * Shows the page in the brand its world names, or the platform's own: the product name and logo here, and the palette by
 * the page's data-brand, which brand.css reads. Called once the world is read, before anything is shown.
 */
export function setBrand(key: string | undefined, root: HTMLElement | undefined = globalThis.document?.documentElement): Brand {
  const brand = (key && brands[key]) || brands[PLATFORM_BRAND];
  product.name = brand.name;
  product.logo = brand.logo;
  product.brand = brand.key;
  if (root) {
    if (brand.key === PLATFORM_BRAND) root.removeAttribute('data-brand');
    else root.setAttribute('data-brand', brand.key);
  }
  return brand;
}
