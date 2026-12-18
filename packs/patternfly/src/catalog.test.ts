import Ajv2020 from 'ajv/dist/2020';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import * as PatternFlyCharts from '@patternfly/react-charts/victory';
import * as PatternFlyTable from '@patternfly/react-table';
import * as PatternFly from '@patternfly/react-core';
import { describe, expect, it } from 'vitest';
import { catalog, componentsById, schemas, type ViewNode } from './catalog';
import { validateNode, validateView } from './validateView';

const require = createRequire(import.meta.url);
const packageDir = (name: string) => dirname(require.resolve(`${name}/package.json`));

describe('catalog files', () => {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  ajv.addSchema(schemas.common);
  ajv.addSchema(schemas.view);

  it.each([
    ['components.json', schemas.components, catalog.files.components],
    ['tokens.json', schemas.tokens, catalog.files.tokens],
    ['patterns.json', schemas.patterns, catalog.files.patterns],
  ])('%s matches its schema', (_name, schema, data) => {
    const validate = ajv.compile(schema);
    expect(validate(data), JSON.stringify(validate.errors, null, 2)).toBe(true);
  });

  it('has unique component ids', () => {
    expect(componentsById.size).toBe(catalog.components.length);
  });
});

describe.each(catalog.components.map((c) => [c.id, c] as const))('component %s', (_id, entry) => {
  it('imports a real PatternFly export', () => {
    const packages: Record<string, object> = { '@patternfly/react-core': PatternFly, '@patternfly/react-charts/victory': PatternFlyCharts, '@patternfly/react-table': PatternFlyTable };
    const pkg = packages[entry.import.package];
    expect(pkg).toHaveProperty(entry.import.export);
  });

  it('has a props schema that compiles', () => {
    const ajv = new Ajv2020({ strict: true });
    ajv.addSchema(schemas.common);
    expect(() => ajv.compile(entry.props)).not.toThrow();
  });

  it('accepts only children that exist in the catalog', () => {
    for (const accepted of entry.children?.accepts ?? []) {
      if (!accepted.startsWith('level:')) expect(componentsById.has(accepted), accepted).toBe(true);
    }
  });

  it('has examples that show it and validate', () => {
    const contains = (node: ViewNode): boolean => node.component === entry.id || (node.children ?? []).some(contains);
    entry.examples.forEach((example, i) => {
      expect(contains(example), `${entry.id}.examples[${i}] does not show ${entry.id}`).toBe(true);
      const result = validateNode(example, `${entry.id}.examples[${i}]`);
      expect(result.errors).toEqual([]);
    });
  });
});

describe('tokens', () => {
  const tokensDir = join(packageDir('@patternfly/react-tokens'), 'dist/esm');

  it.each(catalog.tokens)('%s exists in @patternfly/react-tokens', (name) => {
    const file = join(tokensDir, `${name.replace(/^--pf-t--/, 't_').replace(/-+/g, '_')}.js`);
    expect(existsSync(file), file).toBe(true);
    expect(readFileSync(file, 'utf8')).toContain(`"name": "${name}"`);
  });

  const root = join(import.meta.dirname, '../../..');
  const brandCss = join(root, 'apps/app/src/brand.css');
  const brandDeclaration = /^\s*(--pf-t--[a-zA-Z0-9-]+):\s*(#[0-9a-f]{6});$/gm;

  // Palette tokens, light and dark, are declared in PatternFly's own CSS; react-tokens exports only some of them.
  it.each([...new Set(catalog.brands.flatMap((b) => b.tokens.map((t) => t.name)))])('brand token %s is one of PatternFly\'s own', (name) => {
    const css = ['patternfly-base.css', 'patternfly-charts.css'].map((f) => readFileSync(join(packageDir('@patternfly/patternfly'), f), 'utf8')).join('');
    expect(css).toContain(`${name}:`);
  });

  it('holds Tapestry first, as the platform\'s own brand, and every brand sets the same tokens', () => {
    expect(catalog.brands.map((b) => b.key)).toEqual(['tapestry', 'medidata']);
    const names = (b: (typeof catalog.brands)[number]) => b.tokens.map((t) => `${t.name} ${'mode' in t ? t.mode : ''}`);
    for (const brand of catalog.brands) expect(names(brand)).toEqual(names(catalog.brands[0]));
  });

  it('brand.css declares exactly each brand\'s palette, with its values, each in its mode', () => {
    const css = readFileSync(brandCss, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const escape = (selector: string) => selector.replace(/[.[\]"]/g, (c) => `\\${c}`);
    const block = (selector: string) => css.match(new RegExp(`${escape(selector)} \\{([^}]*)\\}`))?.[1] ?? '';
    const declared = (selector: string) => [...block(selector).matchAll(brandDeclaration)].map(([, name, value]) => ({ name, value }));
    const inMode = (brand: (typeof catalog.brands)[number], dark: boolean) =>
      brand.tokens.filter((t) => ('mode' in t && t.mode === 'dark') === dark).map(({ name, value }) => ({ name, value }));
    for (const [i, brand] of catalog.brands.entries()) {
      // The platform's own brand is the default; another applies where the page's world names it.
      const only = i === 0 ? '' : `[data-brand="${brand.key}"]`;
      expect(declared(`html:root${only}`)).toEqual(inMode(brand, false));
      // A dark value outranks the light one by coming after it with the same specificity.
      expect(declared(`html.pf-v6-theme-dark${only}`)).toEqual(inMode(brand, true));
    }
    expect([...css.matchAll(brandDeclaration)]).toHaveLength(catalog.brands.reduce((n, b) => n + b.tokens.length, 0));
  });

  it('CSS in every package uses only catalog tokens and no raw colors', () => {
    const skip = new Set(['node_modules', 'dist', 'test-results', 'playwright-report']);
    const cssFiles = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? (skip.has(d.name) ? [] : cssFiles(join(dir, d.name))) : d.name.endsWith('.css') ? [join(dir, d.name)] : [],
      );
    const files = ['apps', 'packages', 'packs', 'templates', 'adapters'].flatMap((dir) => cssFiles(join(root, dir)));
    expect(files.map((f) => f.slice(root.length + 1))).toEqual(expect.arrayContaining(['apps/app/src/app.css', 'packs/patternfly/src/Renderer.css']));
    for (const file of files) {
      const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const [, name] of css.matchAll(/var\((--pf-t--[a-zA-Z0-9-]+)/g)) {
        expect(catalog.tokens, `${file} uses ${name}`).toContain(name);
      }
      // The brand's palette is the one place for raw colors: the catalog's values, declared in brand.css only.
      const own = file === brandCss ? css.replace(brandDeclaration, '') : css;
      expect(own, `${file} has a raw color`).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    }
  });
});

describe('icons', () => {
  const iconsDir = join(packageDir('@patternfly/react-icons'), 'dist/esm/icons');
  const icon = componentsById.get('Icon')!;
  const names = (icon.props as { properties: { name: { enum: string[] } } }).properties.name.enum;

  it.each(names)('%s exists in @patternfly/react-icons', (name) => {
    expect(existsSync(join(iconsDir, `${name}-icon.js`))).toBe(true);
  });
});

describe('validateView', () => {
  const view = {
    pattern: 'card-view',
    because: 'Drug Safety Physician opened a Safety Case in triaged',
    root: {
      component: 'Stack',
      props: { hasGutter: true },
      children: [
        { component: 'StackItem', children: [{ component: 'Title', props: { label: 'SC-0007', headingLevel: 'h1' } }] },
        {
          component: 'StackItem',
          children: [
            {
              component: 'Button',
              props: { label: 'Assess', variant: 'primary' },
              action: { method: 'Assess', target: 'case:SC-0007' },
              because: 'Assess is valid: workflow is triaged',
            },
          ],
        },
      ],
    },
  };

  it('accepts a valid view', () => {
    expect(validateView(view)).toEqual({ valid: true, errors: [] });
  });

  it('rejects a component not in the catalog', () => {
    const result = validateView({ ...view, root: { component: 'Spreadsheet' } });
    expect(result.errors).toEqual(['view.root unknown component "Spreadsheet"']);
  });

  it('rejects props outside the schema', () => {
    const result = validateView({ ...view, root: { component: 'Button', props: { label: 'Go', color: '#ff0000' } } });
    expect(result.valid).toBe(false);
    expect(result.errors.join()).toContain('must NOT have additional properties');
  });

  it('rejects children a component does not accept', () => {
    const result = validateView({ ...view, root: { component: 'Stack', children: [{ component: 'Button', props: { label: 'Go' } }] } });
    expect(result.errors).toContain('view.root.children[0] Stack does not accept Button');
  });

  it('rejects children on a component that takes none', () => {
    const result = validateView({ ...view, root: { component: 'Button', props: { label: 'Go' }, children: [{ component: 'Badge', props: { label: '1' } }] } });
    expect(result.errors).toContain('view.root Button takes no children');
  });

  it('rejects a pattern not in the catalog', () => {
    expect(validateView({ ...view, pattern: 'wizard' }).errors).toEqual(['view unknown pattern "wizard"']);
  });

  it('rejects a view without a reason', () => {
    expect(validateView({ ...view, because: '' }).valid).toBe(false);
  });
});
