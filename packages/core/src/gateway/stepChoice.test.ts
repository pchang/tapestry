import { describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { withSeed } from '../test/lifeSciences';
import { parsePlacements, type StepChoiceRequest, type StepModel } from './stepChoice';

// Who chooses a run's steps (platform spec 3.4, Choose steps; 5.4, Who chooses, What a model may move, Pinned).
vi.setConfig({ testTimeout: 60_000 });

const ls = (n: string) => `${NS.ls}${n}`;
const chloe = { person: `${NS.d}person-chloe` };
const marcus = { person: `${NS.d}person-marcus` };

/** A model that places as told, and records what it was asked. */
function fakeModel(place: (request: StepChoiceRequest) => { input: string; problemClass: string; why: string }[]): StepModel & { asked: StepChoiceRequest[] } {
  const asked: StepChoiceRequest[] = [];
  return {
    model: 'a-model',
    asked,
    async place(request) {
      asked.push(request);
      return { placements: place(request), model: 'a-model' };
    },
  };
}
const labelsOf = (steps: { label: string }[]) => steps.map((s) => s.label);

describe('choosing a run’s steps by the rules', () => {
  it('gives each step why and the inputs it covers, chosen by the rules when no model is connected', async () => {
    const g = withSeed();
    const choice = await g.chooseSteps(chloe, 'SC-004', ls('Triage'));
    expect(choice.chosenBy).toBe('rules');
    expect(choice.steps).toEqual([
      expect.objectContaining({ label: 'Missing facts', inputs: ['seriousness', 'expectedness'], why: 'This judgment is yours to make.' }),
      expect.objectContaining({ label: 'Go-ahead', inputs: [], why: 'You decide whether to go ahead.' }),
    ]);
    expect(choice.taken).toEqual([]);
  });

  it('is the same as the method’s steps by rule (spec 5.4, Recognizing a class)', async () => {
    const g = withSeed();
    for (const [person, id, method] of [[chloe, 'SC-001', 'FlagDuplicate'], [marcus, 'SSC-1', 'RunTrialSimulation'], [chloe, 'SUB-1', 'SendForReview']] as const) {
      const composition = await g.compose(person, id, ls(method));
      expect(labelsOf((await g.chooseSteps(person, id, ls(method))).steps)).toEqual(labelsOf(composition.steps));
    }
  });

  it('takes a pick only one object qualifies for, and says so (spec 5.4, One option is no choice)', async () => {
    const g = withSeed();
    const sites = (await g.compose(marcus, 'ASG-1', ls('CoverSite'))).inputs[0].choices!;
    expect(sites).toHaveLength(3);
    for (const site of sites.slice(0, 2)) await g.commit(marcus, 'ASG-1', ls('CoverSite'), { site: site.value });
    const choice = await g.chooseSteps(marcus, 'ASG-1', ls('CoverSite'));
    const [only] = sites.slice(2);
    expect(choice.taken).toEqual([{ input: 'site', value: only.value, label: only.label }]);
    expect(choice.steps[0]).toMatchObject({ label: 'Follows from the data', inputs: ['site'], why: `Only ${only.label} qualifies, so it is taken.` });
    expect(labelsOf(choice.steps)).toEqual(['Follows from the data', 'Go-ahead']);
  });
});

describe('choosing a run’s steps with a model', () => {
  it('asks it to place only the inputs the ontology does not mark, within their allowed classes', async () => {
    const model = fakeModel(() => []);
    const g = withSeed([], { stepModel: model });
    await g.chooseSteps(chloe, 'SC-001', ls('FlagDuplicate'));
    const [request] = model.asked;
    expect(request.placeable).toEqual([
      expect.objectContaining({ input: 'candidateCase', byRule: 'Weigh alternatives', allowed: ['Weigh alternatives', 'Pick from what exists'], choices: { count: 5, some: expect.any(Array) } }),
    ]);
    expect(request.fixed.map((f) => f.label)).toEqual(['Judge a proposal', 'Go-ahead']);
    expect(request.classes).toHaveLength(11);
    expect(request.object).toMatchObject({ identifier: 'SC-001' });

    // A judgment is never placed by a model: Triage has nothing to place, so the model is not asked.
    await g.chooseSteps(chloe, 'SC-004', ls('Triage'));
    expect(model.asked).toHaveLength(1);
  });

  it('takes a placement that passes the checks, with the model’s why', async () => {
    const model = fakeModel(() => [{ input: 'candidateCase', problemClass: 'Pick from what exists', why: 'The likely duplicate is plain from the reporter and dates.' }]);
    const g = withSeed([], { stepModel: model });
    const choice = await g.chooseSteps(chloe, 'SC-001', ls('FlagDuplicate'));
    expect(choice).toMatchObject({ chosenBy: 'model', model: 'a-model' });
    expect(choice.steps.find((s) => s.inputs.includes('candidateCase'))).toMatchObject({ label: 'Pick from what exists', why: 'The likely duplicate is plain from the reporter and dates.' });
  });

  it('keeps the rule’s class for a placement outside the allowed classes, without a reason, or for an input it may not place', async () => {
    const model = fakeModel(() => [
      { input: 'candidateCase', problemClass: 'Follows from the data', why: 'Nothing to decide.' },
      { input: 'seriousness', problemClass: 'Judge a proposal', why: 'A model can judge it.' },
    ]);
    const g = withSeed([], { stepModel: model });
    const flag = await g.chooseSteps(chloe, 'SC-001', ls('FlagDuplicate'));
    expect(flag.steps.find((s) => s.inputs.includes('candidateCase'))).toMatchObject({ label: 'Weigh alternatives', why: 'You choose among things of the same kind, whose differences matter.' });
    expect(() => parsePlacements({ placements: [{ input: 'candidateCase', problemClass: 'Pick from what exists', why: ' ' }] })).toThrow('does not say why');
  });

  it('falls back to the rules, saying why, when the model fails', async () => {
    const g = withSeed([], { stepModel: { model: 'a-model', place: async () => { throw new Error('overloaded'); } } });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const choice = await g.chooseSteps(chloe, 'SC-001', ls('FlagDuplicate'));
    warn.mockRestore();
    expect(choice).toMatchObject({ chosenBy: 'rules', reason: 'The model could not choose the steps, so the rules did.' });
    expect(labelsOf(choice.steps)).toEqual(['Weigh alternatives', 'Judge a proposal', 'Go-ahead']);
  });
});

describe('pinned to the rules (spec 5.4, Pinned where it must be repeatable)', () => {
  const pins = {
    method: `<${ls('FlagDuplicate')}> <${NS.p}stepsPinnedToRules> true .`,
    domain: `<${ls('SafetyAndRegulatory')}> <${NS.p}stepsPinnedToRules> true .`,
  };
  it.each(Object.entries(pins))('by the %s: the rules’ steps, and the model is never asked', async (_, turtle) => {
    const model = fakeModel(() => [{ input: 'candidateCase', problemClass: 'Pick from what exists', why: 'Plain.' }]);
    const g = withSeed([turtle], { stepModel: model });
    const choice = await g.chooseSteps(chloe, 'SC-001', ls('FlagDuplicate'));
    expect(choice.chosenBy).toBe('pinned');
    expect(labelsOf(choice.steps)).toEqual(['Weigh alternatives', 'Judge a proposal', 'Go-ahead']);
    expect(model.asked).toEqual([]);
  });

  it('by the world: every method of it', async () => {
    const model = fakeModel(() => []);
    const g = withSeed([`<https://w3id.org/pablo-platform/life-sciences> <${NS.p}stepsPinnedToRules> true .`], { stepModel: model });
    expect((await g.chooseSteps(chloe, 'SC-001', ls('FlagDuplicate'))).chosenBy).toBe('pinned');
    expect((await g.chooseSteps(marcus, 'ASG-1', ls('CoverSite'))).chosenBy).toBe('pinned');
    expect(model.asked).toEqual([]);
  });
});
