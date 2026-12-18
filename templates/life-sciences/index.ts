import { join } from 'node:path';

/**
 * The life sciences template (spec/domain-life-sciences.md): where its ontology, seed graph and datasets are on disk, for
 * the server and tests. The web app's in-page preview reads the same files through its bundler.
 */
export interface Template {
  /** The template's name, as people read it. */
  name: string;
  /** Its world's name in addresses, such as /worlds/life-sciences/ (deployment.md, Worlds). */
  world: string;
  /** The folder of its ontology's Turtle files, loaded after the platform vocabulary. */
  ontologyDir: string;
  /** Its seed graph. */
  seedFile: string;
  /** The folder its dataset versions' locations are read from (platform spec 3.2, Measures and observations). */
  datasetsDir: string;
}

const here = import.meta.dirname;

export const LIFE_SCIENCES: Template = {
  name: 'Life sciences',
  world: 'life-sciences',
  ontologyDir: join(here, 'ontology'),
  seedFile: join(here, 'data/seed.ttl'),
  datasetsDir: join(here, 'data'),
};
