import { LIFE_SCIENCES } from '@tapestry/template-life-sciences';
import { loadOntology } from '../ontology/files';
import type { GatewayOptions } from '../gateway/gateway';
import { openGateway as openTemplateGateway, templateDatasets, withTemplate } from '../gateway/node';

/**
 * Tests run on the life sciences template, the reference world model (spec/domain-life-sciences.md): these bind it, so a
 * test reads as before and never names the template's files.
 */
export { LIFE_SCIENCES };
export const SEED_FILE = LIFE_SCIENCES.seedFile;
export const seedDatasets = templateDatasets(LIFE_SCIENCES);

/** The platform vocabulary and the life sciences ontology, with any extra Turtle. */
export const loadLifeSciences = (extraTurtle: string[] = []) => loadOntology(extraTurtle, LIFE_SCIENCES);

/** The life sciences ontology and seed graph, in memory only. */
export const withSeed = (extraTurtle: string[] = [], options: GatewayOptions = {}) => withTemplate(LIFE_SCIENCES, extraTurtle, options);

/** The life sciences ontology and seed graph, with a journal. */
export const openGateway = (journalPath: string, options: Parameters<typeof openTemplateGateway>[2] = {}) => openTemplateGateway(journalPath, LIFE_SCIENCES, options);
