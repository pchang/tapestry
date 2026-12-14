/// <reference path="./shacl-engine.d.ts" />
import type { DatasetCore, Quad_Graph, Quad_Object, Quad_Predicate, Quad_Subject } from '@rdfjs/types';
import { QueryEngine } from '@comunica/query-sparql-rdfjs-lite';
import { BindingsFactory } from '@comunica/utils-bindings-factory';
import { Readable } from 'readable-stream';
import * as ns from 'shacl-engine/lib/namespaces.js';
import parsePath from 'shacl-engine/lib/parsePath.js';
import { bindingsToObject, stringifyPath } from 'shacl-engine/lib/sparql.js';

/**
 * SPARQL constraints (sh:sparql) for shape validation, as shacl-engine's own, except that every check runs on one
 * query engine. shacl-engine builds a new engine, with a new SPARQL parser, for every check, and building the parser
 * costs far more than the check itself; a precondition is checked for every method on every object To do, Offer
 * methods and Next steps look at, so in the page that cost held up the outcome of a commit (platform spec 5.4, Never in
 * the way). The engine keeps nothing about the data between queries: each query is given its own source.
 */

let shared: QueryEngine | undefined;
const engine = () => (shared ??= new QueryEngine());

/** The dataset as a source the query engine can read. */
class DatasetSource {
  constructor(private readonly dataset: DatasetCore) {}
  match(subject?: Quad_Subject | null, predicate?: Quad_Predicate | null, object?: Quad_Object | null, graph?: Quad_Graph | null) {
    return Readable.from(this.dataset.match(subject, predicate, object, graph));
  }
}

interface ShapePointer {
  sparql: { out(terms: unknown[]): { value?: string; terms: unknown[] }; terms: unknown[] };
  path?: unknown;
}
interface Factory {
  variable(name: string): unknown;
}
interface ValidationContext {
  factory: Factory;
  focusNode: { dataset: DatasetCore; term: unknown; node(terms: unknown[]): unknown };
  violation(component: unknown, options: Record<string, unknown>): void;
  debug(component: unknown, options: Record<string, unknown>): void;
}
interface Row {
  get(variable: string): unknown;
  has(variable: string): boolean;
}

async function select(dataset: DatasetCore, factory: Factory, query: string, bindings: [unknown, unknown][]): Promise<Row[]> {
  const initialBindings = new BindingsFactory(factory as never).bindings(bindings as never);
  const stream = await engine().queryBindings(query, { sources: [new DatasetSource(dataset) as never], initialBindings });
  return (await stream.toArray()) as unknown as Row[];
}

type Prefixes = { out(terms: unknown[]): Iterable<Prefixes> & { value?: string } };
function stringifyPrefixes(ptr: Prefixes, prefixes: string[] = []): string[] {
  for (const imports of ptr.out([ns.owl.imports])) stringifyPrefixes(imports, prefixes);
  for (const declare of ptr.out([ns.sh.declare])) prefixes.push(`PREFIX ${declare.out([ns.sh.prefix]).value}: <${declare.out([ns.sh.namespace]).value}>`);
  return prefixes;
}

function compileSparql(shape: ShapePointer) {
  const selectQuery = shape.sparql.out([ns.sh.select]).value;
  const prefixes = stringifyPrefixes(shape.sparql.out([ns.sh.prefixes]) as unknown as Prefixes);
  const query = [...prefixes, selectQuery].filter(Boolean).join('\n').split('$PATH').join(String(stringifyPath(shape.path)));
  const message = shape.sparql.out([ns.sh.message]).terms;
  const source = shape.sparql.terms;
  return {
    generic: async (context: ValidationContext) => {
      const rows = await select(context.focusNode.dataset, context.factory, query, [[context.factory.variable('this'), context.focusNode.term]]);
      for (const row of rows) {
        const args = bindingsToObject(row);
        const path = row.has('path') && parsePath(context.focusNode.node([row.get('path')]));
        const value = context.focusNode.node([row.get('value') || context.focusNode.term]);
        context.violation(ns.sh.SPARQLConstraintComponent, { args, message, path, source, value });
      }
      if (rows.length === 0) context.debug(ns.sh.SPARQLConstraintComponent, { source });
    },
  };
}

/** The validations to give a Validator: SPARQL constraints, checked on the shared engine. */
export const validations = new Map([[ns.sh.sparql, compileSparql]]);
