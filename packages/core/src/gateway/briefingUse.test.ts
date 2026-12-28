// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NS, select } from '../ontology/ontology';
import { holdingOf, LIFE_SCIENCES, withSeed } from '../test/lifeSciences';
import type { AskModel } from './ask';
import type { BriefingModel, BriefingRequest } from './briefingModel';
import type { Gateway, GatewayOptions } from './gateway';
import { openGateway } from './node';

// How roles use their overviews (platform spec 3.3, Briefings, Improved from use).
vi.setConfig({ testTimeout: 120_000 });

const as = (person: string) => ({ person: `${NS.d}person-${person}` });
const [ben, marcus, noor, chloe, dev, nadia] = ['ben', 'marcus', 'noor', 'chloe', 'dev', 'nadia'].map(as);
const p = (n: string) => `${NS.p}${n}`;
const ls = (n: string) => `${NS.ls}${n}`;
const DATA = ls('ClinicalDataManager');
const now = () => new Date('2026-12-28T12:00:00Z');
/** Three Clinical Data Managers: Ben, Marcus and Nadia. */
const HOLDERS = [holdingOf(marcus.person, DATA), holdingOf(nadia.person, DATA)];
const world = (options: GatewayOptions = {}) => withSeed(HOLDERS, { now, ...options });
const use = (g: Gateway, role = DATA) => g.overviewAuthoring(ben, 'ST-01', role).use;
const SHAPE = 'Where is the unverified data?';
const keyOf = async (g: Gateway, label: string) => (await g.brief(ben, 'ST-01'))!.shape.shown.find((f) => f.label === label)!.key;
const storeOf = (g: Gateway) => (g as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;
const kept = (g: Gateway) => storeOf(g).match(null, null, null, null).filter((q) => q.graph.value === `${NS.d}use`);

/** Answers that a study's question rests on a patient and a site, and on the study itself. */
const asking: AskModel = {
  model: 'asks',
  async answer({ toolbox }) {
    for (const identifier of ['PT-03', 'SITE-1']) await toolbox.run('read_object', { identifier });
    return { status: 'answered', text: 'PT-03, at SITE-1.', cited: ['ST-01', 'PT-03', 'SITE-1'], model: 'asks' } as never;
  },
};

describe('what is counted', () => {
  it('is kept only once three different people of the role have read it, however often two of them do', async () => {
    const g = world();
    for (let i = 0; i < 3; i++) for (const who of [ben, marcus]) await g.brief(who, 'ST-01');
    for (const s of ['ST-02', 'ST-03']) await g.brief(ben, s).catch(() => undefined);
    expect(use(g)).toBeUndefined();
    expect(kept(g)).toEqual([]);
    await g.brief(nadia, 'ST-01');
    expect(use(g)!.visits).toBeGreaterThanOrEqual(3);
    // Another role, on the same type, has none.
    expect(use(g, ls('DrugSafetyPhysician'))).toBeUndefined();
  });

  it('counts a visit once a day, and a figure once in a visit, whole or in part', async () => {
    let today = now();
    const g = world({ now: () => today });
    const key = await keyOf(g, SHAPE);
    for (const who of [ben, ben, marcus]) await g.brief(who, 'ST-01');
    const part = (await g.brief(ben, 'ST-01'))!.shape.shown.find((f) => f.key === key)!.parts!.find((x) => x.count)!.key;
    await g.briefingObjects(ben, 'ST-01', key);
    await g.briefingObjects(ben, 'ST-01', key, part);
    await g.brief(nadia, 'ST-01');
    expect(use(g)).toMatchObject({ visits: 3, asked: 0, about: [] });
    expect(use(g)!.figures.find((f) => f.key === key)).toEqual({ key, label: SHAPE, shown: 3, opened: 1 });
    // What two people do next waits for a third, and a new day is a new visit.
    today = new Date('2026-12-29T12:00:00Z');
    for (const who of [ben, marcus]) {
      await g.brief(who, 'ST-01');
      await g.briefingObjects(who, 'ST-01', key);
    }
    expect(use(g)!.visits).toBe(3);
    await g.brief(nadia, 'ST-01');
    expect(use(g)).toMatchObject({ visits: 6 });
    expect(use(g)!.figures.find((f) => f.key === key)).toMatchObject({ shown: 6, opened: 3 });
  });

  it('says nothing of what opens nothing, of lists, or of a figure nobody could have opened', async () => {
    const g = world();
    const views = [];
    for (const who of [ben, marcus, nadia]) views.push((await g.brief(who, 'ST-01'))!);
    const figures = views.flatMap((v) => [...v.vitalSigns.shown, ...v.shape.shown, ...v.specifics.shown]);
    const could = new Set(figures.filter((f) => f.opens && f.count && f.reading !== 'list').map((f) => f.key));
    expect(new Set(use(g)!.figures.map((f) => f.key))).toEqual(could);
    expect(figures.some((f) => f.reading === 'list')).toBe(true);
  });

  it('is not a person’s preview of a draft', async () => {
    const g = world();
    const draft = g.overviewAuthoring(ben, 'ST-01').start;
    for (const who of [ben, marcus, nadia]) await g.previewOverview(who, 'ST-01', draft);
    expect(kept(g)).toEqual([]);
  });

  it('counts what people went on to ask about by the types the answers cited, and never their words', async () => {
    const g = world({ askModel: asking });
    // A question asked of an object whose overview was not read is no visit.
    await g.ask(ben, 'Which patients of this study need me?', [], ['ST-01']);
    for (const who of [ben, marcus, nadia]) await g.brief(who, 'ST-01');
    expect(use(g)).toMatchObject({ asked: 0 });
    for (const who of [ben, marcus, nadia]) await g.ask(who, `Which patients need Priscilla ${who.person}?`, [], ['ST-01']);
    expect(use(g)).toMatchObject({ visits: 3, asked: 3 });
    expect(use(g)!.about.map((t) => [t.type, t.visits]).sort()).toEqual([[ls('Patient'), 3], [ls('Site'), 3]]);
    expect(JSON.stringify(kept(g).map((q) => [q.subject.value, q.object.value]))).not.toMatch(/Priscilla|PT-03|ST-01|person-/);
  });
});

describe('what is kept', () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('names nobody in the journal, and is there after a restart', async () => {
    dir = mkdtempSync(join(tmpdir(), 'pablo-use-'));
    const path = join(dir, 'journal.jsonl');
    const open = () => openGateway(path, LIFE_SCIENCES, { now, extraTurtle: HOLDERS });
    const g = open();
    for (const who of [ben, marcus, nadia]) await g.brief(who, 'ST-01');
    const before = use(g)!;
    const written = readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.kind === 'use');
    expect(written).toHaveLength(1);
    expect(written[0].added).not.toMatch(/person-|ST-01/);
    const again = open();
    expect(use(again)).toEqual(before);
    for (const who of [ben, marcus, nadia]) await again.brief(who, 'ST-01');
    expect(use(again)!.visits).toBe(6);
  });

  it('never stops someone reading when it cannot be written, and waits', async () => {
    dir = mkdtempSync(join(tmpdir(), 'pablo-use-'));
    let full = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const g = world({ journal: { append: (kind) => { if (kind === 'use' && full) throw new Error('No space left'); } } });
    for (const who of [ben, marcus, nadia]) expect(await g.brief(who, 'ST-01')).toBeDefined();
    expect(use(g)).toBeUndefined();
    full = false;
    await g.briefingObjects(nadia, 'ST-01', await keyOf(g, SHAPE));
    expect(use(g)).toMatchObject({ visits: 3 });
    warn.mockRestore();
  });

  it('starts from nothing for a new version, and goes with a version that is rolled back', async () => {
    dir = mkdtempSync(join(tmpdir(), 'pablo-use-'));
    const g = world();
    const all = async () => { for (const who of [ben, marcus, nadia]) await g.brief(who, 'ST-01'); };
    const put = async () => {
      const draft = { ...g.overviewAuthoring(ben, 'ST-01').start, guidance: 'Lead with the patients.' };
      const changeSet = (await g.proposeOverview(ben, 'ST-01', draft)).created[0];
      await g.commit(marcus, changeSet, p('ApproveChangeSet'), {});
      await g.commit(noor, changeSet, p('ApplyChangeSet'), {});
      return changeSet;
    };
    await all();
    const first = use(g);
    const changeSet = await put();
    expect(use(g)).toBeUndefined();
    await all();
    expect(use(g)).toMatchObject({ visits: 3 });
    // Two more wait when it goes, and are not counted for the version that takes its number.
    await g.briefingObjects(ben, 'ST-01', await keyOf(g, SHAPE));
    await g.commit(noor, changeSet, p('RollBackChangeSet'), {});
    expect(use(g)).toEqual(first);
    await put();
    expect(use(g)).toBeUndefined();
  });
});

describe('drafting from use', () => {
  it('gives the model the counts, of the questions and types it is told of, and never a person or a record', async () => {
    const requests: BriefingRequest[] = [];
    const briefingModel: BriefingModel = {
      model: 'drafts',
      write: async (request) => {
        requests.push(request);
        return { guidance: 'Lead with the patients.', questions: request.inUse!.questions, model: 'drafts' };
      },
    };
    const g = world({ briefingModel, askModel: asking });
    await g.draftOverview(ben, 'ST-01', DATA);
    expect(requests.at(-1)!.use).toBeUndefined();
    const key = await keyOf(g, SHAPE);
    for (const who of [ben, marcus, nadia]) {
      await g.brief(who, 'ST-01');
      await g.ask(who, 'Who needs me?', [], ['ST-01']);
      await g.briefingObjects(who, 'ST-01', key);
    }
    await g.draftOverview(ben, 'ST-01', DATA);
    const given = requests.at(-1)!;
    expect(given.use).toMatchObject({ visits: 3, askedAbout: expect.arrayContaining([{ name: 'Patient', label: 'Patients', visits: expect.any(Number) }]) });
    expect(given.use!.figures).toContainEqual({ label: SHAPE, visitsWithSomethingToOpen: 3, opened: expect.any(Number) });
    const [labels, types] = [given.inUse!.questions.map((q) => q.label), given.material.types.map((t) => t.name)];
    expect(given.use!.figures.every((f) => labels.includes(f.label))).toBe(true);
    expect(given.use!.askedAbout.every((t) => types.includes(t.name))).toBe(true);
    expect(JSON.stringify(given.use)).not.toMatch(/person-|PT-03|ST-01/);
  });

  it('counts the reference for each role it is given for, apart', async () => {
    const SAFETY = ls('DrugSafetyPhysician');
    const g = withSeed([holdingOf(nadia.person, SAFETY)], { now });
    for (const who of [chloe, dev, nadia]) await g.brief(who, 'ST-01');
    expect(use(g, SAFETY)).toMatchObject({ visits: 3 });
    // Nadia reads it as a Clinical Scientist too, with nobody else who has.
    expect(use(g, ls('ClinicalScientist'))).toBeUndefined();
  });
});
