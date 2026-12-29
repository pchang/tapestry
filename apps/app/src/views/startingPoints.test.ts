// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ViewNode, ViewSpec } from '@pablo/pack-patternfly/catalog';
import { validateView } from '@pablo/pack-patternfly/validateView';
import { withSeed } from '@pablo/core/test/lifeSciences';
import type { Gateway } from '@pablo/core/gateway/gateway';
import { NS } from '@pablo/core/ontology/ontology';
import type { ObjectForm, WholeStart } from '../data/client';
import { blankField, buildFormView, buildStartingPointView, buildWholeView, chosenStart, formProgress, formTitle, keepParts, KEPT_PARTS, leftOutOf, START_FIELDS, startChoice, startValues } from './formView';

// Starting points and completing a whole (platform spec 3.3; design system spec 5.1): Start a protocol (domain spec 3.9).
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const ls = (n: string) => `${NS.ls}${n}`;
const grace = { person: `${NS.d}person-grace` };
const PROTOCOL = ls('Protocol');
const reader = { model: 'reader', read: async () => ({ values: [], parts: [], model: 'reader' }) };
const all = (node: ViewNode): ViewNode[] => [node, ...(node.children ?? []).flatMap(all)];
const cards = (view: ViewSpec) =>
  all(view.root).filter((n) => n.component === 'Card').map((c) => [all(c).find((n) => n.component === 'CardTitle')!.props!.label, Boolean(c.props?.isSelectable)]);
const TEMPLATE = ls('DoseFindingTemplate');
const inTemplate = { [START_FIELDS.option]: ls('StartProtocol-template'), [START_FIELDS.template]: TEMPLATE };
const filled = { ...inTemplate, [blankField('product')]: 'Duxalate', [blankField('condition')]: 'psoriasis', [blankField('measure')]: 'PASI score' };

let g: Gateway;
let form: ObjectForm;
let reading: ObjectForm;
let whole: WholeStart;
beforeAll(async () => {
  g = withSeed();
  form = g.createForm(grace, PROTOCOL);
  reading = withSeed([], { readingModel: reader }).createForm(grace, PROTOCOL);
  whole = await g.startWhole(grace, PROTOCOL, startChoice(form, filled) as { template: string; blanks: Record<string, string> });
});

describe('choosing how to start', () => {
  it('offers Upload and Create, and Create from a template or from scratch', () => {
    const view = buildStartingPointView(form, {});
    expect(validateView(view).errors).toEqual([]);
    // Without a model nothing can be uploaded, so Create, the only way that runs, stands chosen and shows its options.
    expect(cards(view)).toEqual([['Upload a protocol', false], ['Create a protocol', true], ['From a template', true], ['From scratch', true]]);
    expect(JSON.stringify(view)).toContain('"Not available"');
    expect(startValues(form, {})[START_FIELDS.way]).toBe(ls('StartProtocol-create'));
    expect(chosenStart(form, {})).toBeUndefined();
    expect(JSON.stringify(view)).toContain('"label":"Continue","variant":"primary","isDisabled":true');
    // With one, neither is chosen for the person, and neither shows what it needs until it is.
    expect(cards(buildStartingPointView(reading, {}))).toEqual([['Upload a protocol', true], ['Create a protocol', true]]);
    // A type no skill names starting points for opens on its form.
    expect(g.createForm(grace, ls('Contribution')).startingPoints).toBeUndefined();
  });

  it('shows the templates with what each brings, then its blanks, each needed to go on', () => {
    const view = buildStartingPointView(form, inTemplate);
    expect(validateView(view).errors).toEqual([]);
    expect(cards(view).slice(4)).toEqual([['Confirmatory, placebo-controlled', true], ['Dose finding', true], ['First in human', true]]);
    expect(JSON.stringify(view)).toContain('Version 1.0 · 3 objectives, 4 endpoints');
    expect(all(view.root).filter((n) => n.component === 'FormGroup').map((n) => n.props!.label)).toEqual(['Investigational product', 'Condition', 'Primary measure']);
    expect(startChoice(form, { ...filled, [blankField('condition')]: ' ' })).toBeUndefined();
    expect(startChoice(form, filled)).toEqual({ template: TEMPLATE, blanks: { product: 'Duxalate', condition: 'psoriasis', measure: 'PASI score' } });
    expect(startChoice(form, { [START_FIELDS.option]: ls('StartProtocol-scratch') })).toBe('form');
  });

  it('takes a PDF, and says it is being read', () => {
    const upload = { [START_FIELDS.way]: ls('StartProtocol-upload') };
    const view = buildStartingPointView(reading, upload, { status: 'opening' });
    expect(validateView(view).errors).toEqual([]);
    expect(all(view.root).find((n) => n.component === 'FileUpload')!.props).toMatchObject({ accept: 'pdf' });
    expect(JSON.stringify(view)).toContain('Reading your document. It can take a few minutes.');
    expect(startChoice(reading, upload)).toBeUndefined();
    expect(startChoice(reading, { ...upload, [START_FIELDS.document]: JSON.stringify({ name: 'a.pdf', data: 'x', size: 1 }) })).toEqual({ file: { name: 'a.pdf', data: 'x' } });
  });
});

describe('completing a whole', () => {
  const kept = () => whole.parts.map((p) => p.key).join(' ');
  const view = (values: Record<string, string>, from: WholeStart | undefined = whole) => buildWholeView(form, chosenStart(form, filled)!, from, { status: 'incomplete' }, false, { ...whole.values, ...values });

  it('says the authoring tool is not connected, and shows the fields and every part by type', () => {
    const shown = view({ [KEPT_PARTS]: kept() });
    expect(validateView(shown).errors).toEqual([]);
    const nodes = all(shown.root);
    expect(nodes.find((n) => n.component === 'Alert')!.props).toMatchObject({ variant: 'info', title: 'Protocol authoring tool is not connected yet' });
    expect(nodes.filter((n) => n.component === 'ExpandableSection').map((n) => n.props!.toggleTextCollapsed)).toEqual(['Objectives (3)', 'Endpoints (4)', 'Estimand (1)', 'Population (1)', 'Eligibility Criteria (7)', 'Arms (4)', 'Interventions (4)', 'Planned Visits (6)', 'Assessments (7)']);
    expect(nodes.filter((n) => n.component === 'Checkbox')).toHaveLength(37);
    expect(nodes.find((n) => n.component === 'ModalFooter')!.children!.map((n) => n.props!.label)).toEqual(['Save', 'Back', 'Cancel']);
  });

  it('leaves out what a part contains with it, and brings both back', () => {
    const without = keepParts(whole.parts, kept(), kept().split(' ').filter((k) => k !== 'pop').join(' '));
    expect(leftOutOf(whole.parts, without)).toHaveLength(8);
    expect(JSON.stringify(view({ [KEPT_PARTS]: without }))).toMatch(/29 parts[\s\S]*Eligibility Criteria \(0 of 7\)/);
    expect(keepParts(whole.parts, without, `${without} pop`)).toBe(kept());
    // One criterion alone brings back the population it defines, and no other criterion.
    expect(leftOutOf(whole.parts, keepParts(whole.parts, without, `${without} ec1`))).toHaveLength(6);
  });

  it('marks what a model read, with its page, and what it left out', () => {
    const shown = view({}, { from: { reading: 'r' }, label: 'a.pdf', values: {}, unseen: 0, model: 'reader', leftOut: [{ label: 'Arm a1', problems: ['Role is required'] }], parts: [{ key: 'v1', type: ls('PlannedVisit'), typeLabel: 'Planned Visit', pluralLabel: 'Planned Visits', title: 'Baseline', details: [{ label: 'Study day', value: '1' }], page: 2 }] });
    expect(validateView(shown).errors).toEqual([]);
    const json = JSON.stringify(shown);
    for (const said of ['Read by AI', 'Read by reader', 'Study day: 1 · Page 2', '1 left out in reading', 'Arm a1: Role is required']) expect(json).toContain(said);
  });

  it('from scratch, starts with no parts and says so', () => {
    const scratch = buildWholeView(form, chosenStart(form, { [START_FIELDS.option]: ls('StartProtocol-scratch') })!, undefined, { status: 'incomplete' }, false, {});
    expect(validateView(scratch).errors).toEqual([]);
    expect(JSON.stringify(scratch)).toContain('It starts with no parts.');
    expect(JSON.stringify(scratch)).toContain('Protocol authoring tool is not connected yet');
  });
});

describe('taking the whole screen, and setting it aside', () => {
  const scratch = { [START_FIELDS.option]: ls('StartProtocol-scratch') };
  const header = (view: ViewSpec) => all(all(view.root).find((n) => n.component === 'ModalHeader')!).filter((n) => n.component === 'Button').map((n) => n.props!['aria-label']);

  it('offers Expand or Restore, then Minimize, at every step; no Expand where there is no room to gain', () => {
    const views = (size?: 'full' | 'standard') => [
      buildStartingPointView(form, inTemplate, undefined, size),
      buildWholeView(form, chosenStart(form, inTemplate)!, whole, { status: 'incomplete' }, false, {}, size),
      buildWholeView(form, chosenStart(form, scratch)!, undefined, { status: 'incomplete' }, false, {}, size),
      buildFormView(form, { status: 'incomplete' }, false, {}, size),
    ];
    for (const [size, buttons] of [['standard', ['Expand', 'Minimize']], ['full', ['Restore', 'Minimize']], [undefined, ['Minimize']]] as const) {
      for (const view of views(size)) {
        expect(validateView(view).errors).toEqual([]);
        expect(header(view)).toEqual(buttons);
        expect(Boolean(view.root.props?.isFullScreen)).toBe(size === 'full');
      }
    }
  });

  it('says what it is and how far along, for the dock', () => {
    const at = (work: object, values = {}, state: object = { status: 'incomplete' }) => formProgress(form, { start: inTemplate, starting: { status: 'choosing' }, begun: false, ...work } as never, values, state as never).words;
    expect(formTitle(form, {})).toBe('New Protocol');
    expect(formTitle(form, { protocolName: 'DUX-201 protocol' })).toBe('New Protocol: DUX-201 protocol');
    expect(at({})).toBe('Choosing how to start');
    expect(at({ starting: { status: 'opening' } })).toBe('Opening the template');
    expect(at({ begun: true }, { protocolName: 'x' })).toBe('1 of 2 required fields');
    expect(at({ begun: true }, {}, { status: 'ready' })).toBe('Ready to save');
  });
});
