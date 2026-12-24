// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIFE_SCIENCES } from '@pablo/template-life-sciences';
import { STUDIO } from '@pablo/template-studio';
import { withTemplate } from '../gateway/node';
import { NS, select } from './ontology';
import { problemClasses, stepsOf } from './problemClasses';
import type { Template } from './files';

const read = (file: string) => readFileSync(join(import.meta.dirname, '../../../../spec', file), 'utf8');
/** The rows of the first table after a heading. */
function table(spec: string, heading: string): string[][] {
  const lines = spec.split(heading)[1].split('\n');
  const start = lines.findIndex((l) => l.startsWith('|'));
  const rows: string[][] = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith('|')) break;
    rows.push(line.split('|').slice(1, -1).map((c) => c.trim()));
  }
  return rows;
}

const MARKS = ['irreversible', 'attests', 'handsOver', 'personsJudgment', 'isReason'];
const storeOf = (template: Template) => (withTemplate(template) as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;

describe('problem classes (platform spec 5.4)', () => {
  it('are the platform spec’s, in its order', () => {
    const spec = table(read('ai-native-platform-spec.md'), '#### Problem classes').map(([name]) => name);
    expect(problemClasses(storeOf(STUDIO)).map((c) => c.label)).toEqual(spec);
  });

  it('add marks that name no term the platform already has: each platform term carries one label', () => {
    const twice = select(storeOf(STUDIO), `SELECT ?term WHERE { ?term rdfs:label ?a, ?b FILTER(STRSTARTS(STR(?term), "${NS.p}") && STR(?a) < STR(?b)) }`);
    expect(twice.map((r) => r.term)).toEqual([]);
  });
});

// Each domain's answer key (platform spec 5.4, Recognizing a class): every method's steps by rule, and the marks they need.
describe.each([
  ['life sciences', LIFE_SCIENCES, 'domain-life-sciences.md', '### Problem classes'],
  ['the Studio', STUDIO, 'domain-studio.md', '### 1.6 Problem classes'],
] as const)('the answer key for %s', (_, template, file, heading) => {
  const store = storeOf(template);
  const methods = select(
    store,
    `SELECT ?method ?label ?on WHERE { ?method a p:Method ; rdfs:label ?label ; p:appliesTo/rdfs:label ?on FILTER(!STRSTARTS(STR(?method), "${NS.p}")) }`,
  );
  const key = new Map(table(read(file), heading).map(([on, method, steps, marks]) => [`${on} / ${method}`, { steps, marks }]));

  it('gives every method of the ontology, and no other', () => {
    expect([...key.keys()].sort()).toEqual(methods.map((m) => `${m.on} / ${m.label}`).sort());
  });

  it('is what the rules give for every method', () => {
    for (const m of methods) expect(stepsOf(store, m.method).map((s) => s.label).join(' → '), `${m.on} / ${m.label}`).toBe(key.get(`${m.on} / ${m.label}`)!.steps);
  });

  it('names the marks the ontology carries for each method and its inputs, and no others', () => {
    for (const m of methods) {
      const carried = select(store, `SELECT DISTINCT ?mark WHERE { { <${m.method}> ?mark true } UNION { <${m.method}> p:input ?i . ?i ?mark true } }`)
        .map((r) => r.mark.slice(NS.p.length))
        .filter((mark) => MARKS.includes(mark));
      const named = MARKS.filter((mark) => key.get(`${m.on} / ${m.label}`)!.marks.includes(`p:${mark}\``));
      expect([...new Set(carried)].sort(), `${m.on} / ${m.label}`).toEqual(named.sort());
    }
  });
});
