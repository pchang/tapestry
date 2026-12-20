// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { STUDIO } from '@tapestry/template-studio';
import { NS, select } from '../ontology/ontology';
import type { AskingModel, AskingReply, AskingRequest } from './asking';
import { GatewayError, pdfPages, type Gateway } from './gateway';
import { checkWorldDescription, withTemplate } from './node';
import { claimsDescription } from '../test/claimsDescription';

// Drafting from what the person has (platform spec 3.3, Asking: Starting from what the person has; Each part cites where
// it came from; Assumptions are marked; Settling each assumption), through the Studio's Shape the domain model. The model
// is scripted; what Claude is sent is tested in adapters/anthropic.
vi.setConfig({ testTimeout: 30_000 });

const S = 'https://w3id.org/tapestry-platform/studio#';
const ava = { person: `${NS.d}person-ava-lindqvist` };
const SHAPE = `${S}ShapeDomainModel`;

class ScriptedModel implements AskingModel {
  readonly model = 'test-asker';
  readonly requests: AskingRequest[] = [];
  constructor(
    private readonly steps: AskingReply[],
    readonly readsDocuments = false,
  ) {}
  async next(request: AskingRequest): Promise<AskingReply> {
    this.requests.push(structuredClone(request));
    const step = this.steps.shift();
    if (!step) throw new Error('The script has no more steps');
    return step;
  }
}
const q = (question: string): AskingReply => ({ question, why: 'So the area is described in your words.', model: 'test-asker-2026' });
const propose = (description: unknown, assumptions: { part: string; assumed: string }[] = []): AskingReply => ({
  values: [{ name: 'description', value: JSON.stringify(description), quotes: [] }],
  reasoning: 'From what you gave.',
  assumptions,
  model: 'test-asker-2026',
});

const open = (model?: AskingModel) => withTemplate(STUDIO, [], { checkWorld: checkWorldDescription, ...(model ? { askingModel: model } : {}) });
const storeOf = (g: Gateway) => (g as unknown as { graph: { store: Parameters<typeof select>[0] } }).graph.store;

async function rejected(promise: Promise<unknown>): Promise<GatewayError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GatewayError) return error;
    throw error;
  }
  throw new Error('Expected the gateway to refuse');
}

async function domainModel(g: Gateway) {
  const { created } = await g.create(ava, `${S}DomainModel`, { name: 'Claims', about: 'The claims area.' });
  return g.read(ava, created[0]).identifier;
}

const WRITTEN = [
  'Our team handles insurance claims.',
  'Every policy has a holder.',
  'Claims are made under a policy.',
  'An adjuster assesses, settles and denies claims.',
  'A claims manager reopens them.',
  'Ava Lindqvist manages claims and Tomás Reyes adjusts them.',
].join(' ');

/** The claims area as drafted from what Ava wrote: every part cites it, except the examples, which nothing says. */
function drafted() {
  const d = claimsDescription();
  d.world.source = 'Our team handles insurance claims.';
  d.types[1].source = 'Claims are made under a policy.';
  d.relationships![0].source = 'Claims are made  under a policy.';
  for (const m of d.methods!) m.source = m.label === 'Reopen claim' ? 'A claims manager reopens them.' : 'An adjuster assesses, settles and denies claims.';
  d.roles[0].source = 'An adjuster assesses, settles and denies claims.';
  d.roles[1].source = 'A claims manager reopens them.';
  for (const p of d.people!) p.source = 'Ava Lindqvist manages claims and Tomás Reyes adjusts them.';
  // Not in what she wrote: dropped, so these parts are assumptions.
  d.examples![0].source = 'Policies renew every March.';
  d.examples![2].source = 'Page 2: a van was rear-ended';
  return d;
}

const NOTHING = 'Nothing you gave says this.';

describe('drafting from a text', () => {
  it('asks nothing of the model until the person chooses, and offers a PDF only where the model reads documents', async () => {
    const model = new ScriptedModel([]);
    const g = open(model);
    const id = await domainModel(g);
    expect(await g.talkStart(ava, id, SHAPE)).toEqual({ documents: false });
    expect(model.requests).toEqual([]);
    expect((await g.talkStart(ava, id, SHAPE)).documents).toBe(false);
    const reading = open(new ScriptedModel([], true));
    expect((await reading.talkStart(ava, await domainModel(reading), SHAPE)).documents).toBe(true);
  });

  it('proposes in one go, keeps only the sources it finds, and lists every uncited part as an assumption, the model’s first', async () => {
    const model = new ScriptedModel([propose(drafted(), [{ part: 'example CLM-1', assumed: 'An example claim, invented.' }])]);
    const g = open(model);
    const id = await domainModel(g);

    const c = await g.draftFrom(ava, id, SHAPE, { text: `  ${WRITTEN}\n` });
    expect(model.requests).toHaveLength(1);
    expect(model.requests[0]).toMatchObject({ given: { text: WRITTEN }, mustPropose: true, turns: [] });
    expect(model.requests[0].instructions).toContain('When the person gave you what they already had');
    expect(c.given).toEqual({ kind: 'text', characters: WRITTEN.length });
    expect(c.turns.map((t) => t.text)).toEqual(['I have drafted it from what you wrote. Review it below, the assumptions first.']);

    const proposal = c.proposal!;
    expect(proposal.draftedFrom).toMatch(/written\.txt$/);
    expect(proposal.assumptions).toEqual([
      { part: 'example:POL-1', label: 'Example POL-1', assumed: NOTHING, accepted: false },
      { part: 'example:CLM-1', label: 'Example CLM-1', assumed: 'An example claim, invented.', accepted: false },
      { part: 'example:CLM-2', label: 'Example CLM-2', assumed: NOTHING, accepted: false },
    ]);
    // The value holds no marks: sources found are kept (spaces aside), the rest are gone.
    const value = JSON.parse(proposal.values[0].value);
    expect(value.world.source).toBe('Our team handles insurance claims.');
    expect(value.relationships[0].source).toBe('Claims are made  under a policy.');
    expect(value.examples.map((e: { source?: string }) => e.source)).toEqual([undefined, undefined, undefined]);
    expect(JSON.stringify(value)).not.toContain('assum');
  });

  it('refuses a commit while any assumption is unsettled, and takes it once each is accepted', async () => {
    const g = open(new ScriptedModel([propose(drafted())]));
    const id = await domainModel(g);
    const c = await g.draftFrom(ava, id, SHAPE, { text: WRITTEN });
    const commit = () => g.commit(ava, id, SHAPE, { description: c.proposal!.values[0].value }, undefined, undefined, c.proposal!.proposal);
    expect((await rejected(commit())).reasons).toEqual(['Accept or change each assumption first: Example POL-1, Example CLM-1, Example CLM-2']);

    const one = await g.settleAssumption(ava, c.conversation, 'example:POL-1', { accept: true });
    expect(one.proposal!.assumptions!.map((a) => a.accepted)).toEqual([true, false, false]);
    expect((await rejected(g.settleAssumption(ava, c.conversation, 'example:POL-1', { accept: true }))).reasons).toEqual(['That assumption is already accepted']);
    expect((await rejected(g.settleAssumption(ava, c.conversation, 'type:Policy', { accept: true }))).reasons).toEqual(['The proposal assumes nothing about that']);
    await g.settleAssumption(ava, c.conversation, 'example:CLM-1', { accept: true });
    expect((await rejected(commit())).reasons).toEqual(['Accept or change each assumption first: Example CLM-2']);
    await g.settleAssumption(ava, c.conversation, 'example:CLM-2', { accept: true });
    await commit();
    expect((await g.conversation(ava, c.conversation)).status).toBe('closed');
  });

  it('changing an assumption in a sentence has the skill revise that part, which then stays settled', async () => {
    const revised = drafted();
    revised.examples![0].source = 'About Example POL-1: Harbor Bakery renews in March.';
    const again = drafted();
    again.examples![0].source = undefined;
    const model = new ScriptedModel([propose(drafted()), propose(revised), propose(again)]);
    const g = open(model);
    const id = await domainModel(g);
    const c = await g.draftFrom(ava, id, SHAPE, { text: WRITTEN });

    const changed = await g.settleAssumption(ava, c.conversation, 'example:POL-1', { change: 'Harbor Bakery renews in March.' });
    expect(model.requests[1]).toMatchObject({
      mustPropose: true,
      change: { part: 'example:POL-1', label: 'Example POL-1', sentence: 'Harbor Bakery renews in March.' },
      current: { assumptions: [{ part: 'example:POL-1' }, { part: 'example:CLM-1' }, { part: 'example:CLM-2' }] },
    });
    expect(changed.turns.slice(-2).map((t) => t.text)).toEqual(['About Example POL-1: Harbor Bakery renews in March.', 'I have changed Example POL-1 as you said. Review it below.']);
    expect(changed.proposal!.proposal).not.toBe(c.proposal!.proposal);
    expect(changed.proposal!.assumptions!.map((a) => a.part)).toEqual(['example:CLM-1', 'example:CLM-2']);
    expect(JSON.parse(changed.proposal!.values[0].value).examples[0].source).toBe('About Example POL-1: Harbor Bakery renews in March.');

    expect((await rejected(g.settleAssumption(ava, c.conversation, 'example:CLM-1', { change: '  ' }))).reasons).toEqual(['Say what it should be, in a sentence']);
    await g.settleAssumption(ava, c.conversation, 'example:CLM-2', { accept: true });
    // A later revision that drops its source does not bring the changed part back; the accepted one stays, accepted.
    const later = await g.settleAssumption(ava, changed.conversation, 'example:CLM-1', { change: 'CLM-1 is a real claim from last year.' });
    expect(later.proposal!.assumptions).toEqual([{ part: 'example:CLM-2', label: 'Example CLM-2', assumed: NOTHING, accepted: true }]);
  });

  it('asking for help carries the conversation on about the assumptions alone, until the skill proposes again', async () => {
    const answered = drafted();
    for (const e of answered.examples!) e.source = 'The examples can be invented.';
    const model = new ScriptedModel([propose(drafted()), q('Should I invent the examples?'), propose(answered)]);
    const g = open(model);
    const id = await domainModel(g);
    const c = await g.draftFrom(ava, id, SHAPE, { text: WRITTEN });

    const helping = await g.settleAssumption(ava, c.conversation, '', { help: true });
    expect(helping.settling).toBe(true);
    expect(model.requests[1]).toMatchObject({ settling: true, mustPropose: false, current: { assumptions: [{ part: 'example:POL-1' }, { part: 'example:CLM-1' }, { part: 'example:CLM-2' }] } });
    expect(helping.turns.slice(-2).map((t) => t.text)).toEqual(['Help me with the assumptions.', 'Should I invent the examples?']);
    expect((await rejected(g.settleAssumption(ava, c.conversation, '', { help: true }))).reasons).toEqual(['The skill is already asking about the assumptions: answer its question']);

    const done = await g.answer(ava, c.conversation, 'The examples can be invented.');
    expect(done.settling).toBeFalsy();
    expect(done.proposal!.assumptions ?? []).toEqual([]);
    await g.commit(ava, id, SHAPE, { description: done.proposal!.values[0].value }, undefined, undefined, done.proposal!.proposal);
  });

  it('refuses what is empty, too long, both or neither, and a draft once the conversation is under way', async () => {
    const g = open(new ScriptedModel([q('What does your team keep track of?')]));
    const id = await domainModel(g);
    expect((await rejected(g.draftFrom(ava, id, SHAPE, { text: ' \n ' }))).reasons).toEqual(['Write what you have first']);
    expect((await rejected(g.draftFrom(ava, id, SHAPE, { text: 'x'.repeat(100_001) }))).reasons).toEqual(['What you write is at most 100,000 characters; this is 100,001']);
    expect((await rejected(g.draftFrom(ava, id, SHAPE, {}))).reasons).toEqual(['Give a text or a PDF, one of the two']);
    expect((await rejected(g.draftFrom(ava, id, SHAPE, { text: 'a', file: { name: 'a.pdf', data: 'JVBERi0=' } }))).reasons).toEqual(['Give a text or a PDF, one of the two']);
    const talking = await g.talk(ava, id, SHAPE);
    await g.answer(ava, talking.conversation, 'Claims.').catch(() => undefined);
    expect((await rejected(g.draftFrom(ava, id, SHAPE, { text: WRITTEN }))).reasons).toEqual(['This is already under way: carry on with it, or discard it to start again']);
  });
});

/** A PDF of the given pages, enough of its structure to count them; its text is never read. */
function pdf(pages: number, compressed = false): string {
  const kids = Array.from({ length: pages }, (_, i) => `${i + 3} 0 R`).join(' ');
  const objects = compressed
    ? ['1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj', '2 0 obj << /Length 9 /Filter /FlateDecode >> stream\nxxxxxxxxx\nendstream endobj']
    : ['1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj', `2 0 obj << /Type /Pages /Kids [${kids}] /Count ${pages} >> endobj`, ...Array.from({ length: pages }, (_, i) => `${i + 3} 0 obj << /Type /Page /Parent 2 0 R >> endobj`)];
  return btoa(`%PDF-1.7\n${objects.join('\n')}\n%%EOF`);
}

describe('drafting from a PDF', () => {
  it('counts pages from the structure only, or leaves the count unknown', () => {
    expect(pdfPages(atob(pdf(3)))).toBe(3);
    expect(pdfPages(atob(pdf(1)))).toBe(1);
    expect(pdfPages(atob(pdf(2, true)))).toBeUndefined();
  });

  it('is refused where the model does not read documents, and out of its bounds', async () => {
    const g = open(new ScriptedModel([]));
    const id = await domainModel(g);
    expect((await rejected(g.draftFrom(ava, id, SHAPE, { file: { name: 'claims.pdf', data: pdf(2) } }))).reasons).toEqual(['The connected model does not read documents: write it out instead']);

    const reading = open(new ScriptedModel([], true));
    const rid = await domainModel(reading);
    const refused = async (file: { name: string; data: string }) => (await rejected(reading.draftFrom(ava, rid, SHAPE, { file }))).reasons;
    expect(await refused({ name: 'claims.docx', data: pdf(2) })).toEqual(['Upload a PDF: claims.docx is not one']);
    expect(await refused({ name: 'claims.pdf', data: btoa('PK\u0003\u0004 not a pdf') })).toEqual(['claims.pdf is not a PDF']);
    expect(await refused({ name: 'claims.pdf', data: 'not base64!' })).toEqual(['The file did not arrive whole: upload it again']);
    expect(await refused({ name: 'claims.pdf', data: pdf(101) })).toEqual(['A PDF is at most 100 pages; claims.pdf has 101']);
  });

  it('sends the document as it is, keeps a page citation only where the page is in it, and records where it is kept', async () => {
    // Cited as a document is: each source by its page.
    const d = JSON.parse(JSON.stringify(drafted()).replace(/"source":"/g, '"source":"Page 1: '));
    d.examples![0].source = undefined;
    d.examples![2].source = 'Page 2: a van was rear-ended';
    d.examples![1].source = 'Page 7: water damage';
    const model = new ScriptedModel([propose(d)], true);
    const g = open(model);
    const id = await domainModel(g);
    const data = pdf(3);

    const c = await g.draftFrom(ava, id, SHAPE, { file: { name: ' claims-note.pdf ', data } });
    expect(model.requests[0].given).toEqual({ document: { name: 'claims-note.pdf', data, pages: 3 } });
    expect(c.given).toEqual({ kind: 'document', name: 'claims-note.pdf', pages: 3 });
    expect(c.turns.map((t) => t.text)).toEqual(['I have drafted it from claims-note.pdf. Review it below, the assumptions first.']);
    const value = JSON.parse(c.proposal!.values[0].value);
    expect(value.world.source).toBe('Page 1: Our team handles insurance claims.');
    expect(value.examples.map((e: { source?: string }) => e.source)).toEqual([undefined, undefined, 'Page 2: a van was rear-ended']);
    expect(c.proposal!.assumptions!.map((a) => a.part)).toEqual(['example:POL-1', 'example:CLM-1']);
    expect(c.proposal!.draftedFrom).toMatch(/claims-note\.pdf\.base64$/);
    expect(select(storeOf(g), `SELECT ?p WHERE { GRAPH ?g { ?c p:givenPages ?p } }`).map((r) => r.p)).toEqual(['3']);
  });

  it('keeps any page cited where the count is unknown', async () => {
    const d = drafted();
    d.examples![1].source = 'Page 40: water damage';
    const g = open(new ScriptedModel([propose(d)], true));
    const c = await g.draftFrom(ava, await domainModel(g), SHAPE, { file: { name: 'scan.pdf', data: pdf(2, true) } });
    expect(c.given).toEqual({ kind: 'document', name: 'scan.pdf' });
    expect(JSON.parse(c.proposal!.values[0].value).examples[1].source).toBe('Page 40: water damage');
  });
});
