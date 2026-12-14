// @vitest-environment node
import { readFileSync } from 'node:fs';
import rdf from 'rdf-ext';
import { Validator } from 'shacl-engine';
import { validations as engineValidations } from 'shacl-engine/sparql.js';
import { describe, expect, it, vi } from 'vitest';
import { loadLifeSciences, SEED_FILE } from '../test/lifeSciences';
import { conformanceProblems, validatorFor } from './methods';
import { select } from './ontology';
import { validations } from './sparqlConstraints';

vi.setConfig({ testTimeout: 300_000 });

// SPARQL constraints run on one shared query engine (sparqlConstraints.ts). They must answer exactly as shacl-engine's own.
describe('SPARQL constraints on a shared query engine', () => {
  it('report what shacl-engine reports, for every precondition on every object of the seed', async () => {
    const graph = loadLifeSciences([readFileSync(SEED_FILE, 'utf8')]);
    const preconditions = select(
      graph.store,
      `SELECT DISTINCT ?o ?pre WHERE { ?m a p:Method ; p:appliesTo ?type ; p:precondition ?pre . ?o a ?type } ORDER BY ?o ?pre`,
    );
    // Enough of them, SPARQL constraints among them, and some that fail, for the comparison to mean something.
    expect(preconditions.length).toBeGreaterThan(50);
    const sparql = new Set(select(graph.store, `SELECT DISTINCT ?pre WHERE { ?m p:precondition ?pre . ?pre (sh:property|sh:not|sh:and/rdf:rest*/rdf:first|sh:or/rdf:rest*/rdf:first)* ?s . ?s sh:sparql ?q }`).map((r) => r.pre));
    expect(sparql.size).toBeGreaterThan(5);
    let sparqlFailing = 0;
    const shared = validatorFor(graph);
    const engine = new Validator(graph.dataset, { factory: rdf, validations: engineValidations });
    let failing = 0;
    for (const { o, pre } of preconditions) {
      const ours = await conformanceProblems(graph, o, [pre], shared);
      expect(ours, `${pre} on ${o}`).toEqual(await conformanceProblems(graph, o, [pre], engine));
      if (ours.length) failing++;
      if (ours.length && sparql.has(pre)) sparqlFailing++;
    }
    expect(failing).toBeGreaterThan(10);
    expect(sparqlFailing).toBeGreaterThan(5);
    expect(validations.size).toBe(1);
  });
});
