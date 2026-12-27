/// <reference path="./shacl-engine.d.ts" />
import rdf from 'rdf-ext';
import { Validator } from 'shacl-engine';
import { backgroundBlocks } from './analyses';
import { archetypeOf, type Archetype } from './archetypes';
import { stepsOf, type ProblemClass } from './problemClasses';
import { ask, iri, select, type Graph } from './ontology';
import { answeredBy, turn, validations } from './sparqlConstraints';

/**
 * Which methods can run on an object, and why the others cannot (platform spec 4, steps 3 and 6).
 * A method is available when the object conforms to the method's precondition shape and the
 * role may run it. Precondition messages are the reasons shown to people.
 */

export interface MethodOption {
  method: string;
  label: string;
  available: boolean;
  /** Why the method is blocked, from its precondition shape and the role. Empty when available. */
  blocks: string[];
  /** How the person runs it (platform spec 5.4). */
  archetype: Archetype;
  /** Its steps by rule, each a problem class, in the order the person meets them (platform spec 5.4, Recognizing a class). */
  steps?: ProblemClass[];
  /** True for an action a person chooses to take, not work waiting, such as running an analysis (platform spec 5.1). */
  onDemand?: boolean;
  /** True for a task that carries its object's work on (platform spec 5.1, To do, The main action). */
  mainAction?: boolean;
  /**
   * Needs you (platform spec 5.4, Preconditions are a step): each reason a precondition gives, with the methods that
   * clear it where the ontology says so. Absent when no precondition blocks it.
   */
  needs?: Need[];
}

/** A reason a method is blocked, with the methods whose effect would clear it. */
export interface Need {
  reason: string;
  clearedBy: { method: string; label: string }[];
}

/**
 * The methods that clear a precondition's reason (platform spec 5.4, Preconditions are a step): where the reason is a
 * property shape asking the object for a state, the other methods on its type whose effect sets that state. A rule
 * written as a query over other objects says nothing of what clears it, so it has none.
 */
export function clearedBy(store: Graph['store'], object: string, method: string, reason: string): Need['clearedBy'] {
  return select(
    store,
    `SELECT DISTINCT ?method ?label WHERE {
       <${method}> p:precondition ?pre .
       { ?pre sh:property ?shape } UNION { BIND(?pre AS ?shape) }
       ?shape sh:message ${JSON.stringify(reason)} ; sh:path ?path .
       { ?shape sh:hasValue ?value } UNION { ?shape sh:in/rdf:rest*/rdf:first ?value }
       <${object}> a ?type .
       ?method a p:Method ; p:appliesTo ?type ; p:effect ?effect ; rdfs:label ?label .
       ?effect p:dimension ?path ; p:value ?value .
       FILTER(?method != <${method}>)
     } ORDER BY ?label`,
  ).map((r) => ({ method: r.method, label: r.label }));
}

/** `mayRun`, when given, says whether the principal may run a method on this object, through any of its holdings. */
export async function methodsFor(graph: Graph, object: string, mayRun?: (method: string) => boolean): Promise<MethodOption[]> {
  const rows = select(
    graph.store,
    `SELECT ?method ?label ?pre WHERE {
       <${object}> a ?type .
       ?method a p:Method ; p:appliesTo ?type ; rdfs:label ?label .
       # A set method acts on a selection, never on one object alone (platform spec 5.4, Acting on a set).
       FILTER NOT EXISTS { ?method p:onSet true }
       OPTIONAL { ?method p:precondition ?pre }
     } ORDER BY ?label ?pre`,
  );
  // A method may have several precondition shapes; every one must hold.
  const methods = new Map<string, { label: string; preconditions: string[] }>();
  for (const { method, label, pre } of rows) {
    const entry = methods.get(method) ?? { label, preconditions: [] };
    if (pre) entry.preconditions.push(pre);
    methods.set(method, entry);
  }

  const options: MethodOption[] = [];
  for (const [method, { label, preconditions }] of methods) {
    const blocks: string[] = [];
    if (mayRun && !mayRun(method)) blocks.push('Your role cannot run this method');
    blocks.push(...backgroundBlocks(graph.store, method));
    const unmet = await conformanceProblems(graph, object, preconditions);
    blocks.push(...unmet);
    const needs = unmet.map((reason) => ({ reason, clearedBy: clearedBy(graph.store, object, method, reason) }));
    const onDemand = ask(graph.store, `ASK { <${method}> p:onDemand true }`);
    const mainAction = !onDemand && ask(graph.store, `ASK { <${method}> p:mainAction true }`);
    options.push({
      method,
      label,
      available: blocks.length === 0,
      blocks: [...new Set(blocks)],
      archetype: archetypeOf(graph.store, method),
      steps: stepsOf(graph.store, method),
      ...(onDemand ? { onDemand } : {}),
      ...(mainAction ? { mainAction } : {}),
      ...(needs.length ? { needs } : {}),
    });
  }
  return options;
}

const validators = new WeakMap<Graph['dataset'], Validator>();

/**
 * A validator for the graph's current state, compiled from its shapes once and kept while that state is current.
 * A graph's dataset is never changed in place: a change gives it a new dataset, and so a validator compiled anew.
 */
export function validatorFor(graph: Graph): Validator {
  let validator = validators.get(graph.dataset);
  if (!validator) {
    validator = new Validator(graph.dataset, { factory: rdf, validations });
    validators.set(graph.dataset, validator);
  }
  return validator;
}

/** The messages of every shape the focus node does not conform to. Empty when it conforms to all. */
export async function conformanceProblems(graph: Graph, focus: string, shapes: string[], validator = validatorFor(graph)): Promise<string[]> {
  const problems: string[] = [];
  answeredBy(graph.dataset, graph.store);
  for (const shape of shapes) {
    const report = await validator.validate({ dataset: graph.dataset, terms: [iri(focus)] }, [{ terms: [iri(shape)] }]);
    for (const result of report.results) problems.push(...result.message.map((m) => m.value));
    if (!report.conforms && report.results.every((r) => r.message.length === 0)) problems.push(`Does not conform to ${shape}`);
  }
  await turn();
  return [...new Set(problems)];
}

/**
 * Validates instance data against every shape that targets it. Returns the problems found. A validator compiled once
 * from the same shapes may be given, so the shapes are not compiled again for every check.
 */
export async function validateData(graph: Graph, validator = validatorFor(graph)): Promise<string[]> {
  answeredBy(graph.dataset, graph.store);
  const report = await validator.validate({ dataset: graph.dataset });
  await turn();
  return report.results.map(
    (r) => `${r.focusNode.term.value}: ${r.message.map((m) => m.value).join('; ') || r.sourceShape?.term.value}`,
  );
}
