// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { withSeed } from '../test/lifeSciences';
import { ModelFailure } from './modelFailure';
import { verdictProblems, type VerdictFacts, type VerdictModel, type VerdictRequest } from './verdict';

// The verdict of a briefing, worded by a connected model (platform spec 3.3, Briefings).
vi.setConfig({ testTimeout: 30_000 });

const as = (person: string) => ({ person: `${NS.d}person-${person}` });
const [ben, marcus, chloe] = [as('ben'), as('marcus'), as('chloe')];
const now = () => new Date('2026-12-28T12:00:00Z');

function wording(...answers: (string | Error)[]): VerdictModel & { requests: VerdictRequest[] } {
  const requests: VerdictRequest[] = [];
  return {
    model: 'test-model',
    requests,
    async word(request) {
      requests.push(structuredClone(request));
      const answer = answers[Math.min(requests.length, answers.length) - 1];
      if (answer instanceof Error) throw answer;
      return { sentence: answer, model: 'test-model-1' };
    },
  };
}
const world = (verdictModel?: VerdictModel) => withSeed([], { now, verdictModel });

const facts: VerdictFacts = {
  about: { identifier: 'ST-01', type: 'Study', state: { Status: 'conduct' } },
  roles: ['Clinical Operations Lead'],
  rules: { health: 'at risk', sentence: '10 overdue visits.' },
  yourMove: { next: [], mine: [{ task: 'Close query', on: 'Data Queries', count: 3 }], heldByOthers: [{ role: 'nobody', count: 11 }] },
  figures: [
    { tier: 'vital sign', name: 'Overdue visits', counts: 'Visits past their date.', count: 10, health: 'at risk', date: 'as of 2026-11-17' },
    { tier: 'shape', name: 'Where is the work?', counts: 'By site.', count: 14, parts: [{ name: 'SITE-1', count: 6 }, { name: 'Week of Dec 21', count: 8 }] },
    { tier: 'specifics', name: 'Which first?', counts: 'The oldest.', count: 1, objects: [{ identifier: 'Q-01', type: 'Data Query', state: { Status: 'open' } }] },
  ],
  guidance: ['Look at 99 things, SITE-9 first.'],
};
const problems = (sentence: string) => verdictProblems(sentence, facts, (words) => words.filter((w) => ['SITE-9', 'LAKESIDE', 'holds'].includes(w)));

describe('what the gateway checks in a model’s sentence', () => {
  it.each([
    '10 visits are overdue, and SITE-1 holds 6 of the 14 objects still open.',
    'Ten visits are overdue; start with Q-01.',
    'Enrollment was last reported on November 17, 2026, and no one holds 11 of the tasks.',
    'Most changed in the Week of Dec 21, with 8, and 3 queries wait for you.',
    'This study is at risk: 10 visits are overdue.',
  ])('lets stand: %s', (sentence) => expect(problems(sentence)).toEqual([]));

  it.each([
    ['', /empty/],
    ['12 visits are overdue.', /says 12, which is none/],
    ['Twelve visits are overdue.', /says Twelve/],
    ['99 things need a look.', /says 99/],
    ['It was reported in 2026.', /says 2026/],
    ['43% of the visits are overdue: 10.', /number of its own: %/],
    ['SITE-1 holds almost half of the 14.', /number of its own: half/],
    ['SITE-9 holds 6 of them.', /names SITE-9, which it was not given/],
    ['LAKESIDE holds 6 of them.', /names LAKESIDE/],
    ['Q-77 is the one to answer.', /names Q-77/],
    ['10 visits are overdue. Look at SITE-1.', /more than one sentence/],
    ['**10** visits are overdue.', /not plain text/],
    ['10 overdue visits put all of this on watch.', /says on watch/],
    [`10 visits are overdue${' and overdue'.repeat(20)}.`, /over 160/],
  ])('refuses: %s', (sentence, why) => expect(problems(sentence).join('; ')).toMatch(why));
});

describe('an overview’s verdict, worded by a model', () => {
  it('is the rules’ at once, then the model’s, with the health left as it was', async () => {
    const model = wording('10 visits are overdue, and SITE-1 has 6 of the 14 records still unverified.');
    const g = world(model);
    const rules = { health: 'at risk', sentence: '10 overdue visits.' };
    expect((await g.brief(ben, 'ST-01'))!.verdict).toEqual({ ...rules, mayBeWorded: true });
    expect(model.requests).toEqual([]);
    const worded = { health: 'at risk', sentence: '10 visits are overdue, and SITE-1 has 6 of the 14 records still unverified.', model: 'test-model-1' };
    expect(await g.verdict(ben, 'ST-01')).toEqual(worded);
    // The same figures, the same sentence: it comes with the overview, and no model is asked again.
    expect((await g.brief(ben, 'ST-01'))!.verdict).toEqual(worded);
    expect(await g.verdict(ben, 'ST-01')).toEqual(worded);
    expect(model.requests).toHaveLength(1);
    // Someone else's figures are their own, so they are asked for apart.
    expect((await g.brief(marcus, 'ST-01'))!.verdict).toMatchObject({ mayBeWorded: true });
  });

  it('is asked for again once a figure changes', async () => {
    const model = wording('Look at the queries first.');
    const g = world(model);
    await g.verdict(ben, 'ST-01');
    await g.commit(ben, 'Q-04', `${NS.ls}CloseQuery`);
    expect((await g.brief(ben, 'ST-01'))!.verdict).toMatchObject({ mayBeWorded: true });
    await g.verdict(ben, 'ST-01');
    expect(model.requests).toHaveLength(2);
  });

  it('gives the model figures, guidance and identifiers, and nothing written in a record or naming a person', async () => {
    const model = wording('Look at the queries first.');
    const g = world(model);
    await g.verdict(ben, 'ST-01');
    await g.verdict(chloe, 'P-101');
    const [study, product] = model.requests.map((r) => r.facts);
    expect(study).toMatchObject({ about: { identifier: 'ST-01', type: 'Study' }, roles: ['Clinical Data Manager'], rules: { health: 'at risk' } });
    expect(study.guidance).toHaveLength(1);
    expect(study.figures.find((f) => f.objects)!.objects![0]).toEqual({ identifier: 'Q-01', type: 'Data Query', state: expect.any(Object) });
    const given = JSON.stringify([study, product]);
    for (const title of [g.read(ben, 'ST-01').title, g.read(ben, 'SITE-1').title, g.read(chloe, 'P-101').title, g.read(chloe, 'SC-001').title, 'Chlo', 'Velcorin']) expect(given).not.toContain(title);
    expect(given).not.toContain('://');
  });

  it('is no second read of personal data, and is a read when it is asked for on its own', async () => {
    const reads = (g: ReturnType<typeof world>) => g.reads().length;
    const g = world(wording('Look at the queries first.'));
    await g.brief(ben, 'ST-01');
    const once = reads(g);
    await g.verdict(ben, 'ST-01');
    expect(reads(g)).toBe(once);
    const alone = world(wording('Look at the queries first.'));
    await alone.verdict(ben, 'ST-01');
    expect(reads(alone)).toBe(once);
  });

  it('goes back once with why, and then the rules’ sentence stands', async () => {
    const mended = wording('12 visits are overdue.', '10 visits are overdue.');
    expect(await world(mended).verdict(ben, 'ST-01')).toMatchObject({ sentence: '10 visits are overdue.', model: 'test-model-1' });
    expect(mended.requests[1].refused).toEqual({ sentence: '12 visits are overdue.', problems: ['It says 12, which is none of the figures'] });

    const never = wording('12 visits are overdue.');
    const g = world(never);
    const kept = { health: 'at risk', sentence: '10 overdue visits.', reason: expect.stringMatching(/did not pass the platform’s checks/) };
    expect(await g.verdict(ben, 'ST-01')).toEqual(kept);
    expect(never.requests).toHaveLength(2);
    // It is not asked again for the same figures.
    expect((await g.brief(ben, 'ST-01'))!.verdict).toEqual(kept);
  });

  it('is the rules’, with the cause, when the model fails, and the model is asked again next time', async () => {
    const g = world(wording(new ModelFailure('Claude is overloaded.'), 'Look at the queries first.'));
    expect(await g.verdict(ben, 'ST-01')).toEqual({ health: 'at risk', sentence: '10 overdue visits.', reason: 'The model could not word the verdict, so it is the rules’. Claude is overloaded.' });
    expect((await g.brief(ben, 'ST-01'))!.verdict.mayBeWorded).toBe(true);
    expect(await g.verdict(ben, 'ST-01')).toMatchObject({ sentence: 'Look at the queries first.' });
  });

  it('takes ordinary words that are also terms of the ontology as words', async () => {
    const sentence = 'Start with SITE-1: it holds 6 of the 14 data records, and open visits for this study are overdue.';
    expect(await world(wording(sentence)).verdict(ben, 'ST-01')).toMatchObject({ sentence });
    // An object that exists and was not given is still caught in the graph.
    expect(await world(wording('Look at PT-01 first.')).verdict(ben, 'ST-01')).toMatchObject({ reason: expect.any(String) });
  });

  it('is asked for once when it is asked for twice at the same time', async () => {
    const model = wording('Look at the queries first.');
    const g = world(model);
    await Promise.all([g.verdict(ben, 'ST-01'), g.verdict(ben, 'ST-01')]);
    expect(model.requests).toHaveLength(1);
  });

  it('is the rules’ alone with no model, or nothing to speak of; and is refused where the object is', async () => {
    expect(await world().verdict(ben, 'ST-01')).toEqual({ health: 'at risk', sentence: '10 overdue visits.' });
    const model = wording('All is well.');
    const g = world(model);
    expect(await g.verdict(as('elena'), 'B-001')).toEqual({ sentence: 'Nothing here waits for you.' });
    expect(await g.verdict(as('ada'), 'DEC-1')).toBeUndefined();
    expect(model.requests).toEqual([]);
    await expect(g.verdict(marcus, 'PT-01')).rejects.toThrow();
  });
});
