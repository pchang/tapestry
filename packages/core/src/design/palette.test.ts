import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { brandTokens, checkBrandColor, contrast, contrastPairs, hexOf, inGamut, normalHex, oklchOf, paletteOf, refusalOf, STEPS } from './palette';

const catalog = JSON.parse(readFileSync(join(import.meta.dirname, '../../../../packs/patternfly/catalog/tokens.json'), 'utf8')) as {
  brands: { key: string; tokens: { name: string; value: string; mode?: string }[] }[];
};

describe('OKLCH', () => {
  it('reads and writes a color unchanged', () => {
    for (const hex of ['#d6006f', '#007b5f', '#000000', '#ffffff', '#0066cc', '#f2f2f2', '#7a3e9d']) expect(hexOf(oklchOf(hex))).toBe(hex);
  });

  it('agrees with the reference values', () => {
    const white = oklchOf('#ffffff');
    expect(white.l).toBeCloseTo(1, 4);
    expect(white.c).toBeCloseTo(0, 4);
    // Björn Ottosson's sRGB red: L 0.628, C 0.258, h 29.2.
    const red = oklchOf('#ff0000');
    expect(red.l).toBeCloseTo(0.628, 3);
    expect(red.c).toBeCloseTo(0.258, 3);
    expect(red.h).toBeCloseTo(29.2, 1);
  });

  it('reduces chroma only as far as it must to be displayable, keeping lightness and hue', () => {
    const wanted = { l: 0.95, c: 0.3, h: 1 };
    const kept = inGamut(wanted);
    expect(kept.l).toBe(0.95);
    expect(kept.h).toBe(1);
    expect(kept.c).toBeLessThan(0.3);
    expect(kept.c).toBeGreaterThan(0);
    expect(inGamut({ l: 0.5, c: 0.05, h: 200 })).toEqual({ l: 0.5, c: 0.05, h: 200 });
  });

  it('takes #rgb and #rrggbb, with or without the #, and nothing else', () => {
    expect(normalHex('#ABC')).toBe('#aabbcc');
    expect(normalHex('D6006F')).toBe('#d6006f');
    expect(normalHex(' #007b5f ')).toBe('#007b5f');
    for (const not of ['', 'teal', '#12345', '#1234567', 'rgb(0,0,0)', '#gg0000']) expect(normalHex(not)).toBeUndefined();
  });
});

describe('WCAG contrast', () => {
  it('measures as the spec states', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#d6006f', '#ffffff')).toBeCloseTo(5.14, 2);
    expect(contrast('#d6006f', '#f2f2f2')).toBeCloseTo(4.59, 2);
    expect(contrast('#007b5f', '#ffffff')).toBeCloseTo(5.25, 2);
    expect(contrast('#ff1493', '#ffffff')).toBeCloseTo(3.64, 2);
  });
});

describe('the palette from one color', () => {
  it('keeps the chosen color as the light default and its hue in every step', () => {
    const palette = paletteOf('#D6006F');
    expect(palette.default).toBe('#d6006f');
    const { h } = oklchOf('#d6006f');
    for (const [step, value] of Object.entries(palette)) {
      const color = oklchOf(value);
      if (color.c > 0.02) expect(Math.abs(((color.h - h + 540) % 360) - 180), step).toBeLessThan(2);
    }
  });

  it('puts each step at its lightness: fixed, or a fixed distance below the default', () => {
    for (const color of ['#d6006f', '#007b5f', '#0066cc', '#6a3fa0']) {
      const palette = paletteOf(color);
      const l = oklchOf(color).l;
      for (const [step, s] of Object.entries(STEPS)) {
        expect(oklchOf(palette[step as keyof typeof STEPS]).l, `${color} ${step}`).toBeCloseTo('at' in s ? s.at : l - s.below, 2);
      }
    }
  });

  it('runs light to dark, step 100 to 500, and dark mode lighter than its subtle tints', () => {
    for (const color of ['#d6006f', '#007b5f', '#0066cc', '#b35900']) {
      const p = paletteOf(color);
      const l = (k: keyof typeof p) => oklchOf(p[k]).l;
      expect(l('subtle100')).toBeGreaterThan(l('subtle200'));
      expect(l('subtle200')).toBeGreaterThan(l('step100'));
      expect(l('step100')).toBeGreaterThan(l('default'));
      expect(l('default')).toBeGreaterThan(l('step300'));
      expect(l('step300')).toBeGreaterThan(l('step400'));
      expect(l('step400')).toBeGreaterThan(l('step500'));
      expect(l('dark300')).toBeGreaterThan(l('dark200'));
      expect(l('dark200')).toBeGreaterThan(l('dark100'));
      expect(l('darkSubtle200')).toBeGreaterThan(l('darkSubtle100'));
    }
  });

  it('derives every brand the catalog holds: its tokens are what its color gives', () => {
    for (const brand of catalog.brands) {
      const base = brand.tokens.find((t) => t.name === '--pf-t--global--color--brand--200')!.value;
      expect(brand.tokens.map(({ name, value, mode }) => ({ name, value, ...(mode ? { mode } : {}) })), brand.key).toEqual(brandTokens(base));
    }
  });

  it('stays close to the ramps chosen by eye that fixed the steps', () => {
    const byEye: Record<string, Record<string, string>> = {
      '#d6006f': { step100: '#e6338c', step300: '#b8005f', step400: '#9c0051', step500: '#7a0040', subtle100: '#fde6f1', subtle200: '#fbcce2', dark100: '#ff85c0', dark200: '#ffadd4', dark300: '#ffd1e6' },
      '#007b5f': { step100: '#2e9c80', step300: '#00664e', step400: '#005140', step500: '#003d30', subtle100: '#e0f4ee', subtle200: '#b8e4d6', dark100: '#5cc9a7', dark200: '#8ed9c1', dark300: '#bdeadc' },
    };
    const lab = (hex: string) => {
      const { l, c, h } = oklchOf(hex);
      return [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
    };
    for (const [color, ramp] of Object.entries(byEye)) {
      const palette = paletteOf(color);
      for (const [step, hex] of Object.entries(ramp)) {
        const [a, b] = [lab(palette[step as keyof typeof palette]), lab(hex)];
        // A just noticeable difference in OKLab is about 0.02; every derived step is within one and a half of it.
        expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), `${color} ${step}`).toBeLessThan(0.03);
      }
    }
  });
});

describe('checking a brand color', () => {
  it('passes Tapestry and a deep green on every pair, with the figures they were fitted to', () => {
    for (const [color, figures] of [
      ['#d6006f', [5.14, 4.59, 5.14, 7.91, 7.14]],
      ['#007b5f', [5.25, 4.69, 5.25, 8.93, 8.06]],
    ] as const) {
      expect(checkBrandColor(color)).toEqual({ color, failures: [] });
      const pairs = Object.fromEntries(contrastPairs(color).map((p) => [p.pair, p.ratio]));
      const named = [
        pairs['The color against white'],
        pairs['The color against the secondary background'],
        pairs['White text on the color'],
        pairs["Dark mode's color against the darkest surface"],
        pairs["Dark text on dark mode's color"],
      ];
      named.forEach((ratio, i) => expect(ratio).toBeCloseTo(figures[i], 2));
    }
  });

  it('refuses a teal too light, naming each pair and its ratio, and offers a darker teal that passes', () => {
    const check = checkBrandColor('#2EC4B6');
    expect(check.failures.map((f) => f.pair)).toContain('The color against white');
    expect(check.failures.every((f) => f.mode === 'light')).toBe(true);
    expect(check.nearest).toBeDefined();
    const nearest = check.nearest!;
    expect(checkBrandColor(nearest).failures).toEqual([]);
    expect(oklchOf(nearest).l).toBeLessThan(oklchOf('#2ec4b6').l);
    expect(Math.abs(oklchOf(nearest).h - oklchOf('#2ec4b6').h)).toBeLessThan(2);
    // Nearest: a thousandth lighter fails.
    const { l, c, h } = oklchOf(nearest);
    expect(checkBrandColor(hexOf({ l: l + 0.002, c, h })).failures.length).toBeGreaterThan(0);
    expect(refusalOf(check)).toMatch(/^#2EC4B6 is too light: the color against white is 2\.\d\d:1, under 4\.5:1; .*#[0-9A-F]{6} is the nearest that passes\.$/);
  });

  it('finds a color that passes for every hue and chroma, and dark mode passes with room for every one', () => {
    for (let h = 0; h < 360; h += 15) {
      for (const c of [0, 0.08, 0.16, 0.3]) {
        const color = hexOf({ l: 0.8, c, h });
        const check = checkBrandColor(color);
        const kept = check.nearest ?? color;
        expect(checkBrandColor(kept).failures, color).toEqual([]);
        for (const pair of contrastPairs(kept).filter((p) => p.mode === 'dark')) expect(pair.ratio / pair.needs, `${color} ${pair.pair}`).toBeGreaterThan(1.4);
      }
    }
  });

  it('refuses what is not a hex color', () => {
    expect(() => checkBrandColor('teal')).toThrow('Not a hex color: teal');
  });
});
