import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { defaultGraphDataset } from '../ontology/ontology';
import { loadOntology, type Template } from '../ontology/files';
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
 * written on a different seed. Exports an import reads are kept beside the journal.
 */
export function openGateway(journalPath: string, template: Template, options: Omit<GatewayOptions, 'journal'> & { extraTurtle?: string[] } = {}): Gateway {
  const sources = [readFileSync(template.seedFile, 'utf8'), ...(options.extraTurtle ?? [])];
  const graph = loadOntology(sources, template);
  const { journal, entries } = Journal.open(journalPath, seedFingerprint(sources), options.now?.() ?? new Date());
  for (const entry of entries) {
    for (const q of fromNQuads(entry.removed)) graph.store.delete(q);
    for (const q of fromNQuads(entry.added)) graph.store.add(q);
  }
  graph.dataset = defaultGraphDataset(graph.store);
  return new Gateway(graph, { datasets: templateDatasets(template), exports: diskExports(dirname(journalPath)), ...options, journal });
}

/**
 * A world built in memory from its Turtle, its ontology's files and its seed graph, loaded after the platform vocabulary
 * as a template's are: a preview world (platform spec 3.4, Many worlds). It has no journal, so what is done in it is gone
 * when the server stops, and its signatures are development signatures, never valid.
 */
export function fromTurtle(turtle: string[], options: Omit<GatewayOptions, 'journal' | 'developmentSignatures'> = {}): Gateway {
  return new Gateway(loadOntology(turtle), { ...options, developmentSignatures: true });
}
