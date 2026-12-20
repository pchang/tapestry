// @vitest-environment node
/// <reference path="./shacl-engine.d.ts" />
import rdf from 'rdf-ext';
import { Validator } from 'shacl-engine';
import { validations as engineValidations } from 'shacl-engine/sparql.js';
import { describe, expect, it, vi } from 'vitest';
import { LIFE_SCIENCES } from '@tapestry/template-life-sciences';
import { STUDIO } from '@tapestry/template-studio';
import { readFileSync } from 'node:fs';
import { loadOntology } from './files';
import { conformanceProblems, validateData, validatorFor } from './methods';
import { iri, select, type Graph } from './ontology';
import { boundToFocus } from './sparqlConstraints';

vi.setConfig({ testTimeout: 600_000 });

const focus = rdf.namedNode('https://example.org/x');

describe('pre-binding $this (platform spec 3.4, Validation)', () => {
  it('puts the focus node where $this is used, and leaves it out of the projection', () => {
    expect(boundToFocus('SELECT $this WHERE { ?qe ex:raisedOn $this ; ex:status ?s . FILTER(?s != ex:closed) }', focus)).toBe(
      'SELECT * WHERE { ?qe ex:raisedOn <https://example.org/x> ; ex:status ?s . FILTER(?s != ex:closed) }',
    );
  });

  it('binds $this inside FILTER NOT EXISTS, where a VALUES clause after the pattern would not reach', () => {
    expect(boundToFocus('SELECT $this WHERE {\n  FILTER NOT EXISTS { $this ex:in ?s . ?s ex:status ex:open }\n}', focus)).toBe(
      'SELECT * WHERE {\n  FILTER NOT EXISTS { <https://example.org/x> ex:in ?s . ?s ex:status ex:open }\n}',
    );
  });

  it('keeps the other projected variables, and writes the node inside a projected expression', () => {
    expect(boundToFocus('SELECT DISTINCT ?this ?value (STR($this) AS ?name) { ?this ex:p ?value . }', focus)).toBe(
      'SELECT DISTINCT  ?value (STR(<https://example.org/x>) AS ?name) { <https://example.org/x> ex:p ?value . }',
    );
  });

  it('touches no other variable, string, IRI, comment or prefixed name', () => {
    const query = 'SELECT $this WHERE { ?thisOne ex:select "a $this" ; <urn:$this> ?o . # $this\n $this. }';
    expect(boundToFocus(query, focus)).toBe('SELECT * WHERE { ?thisOne ex:select "a $this" ; <urn:$this> ?o . # $this\n <https://example.org/x>. }');
  });

  it('writes a literal focus node as SPARQL does', () => {
    expect(boundToFocus('SELECT $this WHERE { ?s ex:p $this }', rdf.literal('3', rdf.namedNode('http://www.w3.org/2001/XMLSchema#integer')))).toBe(
      'SELECT * WHERE { ?s ex:p "3"^^<http://www.w3.org/2001/XMLSchema#integer> }',
    );
  });

  it('leaves to the validator’s own engine what substitution does not cover', () => {
    expect(boundToFocus('SELECT $this WHERE { ?s ex:p $this }', rdf.blankNode('b'))).toBeUndefined();
    expect(boundToFocus('SELECT $this WHERE { { SELECT ?s WHERE { ?s ex:p $this } } }', focus)).toBeUndefined();
    expect(boundToFocus('SELECT $this WHERE { $this ex:p $currentShape }', focus)).toBeUndefined();
  });
});

/** Every SPARQL-constrained shape, with the objects it is checked on: those it targets, or those its method applies to. */
function constrained(graph: Graph) {
  const rows = select(
    graph.store,
    `SELECT DISTINCT ?shape ?object WHERE {
      ?shape sh:sparql ?constraint .
      { ?shape sh:targetClass ?type } UNION { ?method p:precondition ?shape ; p:appliesTo ?type }
      ?object a ?type ; p:identifier ?i .
    }`,
  );
  const byShape = new Map<string, string[]>();
  for (const { shape, object } of rows) byShape.set(shape, [...(byShape.get(shape) ?? []), object]);
  return byShape;
}

describe('giving the event loop a turn', () => {
  // A validation answered by the store never waits on anything; without a turn, the store's terms are never freed.
  const graph = loadOntology([readFileSync(LIFE_SCIENCES.seedFile, 'utf8')], LIFE_SCIENCES);
  const turned = () => {
    const seen = { turned: false };
    setImmediate(() => (seen.turned = true));
    return seen;
  };

  it('after validating the whole graph', async () => {
    const seen = turned();
    await validateData(graph);
    expect(seen.turned).toBe(true);
  });

  it('after checking an object against its shapes', async () => {
    const [shape, objects] = [...constrained(graph)][0];
    const validator = validatorFor(graph);
    await validateData(graph, validator);
    const seen = turned();
    await conformanceProblems(graph, objects[0], [shape], validator);
    expect(seen.turned).toBe(true);
  });
});

describe.each([LIFE_SCIENCES, STUDIO])('the same answers as the validator’s own engine, in $world', (template) => {
  const graph = loadOntology([readFileSync(template.seedFile, 'utf8')], template);
  const reference = new Validator(graph.dataset, { factory: rdf, validations: engineValidations });

  // The Studio's seed holds no object a SPARQL constraint is checked on; the change sets that do are made in its tests.
  it.runIf(template === LIFE_SCIENCES)('on every SPARQL-constrained shape and every object it is checked on', async () => {
    const shapes = constrained(graph);
    expect(shapes.size).toBeGreaterThan(0);
    let failing = 0;
    let passing = 0;
    for (const [shape, objects] of shapes) {
      for (const object of objects) {
        const ours = await conformanceProblems(graph, object, [shape], validatorFor(graph));
        const report = await reference.validate({ dataset: graph.dataset, terms: [iri(object)] }, [{ terms: [iri(shape)] }]);
        const theirs = [...new Set(report.results.flatMap((r) => r.message.map((m) => m.value)))];
        expect({ shape, object, problems: ours }).toEqual({ shape, object, problems: theirs });
        if (ours.length) failing++;
        else passing++;
      }
    }
    // Both outcomes are exercised, so agreement is not agreement on nothing.
    expect(failing).toBeGreaterThan(0);
    expect(passing).toBeGreaterThan(0);
  });

  it('on the whole graph', async () => {
    const report = await reference.validate({ dataset: graph.dataset });
    expect(await validateData(graph)).toEqual(
      report.results.map((r) => `${r.focusNode.term.value}: ${r.message.map((m) => m.value).join('; ') || r.sourceShape?.term.value}`),
    );
  });
});
