import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { accessErrors } from '../ontology/access';
import { compileWorld, DescriptionError, type CompiledWorld } from '../ontology/describe';
import { compileJoinedWorld } from '../ontology/combine';
import { validateData } from '../ontology/methods';
import { defaultGraphDataset, NS } from '../ontology/ontology';
import { loadOntology, ontologyDirs, ontologyFiles, type Template } from '../ontology/files';
import { exportLocation, Gateway, type ExportStore, type GatewayOptions } from './gateway';
import { fromNQuads, Journal, seedFingerprint } from './journal';

/** Starting a gateway on the server: on a template's ontology and seed graph, with or without a journal. */

/**
 * The adapter that reads a template's dataset versions (platform spec 3.2, Measures and observations): files in its
 * datasets folder, by their location, never outside it.
 */
export function templateDatasets(template: Template): (location: string) => string | undefined {
  const root = normalize(template.datasetsDir);
  return (location) => {
    const path = normalize(join(root, location));
    if (!path.startsWith(root + sep) || !existsSync(path)) return undefined;
    return readFileSync(path, 'utf8');
  };
}

/**
 * Exports kept on disk (platform spec 3.3, Both directions): each file as given, under root, by its checksum. A file
 * already kept is not written again; a location outside root is never read.
 */
export function diskExports(root: string): ExportStore {
  const base = normalize(root);
  const pathOf = (location: string) => {
    const path = normalize(join(base, location));
    return path.startsWith(base + sep) ? path : undefined;
  };
  return {
    keep: (checksum, name, text) => {
      const location = exportLocation(checksum, name);
      const path = pathOf(location)!;
      if (!existsSync(path)) {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, text, 'utf8');
      }
      return location;
    },
    read: (location) => {
      const path = pathOf(location);
      return path && existsSync(path) ? readFileSync(path, 'utf8') : undefined;
    },
  };
}

/** A template's ontology with its seed graph, in memory only: the starting point for tests and previews. */
export function withTemplate(template: Template, extraTurtle: string[] = [], options: GatewayOptions = {}): Gateway {
  return new Gateway(loadOntology([readFileSync(template.seedFile, 'utf8'), ...extraTurtle], template), { datasets: templateDatasets(template), ...options });
}

/**
 * A template's ontology with its seed graph and everything in the journal at journalPath (platform spec section 3.4,
 * Persistence). Creates the journal if it does not exist. Refuses to start if the journal's chain is broken or it was
 * written on a different ontology or seed, unless asked to set such a stale journal aside. Exports an import reads are kept beside the journal.
 */
export function openGateway(
  journalPath: string,
  template: Template,
  options: Omit<GatewayOptions, 'journal'> & {
    extraTurtle?: string[];
    /** Development mode only: set a stale journal aside and start from the seed, telling onSetAside where it went. */
    setAsideStaleJournal?: boolean;
    onSetAside?: (setAside: string) => void;
  } = {},
): Gateway {
  const sources = [readFileSync(template.seedFile, 'utf8'), ...(options.extraTurtle ?? [])];
  const graph = loadOntology(sources, template);
  // What the journal builds on is the model as well as the seed: under another model, what it recorded may not conform.
  const model = ontologyFiles(ontologyDirs(template)).map((f) => readFileSync(f, 'utf8'));
  const { setAsideStaleJournal, onSetAside, ...gatewayOptions } = options;
  const opened = Journal.open(journalPath, seedFingerprint([...model, ...sources]), options.now?.() ?? new Date(), { setAsideStale: setAsideStaleJournal });
  const { journal, entries } = opened;
  if (opened.setAside) onSetAside?.(opened.setAside);
  for (const entry of entries) {
    for (const q of fromNQuads(entry.removed)) graph.store.delete(q);
    for (const q of fromNQuads(entry.added)) graph.store.add(q);
  }
  graph.dataset = defaultGraphDataset(graph.store);
  return new Gateway(graph, { datasets: templateDatasets(template), exports: diskExports(dirname(journalPath)), ...gatewayOptions, journal });
}

/**
 * A world built in memory from its Turtle, its ontology's files and its seed graph, loaded after the platform vocabulary
 * as a template's are: a preview world (platform spec 3.4, Many worlds). It has no journal, so what is done in it is gone
 * when the server stops, and its signatures are development signatures, never valid.
 */
export function fromTurtle(turtle: string[], options: Omit<GatewayOptions, 'journal' | 'developmentSignatures'> = {}): Gateway {
  return new Gateway(loadOntology(turtle), { ...options, developmentSignatures: true });
}

/**
 * A world description, compiled and checked as any world is (platform spec 3.1, From a description): loaded after the
 * platform vocabulary, its grants checked and every example validated against every shape. Refused with a
 * DescriptionError whose reasons name the part they come from. The world it gives is a preview world, as fromTurtle's.
 */
export async function compiledWorld(description: unknown, options: Omit<GatewayOptions, 'journal' | 'developmentSignatures'> = {}): Promise<{ world: CompiledWorld; gateway: Gateway }> {
  // A joined world names the domain descriptions it uses (platform spec 3.1, Domains described apart, and joined).
  const joined = typeof description === 'object' && description !== null && 'uses' in description;
  const world = joined ? compileJoinedWorld(description) : compileWorld(description);
  let graph;
  try {
    graph = loadOntology([world.ontology, world.seed]);
  } catch (e) {
    // The compiler writes only escaped literals and terms it made, so this is the compiler's fault, never the description's.
    throw new Error(`The compiled world does not parse: ${(e as Error).message}`);
  }
  const reasons = accessErrors(graph.store);
  const example = (iri: string) => (iri.startsWith(NS.d) ? `Example ${iri.slice(NS.d.length)}` : iri);
  for (const problem of await validateData(graph)) {
    const at = problem.indexOf(': ');
    reasons.push(`${example(problem.slice(0, at))}: ${problem.slice(at + 2)}`);
  }
  if (reasons.length) throw new DescriptionError(reasons);
  return { world, gateway: new Gateway(graph, { ...options, developmentSignatures: true }) };
}

/**
 * Why a world description does not pass, for an input that takes one (platform spec 3.3, Asking): the reasons a compiled
 * world gives, each naming its part, or none. A deployment gives it to the gateway as its checkWorld option.
 */
export async function checkWorldDescription(description: unknown): Promise<string[]> {
  try {
    await compiledWorld(description);
    return [];
  } catch (e) {
    if (e instanceof DescriptionError) return e.reasons;
    throw e;
  }
}
