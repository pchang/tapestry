import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NS, select } from '../ontology/ontology';
import { withSeed } from '../test/lifeSciences';
import type { Gateway, Principal } from './gateway';
import { fillBlanks, leftOutWith } from './whole';

// An object begun as a whole (platform spec 3.3, Starting points), with the protocol templates (domain spec 3.9).
vi.setConfig({ testTimeout: 60_000 });

const ls = (n: string) => `${NS.ls}${n}`;
const PROTOCOL = ls('Protocol');
const person = (g: Gateway, role: string): Principal => ({ person: g.people().find((p) => p.roles.some((r) => r.label === role))!.person });
const DOSE = ls('DoseFindingTemplate');
const CONFIRM = ls('ConfirmatoryTemplate');
const blanks = { product: 'Duxalate', condition: 'plaque psoriasis', measure: 'PASI score' };
const reasons = async (run: Promise<unknown>) => run.then(() => [], (e: { reasons: string[] }) => e.reasons);

describe('protocol templates (domain spec 3.9)', () => {
  it('are the spec’s, each bringing what it says and naming nothing it does not hold', async () => {
    const g = withSeed();
    const writer = person(g, 'Medical Writer');
    const spec = readFileSync(join(import.meta.dirname, '../../../../spec/domain-life-sciences.md'), 'utf8');
    const rows = spec.split('#### Protocol templates')[1].split('\n### ')[0].split('\n').filter((l) => /^\| [A-Z]/.test(l) && !l.startsWith('| Template')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
    const start = g.createForm(writer, PROTOCOL).startingPoints!.flatMap((s) => s.options ?? []).find((s) => s.templates)!;
    expect(start.templates).toHaveLength(rows.length);
    for (const [label, , named, brings] of rows) {
      const t = start.templates!.find((x) => x.label === label)!;
      expect(t.blanks.map((b) => b.label).join(', ')).toBe(named);
      const counts = (text: string) => text.split(', ').map((x) => x.toLowerCase()).sort();
      expect(counts(t.brings.map((b) => `${b.count} ${b.label}`).join(', '))).toEqual(counts(brings));
      // It opens, no blank is left in it, and what it makes passes every shape.
      const given = Object.fromEntries(t.blanks.map((b) => [b.name, 'Something']));
      const whole = await g.startWhole(writer, PROTOCOL, { template: t.template, blanks: given });
      expect(JSON.stringify(whole)).not.toMatch(/\{\w+\}/);
      const preview = await g.previewCreate(writer, PROTOCOL, whole.values, undefined, { template: t.template, blanks: given });
      expect(preview.created).toHaveLength(whole.parts.length + 1);
      // In healthy participants, never patients; and never "subject" (domain spec 1, Terminology).
      expect(JSON.stringify(whole)).not.toMatch(/subject/i);
      if (/healthy participants/.test(JSON.stringify(whole))) expect(JSON.stringify(whole)).not.toMatch(/patient/i);
    }
  });

  it('are structure, so no list or count finds their parts', () => {
    const g = withSeed();
    const writer = person(g, 'Medical Writer');
    const store = (g as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;
    // Nor does a question asked by property alone.
    expect(select(store, `SELECT ?x WHERE { ?x ls:protocolName ?o FILTER(CONTAINS(STR(?o), "{")) }`)).toEqual([]);
    expect(select(store, `SELECT ?x WHERE { ?x ls:specifiedIn ?p FILTER NOT EXISTS { ?x p:identifier ?i } }`)).toEqual([]);
    for (const type of ['Protocol', 'Arm', 'PlannedVisit']) expect(g.find(writer, ls(type)).some((o) => /\{|Template/.test(`${o.iri} ${o.title}`))).toBe(false);
  });
});

describe('beginning from a template', () => {
  it('creates the object and its parts in one commit, linked as the template links them', async () => {
    const g = withSeed();
    const writer = person(g, 'Medical Writer');
    const whole = await g.startWhole(writer, PROTOCOL, { template: DOSE, blanks });
    expect(whole).toMatchObject({ from: { template: DOSE }, label: 'Dose finding, version 1.0', unseen: 0, values: { protocolName: 'Duxalate in plaque psoriasis, dose-finding protocol', plannedEnrollment: '240' } });
    const low = whole.parts.find((p) => p.title === 'Duxalate, low dose' && p.typeLabel === 'Intervention')!;
    expect(low.details).toContainEqual({ label: 'Given in', value: 'Duxalate, low dose' });
    const commits = g.commits().length;
    const made = await g.create(writer, PROTOCOL, { ...whole.values, protocolName: 'DUX-201' }, undefined, { template: DOSE, blanks });
    expect(g.commits()).toHaveLength(commits + 1);
    expect(made.created).toHaveLength(38);
    const protocol = await g.read(writer, made.created[0]);
    expect(protocol.title).toBe('DUX-201, version 0.1');
    expect(protocol.state).toEqual({ Status: 'draft' });
    const arms = g.find(writer, ls('Arm')).filter((o) => made.created.includes(o.iri));
    expect(arms.map((a) => a.title).sort()).toEqual(['Duxalate, high dose', 'Duxalate, low dose', 'Duxalate, middle dose', 'Placebo']);
    const has = (s: string, p: string, o: string) => made.changes.some((c) => c.subject === s && c.property === ls(p) && c.newValue === o);
    expect(arms.every((a) => has(a.iri, 'specifiedIn', made.created[0]))).toBe(true);
    // An estimand hangs from its objective, never from the protocol.
    const estimand = made.created.find((c) => /Estimand/.test(c))!;
    expect(made.changes.filter((c) => c.subject === estimand && /estimandOf|specifiedIn/.test(c.property)).map((c) => c.newValue)).toEqual([made.created.find((c) => /Objective/.test(c))]);
  });

  it('lets a role that may create the type use all of it, showing only what the role may read', async () => {
    const g = withSeed();
    const ben = person(g, 'Clinical Data Manager');
    const whole = await g.startWhole(ben, PROTOCOL, { template: CONFIRM, blanks });
    const made = await g.create(ben, PROTOCOL, whole.values, undefined, { template: CONFIRM, blanks });
    expect(made.created).toHaveLength(36);
    expect(whole.parts.length + whole.unseen).toBe(35);
  });

  it('leaves out a part with what it contains, and every link to it', async () => {
    const g = withSeed();
    const writer = person(g, 'Medical Writer');
    const whole = await g.startWhole(writer, PROTOCOL, { template: CONFIRM, blanks });
    // The population holds eight criteria; the first visit is where assessments are performed.
    const out = ['pop', 'v1'];
    expect(leftOutWith(whole.parts, out).size).toBe(10);
    const made = await g.create(writer, PROTOCOL, whole.values, undefined, { template: CONFIRM, blanks, leftOut: out });
    expect(made.created).toHaveLength(26);
    expect(made.created.some((c) => /Criterion|Population/.test(c))).toBe(false);
    const performed = made.changes.filter((c) => c.property === ls('performedAt'));
    expect(performed.length).toBeGreaterThan(0);
    expect(performed.every((c) => made.created.includes(c.newValue!))).toBe(true);
    expect(await reasons(g.create(writer, PROTOCOL, whole.values, undefined, { template: CONFIRM, blanks, leftOut: ['nothing'] }))).toEqual(['There is no part nothing to leave out']);
  });

  it('asks for every blank, takes no other, and offers only an approved version', async () => {
    const g = withSeed();
    const writer = person(g, 'Medical Writer');
    expect(await reasons(g.startWhole(writer, PROTOCOL, { template: DOSE, blanks: { product: 'X', measure: 'y'.repeat(201), other: 'z' } }))).toEqual(['Unknown blank other', 'Condition is required', 'Primary measure is at most 200 characters']);
    expect(await reasons(g.startWhole(writer, PROTOCOL, { template: ls('NoSuch') }))).toEqual(['No such template']);
    expect(await reasons(g.startWhole(writer, ls('Site'), { template: DOSE, blanks }))).toHaveLength(1);
    const early = withSeed([], { now: () => new Date('2026-12-30T00:00:00Z') });
    const later = withSeed([`<${ls('Draft')}> a <${NS.p}ObjectTemplate> ; <${NS.rdfs}label> "Later" ; <${NS.rdfs}comment> "c" ; <${NS.p}forType> <${PROTOCOL}> ; <${NS.p}templateVersion> "1" ; <${NS.p}approvedOn> "2027-06-01"^^<${NS.xsd}date> ; <${NS.p}order> 9 .`], { now: () => new Date('2026-12-30T00:00:00Z') });
    const templates = (x: Gateway) => x.createForm(writer, PROTOCOL).startingPoints!.flatMap((s) => s.options ?? []).flatMap((s) => s.templates ?? []).length;
    expect(templates(later)).toBe(templates(early));
    expect(fillBlanks('{a} and {b}', { a: '{b}' })).toBe('{b} and {b}');
  });
});
