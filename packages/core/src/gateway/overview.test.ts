// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NS, select } from '../ontology/ontology';
import type { BriefingDraft, DraftQuestion } from '../ontology/briefingDraft';
import { holdingOf, withSeed } from '../test/lifeSciences';
import type { BriefingFigure, BriefingView } from './briefing';
import type { BriefingModel, BriefingRequest, WrittenQuestion } from './briefingModel';
import { GatewayError, type Gateway, type GatewayOptions } from './gateway';
import { ModelFailure } from './modelFailure';

// Briefings made in the application (platform spec 3.3, Briefings, Drafted by a model, approved by a person).
vi.setConfig({ testTimeout: 120_000 });

const as = (person: string) => ({ person: `${NS.d}person-${person}` });
const [ben, marcus, noor, chloe] = [as('ben'), as('marcus'), as('noor'), as('chloe')];
const p = (n: string) => `${NS.p}${n}`;
const ls = (n: string) => `${NS.ls}${n}`;
const lst = (n: string) => `${NS.lst}${n}`;
const now = () => new Date('2026-12-28T12:00:00Z');
/** The seed with a second Clinical Data Manager, Marcus, who can decide on what Ben sends. */
const world = (options: GatewayOptions = {}) => withSeed([holdingOf(marcus.person, ls('ClinicalDataManager'))], { now, ...options });

async function reasons(work: () => unknown): Promise<string> {
  try {
    await work();
  } catch (error) {
    if (error instanceof GatewayError) return error.reasons.join(' ');
    throw error;
  }
  return '';
}
const storeOf = (g: Gateway) => (g as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;
const labels = (figures: BriefingFigure[]) => figures.map((f) => f.label);
const asked = (b: BriefingView) => [b.vitalSigns, b.shape, b.specifics].flatMap((t) => labels([...t.shown, ...t.more]));

const SAFETY = ls('DrugSafetyPhysician');
const bySite: DraftQuestion = { tier: 'shape', label: 'Where are the adverse events?', comment: 'Adverse events, by the site of their patient.', why: 'One site standing out is a question for that site.', reading: 'spread', type: ls('AdverseEvent'), spreadBy: [ls('experiencedBy'), ls('enrolledAt')] };
const started = (g: Gateway, role?: string): BriefingDraft => structuredClone(g.overviewAuthoring(ben, 'ST-01', role).start);

async function send(g: Gateway, draft: BriefingDraft) {
  return (await g.proposeOverview(ben, 'ST-01', draft)).created[0];
}
async function putInUse(g: Gateway, draft: BriefingDraft) {
  const changeSet = await send(g, draft);
  await g.commit(marcus, changeSet, p('ApproveChangeSet'), {});
  await g.commit(noor, changeSet, p('ApplyChangeSet'), {});
  return changeSet;
}

describe('starting to change an overview', () => {
  it('is offered to an owner of the type, and to nobody else', async () => {
    const g = world();
    expect((await g.brief(ben, 'ST-01'))!.mayChange).toBe(true);
    expect((await g.brief(chloe, 'ST-01'))!.mayChange).toBeUndefined();
    expect(await reasons(() => g.overviewAuthoring(chloe, 'ST-01'))).toMatch(/Only an owner of studies may change their overview: Clinical Data Manager/);
    expect(await reasons(() => g.previewOverview(chloe, 'ST-01', started(g)))).toMatch(/Only an owner/);
    expect(await reasons(() => g.proposeOverview(chloe, 'ST-01', started(g)))).toMatch(/Only an owner/);
  });

  it('starts from the version in use for the role, or from what of the reference can be asked', () => {
    const g = world();
    const mine = g.overviewAuthoring(ben, 'ST-01');
    expect(mine.start).toMatchObject({ role: ls('ClinicalDataManager'), after: ls('StudyDataBriefing-1.0') });
    expect(mine.startedFrom).toEqual({ label: 'Study, for clean data', version: '1.0', reference: false });
    expect(mine.start.questions.map((q) => q.label)).toContain('Where is the unverified data?');
    const theirs = g.overviewAuthoring(ben, 'ST-01', SAFETY);
    expect(theirs.start.after).toBeUndefined();
    expect(theirs.startedFrom).toMatchObject({ label: 'Holds work', reference: true });
    expect(theirs.start.questions.length).toBeGreaterThan(0);
  });

  it('offers only what the role and the person may both read, with how many objects each path reaches', () => {
    const g = world();
    const { material } = g.overviewAuthoring(ben, 'ST-01');
    const patients = material.types.find((t) => t.iri === ls('Patient'))!;
    expect(patients.ways[0]).toMatchObject({ steps: [], objects: 12 });
    expect(material.wholes.map((w) => w.steps)).toContainEqual([ls('conductedUnder'), ls('plannedEnrollment')]);
    // The Clinical Operations Lead reaches no patients, so nothing about one is offered for that role.
    const operations = g.overviewAuthoring(ben, 'ST-01', ls('ClinicalOperationsLead')).material;
    expect(JSON.stringify(operations)).not.toMatch(/#(Patient|Visit|AdverseEvent|DataRecord)"/);
    expect(operations.types.map((t) => t.iri)).toContain(ls('Site'));
  });

  it('says who may decide, and that nobody may, before anything is written', async () => {
    const g0 = world();
    const { sending } = g0.overviewAuthoring(ben, 'ST-01');
    expect(sending.approvers).toEqual([g0.people().find((x) => x.person === marcus.person)!.name]);
    expect(sending.blocked).toEqual([]);
    // In the seed as it is, Ben is the only Clinical Data Manager, until Marcus's grant is approved.
    const alone = withSeed([], { now });
    expect(alone.overviewAuthoring(ben, 'ST-01').sending.blocked).toEqual(['Nobody else who owns studies may approve a change to the structure.']);
    const draft = started(alone);
    draft.guidance = 'Another.';
    expect(await reasons(() => alone.proposeOverview(ben, 'ST-01', draft))).toMatch(/Nobody else who owns studies/);
  });
});

describe('a draft, checked and previewed', () => {
  it('is seen on a real object beside the one in use, and changes nothing', async () => {
    const g = world();
    const draft = started(g);
    draft.questions = [...draft.questions.filter((q) => q.label !== 'How are the queries moving?'), bySite];
    const before = storeOf(g).size;
    const seen = await g.previewOverview(ben, 'ST-01', draft);
    expect(seen.problems).toEqual({ draft: [], questions: draft.questions.map(() => []) });
    expect(asked(seen.draft)).toContain('Where are the adverse events?');
    expect(asked(seen.draft)).not.toContain('How are the queries moving?');
    expect(asked(seen.now!)).toContain('How are the queries moving?');
    expect(seen.draft.shape.shown.find((f) => f.label === bySite.label)).toMatchObject({ count: 5 });
    expect(g.commits()).toEqual(world().commits());
    // It counted patients' records, so it is recorded as a read, and nothing but the read is added.
    expect(g.reads().length).toBeGreaterThan(0);
    expect(storeOf(g).size).toBeGreaterThan(before);
    expect(asked((await g.brief(ben, 'ST-01'))!)).toContain('How are the queries moving?');
  });

  it('is the same overview when it is what is in use', async () => {
    const g = world();
    const seen = await g.previewOverview(ben, 'ST-01', started(g));
    expect({ ...seen.draft, briefings: [] }).toMatchObject({ verdict: seen.now!.verdict });
    expect(asked(seen.draft)).toEqual(asked(seen.now!));
  });

  it('leaves out a question that does not pass, and says why beside it', async () => {
    const g = world();
    const draft = started(g, ls('ClinicalOperationsLead'));
    draft.questions.splice(0, draft.questions.length, { tier: 'vitalSigns', label: 'Patients', comment: 'Patients.', why: '', reading: 'count', type: ls('Patient') }, { tier: 'vitalSigns', label: 'Sites', comment: 'Sites.', why: '', reading: 'count', type: ls('Site'), along: [ls('runsAt')] });
    const seen = await g.previewOverview(ben, 'ST-01', draft);
    expect(seen.problems.questions[0].join(' ')).toMatch(/“Patients” reads patients, which the Clinical Operations Lead may not/);
    expect(seen.problems.questions[1]).toEqual([]);
    expect(asked(seen.draft)).toEqual(['Sites']);
    expect(await reasons(() => g.proposeOverview(ben, 'ST-01', draft))).toMatch(/which the Clinical Operations Lead may not/);
  });

  it('refuses one that is not a draft, before anything of it reaches a query', async () => {
    const g = world();
    const draft = started(g);
    expect(await reasons(() => g.previewOverview(ben, 'ST-01', { ...draft, role: 'x> } DELETE' }))).toMatch(/role is not an address/);
    expect(await reasons(() => g.previewOverview(ben, 'ST-01', { ...draft, questions: [{ ...draft.questions[0], along: ['^https://x.org/a> <b'] }] }))).toMatch(/not a list of addresses/);
    expect(await reasons(() => g.previewOverview(ben, 'ST-01', { ...draft, type: ls('Site') }))).toMatch(/another type/);
    expect(await reasons(() => g.previewOverview(ben, 'ST-01', 'nothing'))).toMatch(/names the type and the role/);
  });
});

describe('sending, deciding on and using it', () => {
  it('goes from a draft to an overview through a change set, and back', async () => {
    const g = world();
    const draft = started(g);
    draft.questions = [...draft.questions.filter((q) => q.label !== 'How are the queries moving?'), bySite];
    const changeSet = await send(g, draft);
    const set = g.read(marcus, changeSet);
    expect(set.previewsOverview).toBe(true);
    expect(JSON.stringify(g.read(marcus, g.resolve('Operation-1')).properties)).not.toMatch(/spreadBy/);
    expect(g.read(marcus, 'Operation-1').title).toBe('Change an overview: Study for Clinical Data Manager');
    expect(g.proposedOverview(marcus, changeSet)).toMatchObject({ draft, typeLabel: 'Study', pluralLabel: 'Studies', roleLabel: 'Clinical Data Manager' });
    // Until it is applied nobody's overview uses it, and whoever sent it does not decide on it.
    expect((await g.brief(ben, 'ST-01'))!.briefings[0].version).toBe('1.0');
    expect(await reasons(() => g.commit(ben, changeSet, p('ApproveChangeSet'), {}))).toMatch(/You drafted this change set/);

    const { impact } = await g.preview(marcus, changeSet, p('ApproveChangeSet'), {});
    expect(impact!.structure).toEqual([
      'Studies for the Clinical Data Manager: Study, for clean data goes from version 1.0 to 1.1',
      'Adds: Where are the adverse events?',
      'Takes out: How are the queries moving?',
    ]);
    expect(impact!.versions).toEqual(['Life sciences briefings 0.1.0 → 0.2.0']);
    expect(impact!.notConforming).toEqual([]);
    await g.commit(marcus, changeSet, p('ApproveChangeSet'), {});
    await g.commit(noor, changeSet, p('ApplyChangeSet'), {});

    const after = (await g.brief(ben, 'ST-01'))!;
    expect(after.briefings[0]).toMatchObject({ label: 'Study, for clean data', version: '1.1' });
    expect(asked(after)).toContain('Where are the adverse events?');
    expect(g.overviewAuthoring(ben, 'ST-01').start.questions.at(-2)).toMatchObject({ why: bySite.why });

    const back = await g.preview(noor, changeSet, p('RollBackChangeSet'), {});
    expect(back.impact!.structure).toEqual(['Studies for the Clinical Data Manager: Study, for clean data goes back to version 1.0']);
    await g.commit(noor, changeSet, p('RollBackChangeSet'), {});
    expect((await g.brief(ben, 'ST-01'))!.briefings[0].version).toBe('1.0');
    expect(select(storeOf(g), `SELECT ?v WHERE { <https://w3id.org/pablo-platform/life-sciences/briefings> owl:versionInfo ?v }`)).toEqual([{ v: '0.1.0' }]);
  });

  it('gives a role with none of its own its first, and the reference again when it is rolled back', async () => {
    const g = world();
    const draft: BriefingDraft = { type: ls('Study'), role: SAFETY, guidance: 'Lead with safety.', questions: [bySite] };
    const changeSet = await send(g, draft);
    expect((await g.preview(marcus, changeSet, p('ApproveChangeSet'), {})).impact!.structure[0]).toBe('Studies for the Drug Safety Physician: a first version of its own, in place of Holds work');
    await g.commit(marcus, changeSet, p('ApproveChangeSet'), {});
    await g.commit(noor, changeSet, p('ApplyChangeSet'), {});
    const given = () => g.overviewAuthoring(ben, 'ST-01', SAFETY).startedFrom;
    expect(given()).toEqual({ label: 'Study, for the Drug Safety Physician', version: '1.0', reference: false });
    await g.commit(noor, changeSet, p('RollBackChangeSet'), {});
    expect(given()).toMatchObject({ label: 'Holds work', reference: true });
  });

  it('refuses a draft whose briefing has moved on, when it is sent and when it is applied', async () => {
    const g = world();
    const [first, second] = [started(g), started(g)];
    first.guidance = 'The first.';
    second.guidance = 'The second.';
    const waiting = await send(g, second);
    await putInUse(g, first);
    expect(await reasons(() => g.proposeOverview(ben, 'ST-01', second))).toMatch(/has changed since this was started: Study, for clean data is now at version 1.1/);
    expect((await g.preview(marcus, waiting, p('ApproveChangeSet'), {})).impact!.notConforming.join(' ')).toMatch(/has changed since/);
    await g.commit(marcus, waiting, p('ApproveChangeSet'), {});
    expect(await reasons(() => g.commit(noor, waiting, p('ApplyChangeSet'), {}))).toMatch(/has changed since/);
  });

  it('keeps a version another was made from, and never gives an ontology a version twice', async () => {
    const g = world();
    const first = started(g);
    first.guidance = 'The first.';
    const one = await putInUse(g, first);
    const second = started(g);
    second.guidance = 'The second.';
    const two = await putInUse(g, second);
    expect(await reasons(() => g.commit(noor, one, p('RollBackChangeSet'), {}))).toMatch(/Version 1.2 of Study, for clean data was made from it/);
    // Another role's briefing moves the same ontology on, so rolling the first of them back takes it to a new version.
    await putInUse(g, { type: ls('Study'), role: SAFETY, guidance: 'Lead with safety.', questions: [bySite] });
    await g.commit(noor, two, p('RollBackChangeSet'), {});
    expect(select(storeOf(g), `SELECT ?v WHERE { <https://w3id.org/pablo-platform/life-sciences/briefings> owl:versionInfo ?v }`)).toEqual([{ v: '0.5.0' }]);
  });

  it('lets whoever sent it withdraw it, and refuses one that changes nothing', async () => {
    const g = world();
    expect(await reasons(() => g.proposeOverview(ben, 'ST-01', started(g)))).toMatch(/the same as the one in use/);
    const draft = started(g);
    draft.guidance = 'Another.';
    const changeSet = await send(g, draft);
    expect((await g.methods(ben, changeSet)).find((m) => m.method === p('WithdrawChangeSet'))?.available).toBe(true);
    expect(await reasons(() => g.commit(marcus, changeSet, p('WithdrawChangeSet'), {}))).not.toBe('');
    await g.commit(ben, changeSet, p('WithdrawChangeSet'), {});
    expect(g.read(ben, changeSet).lifecycle?.stage).toBe('ended');
  });

  it('counts a new version by what is in it, so its figures still open what they count', async () => {
    const g = world();
    const draft = started(g);
    draft.questions = [bySite, { tier: 'vitalSigns', label: 'Serious adverse events', comment: 'Adverse events judged serious.', why: 'They are what a study is stopped for.', reading: 'count', type: ls('AdverseEvent'), states: [lst('AdverseEventSeriousness-serious')], watchAt: 1, riskAt: 3 }];
    await putInUse(g, draft);
    const b = (await g.brief(ben, 'ST-01'))!;
    for (const f of [...b.vitalSigns.shown, ...b.shape.shown]) expect((await g.briefingObjects(ben, 'ST-01', f.key)).objects).toHaveLength(f.count!);
  });
});

// ---------------------------------------------------------------- drafted by a model

const good = (over: Partial<WrittenQuestion> = {}): WrittenQuestion => ({ tier: 'shape', label: 'Where are the adverse events?', comment: 'Adverse events, by site.', why: 'A site that stands out is where to ask.', reading: 'spread', type: 'AdverseEvent', along: '', spreadBy: 'experiencedBy / enrolledAt', ...over });
function modelGiving(...answers: { guidance?: string; questions: WrittenQuestion[] }[]) {
  const requests: BriefingRequest[] = [];
  const model: BriefingModel = {
    model: 'a-model',
    write: async (request) => {
      requests.push(structuredClone(request));
      const answer = answers[Math.min(requests.length, answers.length) - 1];
      return { guidance: answer.guidance ?? 'Lead with safety.', questions: answer.questions, model: 'a-model-1' };
    },
  };
  return { model, requests };
}

describe('a draft by a connected model', () => {
  it('gives the model the ontology in its own words and how many objects each path reaches, and never a record', async () => {
    const { model, requests } = modelGiving({ questions: [good()] });
    const g = world({ briefingModel: model });
    expect(g.overviewAuthoring(ben, 'ST-01').drafts).toBe(true);
    const { draft, leftOut, model: by } = await g.draftOverview(ben, 'ST-01', SAFETY);
    expect(by).toBe('a-model-1');
    expect(leftOut).toEqual([]);
    expect(draft).toMatchObject({ role: SAFETY, guidance: 'Lead with safety.', questions: [{ type: ls('AdverseEvent'), spreadBy: [ls('experiencedBy'), ls('enrolledAt')] }] });
    const [{ material, reference }] = requests;
    expect(material.role.label).toBe('Drug Safety Physician');
    expect(material.types.find((t) => t.name === 'AdverseEvent')!.ways[0]).toMatchObject({ path: '', objects: 5 });
    expect(reference).toMatchObject({ label: 'Holds work' });
    // No identifier, name or title of anything in the graph, nor any address of a term.
    const given = JSON.stringify(requests);
    const records = select(storeOf(g), `SELECT ?i WHERE { ?o p:identifier ?i ; a ?t FILTER NOT EXISTS { ?t p:inDomain p:Structure } }`).map((r) => r.i).filter((i) => /\d/.test(i));
    expect(records.length).toBeGreaterThan(50);
    for (const id of records) expect(given.includes(`"${id}"`) || given.includes(` ${id} `), id).toBe(false);
    expect(given).not.toMatch(/w3id\.org|person-|Okafor/);
    await expect(g.previewOverview(ben, 'ST-01', draft)).resolves.toMatchObject({ problems: { questions: [[]] } });
  });

  it('asks again with why it did not pass, at most three times, then leaves out what still fails', async () => {
    const bad = good({ label: 'Invented', type: 'Unicorn' });
    const { model, requests } = modelGiving({ questions: [good(), bad] });
    const g = world({ briefingModel: model });
    const { draft, leftOut } = await g.draftOverview(ben, 'ST-01', SAFETY);
    expect(requests).toHaveLength(3);
    expect(requests[0].refused).toBeUndefined();
    expect(requests[1].refused!.problems.join(' ')).toMatch(/“Invented” names Unicorn, which it was not given/);
    expect(draft.questions.map((q) => q.label)).toEqual(['Where are the adverse events?']);
    expect(leftOut).toMatchObject([{ label: 'Invented' }]);
  });

  it('takes a second draft that passes, and never one that reads what the role may not', async () => {
    const { model, requests } = modelGiving({ questions: [good()] }, { questions: [{ tier: 'vitalSigns', label: 'Sites', comment: 'Sites it runs at.', why: 'They are the work.', reading: 'count', type: 'Site', along: 'runsAt' }] });
    const g = world({ briefingModel: model });
    const { draft, leftOut } = await g.draftOverview(ben, 'ST-01', ls('ClinicalOperationsLead'));
    expect(requests).toHaveLength(2);
    expect(leftOut).toEqual([]);
    expect(draft).toMatchObject({ after: ls('StudyDeliveryBriefing-1.0'), questions: [{ label: 'Sites' }] });
    expect(requests[0].inUse!.questions.map((q) => q.label)).toContain('Sites activated');
  });

  it('keeps no more than fit in a tier, and says so', async () => {
    const many = ['One', 'Two', 'Three', 'Four'].map((label) => good({ label }));
    const { draft, leftOut } = await world({ briefingModel: modelGiving({ questions: many }).model }).draftOverview(ben, 'ST-01', SAFETY);
    expect(draft.questions).toHaveLength(3);
    expect(leftOut).toEqual([{ label: 'Four', problems: ['At most 3 fit where it was put'] }]);
  });

  it('changes one question by what is said to be wrong with it', async () => {
    const { model, requests } = modelGiving({ questions: [good({ label: 'Which arm?', spreadBy: 'adverseEventSeriousness' })] });
    const g = world({ briefingModel: model });
    const draft: BriefingDraft = { type: ls('Study'), role: SAFETY, guidance: 'x', questions: [bySite] };
    const { question } = await g.redraftQuestion(ben, 'ST-01', draft, 0, 'By how serious they are, not by site');
    expect(question).toMatchObject({ label: 'Which arm?', spreadBy: [ls('adverseEventSeriousness')] });
    expect(requests[0].change).toMatchObject({ said: 'By how serious they are, not by site', question: { spreadBy: 'experiencedBy / enrolledAt' }, others: [] });
  });

  it('says why when there is no model, when it fails, and when nothing it gives passes', async () => {
    expect(await reasons(() => world().draftOverview(ben, 'ST-01', SAFETY))).toMatch(/No model is connected, so an overview is written by hand/);
    const failing: BriefingModel = { model: 'm', write: async () => { throw new ModelFailure('The provider is overloaded.'); } };
    expect(await reasons(() => world({ briefingModel: failing }).draftOverview(ben, 'ST-01', SAFETY))).toBe('The model could not draft it. What you have is as it was. The provider is overloaded.');
    const g = world({ briefingModel: modelGiving({ questions: [good({ type: 'Unicorn' })] }).model });
    expect(await reasons(() => g.draftOverview(ben, 'ST-01', SAFETY))).toMatch(/Nothing the model drafted passed/);
    expect(await reasons(() => g.draftOverview(chloe, 'ST-01', SAFETY))).toMatch(/Only an owner/);
  });
});
