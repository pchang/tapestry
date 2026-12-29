import { describe, expect, it, vi } from 'vitest';
import { NS } from '../ontology/ontology';
import { withSeed } from '../test/lifeSciences';
import type { Gateway, Principal } from './gateway';
import type { ReadingModel, ReadingRequest, WrittenWhole } from './whole';

// An object begun from an uploaded document a connected model reads (platform spec 3.3, Starting points).
vi.setConfig({ testTimeout: 60_000 });

const ls = (n: string) => `${NS.ls}${n}`;
const PROTOCOL = ls('Protocol');
const person = (g: Gateway, role: string): Principal => ({ person: g.people().find((p) => p.roles.some((r) => r.label === role))!.person });
const reasons = async (run: Promise<unknown>) => run.then(() => [], (e: { reasons: string[] }) => e.reasons);

/** A PDF of one page, as base64: only its pages are counted here, never read. */
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Pages/Kids[2 0 R]/Count 1>>endobj\n2 0 obj<</Type/Page/Parent 1 0 R>>endobj\n%%EOF').toString('base64');
const file = { name: 'synopsis.pdf', data: PDF };

/** A stand-in for a connected model: gives what it is told to, one answer a time, and keeps what it was asked. */
class Reader implements ReadingModel {
  readonly model = 'reader';
  readonly asked: ReadingRequest[] = [];
  constructor(private readonly answers: Omit<WrittenWhole, 'model'>[]) {}
  async read(request: ReadingRequest) {
    this.asked.push(structuredClone(request));
    return { ...this.answers[Math.min(this.asked.length, this.answers.length) - 1], model: 'reader-as-served' };
  }
}
const v = (fields: Record<string, string>) => Object.entries(fields).map(([field, value]) => ({ field, value }));
const GOOD = {
  values: v({ protocolName: 'AURORA-1 protocol', protocolVersion: '1.0', plannedEnrollment: '120' }),
  parts: [
    { key: 'o1', type: 'Objective', values: v({ objectiveText: 'Compare itch at Week 8', objectiveLevel: 'ObjectiveLevel-primary' }), page: 1 },
    { key: 'e1', type: 'Endpoint', values: v({ endpointText: 'Itch score at Week 8', endpointType: 'EndpointType-efficacy', measures: 'o1', requires: 'a1' }), page: 1 },
    { key: 'v1', type: 'PlannedVisit', values: v({ plannedVisitName: 'Baseline', studyDay: '1' }), page: 1 },
    { key: 'v2', type: 'PlannedVisit', values: v({ plannedVisitName: 'Week 8', studyDay: '57' }), page: 9 },
    { key: 'a1', type: 'Assessment', values: v({ assessmentName: 'Itch questionnaire', assessmentPurpose: 'AssessmentPurpose-endpoint', assessmentBurden: 'AssessmentBurden-low', performedAt: 'v1 v2' }), page: 1 },
  ],
};

describe('beginning from a document', () => {
  it('is offered only where a model reads one, and only to a role that may create what it brings', () => {
    const upload = (g: Gateway, role: string) => g.createForm(person(g, role), PROTOCOL).startingPoints![0];
    expect(upload(withSeed(), 'Medical Writer')).toMatchObject({ label: 'Upload a protocol', available: false, notYet: expect.stringContaining('connected model') });
    const g = withSeed([], { readingModel: new Reader([GOOD]) });
    expect(upload(g, 'Medical Writer')).toMatchObject({ available: true });
    expect(upload(g, 'Clinical Data Manager')).toMatchObject({ available: false, notYet: 'Your role cannot create what a document would bring.' });
  });

  it('gives the model the fields the role may create, never the graph, and creates only on Save', async () => {
    const reader = new Reader([GOOD]);
    const g = withSeed([], { readingModel: reader });
    const writer = person(g, 'Medical Writer');
    const before = g.find(writer, PROTOCOL).length;
    const whole = await g.startWhole(writer, PROTOCOL, { file });
    const [asked] = reader.asked;
    expect(asked.document).toMatchObject({ name: 'synopsis.pdf', data: PDF });
    // The Medical Writer creates every design object but estimands (domain spec 6).
    expect(asked.parts.map((p) => p.name)).not.toContain('Estimand');
    expect(asked.parts.find((p) => p.name === 'Assessment')!.fields.find((f) => f.name === 'performedAt')).toMatchObject({ kind: 'link', to: ['PlannedVisit'], many: true });
    expect(JSON.stringify(asked)).not.toMatch(/VELOCITY|Velcorin|specifiedIn/);
    expect(whole).toMatchObject({ label: 'synopsis.pdf', model: 'reader-as-served', leftOut: [], values: { protocolName: 'AURORA-1 protocol', plannedEnrollment: '120' } });
    expect(whole.parts.map((p) => [p.key, p.page])).toEqual([['o1', 1], ['e1', 1], ['v1', 1], ['v2', undefined], ['a1', 1]]);
    expect(g.find(writer, PROTOCOL)).toHaveLength(before);
    const made = await g.create(writer, PROTOCOL, whole.values, undefined, whole.from);
    expect(made.created).toHaveLength(6);
    expect(made.changes.filter((c) => c.property === ls('performedAt'))).toHaveLength(2);
    // Only the person who uploaded it may create from it.
    expect(await reasons(g.create(person(g, 'Clinical Scientist'), PROTOCOL, whole.values, undefined, whole.from))).toEqual(['No such document reading']);
  });

  it('asks again with what did not pass, then leaves out what still fails, and what hung from it, with why', async () => {
    const bad = {
      values: [...GOOD.values.filter((x) => x.field !== 'plannedEnrollment'), ...v({ plannedEnrollment: 'about 120' })],
      parts: [
        { ...GOOD.parts[0], values: v({ objectiveText: 'Compare itch', objectiveLevel: 'ObjectiveLevel-main' }) },
        ...GOOD.parts.slice(1),
        { key: 'x', type: 'Budget', values: [] },
      ],
    };
    const mended = new Reader([bad, GOOD]);
    const g = withSeed([], { readingModel: mended });
    const writer = person(g, 'Medical Writer');
    expect((await g.startWhole(writer, PROTOCOL, { file })).leftOut).toEqual([]);
    expect(mended.asked[1].refused!.problems.join('\n')).toMatch(/Planned enrollment: .*must be a number/i);

    const stubborn = new Reader([bad]);
    const h = withSeed([], { readingModel: stubborn });
    const whole = await h.startWhole(writer, PROTOCOL, { file });
    expect(stubborn.asked).toHaveLength(3);
    // The endpoint measured the objective that was left out, so it goes too.
    expect(whole.parts.map((p) => p.key)).toEqual(['v1', 'v2', 'a1']);
    expect(whole.leftOut).toEqual([
      { label: 'Planned enrollment', problems: [expect.stringMatching(/must be a number/i)] },
      { label: 'Budget', problems: ['It is of no type that was asked for'] },
      { label: 'Objective “Compare itch”', problems: ['Level is not one of the allowed choices', 'Level is required'] },
      { label: 'Endpoint “Itch score at Week 8”', problems: ['Measures names a part that is not there', 'Measures is required'] },
    ]);
    // The model is told by the keys it gave.
    expect(stubborn.asked[1].refused!.problems).toContain('o1, Objective “Compare itch”: Level is required');
    expect(whole.values).not.toHaveProperty('plannedEnrollment');
  });

  it('keeps a part that stands without what did not pass, and says what was left out of it', async () => {
    const parts = GOOD.parts.map((p) => (p.key === 'a1' ? { ...p, values: p.values.map((x) => (x.field === 'performedAt' ? { ...x, value: 'v1, v9' } : x)) } : p.key === 'v2' ? { ...p, values: v({ plannedVisitName: 'Week 8', studyDay: 'day 57' }) } : p));
    const g = withSeed([], { readingModel: new Reader([{ ...GOOD, parts }]) });
    const whole = await g.startWhole(person(g, 'Medical Writer'), PROTOCOL, { file });
    expect(whole.parts.map((p) => p.key)).toEqual(['o1', 'e1', 'v1', 'v2', 'a1']);
    expect(whole.parts.find((p) => p.key === 'v2')!.details).toEqual([]);
    expect(whole.leftOut!.map((l) => l.label)).toEqual(['Planned Visit “Week 8”', 'Assessment “Itch questionnaire”']);
  });

  it('refuses what is not a PDF, and says why a model failed, creating nothing', async () => {
    const g = withSeed([], { readingModel: { model: 'x', read: async () => { throw new Error('down'); } } });
    const writer = person(g, 'Medical Writer');
    expect(await reasons(g.startWhole(writer, PROTOCOL, { file: { name: 'a.docx', data: PDF } }))).toEqual(['Upload a PDF: a.docx is not one']);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect((await reasons(g.startWhole(writer, PROTOCOL, { file })))[0]).toMatch(/^The model could not read the document\. Nothing was created\./);
    warn.mockRestore();
    const empty = withSeed([], { readingModel: new Reader([{ values: [], parts: [] }]) });
    expect((await reasons(empty.startWhole(writer, PROTOCOL, { file })))[0]).toMatch(/Is it the right document/);
  });
});
