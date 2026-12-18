import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadGraph, type Graph } from './ontology';

/** Loading the platform vocabulary and a template's ontology and seed graph from disk. Server and tests only. */

/** The platform vocabulary's folder: `platform.ttl`, loaded before any template (platform spec 3.1). */
export const PLATFORM_ONTOLOGY_DIR = join(import.meta.dirname, '../../ontology');

/** A template on disk (product spec section 3, Template): its ontology's folder, its seed graph and its datasets' folder. */
export interface Template {
  name: string;
  /** Its world's name in addresses, such as /worlds/life-sciences/ (deployment.md, Worlds). */
  world: string;
  ontologyDir: string;
  seedFile: string;
  datasetsDir: string;
}

/** Every Turtle file in the folders given, in order of the folders: the platform vocabulary first, then each template's. */
export function ontologyFiles(dirs: string[]): string[] {
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ttl') ? [join(d, e.name)] : [],
    );
  return dirs.flatMap((dir) => walk(dir).sort((a, b) => (a.endsWith('platform.ttl') ? -1 : b.endsWith('platform.ttl') ? 1 : a.localeCompare(b))));
}

/** The folders of a template's ontology, after the platform vocabulary's. */
export const ontologyDirs = (template: Template) => [PLATFORM_ONTOLOGY_DIR, template.ontologyDir];

/** The platform vocabulary and a template's ontology, with any extra Turtle, as one graph. Without a template, the vocabulary alone. */
export function loadOntology(extraTurtle: string[] = [], template?: Template): Graph {
  const dirs = template ? ontologyDirs(template) : [PLATFORM_ONTOLOGY_DIR];
  return loadGraph([...ontologyFiles(dirs).map((f) => readFileSync(f, 'utf8')), ...extraTurtle]);
}
