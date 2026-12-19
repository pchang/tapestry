import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { JoinedWorldDescription, Joins } from '@tapestry/core/ontology/combine';
import type { WorldDescription } from '@tapestry/core/ontology/describe';
import { score, scoreNothing, type Alternatives, type Score } from '@tapestry/core/ontology/evaluate';
import { NS } from '@tapestry/core/ontology/ontology';
import { talkThrough, type PersonModel, type TalkedThrough } from '@tapestry/core/gateway/evaluation';
import type { Gateway } from '@tapestry/core/gateway/gateway';

/**
 * The evaluation set (spec/domain-studio.md, 5. The Evaluation Set): its reference worlds as files, and a run of one world,
 * talked through in a Studio with a stand-in person and scored against its reference.
 */

export interface EvalWorld {
  /** The folder's name. */
  name: string;
  notes: string;
  reference: WorldDescription;
  alternatives: Alternatives;
}

/** A joined reference world: the domain descriptions it uses, as accepted domain models, and the joins a good modeler would draw. */
export interface JoinedEvalWorld {
  /** The folder's name. */
  name: string;
  /** How its areas meet, in a person's words. */
  notes: string;
  /** The joined world, its reference domain descriptions and its reference joins. */
  reference: JoinedWorldDescription & { joins: Joins };
}

export interface WorldResult extends Omit<TalkedThrough, 'values'> {
  world: string;
  score: Score;
  /** The proposed world description, as the guide gave it. */
  proposal?: unknown;
}

const S = 'https://w3id.org/lsh-platform/studio#';
/** The Studio's Modeler in its seed (spec/domain-studio.md, 6. Seed Graph). */
const MODELER = { person: `${NS.d}person-ava-lindqvist` };

/** The set's folders holding a file of this name, by name. */
const folders = (dir: string, file: string) =>
  readdirSync(dir)
    .filter((name) => name !== 'results' && statSync(join(dir, name)).isDirectory() && existsSync(join(dir, name, file)))
    .sort();

/** Every reference world of one description in the set's folder, by name. */
export function loadEvalWorlds(dir: string): EvalWorld[] {
  return folders(dir, 'reference.json')
    .map((name) => ({
      name,
      notes: readFileSync(join(dir, name, 'notes.md'), 'utf8'),
      reference: JSON.parse(readFileSync(join(dir, name, 'reference.json'), 'utf8')) as WorldDescription,
      alternatives: JSON.parse(readFileSync(join(dir, name, 'alternatives.json'), 'utf8')) as Alternatives,
    }));
}

/** Every joined reference world in the set's folder, by name: its `world.json`, its `domains/` and its `joins.json`. */
export function loadJoinedWorlds(dir: string): JoinedEvalWorld[] {
  return folders(dir, 'joins.json').map((name) => {
    const domains = join(dir, name, 'domains');
    return {
      name,
      notes: readFileSync(join(dir, name, 'notes.md'), 'utf8'),
      reference: {
        world: JSON.parse(readFileSync(join(dir, name, 'world.json'), 'utf8')) as WorldDescription['world'],
        uses: readdirSync(domains)
          .filter((f) => f.endsWith('.json'))
          .sort()
          .map((f) => JSON.parse(readFileSync(join(domains, f), 'utf8')) as WorldDescription),
        joins: JSON.parse(readFileSync(join(dir, name, 'joins.json'), 'utf8')) as Joins,
      },
    };
  });
}

/**
 * Runs one world: in a fresh Studio, the Modeler creates a project and talks Shape the world model through, the stand-in
 * person answering from the notes; the proposal is scored against the reference.
 */
export async function evaluateWorld(studio: Gateway, world: EvalWorld, person: PersonModel, most?: number): Promise<WorldResult> {
  const created = await studio.create(MODELER, `${S}Project`, { projectName: world.reference.world.label, projectAbout: world.reference.world.purpose });
  const worldModel = created.created[1];
  const { values, ...talked } = await talkThrough(studio, MODELER, worldModel, `${S}ShapeWorldModel`, person, world.notes, most);
  if (talked.outcome !== 'proposed') return { world: world.name, ...talked, score: scoreNothing(world.reference) };
  const proposal = JSON.parse(values!.description) as WorldDescription;
  return { world: world.name, ...talked, proposal, score: score(world.reference, proposal, world.alternatives) };
}
