import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { catalog } from '@tapestry/pack-patternfly/catalog';
import { brands, logoAddress, PLATFORM_BRAND, product, setBrand, setLook } from './product';

// Brands (design system spec 1 and 4.1): a world names the brand it is shown in; without one it is the platform's own.
afterEach(() => setBrand());

describe('brands', () => {
  it('are exactly the catalog’s, the platform’s own first', () => {
    expect(Object.keys(brands)).toEqual(catalog.brands.map((b) => b.key));
    expect(PLATFORM_BRAND).toBe(catalog.brands[0].key);
    for (const [key, brand] of Object.entries(brands)) expect(brand.key).toBe(key);
  });

  it('show the page in the platform’s own brand, Tapestry, until a world shows its own look', () => {
    expect(product).toMatchObject({ name: 'Tapestry', brand: 'tapestry', logo: { name: 'Tapestry', scale: 0.8 } });
  });

  it('title the browser tab with the platform’s product name, never a fixed label', () => {
    document.title = 'Something else';
    setBrand();
    expect(document.title).toBe('Tapestry');
  });

  it('hold no world’s brand: a world’s own is a look it carries (design system spec 1, Brands)', () => {
    expect(Object.keys(brands)).toEqual(['tapestry']);
    expect(setBrand().key).toBe('tapestry');
  });

  it('each have their logo files, a light copy and a white one for dark mode', () => {
    const publicDir = join(import.meta.dirname, '../../public');
    for (const { logo } of Object.values(brands)) {
      expect(readFileSync(join(publicDir, logo!.light), 'utf8')).toContain('<svg');
      expect(readFileSync(join(publicDir, logo!.dark!), 'utf8')).toMatch(/fill[=:]\s*"?#(FFFFFF|fff)\b/i);
    }
  });
});

// Looks (platform spec 3.1): a world opened in a look shows its product name, its logo and the stylesheet the gateway made.
describe('a look', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';

  it('shows its product name and logo, and its stylesheet on the root marked data-look, in place of a named brand', () => {
    setLook({ productName: 'Northwind', logo: svg }, '/worlds/p-1/api/look.css');
    expect(product.name).toBe('Northwind');
    expect(document.title).toBe('Northwind');
    expect(product.logo).toEqual({ light: logoAddress(svg), name: 'Northwind' });
    expect(document.documentElement).toHaveAttribute('data-look');
    const links = document.querySelectorAll<HTMLLinkElement>('link[data-look]');
    expect(links).toHaveLength(1);
    expect(links[0].rel).toBe('stylesheet');
    expect(links[0].getAttribute('href')).toBe('/worlds/p-1/api/look.css');
    // A logo is only ever an image: a data: address, never a document of its own.
    expect(logoAddress(svg).startsWith('data:image/svg+xml')).toBe(true);
  });

  it('shows its dark logo in dark mode where it gives one, as a world\'s own look may (platform spec 3.1, Namespace)', () => {
    const dark = svg.replace('<rect', '<rect fill="#FFFFFF"');
    setLook({ productName: 'Northwind Portal', logo: svg, darkLogo: dark }, 'data:text/css,');
    expect(product.logo).toEqual({ light: logoAddress(svg), dark: logoAddress(dark), name: 'Northwind Portal' });
    expect(document.title).toBe('Northwind Portal');
  });

  it('keeps one stylesheet as the look changes, shows the name without a logo, and gives way to a named brand', () => {
    setLook({ productName: 'Northwind', logo: svg }, '/a/look.css');
    setLook({ productName: 'Contoso' }, '/b/look.css');
    expect(document.querySelectorAll('link[data-look]')).toHaveLength(1);
    expect(document.querySelector('link[data-look]')!.getAttribute('href')).toBe('/b/look.css');
    expect(product.logo).toBeUndefined();
    expect(product.name).toBe('Contoso');
    setBrand();
    expect(document.title).toBe('Tapestry');
    expect(document.querySelector('link[data-look]')).toBeNull();
    expect(document.documentElement).not.toHaveAttribute('data-look');
  });
});
