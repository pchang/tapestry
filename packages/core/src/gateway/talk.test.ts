// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { compileWorld } from '../ontology/describe';
import { NS, select } from '../ontology/ontology';
import { ASKING_LIMITS, type AskingModel, type AskingReply, type AskingRequest } from './asking';
import { GatewayError, type Gateway } from './gateway';
import { checkWorldDescription, fromTurtle } from './node';
import { createGatewayServer } from './http';
import type { AddressInfo } from 'node:net';
import { claimsDescription } from '../test/claimsDescription';

// Talk it through (platform spec 3.3, Skills, Asking) on the compiled claims world, with a model that answers from a
// script and records what it was given. The product never uses one; the Claude adapter's tests are in adapters/anthropic.
vi.setConfig({ testTimeout: 30_000 });

const world = compileWorld(claimsDescription());
const w = (n: string) => `${world.namespace}${n}`;
const P = NS.p;
const tomas = { person: `${NS.d}person-tomas-reyes` };
const ava = { person: `${NS.d}person-ava-lindqvist` };
const ASSESS = w('AssessClaim');
const DESCRIBE = w('DescribeWorld');

// An asking skill for Assess claim, and a test-only method whose input is a world description, with its own asking skill.
const extra = `
<${w('AssessmentInterview')}> a <${P}Skill> ; <http://www.w3.org/2000/01/rdf-schema#label> "Assessment interview" ;
  <${P}serves> <${ASSESS}> ; <${P}asks> true ; <${P}proposesInput> <${w('AssessClaim-finding')}> ;
  <${P}skillVersion> "1.0" ; <${P}approvedOn> "2026-01-01"^^<http://www.w3.org/2001/XMLSchema#date> ;
  <${P}owner> <${w('ClaimsManager')}> ; <${P}instructions> "Ask what the adjuster found, one question at a time." .
<${DESCRIBE}-description> a <${P}Input> ; <${P}inputName> "description" ; <http://www.w3.org/2000/01/rdf-schema#label> "Description" ;
  <${P}order> 1 ; <${P}datatype> <${P}WorldDescription> ; <${P}perObject> true .
<${DESCRIBE}-effect1> a <${P}StateChange> ; <${P}dimension> <${w('claimStatus')}> ; <${P}value> <${world.stateNamespace}ClaimStatus-assessed> .
<${DESCRIBE}> a <${P}Method> ; <http://www.w3.org/2000/01/rdf-schema#label> "Describe a world" ;
  <${P}appliesTo> <${w('Claim')}> ; <${P}input> <${DESCRIBE}-description> ; <${P}effect> <${DESCRIBE}-effect1> .
<${w('Adjuster')}> <${P}mayRun> <${DESCRIBE}> .
<${w('WorldInterview')}> a <${P}Skill> ; <http://www.w3.org/2000/01/rdf-schema#label> "World interview" ;
  <${P}serves> <${DESCRIBE}> ; <${P}asks> true ; <${P}proposesInput> <${DESCRIBE}-description> ;
  <${P}skillVersion> "1.0" ; <${P}approvedOn> "2026-01-01"^^<http://www.w3.org/2001/XMLSchema#date> ;
  <${P}owner> <${w('ClaimsManager')}> ; <${P}instructions> "Ask about the world, then describe it." .
`;

type Step = AskingReply | Error | ((request: AskingRequest) => AskingReply | Error);
class ScriptedModel implements AskingModel {
  readonly model = 'test-asker';
  readonly requests: AskingRequest[] = [];
  constructor(private readonly steps: Step[]) {}
  async next(request: AskingRequest): Promise<AskingReply> {
    this.requests.push(structuredClone(request));
    const step = this.steps.shift();
    if (!step) throw new Error('The script has no more steps');
    const out = typeof step === 'function' ? step(request) : step;
    if (out instanceof Error) throw out;
    return out;
  }
}
const q = (question: string, why = 'So the finding is grounded.'): AskingReply => ({ question, why, model: 'test-asker-2026' });
const propose = (value: string, name = 'finding', quotes: string[] = []): AskingReply => ({ values: [{ name, value, quotes }], reasoning: 'From what the adjuster said.', model: 'test-asker-2026' });

const checkWorld = checkWorldDescription;
const open = (model?: AskingModel, options: { checkWorld?: typeof checkWorld } = { checkWorld }) =>
  fromTurtle([world.ontology, world.seed, extra], { ...(model ? { askingModel: model } : {}), ...options });

async function rejected(promise: Promise<unknown>): Promise<GatewayError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GatewayError) return error;
    throw error;
  }
  throw new Error('Expected the gateway to refuse');
}
const storeOf = (g: Gateway) => (g as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;

describe('Talk it through', () => {
  it('is the archetype of a method an asking skill serves, and is offered only when a model is connected', async () => {
    const without = open();
    expect((await without.compose(tomas, 'CLM-1', ASSESS)).archetype.label).toBe('Talk it through');
    const offered = (await without.methods(tomas, 'CLM-1')).find((m) => m.method === ASSESS)!;
    expect(offered).toMatchObject({ available: false, blocks: ['No model is connected to talk this through. A deployment connects one.'] });
    expect((await rejected(without.talk(tomas, 'CLM-1', ASSESS))).reasons).toEqual(offered.blocks);
    expect((await open(new ScriptedModel([])).methods(tomas, 'CLM-1')).find((m) => m.method === ASSESS)?.available).toBe(true);
  });

  it('asks one question at a time, with why, and gives the model the record, the inputs and the turns so far', async () => {
    const model = new ScriptedModel([q('What did you find when you inspected the property?'), q('Was the damage there before the policy began?')]);
    const g = open(model);
    const started = await g.talk(tomas, 'CLM-1', ASSESS);
    expect(started).toMatchObject({ status: 'open', skillLabel: 'Assessment interview', methodLabel: 'Assess claim', objectIdentifier: 'CLM-1', questionsAnswered: 0 });
    expect(started.turns).toEqual([{ speaker: 'skill', text: 'What did you find when you inspected the property?', why: 'So the finding is grounded.', at: expect.any(String) }]);
    expect(model.requests[0]).toMatchObject({
      instructions: 'Ask what the adjuster found, one question at a time.',
      method: 'Assess claim: Records the adjuster’s assessment.',
      inputs: [{ name: 'finding', label: 'Finding', kind: 'text' }],
      turns: [],
      mustPropose: false,
    });
    expect(model.requests[0].records[0]).toContain('CLM-1');

    // Asking again carries the same conversation on, without asking the model again.
    expect((await g.talk(tomas, 'CLM-1', ASSESS)).conversation).toBe(started.conversation);
    expect(model.requests).toHaveLength(1);

    const answered = await g.answer(tomas, started.conversation, '  Water damage in the kitchen.  ');
    expect(answered.questionsAnswered).toBe(1);
    expect(answered.turns.map((t) => [t.speaker, t.text])).toEqual([
      ['skill', 'What did you find when you inspected the property?'],
      ['person', 'Water damage in the kitchen.'],
      ['skill', 'Was the damage there before the policy began?'],
    ]);
    expect(model.requests[1].turns).toEqual([
      { speaker: 'skill', text: 'What did you find when you inspected the property?', why: 'So the finding is grounded.' },
      { speaker: 'person', text: 'Water damage in the kitchen.' },
    ]);
    // Read back, such as after a reload, by the short id too.
    expect(g.conversation(tomas, started.conversation.split('/').pop()!)).toEqual(answered);
  });

  it('records each turn in the conversation’s own graph, and nothing on the object', async () => {
    const g = open(new ScriptedModel([q('What did you find?'), q('Anything else?')]));
    const before = select(storeOf(g), `SELECT ?p ?o WHERE { <${NS.d}CLM-1> ?p ?o }`);
    const c = await g.talk(tomas, 'CLM-1', ASSESS);
    await g.answer(tomas, c.conversation, 'A burst pipe.');
    const rows = select(storeOf(g), `SELECT ?text ?speaker WHERE { GRAPH <${c.conversation}> { <${c.conversation}> a p:Conversation ; p:askedBy <${w('AssessmentInterview')}> ;
        prov:wasAssociatedWith <${tomas.person}> ; p:turn ?t . ?t p:text ?text ; p:speaker ?speaker ; p:order ?o } } ORDER BY ?o`);
    expect(rows.map((r) => [r.speaker.slice(P.length), r.text])).toEqual([
      ['Speaker-skill', 'What did you find?'],
      ['Speaker-person', 'A burst pipe.'],
      ['Speaker-skill', 'Anything else?'],
    ]);
    expect(select(storeOf(g), `SELECT ?p ?o WHERE { <${NS.d}CLM-1> ?p ?o }`)).toEqual(before);
  });

  it('proposes once it has enough; the proposal is checked, recorded from the conversation, and a commit from it closes it', async () => {
    const g = open(new ScriptedModel([q('What did you find?'), propose('Burst pipe under the sink; covered.', 'finding', ['burst pipe  under the sink', 'water everywhere'])]));
    const c = await g.talk(tomas, 'CLM-1', ASSESS);
    const done = await g.answer(tomas, c.conversation, 'A burst pipe under the sink.');
    expect(done.turns.at(-1)).toMatchObject({ speaker: 'skill', text: 'I have enough to propose. Review it below.' });
    expect(done.proposal).toMatchObject({ label: 'Assessment interview', version: '1.0', ranBy: { model: 'test-asker-2026' }, reasoning: 'From what the adjuster said.' });
    expect(done.proposal!.values.map((v) => [v.name, v.value])).toEqual([['finding', 'Burst pipe under the sink; covered.']]);
    // Only words the person said are kept as the part's source.
    expect(done.proposal!.values[0].quotes).toEqual(['burst pipe under the sink']);
    expect(g.conversation(tomas, c.conversation).proposal!.values[0].quotes).toEqual(['burst pipe under the sink']);
    expect(select(storeOf(g), `SELECT ?c WHERE { GRAPH <${done.proposal!.proposal}> { <${done.proposal!.proposal}> p:fromConversation ?c } }`)[0].c).toBe(c.conversation);

    const result = await g.commit(tomas, 'CLM-1', ASSESS, { finding: 'Burst pipe under the sink; covered.' }, undefined, undefined, done.proposal!.proposal);
    expect(result.fromProposal).toEqual({ proposal: done.proposal!.proposal, kept: ['finding'], changed: [] });
    expect(g.conversation(tomas, c.conversation).status).toBe('closed');
    expect((await rejected(g.answer(tomas, c.conversation, 'More'))).reasons).toEqual(['This conversation is closed']);
  });

  it('a proposal that does not pass goes back to the model with the reasons, at most three times, then the reasons are the skill’s message', async () => {
    const bad = propose('x', 'verdict');
    const model = new ScriptedModel([bad, bad, bad, bad, q('What did you find?')]);
    const g = open(model);
    const c = await g.talk(tomas, 'CLM-1', ASSESS);
    expect(model.requests).toHaveLength(ASKING_LIMITS.retries + 1);
    expect(model.requests[1].problems).toEqual(['Finding is missing', 'verdict is not an input this skill proposes']);
    expect(c.proposal).toBeUndefined();
    expect(c.turns).toEqual([
      { speaker: 'skill', text: 'I could not put a proposal together yet: Finding is missing; verdict is not an input this skill proposes. Tell me more and I will try again.', at: expect.any(String) },
    ]);
    // The conversation goes on: the person answers and the skill asks.
    expect((await g.answer(tomas, c.conversation, 'Here is more.')).turns.at(-1)?.text).toBe('What did you find?');
  });

  it('at its bound, the skill must propose: a question is sent back', async () => {
    const steps: Step[] = [];
    for (let i = 0; i < ASKING_LIMITS.turns / 2; i++) steps.push(q(`Question ${i + 1}?`));
    steps.push(q('One more?'), propose('Covered.'));
    const model = new ScriptedModel(steps);
    const g = open(model);
    const c = await g.talk(tomas, 'CLM-1', ASSESS);
    for (let i = 0; i < ASKING_LIMITS.turns / 2 - 1; i++) await g.answer(tomas, c.conversation, `Answer ${i + 1}.`);
    const last = await g.answer(tomas, c.conversation, 'Last answer.');
    const asked = model.requests.slice(-2);
    expect(asked.map((r) => r.mustPropose)).toEqual([true, true]);
    expect(asked[1].problems).toEqual([`The conversation has reached ${ASKING_LIMITS.turns} turns, so propose now from what you have`]);
    expect(last.proposal?.values[0].value).toBe('Covered.');
  });

  it('keeps the answer when the model fails, and asks again on the next request', async () => {
    const model = new ScriptedModel([q('What did you find?'), new Error('overloaded'), q('Anything else?')]);
    const g = open(model);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const c = await g.talk(tomas, 'CLM-1', ASSESS);
    const failed = await rejected(g.answer(tomas, c.conversation, 'A burst pipe.'));
    warn.mockRestore();
    expect(failed).toMatchObject({ status: 502, reasons: ['The model could not carry on the conversation. What you said is kept; try again.'] });
    expect(g.conversation(tomas, c.conversation).turns.at(-1)).toMatchObject({ speaker: 'person', text: 'A burst pipe.' });
    expect((await rejected(g.answer(tomas, c.conversation, 'Again'))).reasons).toEqual(['The skill has not answered yet. Ask for the conversation again.']);
    expect((await g.talk(tomas, 'CLM-1', ASSESS)).turns.at(-1)?.text).toBe('Anything else?');
  });

  it('refuses empty and overlong answers', async () => {
    const g = open(new ScriptedModel([q('What did you find?')]));
    const c = await g.talk(tomas, 'CLM-1', ASSESS);
    expect((await rejected(g.answer(tomas, c.conversation, '   '))).reasons).toEqual(['Give an answer']);
    expect((await rejected(g.answer(tomas, c.conversation, 'a'.repeat(ASKING_LIMITS.answer + 1)))).reasons).toEqual([`An answer is at most ${ASKING_LIMITS.answer} characters`]);
  });

  it('is only the person’s own: another person reads it as not there, and a role that cannot run the method cannot start one', async () => {
    const g = open(new ScriptedModel([q('What did you find?')]));
    const c = await g.talk(tomas, 'CLM-1', ASSESS);
    expect(await rejected(Promise.resolve().then(() => g.conversation(ava, c.conversation)))).toMatchObject({ status: 404 });
    expect(await rejected(g.answer(ava, c.conversation, 'Mine now'))).toMatchObject({ status: 404 });
    expect(await rejected(g.discardConversation(ava, c.conversation))).toMatchObject({ status: 404 });
    expect((await rejected(g.talk(ava, 'CLM-1', ASSESS))).reasons).toEqual(['Your role cannot run this method']);
  });

  it('runs only where the method could run: its preconditions hold', async () => {
    const g = open(new ScriptedModel([q('What did you find?'), propose('Covered.')]));
    const c = await g.talk(tomas, 'CLM-1', ASSESS);
    const done = await g.answer(tomas, c.conversation, 'Covered.');
    await g.commit(tomas, 'CLM-1', ASSESS, { finding: 'Covered.' }, undefined, undefined, done.proposal!.proposal);
    expect((await rejected(g.talk(tomas, 'CLM-1', ASSESS))).reasons).toEqual(['Status is not open']);
  });

  it('discarding is recorded and changes nothing else; talking again starts afresh', async () => {
    const g = open(new ScriptedModel([q('What did you find?'), q('Starting again: what did you find?')]));
    const c = await g.talk(tomas, 'CLM-1', ASSESS);
    expect((await g.discardConversation(tomas, c.conversation)).status).toBe('discarded');
    expect((await rejected(g.discardConversation(tomas, c.conversation))).reasons).toEqual(['This conversation is no longer open']);
    const again = await g.talk(tomas, 'CLM-1', ASSESS);
    expect(again.conversation).not.toBe(c.conversation);
    expect(again.turns.map((t) => t.text)).toEqual(['Starting again: what did you find?']);
  });

  it('asking skills are not run by propose: they only talk', async () => {
    const g = open(new ScriptedModel([]));
    expect(await g.propose(tomas, ['CLM-1'], ASSESS)).toEqual({ proposals: [], notRun: [] });
  });
});

describe('a world description proposed in conversation', () => {
  const description = JSON.stringify(claimsDescription());

  it('is compiled and checked before it is shown', async () => {
    const broken = { ...claimsDescription(), roles: [] };
    const model = new ScriptedModel([propose(JSON.stringify(broken), 'description'), propose('not json', 'description'), propose(description, 'description')]);
    const g = open(model);
    const c = await g.talk(tomas, 'CLM-1', DESCRIBE);
    expect(model.requests[0].inputs).toEqual([{ name: 'description', label: 'Description', kind: 'world description' }]);
    expect(model.requests[1].problems!.length).toBeGreaterThan(0);
    expect(model.requests[2].problems).toEqual(['Description is not a world description in its fixed form']);
    expect(c.proposal?.values[0].value).toBe(description);
  });

  it('cannot be checked where the deployment gives no way to check a world', async () => {
    const model = new ScriptedModel([propose(description, 'description'), propose(description, 'description'), propose(description, 'description'), propose(description, 'description')]);
    const c = await open(model, {}).talk(tomas, 'CLM-1', DESCRIBE);
    expect(c.turns[0].text).toContain('Description cannot be checked here: this deployment has no way to check a world description');
  });

  it('is checked the same way when committed', async () => {
    const g = open(new ScriptedModel([]));
    expect((await rejected(g.commit(tomas, 'CLM-1', DESCRIBE, { description: 'not json' }))).reasons).toEqual(['Description is not a world description in its fixed form']);
    const result = await g.commit(tomas, 'CLM-1', DESCRIBE, { description });
    expect(result.commit).toBeTruthy();
  });
});

describe('over HTTP', () => {
  it('talks, answers, reads back and discards, for the person only', async () => {
    const server = createGatewayServer(open(new ScriptedModel([q('What did you find?'), q('Anything else?')])), { developmentMode: true });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const call = (path: string, as: string, body?: object) =>
      fetch(`${base}${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-tapestry-person': as }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (r) => ({ status: r.status, body: await r.json() }));
    try {
      const started = await call('/objects/CLM-1/methods/AssessClaim/talk', 'person-tomas-reyes', {});
      expect(started).toMatchObject({ status: 200, body: { status: 'open', turns: [{ speaker: 'skill', text: 'What did you find?' }] } });
      const id = started.body.conversation.split('/').pop();
      expect(await call(`/conversations/${id}/answer`, 'person-tomas-reyes', { text: 42 })).toMatchObject({ status: 400, body: { reasons: ['Give your answer as text'] } });
      expect((await call(`/conversations/${id}/answer`, 'person-tomas-reyes', { text: 'A burst pipe.' })).body.turns).toHaveLength(3);
      expect((await call(`/conversations/${id}`, 'person-tomas-reyes')).body.questionsAnswered).toBe(1);
      expect((await call(`/conversations/${id}`, 'person-ava-lindqvist')).status).toBe(404);
      expect((await call(`/conversations/${id}/discard`, 'person-tomas-reyes', {})).body.status).toBe('discarded');
    } finally {
      server.close();
    }
  });
});
