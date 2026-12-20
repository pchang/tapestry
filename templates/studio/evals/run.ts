import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { askingModelFromEnvironment, personModelFromEnvironment } from '@tapestry/adapter-anthropic';
import { JOIN_PARTS, PARTS } from '@tapestry/core/ontology/evaluate';
import { checkWorldDescription, withTemplate } from '@tapestry/core/gateway/node';
import { STUDIO } from '../index';
import { evaluateJoinedWorld, evaluateWorld, loadEvalWorlds, loadJoinedWorlds, type JoinedWorldResult, type WorldResult } from './evaluate';

/**
 * Runs the evaluation set and records its scores (spec/domain-studio.md, 5. The Evaluation Set):
 *   npx tsx templates/studio/evals/run.ts [world ...]
 * Needs TAPESTRY_ANTHROPIC_API_KEY; TAPESTRY_ASKING_MODEL and TAPESTRY_PERSON_MODEL choose the guide's and the stand-in person's models.
 * Writes templates/studio/evals/results/<date>-<commit>.json, to commit with the change it measures.
 */
const guide = askingModelFromEnvironment();
const person = personModelFromEnvironment();
if (!guide || !person) {
  console.error('A run needs a model connection: set TAPESTRY_ANTHROPIC_API_KEY.');
  process.exit(1);
}

const only = process.argv.slice(2);
const worlds = loadEvalWorlds(STUDIO.evalsDir).filter((w) => !only.length || only.includes(w.name));
const joinedWorlds = loadJoinedWorlds(STUDIO.evalsDir).filter((w) => !only.length || only.includes(w.name));
const unknown = only.filter((name) => !worlds.some((w) => w.name === name) && !joinedWorlds.some((w) => w.name === name));
if (unknown.length) {
  console.error(`No reference world ${unknown.join(', ')}`);
  process.exit(1);
}

const git = (command: string) => execSync(`git ${command}`, { cwd: STUDIO.evalsDir, encoding: 'utf8' }).trim();
const commit = git('rev-parse --short HEAD');
const uncommitted = git('status --porcelain').length > 0;
const at = new Date().toISOString();

// The worlds run side by side, each in its own Studio.
const results: WorldResult[] = await Promise.all(
  worlds.map(async (world) => {
    const studio = withTemplate(STUDIO, [], { askingModel: guide, checkWorld: checkWorldDescription });
    const result = await evaluateWorld(studio, world, person);
    console.log(`${world.name}: ${result.outcome}${result.reason ? ` (${result.reason})` : ''} after ${result.answers} answers`);
    return result;
  }),
);

// The joined worlds too: the joining skill, given accepted domain models.
const joinedResults: JoinedWorldResult[] = await Promise.all(
  joinedWorlds.map(async (world) => {
    const studio = withTemplate(STUDIO, [], { askingModel: guide, checkWorld: checkWorldDescription });
    const result = await evaluateJoinedWorld(studio, world, person);
    console.log(`${world.name} (joins): ${result.outcome}${result.reason ? ` (${result.reason})` : ''} after ${result.answers} answers`);
    return result;
  }),
);

const pct = (n: number) => `${Math.round(n * 100)}%`.padStart(5);
console.log(`\n${'world'.padEnd(20)}${PARTS.map((p) => p.padStart(26)).join('')}`);
console.log(`${''.padEnd(20)}${PARTS.map(() => 'recall  precision'.padStart(26)).join('')}`);
for (const r of results) console.log(`${r.world.padEnd(20)}${PARTS.map((p) => `${pct(r.score[p].recall)}  ${pct(r.score[p].precision)}`.padStart(26)).join('')}`);
if (joinedResults.length) {
  console.log(`\n${'joins'.padEnd(20)}${JOIN_PARTS.map((p) => p.padStart(26)).join('')}`);
  for (const r of joinedResults) console.log(`${r.world.padEnd(20)}${JOIN_PARTS.map((p) => `${pct(r.score[p].recall)}  ${pct(r.score[p].precision)}`.padStart(26)).join('')}`);
}

const dir = join(STUDIO.evalsDir, 'results');
mkdirSync(dir, { recursive: true });
const file = join(dir, `${at.slice(0, 10)}-${commit}.json`);
writeFileSync(file, `${JSON.stringify({ at, commit, uncommitted, models: { guide: guide.model, person: person.model }, worlds: results, joinedWorlds: joinedResults }, null, 2)}\n`);
console.log(`\nRecorded in ${file}`);
// A failed conversation scores nothing, which is recorded; the run says so.
if ([...results, ...joinedResults].some((r) => r.outcome === 'failed')) process.exitCode = 1;
