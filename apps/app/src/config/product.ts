/**
 * Product identity shown in the chrome: the brand the page's world is shown in (design system spec 1, Brands). The
 * names and files are configuration, not code; which brand applies is the world's (platform spec 3.1, Namespace).
 */

/**
 * An image file in public/brand, with an optional variant for dark mode (design system spec 4.1, Brand logo), or a look's
 * logo as a data: address, shown as an image in both modes.
 */
export interface BrandImage {
  light: string;
  dark?: string;
  /** The logo link's accessible name, beginning with the words the logo shows. Without it, the link is named for the product. */
  name?: string;
  /** Its height as a share of the masthead's logo height, where the brand sets it smaller: 0.8 is 20% smaller. */
  scale?: number;
}

export interface Brand {
  /** Its key, the same as its palette's in the catalog. */
  key: string;
  /** The product name: the masthead's text where there is no logo, the sign-in page's title and the chat's name. */
  name: string;
  /**
   * The masthead's logo. Until the file is there, or if it cannot be loaded, the masthead shows the name as text. Without
   * a dark file the light one shows in both modes.
   */
  logo?: BrandImage;
}

/** The platform's own brand, the only one held here, for a world with no look of its own (design system spec 1, Brands). */
export const PLATFORM_BRAND = 'pablo';

export const brands: Record<string, Brand> = {
  /**
   * Pablo's wordmark: "Pablo" drawn from Inter SemiBold's outlines, set tight and spaced by eye, by
   * scripts/pablo-wordmark.py; the dark file is the same outlines in white. It sits at 63% of the logo height: the word
   * has no descenders, so its letters are drawn at the size the earlier wordmark's were at 80%.
   */
  pablo: {
    key: 'pablo',
    name: 'Pablo',
    logo: { light: 'brand/pablo-wordmark.svg', dark: 'brand/pablo-wordmark-dark.svg', name: 'Pablo', scale: 0.63 },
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
 * Shows the page in the platform's own brand, for a world with no look of its own: the product name and logo here, and
 * the palette brand.css declares. Called once the world is read, before anything is shown.
 */
export function setBrand(root: HTMLElement | undefined = globalThis.document?.documentElement): Brand {
  const brand = brands[PLATFORM_BRAND];
  product.name = brand.name;
  product.logo = brand.logo;
  product.brand = brand.key;
  if (root) {
    // The browser tab names the product the page is shown as (design system spec 4.1).
    root.ownerDocument.title = brand.name;
    // The platform's brand replaces any look the page was shown in.
    root.removeAttribute('data-look');
    root.ownerDocument.querySelector('link[data-look]')?.remove();
  }
  return brand;
}

/** The address of a look's logo: its SVG as a data: address, so it is only ever shown as an image, never as a document. */
export function logoAddress(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Shows the page in a look its world was opened in (platform spec 3.1, Looks): its stylesheet, made by the gateway, in place
 * of a named brand, and its product name and logo. The stylesheet applies on the root marked data-look, so the platform's
 * own brand stays underneath and nothing else is styled from the world.
 */
export function setLook(
  look: { productName: string; logo?: string; darkLogo?: string },
  stylesheet: string,
  root: HTMLElement | undefined = globalThis.document?.documentElement,
): void {
  product.name = look.productName;
  product.logo = look.logo ? { light: logoAddress(look.logo), ...(look.darkLogo ? { dark: logoAddress(look.darkLogo) } : {}), name: look.productName } : undefined;
  product.brand = PLATFORM_BRAND;
  if (!root) return;
  root.ownerDocument.title = look.productName;
  const doc = root.ownerDocument;
  let link = doc.querySelector<HTMLLinkElement>('link[data-look]');
  if (!link) {
    link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.setAttribute('data-look', '');
    doc.head.appendChild(link);
  }
  link.href = stylesheet;
  root.setAttribute('data-look', '');
}
