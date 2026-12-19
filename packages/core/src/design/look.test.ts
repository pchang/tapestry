import { describe, expect, it } from 'vitest';
import { allowedDeclaration, lookDeclarations, lookProblems, logoProblems, stylesheetOf, type Look, LookError } from './look';
import { brandTokens } from './palette';

const look: Look = { productName: 'Acme Claims', brandColor: '#0F766E', typeface: 'inter', cornerRadius: 'round', density: 'roomy', surfaces: 'translucent' };
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"/></defs><rect width="10" height="10" fill="url(#g)"/><use href="#g"/></svg>';

describe('a look\'s stylesheet', () => {
  it('declares the brand\'s palette, light then dark, and the look\'s choices, token values only', () => {
    const css = stylesheetOf(look);
    expect(css).toContain('html:root[data-look] {');
    expect(css).toContain('html.pf-v6-theme-dark[data-look] {');
    expect(css.indexOf('html:root[data-look]')).toBeLessThan(css.indexOf('html.pf-v6-theme-dark[data-look]'));
    for (const t of brandTokens('#0f766e')) expect(css).toContain(`${t.name}: ${t.value};`);
    expect(css).toContain('--pf-t--global--font--family--body: "Inter", Helvetica, Arial, sans-serif;');
    expect(css).toContain('--pf-t--global--border--radius--300: 24px;');
    expect(css).toContain('--app-padding--scale: 1.25;');
    expect(css).toContain('--app-glass--opacity: 72%;');
    const declarations = [...css.matchAll(/^\s*(--[a-z0-9-]+): ([^;]+);$/gm)];
    expect(declarations.length).toBe(brandTokens('#0f766e').length + 2 + 4 + 2);
    for (const [, name, value] of declarations) expect(allowedDeclaration(name, value), name).toBe(true);
    expect(css).not.toMatch(/[{;]\s*[a-z][a-z-]*\s*:/); // no property but custom properties
  });

  it('scales the radii and padding, and makes surfaces solid', () => {
    const d = (l: Look) => Object.fromEntries(lookDeclarations(l).light);
    expect(d({ ...look, cornerRadius: 'sharp' })['--pf-t--global--border--radius--100']).toBe('2px');
    expect(d({ ...look, cornerRadius: 'patternfly' })['--pf-t--global--border--radius--200']).toBe('6px');
    expect(d({ ...look, cornerRadius: 'round' })['--pf-t--global--border--radius--200']).toBe('9px');
    expect(d({ ...look, density: 'compact' })['--app-padding--scale']).toBe('1');
    expect(d({ ...look, density: 'default' })['--app-padding--scale']).toBe('1.1');
    expect(d({ ...look, surfaces: 'solid' })['--app-glass--opacity']).toBe('100%');
    expect(d({ ...look, typeface: 'redHat' })['--pf-t--global--font--family--heading']).toBe('var(--pf-t--global--font--family--200)');
  });

  it('is refused for a color that fails contrast, with the nearest that passes', () => {
    try {
      stylesheetOf({ ...look, brandColor: '#2EC4B6' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(LookError);
      expect((error as LookError).reasons[0]).toMatch(/^Brand color: #2EC4B6 is too light: .* #[0-9A-F]{6} is the nearest that passes\.$/);
    }
  });

  it('keeps nothing else out of a declaration', () => {
    expect(allowedDeclaration('--pf-t--global--color--brand--200', 'red')).toBe(false);
    expect(allowedDeclaration('--pf-t--global--color--brand--200', '#d6006f; background: url(x)')).toBe(false);
    expect(allowedDeclaration('--pf-t--global--spacer--md', '8px')).toBe(false);
    expect(allowedDeclaration('--pf-t--global--font--family--body', 'Comic Sans')).toBe(false);
  });

  it('does not let a product name end its comment', () => {
    expect(stylesheetOf({ ...look, productName: 'A */ html { color: red } /*' })).not.toContain('*/ html');
  });
});

describe('a look\'s values', () => {
  it('needs a product name, a hex color and one of each choice', () => {
    expect(lookProblems(look)).toEqual([]);
    expect(lookProblems({ ...look, productName: ' ' })).toEqual(['Product name is required']);
    expect(lookProblems({ ...look, brandColor: 'teal' })).toEqual(['Brand color must be a hex color, such as #0F766E: teal is not one']);
    expect(lookProblems({ ...look, typeface: 'comic' as Look['typeface'], density: undefined })).toEqual(['Typeface is not one of the choices', 'Density is not one of the choices']);
  });
});

describe('a logo', () => {
  it('passes an SVG that refers only to its own parts', () => {
    expect(logoProblems(LOGO)).toEqual([]);
    expect(logoProblems(`<?xml version="1.0"?>\n<!-- made by hand -->\n${LOGO}\n`)).toEqual([]);
  });

  it('refuses what is not an SVG', () => {
    expect(logoProblems('<html><body/></html>')).toEqual(['Logo must be an SVG']);
    expect(logoProblems('PNG…')).toEqual(['Logo must be an SVG']);
  });

  it('refuses what runs or reaches outside it, naming what it holds', () => {
    const cases: [string, string][] = [
      ['<script>alert(1)</script>', 'a script'],
      ['<rect onload="x()"/>', 'an event handler'],
      ['<foreignObject><div/></foreignObject>', 'a foreign object'],
      ['<image href="https://example.com/a.png"/>', 'a reference outside itself'],
      ['<use xlink:href="other.svg#a"/>', 'a reference outside itself'],
      ['<rect style="fill:url(https://x)"/>', 'a reference outside itself'],
      ['<a href="javascript:x()"/>', 'a script address'],
      ['<style>@import "x.css";</style>', 'a style import'],
    ];
    for (const [inner, what] of cases) expect(logoProblems(`<svg xmlns="http://www.w3.org/2000/svg">${inner}</svg>`), inner).toContain(`Logo holds ${what}: bring one without it`);
    expect(logoProblems('<!DOCTYPE svg [<!ENTITY x "y">]><svg></svg>')).toEqual(['Logo must be an SVG']);
    expect(logoProblems('<svg><!ENTITY x "y"></svg>')).toContain('Logo holds an entity declaration: bring one without it');
  });

  it('refuses one over 100 KB', () => {
    expect(logoProblems(`<svg>${' '.repeat(100_001)}</svg>`)).toEqual(['Logo is 101 KB: a logo is at most 100 KB']);
  });
});
