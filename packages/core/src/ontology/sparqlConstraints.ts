/// <reference path="./shacl-engine.d.ts" />
import type { DatasetCore, Term } from '@rdfjs/types';
import * as oxigraph from 'oxigraph';
import rdf from 'rdf-ext';
import * as ns from 'shacl-engine/lib/namespaces.js';
import parsePath from 'shacl-engine/lib/parsePath.js';
import { stringifyPath } from 'shacl-engine/lib/sparql.js';
import { validations as engineValidations } from 'shacl-engine/sparql.js';

/**
 * SHACL-SPARQL constraints (sh:sparql), run on the graph's own Oxigraph store (platform spec 3.4, Validation).
 *
 * The validator reads the data graph as an RDF/JS dataset, which is the default graph of an Oxigraph store. A
 * constraint's SELECT query is answered by that store: the query with $this pre-bound to the focus node, as SHACL
 * defines it, by putting the focus node in place of the variable. Its results are the constraint's violations, as
 * before. Shapes are validated in full, every shape against every focus node; only the engine that answers each
 * query changes.
 *
 * A query is answered by the validator's own engine instead when the store is not known, the focus node cannot be
 * written in a query (a blank node), or the query holds what substitution does not cover: a nested SELECT, or the
 * pre-bound variables $shapesGraph and $currentShape.
 */

const stores = new WeakMap<DatasetCore, oxigraph.Store>();

/**
 * Lets the event loop turn once. Answered by the store, a validation runs to the end without ever giving the event
 * loop a turn, and the finalizers of the store's terms, which free them once collected, run only on a turn: a run of
 * validations that never gives one piles them up until every collection is slowed by them. Each validation gives one
 * turn when it ends: setImmediate on the server, a message to itself in the browser, which, unlike a timer, is not
 * delayed.
 */
export function turn(): Promise<void> {
  if (typeof setImmediate === 'function') return new Promise((resolve) => setImmediate(resolve));
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/** Says which store holds a dataset, as its default graph, while it is validated. */
export function answeredBy(dataset: DatasetCore, store: oxigraph.Store) {
  stores.set(dataset, store);
}

type Ptr = Iterable<Ptr> & {
  term: Term;
  terms: Term[];
  value?: string;
  out(predicates: Term[]): Ptr;
  node(terms: Term[]): Ptr;
  dataset: DatasetCore;
};
interface Context {
  focusNode: Ptr;
  factory: typeof rdf;
  violation(component: Term, details: Record<string, unknown>): void;
  debug(component: Term, details: Record<string, unknown>): void;
}
interface CompiledShape {
  sparql: Ptr;
  path?: unknown;
}

const engine = [...(engineValidations as Map<Term, (shape: CompiledShape) => { generic: (context: Context) => Promise<void> }>)].find(([term]) => term.equals(ns.sh.sparql))![1];

function prefixesOf(ptr: Ptr, prefixes: string[] = []): string[] {
  for (const imported of ptr.out([ns.owl.imports])) prefixesOf(imported, prefixes);
  for (const declared of ptr.out([ns.sh.declare])) {
    prefixes.push(`PREFIX ${declared.out([ns.sh.prefix]).value}: <${declared.out([ns.sh.namespace]).value}>`);
  }
  return prefixes;
}

/** A term as SPARQL writes it, or undefined for one a query cannot name (a blank node). */
function written(term: Term): string | undefined {
  if (term.termType === 'NamedNode') return `<${term.value}>`;
  if (term.termType === 'Literal') return oxigraph.literal(term.value, term.language || oxigraph.namedNode(term.datatype.value)).toString();
  return undefined;
}

/** The query's tokens that are not inside a string, an IRI or a comment, with their positions. */
function words(query: string): { text: string; at: number }[] {
  const found: { text: string; at: number }[] = [];
  let i = 0;
  while (i < query.length) {
    const c = query[i];
    if (c === '#') {
      while (i < query.length && query[i] !== '\n') i++;
    } else if (c === '"' || c === "'") {
      const long = query.startsWith(c.repeat(3), i);
      const end = long ? c.repeat(3) : c;
      i += end.length;
      while (i < query.length && !query.startsWith(end, i)) i += query[i] === '\\' ? 2 : 1;
      i += end.length;
    } else if (c === '<' && /^<[^<>"{}|^`\\\s]*>/.test(query.slice(i))) {
      i = query.indexOf('>', i) + 1;
    } else if (/[A-Za-z_?$:]/.test(c)) {
      // A variable, a keyword, or a prefixed name, whole, so that ex:select is not the keyword and ?this. is ?this.
      const m = /^[?$][A-Za-z0-9_]+/.exec(query.slice(i)) ?? /^(?:[A-Za-z_][A-Za-z0-9_.-]*)?(?::[A-Za-z0-9_.:%-]*)?/.exec(query.slice(i));
      const text = m?.[0].replace(/\.+$/, '') || c;
      found.push({ text, at: i });
      i += text.length;
    } else {
      if (!/\s/.test(c)) found.push({ text: c, at: i });
      i++;
    }
  }
  return found;
}

/**
 * The query with $this pre-bound to the focus node: the node written wherever the variable is used, and the variable
 * left out of the projection, so the query asks about that node alone. Undefined when substitution does not cover it.
 */
export function boundToFocus(query: string, focus: Term): string | undefined {
  const node = written(focus);
  if (!node) return undefined;
  const tokens = words(query);
  const isThis = (t: string) => t === '$this' || t === '?this';
  if (tokens.some((t) => t.text === '$shapesGraph' || t.text === '?shapesGraph' || t.text === '$currentShape' || t.text === '?currentShape')) return undefined;
  const selects = tokens.filter((t) => /^select$/i.test(t.text));
  if (selects.length !== 1) return undefined;
  const select = tokens.indexOf(selects[0]);
  const whereOrBrace = tokens.findIndex((t, i) => i > select && (t.text === '{' || /^where$/i.test(t.text)));
  if (whereOrBrace < 0) return undefined;

  const edits: { at: number; length: number; text: string }[] = [];
  let depth = 0;
  let projected = false;
  for (let i = select + 1; i < whereOrBrace; i++) {
    const t = tokens[i];
    if (t.text === '(') depth++;
    else if (t.text === ')') depth--;
    if (isThis(t.text)) {
      // A bare $this in the projection is left out; inside an expression, the node stands in for it.
      edits.push({ at: t.at, length: t.text.length, text: depth > 0 ? node : '' });
      if (depth > 0) projected = true;
    } else if (!/^(distinct|reduced)$/i.test(t.text)) projected = true;
  }
  // With nothing else projected, the query asks for every row, as many as it had for the focus node.
  if (!projected) {
    const bare = edits.find((e) => e.text === '');
    if (bare) bare.text = '*';
    else edits.push({ at: tokens[whereOrBrace].at, length: 0, text: '* ' });
  }
  for (const t of tokens.slice(whereOrBrace)) if (isThis(t.text)) edits.push({ at: t.at, length: t.text.length, text: node });

  let bound = query;
  for (const e of edits.sort((a, b) => b.at - a.at)) bound = bound.slice(0, e.at) + e.text + bound.slice(e.at + e.length);
  return bound;
}

/** An Oxigraph term as an RDF/JS term of the validator's factory. */
function own(term: oxigraph.Term, factory: typeof rdf): Term {
  if (term.termType === 'NamedNode') return factory.namedNode(term.value);
  if (term.termType === 'BlankNode') return factory.blankNode(term.value);
  if (term.termType === 'Literal') return factory.literal(term.value, term.language || factory.namedNode(term.datatype.value));
  return term as unknown as Term;
}

function compileSparql(shape: CompiledShape) {
  const select = shape.sparql.out([ns.sh.select]).value ?? '';
  const prefixes = prefixesOf(shape.sparql.out([ns.sh.prefixes]));
  const path = stringifyPath(shape.path);
  const message = shape.sparql.out([ns.sh.message]).terms;
  const source = shape.sparql.terms;
  const query = [...prefixes, select].filter(Boolean).join('\n').split('$PATH').join(path ?? '');
  const fallback = engine(shape).generic;

  return {
    generic: async (context: Context) => {
      const store = stores.get(context.focusNode.dataset);
      const bound = store && boundToFocus(query, context.focusNode.term);
      if (!store || !bound) return fallback(context);

      const rows = store.query(bound) as Map<string, oxigraph.Term>[];
      for (const row of rows) {
        const args: Record<string, Term> = { this: context.focusNode.term };
        for (const [key, value] of row) args[key] = own(value, context.factory);
        const pathTerm = args.path;
        const value = context.focusNode.node([args.value ?? context.focusNode.term]);
        context.violation(ns.sh.SPARQLConstraintComponent, { args, message, path: pathTerm ? parsePath(context.focusNode.node([pathTerm])) : false, source, value });
      }
      if (rows.length === 0) context.debug(ns.sh.SPARQLConstraintComponent, { source });
    },
  };
}

/** The validations to give a validator: SHACL-SPARQL constraints answered by the graph's store. */
export const validations = new Map([[ns.sh.sparql, compileSparql]]);
