import { LIFE_SCIENCES } from '@tapestry/template-life-sciences';
import { loadOntology } from '../ontology/files';
import type { GatewayOptions } from '../gateway/gateway';
import { openGateway as openTemplateGateway, templateDatasets, withTemplate } from '../gateway/node';
import { NS } from '../ontology/ontology';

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

let held = 0;
/**
 * A holding in force for tests (platform spec 3.3, Who changes access): the person holds the role or variant, granted
 * from the seed's start with no end. Both are full IRIs.
 */
export const holdingOf = (person: string, role: string) =>
  `<${NS.d}TestHolding-${++held}> a <${NS.p}Holding> ; <${NS.ls}identifier> "TestHolding-${held}" ; <${NS.p}holder> <${person}> ; <${NS.p}holds> <${role}> ;
    <${NS.p}heldFrom> "2026-01-05"^^<http://www.w3.org/2001/XMLSchema#date> ; <${NS.p}grantReason> "For a test" ; <${NS.p}holdingStatus> <${NS.p}HoldingStatus-granted> .`;
