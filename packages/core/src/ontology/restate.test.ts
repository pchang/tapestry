// @vitest-environment node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STUDIO } from '@tapestry/template-studio';
import { loadJoinedWorlds } from '@tapestry/template-studio/evals/evaluate';
import { compiledWorld } from '../gateway/node';
import { LIFE_SCIENCES, loadLifeSciences } from '../test/lifeSciences';
import { DescriptionError } from './describe';
import { loadOntology } from './files';
import { compareWorlds, comparisonReport, restateWorld } from './restate';

// The proof (spec/domain-studio.md, 5. The Evaluation Set): life sciences, restated as domain descriptions and joins,
// combined and compared with the hand-written world. The restatement is recorded in the evaluation set as its joined
// reference world. When the life sciences world changes, write it again with
//   WRITE_RESTATEMENT=1 npx vitest run src/ontology/restate.test.ts
// and commit what changed with the change that made it.

const FOLDER = join(STUDIO.evalsDir, 'life-sciences');
const world = {
  name: 'life-sciences',
  label: 'Life Sciences',
  purpose: 'Bringing a medicine from discovery through clinical development to the market, and keeping the people who take it safe.',
};

const compile = async (joined: unknown) => {
  try {
    return await compiledWorld(joined);
  } catch (e) {
    if (e instanceof DescriptionError) throw new Error(e.reasons.join('\n'));
    throw e;
  }
};

describe('life sciences, restated', () => {
  const original = loadLifeSciences([readFileSync(LIFE_SCIENCES.seedFile, 'utf8')]).store;
  const { joined, gaps } = restateWorld(original, { world });

  it('is three domain descriptions, each complete alone, and joins for what crosses them', async () => {
    expect(joined.uses.map((u) => u.world.label)).toEqual(['Clinical Development', 'Safety and Regulatory', 'Scientific Innovation']);
    for (const use of joined.uses) expect(use.domains).toBeUndefined();
    expect(joined.joins?.relationships?.map((r) => `${r.from} ${r.label} ${r.to}`)).toContain('Patient receives Batch');
    expect(joined.joins?.methods?.map((m) => m.label)).toEqual(['Report to safety']);
    expect(joined.joins?.widens?.find((w) => w.role === 'Quality Lead')?.worksIn).toEqual(['Safety and Regulatory']);
  });

  it('combines and compiles, and holds every type and state value of the original', async () => {
    const { world: compiled } = await compile(joined);
    const comparison = compareWorlds(original, loadOntology([compiled.ontology, compiled.seed]).store);
    const part = (name: string) => comparison.find((c) => c.part === name)!;
    expect(part('Types').missing).toEqual([]);
    expect(part('Properties').missing).toEqual([]);
    expect(part('State values').missing).toEqual([]);
    // What it does not hold, it names among the gaps: every method left out, and every relationship.
    for (const m of part('Methods').missing) expect(gaps.some((g) => g.startsWith(`Method ${m.split(' on ')[0]}:`))).toBe(true);
    for (const r of part('Relationships').missing) expect(gaps.some((g) => g.startsWith('Relationship ') && r.includes(g.slice(13, g.indexOf(':'))))).toBe(true);

    const files: Record<string, string> = {
      'world.json': json(joined.world),
      'joins.json': json(joined.joins),
      'comparison.md': comparisonReport(world.label, comparison, gaps),
      ...Object.fromEntries(joined.uses.map((u) => [join('domains', `${u.world.name}.json`), json(u)])),
    };
    if (process.env.WRITE_RESTATEMENT) {
      mkdirSync(join(FOLDER, 'domains'), { recursive: true });
      for (const [file, text] of Object.entries(files)) writeFileSync(join(FOLDER, file), text);
    }
    // The recorded restatement is this one: a change to the world is a change to its record.
    for (const [file, text] of Object.entries(files)) expect(readFileSync(join(FOLDER, file), 'utf8'), file).toBe(text);
  });

  it('is in the evaluation set as a joined reference world, and compiles from its files', async () => {
    const recorded = loadJoinedWorlds(STUDIO.evalsDir).find((w) => w.name === 'life-sciences')!;
    expect(recorded.reference.uses.map((u) => u.world.label)).toEqual(joined.uses.map((u) => u.world.label));
    await compile(recorded.reference);
  });
});

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
