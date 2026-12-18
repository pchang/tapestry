import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { catalog } from '@tapestry/pack-patternfly/catalog';
import { brands, PLATFORM_BRAND, product, setBrand } from './product';

// Brands (design system spec 1 and 4.1): a world names the brand it is shown in; without one it is the platform's own.
afterEach(() => setBrand(undefined));

describe('brands', () => {
  it('are exactly the catalog’s, the platform’s own first', () => {
    expect(Object.keys(brands)).toEqual(catalog.brands.map((b) => b.key));
    expect(PLATFORM_BRAND).toBe(catalog.brands[0].key);
    for (const [key, brand] of Object.entries(brands)) expect(brand.key).toBe(key);
  });

  it('show the page in the platform’s own brand, Tapestry, until a world names another', () => {
    expect(product).toMatchObject({ name: 'Tapestry', brand: 'tapestry', logo: { name: 'Tapestry', scale: 0.8 } });
    expect(document.documentElement.hasAttribute('data-brand')).toBe(false);
  });

  it('take the brand the world names: its product name, its logo and its palette', () => {
    setBrand('medidata');
    expect(product).toMatchObject({ name: 'LS&H Ecosystem', brand: 'medidata', logo: { name: 'Medidata LS&H Ecosystem' } });
    expect(document.documentElement.getAttribute('data-brand')).toBe('medidata');
    setBrand(undefined);
    expect(product.name).toBe('Tapestry');
    expect(document.documentElement.hasAttribute('data-brand')).toBe(false);
  });

  it('fall back to the platform’s own for a brand the design system does not have', () => {
    expect(setBrand('acme').key).toBe('tapestry');
    expect(document.documentElement.hasAttribute('data-brand')).toBe(false);
  });

  it('each have their logo files, a light copy and a white one for dark mode', () => {
    const publicDir = join(import.meta.dirname, '../../public');
    for (const { logo } of Object.values(brands)) {
      expect(readFileSync(join(publicDir, logo!.light), 'utf8')).toContain('<svg');
      expect(readFileSync(join(publicDir, logo!.dark!), 'utf8')).toMatch(/fill[=:]\s*"?#(FFFFFF|fff)\b/i);
    }
  });
});
