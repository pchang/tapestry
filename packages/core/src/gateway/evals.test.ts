// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { STUDIO } from '@tapestry/template-studio';
import { evaluateJoinedWorld, evaluateWorld, loadEvalWorlds, loadJoinedWorlds, type EvalWorld } from '@tapestry/template-studio/evals/evaluate';
import { alternativesProblems } from '../ontology/evaluate';
import type { AskingModel, AskingReply, AskingRequest } from './asking';
import type { PersonModel, PersonRequest } from './evaluation';
import { checkWorldDescription, withTemplate } from './node';

// The evaluation set (spec/domain-studio.md, 5. The Evaluation Set): its reference worlds are well formed, and a run talks
// the guide through in a Studio with a stand-in person and scores the proposal. The models are scripted here: a run
// against real models is templates/studio/evals/run.ts.
vi.setConfig({ testTimeout: 60_000 });

const worlds = loadEvalWorlds(STUDIO.evalsDir);

describe('the evaluation set', () => {
  it('holds the reference worlds of one area each', () => {
    expect(worlds.map((w) => w.name)).toEqual(['hiring-pipeline', 'insurance-claims']);
  });

  for (const world of worlds) {
    describe(world.name, () => {
      it('has a reference that compiles as a domain description, naming no areas, and alternatives naming only its parts', async () => {
        expect(await checkWorldDescription(world.reference)).toEqual([]);
        expect(world.reference.domains).toBeUndefined();
        expect(alternativesProblems(world.reference, world.alternatives)).toEqual([]);
      });

      it('has notes in a person’s words, which never use modeling words', () => {
        expect(world.notes.length).toBeGreaterThan(500);
        expect(world.notes.match(/\b(object types?|entit(y|ies)|lifecycles?|relationships?|state values?|methods?|ontolog(y|ies)|schemas?)\b/gi)).toBeNull();
      });
    });
  }

  describe('joined reference worlds', () => {
    const joined = loadJoinedWorlds(STUDIO.evalsDir);
    it('holds the clinical study, two areas of work, and life sciences, restated, as the proof', () => {
      expect(joined.map((w) => w.name)).toEqual(['clinical-study', 'life-sciences']);
    });
    for (const world of joined) {
      it(`${world.name}: compiles from its domain descriptions and joins, and its notes never use modeling words`, async () => {
        expect(await checkWorldDescription(world.reference)).toEqual([]);
        for (const use of world.reference.uses) {
          expect(await checkWorldDescription(use)).toEqual([]);
          expect(use.domains).toBeUndefined();
        }
        expect(world.notes.length).toBeGreaterThan(500);
        expect(world.notes.match(/\b(object types?|entit(y|ies)|lifecycles?|relationships?|state values?|methods?|ontolog(y|ies)|schemas?|joins?)\b/gi)).toBeNull();
      });
    }
  });

  it('the clinical study spans two areas of work, joined', () => {
    const study = loadJoinedWorlds(STUDIO.evalsDir).find((w) => w.name === 'clinical-study')!;
    expect(study.reference.uses.map((u) => u.world.label)).toEqual(['Clinical operations', 'Drug safety']);
    expect(study.reference.joins.relationships?.map((r) => `${r.from} ${r.label} ${r.to}`)).toEqual(['Adverse event event of Patient']);
  });
});

class ScriptedGuide implements AskingModel {
  readonly model = 'test-guide';
  constructor(private readonly steps: (AskingReply | Error)[]) {}
  async next(_request: AskingRequest): Promise<AskingReply> {
    const step = this.steps.shift();
    if (!step) throw new Error('The script has no more steps');
    if (step instanceof Error) throw step;
    return step;
  }
}
class ScriptedPerson implements PersonModel {
  readonly model = 'test-person';
  readonly requests: PersonRequest[] = [];
  async answer(request: PersonRequest): Promise<string> {
    this.requests.push(structuredClone(request));
    return `Answer ${this.requests.length}.`;
  }
}
const ask = (question: string): AskingReply => ({ question, why: 'To understand your work.', model: 'test-guide-2026' });
const propose = (description: unknown): AskingReply => ({ values: [{ name: 'description', value: JSON.stringify(description), quotes: [] }], reasoning: 'From your notes.', model: 'test-guide-2026' });
const studio = (guide: AskingModel) => withTemplate(STUDIO, [], { askingModel: guide, checkWorld: checkWorldDescription });

/** The reference cut down to its policies and claims: a shallower world that still compiles. */
function policiesAndClaimsOnly(reference: EvalWorld['reference']): EvalWorld['reference'] {
  const kept = (type: string) => ['Policy', 'Claim'].includes(type);
  const methods = reference.methods!.filter((m) => kept(m.on));
  return {
    ...reference,
    types: reference.types.filter((t) => kept(t.label)),
    relationships: reference.relationships!.filter((r) => kept(r.from) && kept(r.to)),
    methods,
    roles: reference.roles.map((r) => ({
      ...r,
      reaches: r.reaches.filter(kept),
      runs: r.runs?.filter((m) => methods.some((x) => x.label === m)),
      creates: r.creates?.filter(kept),
      edits: r.edits?.filter(kept),
    })),
    examples: reference.examples!.filter((e) => kept(e.type)),
  };
}

describe('a run of one world', () => {
  const claims = worlds.find((w) => w.name === 'insurance-claims')!;

  it('answers each question from the notes, through the gateway, and scores the proposal against the reference', async () => {
    const person = new ScriptedPerson();
    const result = await evaluateWorld(studio(new ScriptedGuide([ask('What does your team keep track of?'), ask('How do claims end?'), propose(claims.reference)])), claims, person);
    expect(result).toMatchObject({ world: 'insurance-claims', outcome: 'proposed', answers: 2, ranBy: 'test-guide-2026', proposal: claims.reference });
    expect(person.requests.map((r) => [r.notes, r.turns.at(-1)])).toEqual([
      [claims.notes, { speaker: 'skill', text: 'What does your team keep track of?', why: 'To understand your work.' }],
      [claims.notes, { speaker: 'skill', text: 'How do claims end?', why: 'To understand your work.' }],
    ]);
    expect(person.requests[1].turns.map((t) => t.speaker)).toEqual(['skill', 'person', 'skill']);
    expect(result.turns.filter((t) => t.speaker === 'person').map((t) => t.text)).toEqual(['Answer 1.', 'Answer 2.']);
    for (const part of ['types', 'relationships', 'stateValues', 'methods'] as const) expect(result.score[part]).toMatchObject({ missed: [], invented: [], recall: 1, precision: 1 });
  });

  it('a proposal that does not compile is sent back to the guide, as in a session with a person', async () => {
    const shallow: EvalWorld['reference'] = { ...claims.reference, roles: [] };
    const result = await evaluateWorld(studio(new ScriptedGuide([propose(shallow), propose(policiesAndClaimsOnly(claims.reference))])), claims, new ScriptedPerson());
    expect(result.outcome).toBe('proposed');
    expect(result.answers).toBe(0);
    expect(result.score.types).toMatchObject({ found: ['Policy', 'Claim'], missed: ['Inspection', 'Payment'], recall: 0.5, precision: 1 });
    expect(result.score.methods.missed).toEqual(['Inspection: Record inspection', 'Inspection: Call off inspection', 'Payment: Send payment', 'Payment: Stop payment']);
  });

  it('ends with no proposal after the most answers, and scores everything missed', async () => {
    const result = await evaluateWorld(studio(new ScriptedGuide([ask('One?'), ask('Two?'), ask('Three?')])), claims, new ScriptedPerson(), 2);
    expect(result).toMatchObject({ outcome: 'no proposal', answers: 2 });
    expect(result.score.types).toMatchObject({ found: [], recall: 0 });
    expect(result.proposal).toBeUndefined();
  });

  it('records a failed conversation with why, and scores everything missed', async () => {
    const result = await evaluateWorld(studio(new ScriptedGuide([ask('One?'), new Error('overloaded')])), claims, new ScriptedPerson());
    expect(result).toMatchObject({ outcome: 'failed', answers: 0, reason: 'The model could not carry on the conversation. What you said is kept; try again.' });
    expect(result.turns.map((t) => t.speaker)).toEqual(['skill']);
    expect(result.score.methods.recall).toBe(0);
  });
});

describe('a run of one joined world', () => {
  const study = loadJoinedWorlds(STUDIO.evalsDir).find((w) => w.name === 'clinical-study')!;
  const proposeJoins = (joins: unknown): AskingReply => ({
    values: [{ name: 'joins', value: JSON.stringify({ world: study.reference.world, joins }), quotes: [] }],
    reasoning: 'From your notes.',
    model: 'test-guide-2026',
  });

  it('makes each area an accepted domain model, talks the joins through, and scores them against the reference joins', async () => {
    const guide = new ScriptedGuide([ask('Where do the two teams meet?'), proposeJoins(study.reference.joins)]);
    const result = await evaluateJoinedWorld(studio(guide), study, new ScriptedPerson());
    expect(result).toMatchObject({ world: 'clinical-study', outcome: 'proposed', answers: 1, ranBy: 'test-guide-2026' });
    for (const part of ['same', 'relationships', 'methods', 'roles'] as const) expect(result.score[part]).toMatchObject({ missed: [], invented: [], recall: 1, precision: 1 });
    expect(result.score.roles.found).toEqual(['Site coordinator reaches Adverse event', 'Safety physician reaches Study', 'Safety physician reaches Site', 'Safety physician reaches Patient']);
  });

  it('scores what the proposed joins missed and invented', async () => {
    const joins = {
      relationships: [{ label: 'about', inverse: 'events', from: 'Adverse event', to: 'Site', one: true }],
      widens: [{ role: 'Safety physician', worksIn: ['Clinical operations'], reaches: ['Patient'] }],
    };
    const result = await evaluateJoinedWorld(studio(new ScriptedGuide([proposeJoins(joins)])), study, new ScriptedPerson());
    expect(result.score.relationships).toMatchObject({ found: [], missed: ['Adverse event event of Patient'], invented: ['Adverse event about Site'], recall: 0, precision: 0 });
    expect(result.score.roles).toMatchObject({ found: ['Safety physician reaches Patient'], recall: 0.25, precision: 1 });
  });

  it('ends with no proposal after the most answers, and scores everything missed', async () => {
    const result = await evaluateJoinedWorld(studio(new ScriptedGuide([ask('One?'), ask('Two?')])), study, new ScriptedPerson(), 1);
    expect(result).toMatchObject({ outcome: 'no proposal', answers: 1 });
    expect(result.score.relationships).toMatchObject({ found: [], recall: 0 });
  });
});
