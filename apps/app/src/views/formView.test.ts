import { describe, expect, it } from 'vitest';
import { validateView } from '@tapestry/pack-patternfly/validateView';
import type { ViewNode, ViewSpec } from '@tapestry/pack-patternfly/catalog';
import { NS } from '@tapestry/core/ontology/ontology';
import { checkBrandColor } from '@tapestry/core/design/palette';
import type { ObjectForm } from '../data/client';
import { buildFormView, lookOfValues, lookStylesheetOf, setsLook } from './formView';

// A variation's form (design system spec 5.1): a look is chosen beside a sample of it, the brand color checked as typed.
const choices = (scheme: string, keys: string[]) => keys.map((k) => ({ value: `${NS.p}${scheme}-${k}`, label: k }));
const variation: ObjectForm = {
  mode: 'create',
  type: 'urn:s:DesignSystemVariation',
  typeLabel: 'design system variation',
  fields: [
    { name: 'name', label: 'Name', kind: 'line', property: 'urn:s:name', required: true },
    { name: 'productName', label: 'Product name', kind: 'line', property: `${NS.p}productName`, required: true },
    { name: 'brandColor', label: 'Brand color', kind: 'color', property: `${NS.p}brandColor`, required: true },
    { name: 'typeface', label: 'Typeface', kind: 'choice', property: `${NS.p}typeface`, required: true, choices: choices('Typeface', ['inter', 'redHat']) },
    { name: 'cornerRadius', label: 'Corner radius', kind: 'choice', property: `${NS.p}cornerRadius`, required: true, choices: choices('CornerRadius', ['sharp', 'patternfly', 'round']) },
    { name: 'density', label: 'Density', kind: 'choice', property: `${NS.p}density`, required: true, choices: choices('Density', ['compact', 'default', 'roomy']) },
    { name: 'surfaces', label: 'Surfaces', kind: 'choice', property: `${NS.p}surfaces`, required: true, choices: choices('Surfaces', ['translucent', 'solid']) },
    { name: 'logo', label: 'Logo', kind: 'svg', property: `${NS.p}logo`, required: false },
  ],
};

const nodes = (node: ViewNode): ViewNode[] => [node, ...(node.children ?? []).flatMap(nodes)];
const all = (view: ViewSpec) => nodes(view.root);
const valid = (view: ViewSpec) => expect(validateView(view).errors).toEqual([]);

describe('a form that sets a look', () => {
  it('is a large modal, the fields beside a sample of the look in light and dark mode, under them on a phone', () => {
    expect(setsLook(variation)).toBe(true);
    const view = buildFormView(variation, { status: 'incomplete' }, false, {});
    valid(view);
    expect(view.root.props).toMatchObject({ variant: 'large' });
    const grid = all(view).find((n) => n.component === 'Grid')!;
    expect(grid.children!.map((c) => c.props)).toEqual([
      { span: 12, md: 6 },
      { span: 12, md: 6 },
    ]);
    expect(all(view).filter((n) => n.framesLook).map((n) => n.framesLook)).toEqual(['light', 'dark']);
    // A sample shows the product name as it is given; until then, what it is.
    const heading = (v: ViewSpec) => all(v).find((n) => n.framesLook)!.children![0].props!.label;
    expect(heading(view)).toBe('Product name');
    expect(heading(buildFormView(variation, { status: 'incomplete' }, false, { productName: 'Northwind' }))).toBe('Northwind');
  });

  it('draws the logo as an SVG upload, and a form with no look as before, a medium modal with no sample', () => {
    const view = buildFormView(variation, { status: 'incomplete' }, false, {});
    expect(all(view).find((n) => n.component === 'FileUpload')!.props).toMatchObject({ 'aria-label': 'Logo', accept: 'svg' });
    const plain: ObjectForm = { ...variation, fields: variation.fields.slice(0, 2) };
    const before = buildFormView(plain, { status: 'incomplete' });
    expect(setsLook(plain)).toBe(false);
    expect(before.root.props).toMatchObject({ variant: 'medium' });
    expect(all(before).some((n) => n.framesLook || n.component === 'Grid')).toBe(false);
  });

  it('shows a swatch of the brand color, and refuses one that fails contrast, naming the pair, with the nearest to use', () => {
    const at = (brandColor: string) => {
      const view = buildFormView(variation, { status: 'incomplete' }, false, { brandColor });
      valid(view);
      return all(view);
    };
    const passing = at('#0f766e');
    expect(passing.find((n) => n.field === 'brandColor')!.props).toEqual({ 'aria-label': 'Brand color', type: 'text', isRequired: true, swatch: true });
    expect(passing.some((n) => n.component === 'HelperText')).toBe(false);
    // Half typed: nothing is said yet.
    expect(at('#2ec4').some((n) => n.component === 'HelperText')).toBe(false);
    const teal = at('#2EC4B6');
    expect(teal.find((n) => n.field === 'brandColor')!.props).toMatchObject({ validated: 'error' });
    const reason = teal.find((n) => n.component === 'HelperTextItem')!.props as { label: string; variant: string };
    expect(reason.variant).toBe('error');
    expect(reason.label).toMatch(/^#2EC4B6 is too light: the color against white is \d\.\d\d:1, under 4\.5:1; .* is the nearest that passes\.$/);
    const nearest = checkBrandColor('#2ec4b6').nearest!;
    const use = teal.find((n) => n.fills)!;
    expect(use.props).toMatchObject({ label: `Use ${nearest.toUpperCase()}`, variant: 'link' });
    expect(use.fills).toEqual({ field: 'brandColor', value: nearest });
    expect(checkBrandColor(nearest).failures).toEqual([]);
    expect(at('#12zz45').find((n) => n.component === 'HelperTextItem')!.props!.label).toBe('Brand color must be a hex color, such as #0F766E: #12zz45 is not one');
  });

  it('makes the sample from the values as they are chosen: the chosen choices, and none while the color fails', () => {
    const values = {
      productName: 'Northwind',
      brandColor: '#0f766e',
      cornerRadius: `${NS.p}CornerRadius-round`,
      density: `${NS.p}Density-roomy`,
    };
    expect(lookOfValues(variation, values)).toEqual({
      productName: 'Northwind',
      brandColor: '#0f766e',
      typeface: 'inter',
      cornerRadius: 'round',
      density: 'roomy',
      surfaces: 'translucent',
    });
    const sheet = lookStylesheetOf(variation, values)!;
    expect(sheet).toContain('--pf-t--global--border--radius--300: 24px');
    expect(sheet).toContain('--app-padding--scale: 1.25');
    expect(lookStylesheetOf(variation, { ...values, brandColor: '#2ec4b6' })).toBeUndefined();
    expect(lookStylesheetOf(variation, { ...values, brandColor: '' })).toBeUndefined();
  });
});
