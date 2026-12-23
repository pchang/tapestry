// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIFE_SCIENCES } from '@pablo/template-life-sciences';
import { STUDIO } from '@pablo/template-studio';
import { withTemplate } from '../gateway/node';
import { archetypeOf } from './archetypes';
import { NS, select } from './ontology';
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

const classes = table(read('ai-native-platform-spec.md'), '#### Problem classes').map(([name]) => name);

interface Method {
  method: string;
  label: string;
  on: string;
  signed: boolean;
  /** Preconditions beyond the method's own: any but the one named for the method alone. */
  further: number;
}

function methods(template: Template) {
  const store = (withTemplate(template) as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;
  const rows = select(
    store,
    `SELECT ?method ?label ?on (SAMPLE(?sig) AS ?signed) (GROUP_CONCAT(DISTINCT STR(?pre); separator=" ") AS ?pres) WHERE {
      ?method a p:Method ; rdfs:label ?label ; p:appliesTo/rdfs:label ?on .
      OPTIONAL { ?method p:requiresSignature ?sig } OPTIONAL { ?method p:precondition ?pre }
      FILTER(!STRSTARTS(STR(?method), "${NS.p}"))
    } GROUP BY ?method ?label ?on`,
  );
  return {
    store,
    list: rows.map(
      (r): Method => ({
        method: r.method,
        label: r.label,
        on: r.on,
        signed: r.signed === 'true',
        further: (r.pres ? r.pres.split(' ') : []).filter((pre) => !pre.endsWith(`${r.method.split(/[#/]/).pop()}-pre`)).length,
      }),
    ),
  };
}

// Each domain's answer key (platform spec 5.4, Recognizing a class): every method's steps, held to its ontology.
describe.each([
  ['life sciences', LIFE_SCIENCES, 'domain-life-sciences.md', '### Problem classes'],
  ['the Studio', STUDIO, 'domain-studio.md', '### 1.6 Problem classes'],
] as const)('the answer key for %s', (_, template, file, heading) => {
  const { store, list } = methods(template);
  const key = new Map(table(read(file), heading).map(([on, method, steps, marks]) => [`${on} / ${method}`, { steps: steps.split(' → '), marks }]));
  const each = (check: (m: Method, steps: string[]) => void) => {
    for (const m of list) check(m, key.get(`${m.on} / ${m.label}`)!.steps);
  };

  it('gives every method of the ontology, and no other', () => {
    expect([...key.keys()].sort()).toEqual(list.map((m) => `${m.on} / ${m.label}`).sort());
  });

  it('names only the platform’s problem classes', () => {
    for (const [name, { steps }] of key) for (const step of steps) expect(classes, name).toContain(step);
  });

  it('ends each method in one commit, after everything the person gives', () => {
    const commits = ['Go-ahead', 'Vouching', 'Point of no return', 'Handing over'];
    each((m, steps) => {
      const last = steps.at(-1) === 'Follows from the data' && steps.length > 1 ? steps.length - 2 : steps.length - 1;
      expect(commits, m.label).toContain(steps[last]);
      expect(steps.slice(0, last).filter((s) => commits.includes(s)), m.label).toEqual([]);
    });
  });

  it('checks first exactly where the ontology has a precondition beyond the method’s own', () => {
    each((m, steps) => expect(steps[0] === 'Follows from the data', m.label).toBe(m.further > 0));
  });

  it('commits a signed method as Vouching or Point of no return', () => {
    each((m, steps) => {
      if (m.signed) expect(steps.filter((s) => s === 'Vouching' || s === 'Point of no return'), m.label).toHaveLength(1);
    });
  });

  it('follows a run in the background with how it ended, a comparison with Weigh alternatives, and a talk with Hard to put in fields', () => {
    each((m, steps) => {
      const archetype = archetypeOf(store, m.method).label;
      if (archetype === 'Start and track') expect(steps.slice(-2), m.label).toEqual(['Go-ahead', 'Follows from the data']);
      else expect(steps.at(-1), m.label).not.toBe('Follows from the data');
      expect(steps.includes('Weigh alternatives'), m.label).toBe(archetype === 'Compare and decide');
      if (archetype === 'Talk it through') expect(steps, m.label).toContain('Hard to put in fields');
    });
  });
});
